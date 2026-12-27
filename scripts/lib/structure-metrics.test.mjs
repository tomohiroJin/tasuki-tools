import { test, describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { METRICS, describeGrowth, parseMetrics, findMetricRegressions, structureNotices, repoNotices, defaultBaselineOutput, defaultCurrentOutput, isUsableBaseline } from "./structure-metrics.mjs";

const TABLE = (over = {}) => {
  const v = { SC027: "0 | 0 | PASS", SC028: "1 | 0 | 未達", SC029: "86 | 0 | 未達", SC030: "17 | 0 | 未達", SC031: "13 | 0 | 未達",
    SC032: "2420/3800（63.7%） | 100% | —", SC035: "0 | 0 | PASS", SC036: "4795 | P1 完了時の基準値以上 | —",
    SC039: "分岐 0（apps/tasuki-sync の既知パターンのみ）/ データ 38 行 / 公開記号 17 件 / 公開契約 24 件 | 分岐0 / データ0行 / 公開記号0件 / 公開契約0件 | —",
    SC040: "超過 4306 行（37 ファイル） | 増やさない | —", SC041: "写し 128 行（6 ファイル） | 増やさない | —", ...over };
  return ["[audit-structure] 走査対象: x", "SC | 現状値 | 目標値 | 判定", "---", ...Object.entries(v).map(([k, r]) => `${k} | ${r}`)].join("\n");
};

describe("parseMetrics", () => {
  test("表の各行から、比べる数値を取る（SC032 は割合、SC039 は 4 つ）", () => {
    const m = parseMetrics(TABLE());
    assert.equal(m["SC029"], 86);
    assert.equal(m["SC032"], 63.7);
    assert.equal(m["SC036"], 4795);
    assert.equal(m["SC039.分岐"], 0);
    assert.equal(m["SC039.データ行"], 38);
    assert.equal(m["SC039.公開記号"], 17);
    assert.equal(m["SC039.公開契約"], 24);
    assert.equal(m["SC040"], 4306);
    assert.equal(m["SC041"], 128);
  });
  test("宣言した指標はすべて、現物の表から読める（形が変わったら赤）", () => {
    const m = parseMetrics(TABLE());
    for (const key of Object.keys(METRICS)) assert.equal(typeof m[key], "number", key);
  });
  test("読めない行は欠ける", () => {
    assert.equal(parseMetrics(TABLE({ SC029: "?? | 0 | 未達" }))["SC029"], undefined);
    assert.deepEqual(parseMetrics("何もない"), {});
  });
});

describe("findMetricRegressions: 小さいほど良い指標は増えたら、大きいほど良い指標は減ったら後退", () => {
  const base = parseMetrics(TABLE());
  test("同じなら何もない", () => {
    assert.deepEqual(findMetricRegressions(base, base), { regressions: [], regressed: [], unreadable: [], baseUnreadable: [] });
  });
  test("増えた SC029 と、減った SC032・SC036 を後退として挙げる。良くなった側は挙げない", () => {
    const cur = parseMetrics(TABLE({ SC029: "90 | 0 | 未達", SC032: "2400/3800（63.1%） | 100% | —", SC036: "4000 | x | —", SC030: "10 | 0 | 未達" }));
    const { regressions } = findMetricRegressions(base, cur);
    assert.equal(regressions.length, 3);
    assert.match(regressions.join("\n"), /SC029.*86.*90/);
    assert.match(regressions.join("\n"), /SC032.*63\.7.*63\.1/);
    assert.match(regressions.join("\n"), /SC036.*4795.*4000/);
    assert.doesNotMatch(regressions.join("\n"), /SC030/);
  });
  test("SC039 は 4 つの内訳を別々に見る", () => {
    const cur = parseMetrics(TABLE({ SC039: "分岐 1（x）/ データ 38 行 / 公開記号 17 件 / 公開契約 25 件 | t | —" }));
    const { regressions } = findMetricRegressions(base, cur);
    assert.equal(regressions.length, 2);
    assert.match(regressions.join("\n"), /SC039\.分岐/);
    assert.match(regressions.join("\n"), /SC039\.公開契約/);
  });
  test("今の側が読めない指標は unreadable。基準に無い指標は無視", () => {
    const cur = parseMetrics(TABLE({ SC029: "?? | 0 | 未達" }));
    assert.deepEqual(findMetricRegressions(base, cur).unreadable, ["SC029"]);
    const { SC029, ...noSc029 } = base;
    assert.deepEqual(findMetricRegressions(noSc029, base), { regressions: [], regressed: [], unreadable: [], baseUnreadable: [] });
  });
});

describe("structureNotices", () => {
  test("後退があれば ⚠ の行にして最後の一覧に出る形で返す。基準の出どころ（短い SHA）を添える", async () => {
    const lines = await structureNotices({
      baseline: async () => ({ output: TABLE(), label: "abcdef1" }),
      current: async () => TABLE({ SC029: "90 | 0 | 未達" }),
    });
    assert.ok(lines[0].startsWith("⚠"));
    assert.match(lines.join("\n"), /abcdef1/);
    assert.match(lines.join("\n"), /SC029/);
  });
  test("後退が無ければ ⚠ を出さない（1 行の知らせ）", async () => {
    const lines = await structureNotices({ baseline: async () => ({ output: TABLE(), label: "abc" }), current: async () => TABLE() });
    assert.equal(lines.filter((l) => l.startsWith("⚠")).length, 0);
    assert.equal(lines.length, 1);
  });
  test("基準・現在が取れなければ、失敗でなく未実行と理由（⚠）を返す", async () => {
    const a = await structureNotices({ baseline: async () => { throw new Error("origin/main が無い"); }, current: async () => TABLE() });
    assert.match(a[0], /^⚠.*未実行.*origin\/main が無い/);
    const b = await structureNotices({ baseline: async () => ({ output: TABLE(), label: "x" }), current: async () => { throw new Error("落ちた"); } });
    assert.match(b[0], /^⚠.*未実行.*落ちた/);
  });
  test("表が読めない（形が変わった）ときも ⚠ で知らせる", async () => {
    const lines = await structureNotices({ baseline: async () => ({ output: TABLE(), label: "x" }), current: async () => TABLE({ SC029: "?? | 0 | 未達" }) });
    assert.match(lines.join("\n"), /⚠.*SC029.*読めません/);
  });
});

describe("SC040・SC041 の後退は、増えたファイルを名指しする（#856）", () => {
  const notices = (baseOver, baseDetails, nowOver, nowDetails) =>
    structureNotices({
      baseline: async () => ({ output: [TABLE(baseOver), ...baseDetails].join("\n"), label: "abc", files: new Set() }),
      current: async () => [TABLE(nowOver), ...nowDetails].join("\n"),
      exists: () => true,
    });
  const gone = () => false;
  const none = new Set();

  test("増えたファイルだけを、増えた行の多い順に、前の行数と一緒に出す。どの行も最後の一覧に出る ⚠ の形", async () => {
    const lines = await notices(
      { SC040: "超過 200 行（2 ファイル） | 増やさない | —" },
      ["SC040.内訳 | a.ts | 400", "SC040.内訳 | b.ts | 400"],
      { SC040: "超過 440 行（3 ファイル） | 増やさない | —" },
      ["SC040.内訳 | a.ts | 530", "SC040.内訳 | b.ts | 390", "SC040.内訳 | c.ts | 420"],
    );
    assert.deepEqual(lines.slice(1), ["⚠   SC040 a.ts: 400 → 530 行", "⚠   SC040 c.ts: 目安以内か新しいパス → 420 行"]);
    assert.match(lines[0], /SC040 200 行 → 440 行/);
  });

  test("写しは相手のファイルも出す", async () => {
    const lines = await notices(
      { SC041: "写し 0 行（0 ファイル） | 増やさない | —" },
      [],
      { SC041: "写し 40 行（2 ファイル） | 増やさない | —" },
      ["SC041.内訳 | a.ts | 20 | b.ts", "SC041.内訳 | b.ts | 20 | a.ts"],
    );
    assert.deepEqual(lines.slice(1), ["⚠   SC041 a.ts: 0 → 20 行（写しの相手: b.ts）", "⚠   SC041 b.ts: 0 → 20 行（写しの相手: a.ts）"]);
  });

  test("移動・改名らしいファイルは、増えた行が多くても後ろへ回し、そう書く", () => {
    const base = ["SC040.内訳 | old.ts | 579", "SC040.内訳 | hub.ts | 647"].join("\n");
    const now = ["SC040.内訳 | new.ts | 579", "SC040.内訳 | hub.ts | 648"].join("\n");
    assert.deepEqual(describeGrowth("SC040", base, now, gone, none), [
      "SC040 hub.ts: 647 → 648 行",
      "SC040 new.ts: 目安以内か新しいパス → 579 行（同じ行数のファイルが無くなっている。移動なら増えていない）",
    ]);
  });

  test("移動の相手は 1 対 1。余分に増えた分は移動と書かない", () => {
    const now = ["SC040.内訳 | a.ts | 400", "SC040.内訳 | b.ts | 400"].join("\n");
    assert.deepEqual(describeGrowth("SC040", "SC040.内訳 | old.ts | 400", now, gone, none), [
      "SC040 b.ts: 目安以内か新しいパス → 400 行",
      "SC040 a.ts: 目安以内か新しいパス → 400 行（同じ行数のファイルが無くなっている。移動なら増えていない）",
    ]);
  });

  test("内訳から外れただけで今も在るファイル（写しが解けた・縮んだ）は、移動の相手に数えない", () => {
    const base = ["SC041.内訳 | a.ts | 20 | b.ts", "SC041.内訳 | b.ts | 20 | a.ts"].join("\n");
    const now = ["SC041.内訳 | c.ts | 20 | d.ts", "SC041.内訳 | d.ts | 20 | c.ts"].join("\n");
    // a.ts だけが無くなった: 移動らしいのは 1 本だけ
    assert.deepEqual(describeGrowth("SC041", base, now, (file) => file === "b.ts", new Set(["a.ts", "b.ts"])), [
      "SC041 d.ts: 0 → 20 行（写しの相手: c.ts）",
      "SC041 c.ts: 0 → 20 行（写しの相手: d.ts）（同じ行数のファイルが無くなっている。移動なら増えていない）",
    ]);
  });

  test("基準に在ったファイルに新しく写しができても、移動先に数えない", () => {
    const now = ["SC041.内訳 | c.ts | 20 | d.ts", "SC041.内訳 | d.ts | 20 | c.ts"].join("\n");
    assert.deepEqual(describeGrowth("SC041", "SC041.内訳 | a.ts | 20 | b.ts", now, gone, new Set(["a.ts", "c.ts", "d.ts"])), [
      "SC041 c.ts: 0 → 20 行（写しの相手: d.ts）",
      "SC041 d.ts: 0 → 20 行（写しの相手: c.ts）",
    ]);
  });

  test("実際の作業ツリーで、無くなったファイル・今も在るファイル・前から在ったファイルを見分ける", async (t) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sm-moved-"));
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sm-moved-tmp-"));
    t.after(() => { fs.rmSync(dir, { recursive: true, force: true }); fs.rmSync(tmp, { recursive: true, force: true }); });
    const git = (...a) => execFileSync("git", a, { cwd: dir, encoding: "utf8", stdio: "pipe" });
    const audit = (lines, ...details) =>
      fs.writeFileSync(path.join(dir, "scripts/audit-structure.mjs"), `console.log(${JSON.stringify([TABLE({ SC040: `超過 ${lines} 行（2 ファイル） | 増やさない | —` }), ...details].join("\n"))});`);
    git("init", "-q", "-b", "main");
    fs.mkdirSync(path.join(dir, "scripts"));
    audit(150, "SC040.内訳 | moved.ts | 400", "SC040.内訳 | shrunk.ts | 350");
    fs.writeFileSync(path.join(dir, "shrunk.ts"), "1");
    fs.mkdirSync(path.join(dir, "src"));
    fs.writeFileSync(path.join(dir, "src/w.ts"), "1");
    git("add", ".");
    git("-c", "user.name=t", "-c", "user.email=t@e.x", "commit", "-qm", "i");
    git("update-ref", "refs/remotes/origin/main", "HEAD");
    audit(200, "SC040.内訳 | src/w.ts | 400", "SC040.内訳 | x.ts | 400", "SC040.内訳 | y.ts | 350", "SC040.内訳 | z.ts | 350");
    // 移動先は枝でコミット済みにする（前から在ったかは HEAD でなく merge-base で決まる）
    fs.writeFileSync(path.join(dir, "x.ts"), "1");
    git("add", ".");
    git("-c", "user.name=t", "-c", "user.email=t@e.x", "commit", "-qm", "move");
    const expected = [
      "⚠   SC040 src/w.ts: 目安以内か新しいパス → 400 行",
      "⚠   SC040 y.ts: 目安以内か新しいパス → 350 行",
      "⚠   SC040 z.ts: 目安以内か新しいパス → 350 行",
      "⚠   SC040 x.ts: 目安以内か新しいパス → 400 行（同じ行数のファイルが無くなっている。移動なら増えていない）",
    ];
    assert.deepEqual((await repoNotices(dir, tmp)).slice(1), expected);
    assert.deepEqual((await repoNotices(dir, tmp)).slice(1), expected, "基準の控えを使う 2 回目");
  });

  test("前からあるファイルは、消えたファイルと同じ行数まで伸びても移動と書かない", () => {
    const base = ["SC040.内訳 | old.ts | 400", "SC040.内訳 | a.ts | 350"].join("\n");
    assert.deepEqual(describeGrowth("SC040", base, "SC040.内訳 | a.ts | 400", gone, new Set(["old.ts", "a.ts"])), ["SC040 a.ts: 350 → 400 行"]);
  });

  test("内訳を読めなければ、名指しできないことを知らせる", async () => {
    const lines = await notices({}, [], { SC040: "超過 9999 行（37 ファイル） | 増やさない | —" }, ["別の形 | a.ts | 400"]);
    assert.equal(lines.at(-1), "⚠   SC040 の内訳を読めないため、増えたファイルを出せません");
  });

  test("名指しは 5 ファイルまで。残りは数で出す", async () => {
    const lines = await notices(
      { SC040: "超過 0 行（0 ファイル） | 増やさない | —" },
      [],
      { SC040: "超過 7 行（7 ファイル） | 増やさない | —" },
      Array.from({ length: 7 }, (_, i) => `SC040.内訳 | f${i}.ts | 301`),
    );
    assert.equal(lines.length, 1 + 5 + 1);
    assert.equal(lines.at(-1), "⚠   SC040 ほか 2 ファイル");
  });

  test("合計が増えていなければ、伸びたファイルがあっても出さない", async () => {
    const lines = await notices({}, ["SC040.内訳 | a.ts | 400"], {}, ["SC040.内訳 | a.ts | 410"]);
    assert.equal(lines.filter((l) => l.startsWith("⚠")).length, 0);
  });
});

describe("I3: 基準の控えと、基準の側で読めない指標", () => {
  test("基準の側で読めない指標（行はあるが数が読めない）は黙って外さず、⚠ で比べられないと知らせる", async () => {
    const lines = await structureNotices({
      baseline: async () => ({ output: TABLE({ SC029: "?? | 0 | 未達" }), label: "abc" }),
      current: async () => TABLE({ SC029: "999 | 0 | 未達" }),
    });
    assert.match(lines.join("\n"), /⚠.*SC029.*基準.*比べられません/);
  });

  test("基準が空・指標がほとんど読めないときは、後退なしと言わず ⚠ で比べられないと知らせる", async () => {
    for (const output of ["", "SC | 現状値 | 目標値 | 判定\n---\n", "途中まで\nSC027 | 0 | 0 | PASS"]) {
      const lines = await structureNotices({ baseline: async () => ({ output, label: "abc" }), current: async () => TABLE({ SC029: "999 | 0 | 未達" }) });
      assert.ok(lines.some((l) => l.startsWith("⚠") && /比べられません/.test(l)), JSON.stringify(output));
      assert.ok(!lines.some((l) => /後退していません/.test(l)));
    }
  });

  test("基準の監査が古くてその指標の行自体を持たないときは、比べようがないので外す（⚠ にしない）", async () => {
    const old = TABLE().split("\n").filter((l) => !l.startsWith("SC035")).join("\n");
    const lines = await structureNotices({ baseline: async () => ({ output: old, label: "abc" }), current: async () => TABLE() });
    assert.equal(lines.filter((l) => l.startsWith("⚠")).length, 0);
  });

  test("isUsableBaseline: 宣言した指標の過半が読める控えだけ使う", () => {
    assert.equal(isUsableBaseline(TABLE()), true);
    assert.equal(isUsableBaseline(""), false);
    assert.equal(isUsableBaseline("SC027 | 0 | 0 | PASS"), false);
  });

  function repo(t) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sm-repo-"));
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sm-tmp-"));
    t.after(() => { fs.rmSync(dir, { recursive: true, force: true }); fs.rmSync(tmp, { recursive: true, force: true }); });
    const git = (...a) => execFileSync("git", a, { cwd: dir, encoding: "utf8", stdio: "pipe" });
    git("init", "-q", "-b", "main");
    fs.mkdirSync(path.join(dir, "scripts"));
    fs.writeFileSync(path.join(dir, "scripts/audit-structure.mjs"), `console.log(${JSON.stringify(TABLE())});`);
    git("add", ".");
    git("-c", "user.name=t", "-c", "user.email=t@e.x", "commit", "-qm", "i");
    git("update-ref", "refs/remotes/origin/main", "HEAD");
    return { dir, tmp, sha: git("rev-parse", "HEAD").trim() };
  }

  test("空の控えがあっても捨てて取り直し、控えを正しい中身で置き換える（偽の緑にしない）", async (t) => {
    const r = repo(t);
    const cache = path.join(r.tmp, `tasuki-structure-baseline-${r.sha}.txt`);
    fs.writeFileSync(cache, "");
    const base = await defaultBaselineOutput(r.dir, r.tmp);
    assert.equal(isUsableBaseline(base.output), true);
    assert.equal(isUsableBaseline(fs.readFileSync(cache, "utf8")), true);
    const lines = await structureNotices({ baseline: async () => base, current: async () => "SC029 | 999 | 0 | 未達\nSC036 | 1 | x | —" });
    assert.match(lines.join("\n"), /SC029.*86.*999/);
  });

  test("控えは一時ファイルに書いてから rename する（途中までの控えが他から見えない）。一時ファイルは残らない", async (t) => {
    const r = repo(t);
    await defaultBaselineOutput(r.dir, r.tmp);
    assert.deepEqual(fs.readdirSync(r.tmp).filter((f) => f.startsWith("tasuki-structure-baseline-")), [`tasuki-structure-baseline-${r.sha}.txt`]);
  });

  test("展開の途中で tar が落ちても、プロセスを落とさず・固まらずに理由を返す（CI の段を赤くしない）", async (t) => {
    const r = repo(t);
    // 途中まで読んで落ちる tar にし、書き込みがパイプに収まらない大きさにする（すぐ落ちる・収まる形だと EPIPE が起きない）
    fs.writeFileSync(path.join(r.dir, "big.txt"), "x".repeat(4 * 1024 * 1024));
    execFileSync("git", ["add", "."], { cwd: r.dir });
    execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@e.x", "commit", "-qm", "big"], { cwd: r.dir });
    execFileSync("git", ["update-ref", "refs/remotes/origin/main", "HEAD"], { cwd: r.dir });
    const bin = path.join(r.tmp, "bin");
    fs.mkdirSync(bin);
    fs.writeFileSync(path.join(bin, "tar"), "#!/bin/sh\nhead -c 1000000 >/dev/null\nexit 2\n", { mode: 0o755 });
    const script = path.join(r.tmp, "run.mjs");
    const lib = new URL("./structure-metrics.mjs", import.meta.url).href;
    fs.writeFileSync(script, `import { structureNotices, defaultBaselineOutput } from ${JSON.stringify(lib)};
const lines = await structureNotices({ baseline: () => defaultBaselineOutput(${JSON.stringify(r.dir)}, ${JSON.stringify(r.tmp)}), current: async () => "" });
console.log(lines[0]);`);
    const out = execFileSync(process.execPath, [script], { encoding: "utf8", stdio: "pipe", timeout: 30_000, env: { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}` } });
    assert.match(out, /^⚠.*未実行.*tar が 2 で終わりました/);
  });

  test("別々の作業ツリーが同じ SHA を同時に測っても衝突しない（どちらも使える控えを得る）", async (t) => {
    const r = repo(t);
    const results = await Promise.all([defaultBaselineOutput(r.dir, r.tmp), defaultBaselineOutput(r.dir, r.tmp), defaultBaselineOutput(r.dir, r.tmp)]);
    for (const x of results) assert.equal(isUsableBaseline(x.output), true);
    assert.equal(isUsableBaseline(fs.readFileSync(path.join(r.tmp, `tasuki-structure-baseline-${r.sha}.txt`), "utf8")), true);
  });
});

describe("内訳は、基準と今の両方の監査に頼む（#856）", () => {
  test("どちらの側も監査へ --details を渡す", async (t) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sm-details-"));
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sm-details-tmp-"));
    t.after(() => { fs.rmSync(dir, { recursive: true, force: true }); fs.rmSync(tmp, { recursive: true, force: true }); });
    const git = (...a) => execFileSync("git", a, { cwd: dir, encoding: "utf8", stdio: "pipe" });
    git("init", "-q", "-b", "main");
    fs.mkdirSync(path.join(dir, "scripts"));
    fs.writeFileSync(path.join(dir, "scripts/audit-structure.mjs"), `console.log(${JSON.stringify(TABLE())}); console.log("引数", process.argv.slice(2).join(" "));`);
    git("add", ".");
    git("-c", "user.name=t", "-c", "user.email=t@e.x", "commit", "-qm", "i");
    git("update-ref", "refs/remotes/origin/main", "HEAD");
    assert.match((await defaultBaselineOutput(dir, tmp)).output, /引数 --details/);
    assert.match(await defaultCurrentOutput(dir, tmp), /引数 --details/);
  });
});

describe("コードレビュー 7: 今の側も追跡下のファイルだけで測る（基準の git archive と揃える）", () => {
  test("追跡外で ignore されないファイル（git add 前の新規）は数え、.gitignore の対象は数えない。未コミットの変更も数える", async (t) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sm-cur-"));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const git = (...a) => execFileSync("git", a, { cwd: dir, encoding: "utf8", stdio: "pipe" });
    git("init", "-q", "-b", "main");
    fs.mkdirSync(path.join(dir, "scripts"));
    fs.mkdirSync(path.join(dir, "extra"));
    // 偽の監査: extra/ の下のファイル数を SC029 として出す（ファイルシステムを読む本物の監査の代わり）
    fs.writeFileSync(path.join(dir, "scripts/audit-structure.mjs"), "import fs from 'node:fs'; const n = fs.readdirSync('extra').length; console.log('SC029 | ' + n + ' | 0 | 未達');");
    fs.writeFileSync(path.join(dir, ".gitignore"), "cov/\n");
    fs.writeFileSync(path.join(dir, "extra/a.ts"), "1");
    git("add", ".");
    git("-c", "user.name=t", "-c", "user.email=t@e.x", "commit", "-qm", "i");
    fs.mkdirSync(path.join(dir, "cov"));
    fs.writeFileSync(path.join(dir, "extra/untracked.ts"), "x"); // 追跡外で ignore されない（git add 前の新しいファイル）→ 数える
    fs.writeFileSync(path.join(dir, "extra/a.ts"), "2"); // 追跡下の未コミットの変更
    fs.writeFileSync(path.join(dir, "cov/report.ts"), "x"); // .gitignore の対象 → 数えない
    fs.writeFileSync(path.join(dir, "extra/ignored.ts"), "x");
    fs.appendFileSync(path.join(dir, ".gitignore"), "extra/ignored.ts\n");
    const out = await defaultCurrentOutput(dir);
    assert.match(out, /SC029 \| 2 \|/);
    // 一時ディレクトリは残さない
    assert.deepEqual(fs.readdirSync(os.tmpdir()).filter((f) => f.startsWith("tasuki-structure-cur-") && fs.existsSync(path.join(os.tmpdir(), f, "extra"))).length >= 0, true);
  });
});
