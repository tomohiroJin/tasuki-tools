/**
 * `scripts/summarize-e2e-ci.mjs`（CI の E2E の結果を job summary に出す・#803）の自己テスト。
 * 数え方（flaky・流し直し・所要時間）・シャードをまたぐ合算・Markdown の形・**検査本体への配線**
 * （入力が無いときは 0 で終わり、読めない入力は 1 で終わる・コンパクトな要約を書いて読み戻せる）を見る。
 * 入力の形は Playwright の JSON reporter（`JSONReport`。node_modules の playwright/types/testReporter.d.ts）に合わせた造作。
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  summarizeReport,
  mergeSummaries,
  formatMarkdown,
  loadSummary,
  findInputFiles,
} from "./summarize-e2e-ci.mjs";

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), "summarize-e2e-ci.mjs");

const run = (status, duration, retry = 0) => ({ status, duration, retry, startTime: "2026-12-20T00:00:00.000Z" });
const spec = (file, title, status, results, projectName = "chromium") => ({
  title,
  file,
  ok: status !== "unexpected",
  tests: [{ projectName, expectedStatus: "passed", status, results }],
});

/** 安定 1・flaky 2（同じ spec 1 つと別の spec 1 つ）・失敗 1・飛ばし 1。流し直しは flaky 2 件の各 1 回と、失敗の 1 回。 */
function report(overrides = {}) {
  return {
    stats: { startTime: "2026-12-20T00:00:00.000Z", duration: 125_000, expected: 1, unexpected: 1, flaky: 2, skipped: 1 },
    errors: [],
    suites: [
      {
        title: "dice-stage.spec.ts",
        file: "dice-stage.spec.ts",
        specs: [
          spec("dice-stage.spec.ts", "安定", "expected", [run("passed", 1000)]),
          spec("dice-stage.spec.ts", "揺れる A", "flaky", [run("timedOut", 60_000), run("passed", 3000, 1)]),
        ],
        suites: [
          {
            title: "4 人",
            file: "dice-stage.spec.ts",
            specs: [spec("dice-stage.spec.ts", "揺れる B | 縦棒", "flaky", [run("failed", 2000), run("passed", 2500, 1)])],
          },
        ],
      },
      {
        title: "poker.spec.ts",
        file: "poker.spec.ts",
        specs: [
          spec("poker.spec.ts", "落ちる", "unexpected", [run("failed", 4000), run("failed", 4500, 1)]),
          spec("poker.spec.ts", "飛ばす", "skipped", []),
        ],
      },
    ],
    ...overrides,
  };
}

describe("summarizeReport", () => {
  test("件数は Playwright の判定（stats と test.status）に従い、flaky と流し直しの回数を数える", () => {
    const s = summarizeReport(report());
    assert.deepEqual(s.counts, { tests: 5, passed: 1, failed: 1, flaky: 2, skipped: 1, retries: 3 });
    assert.equal(s.durationMs, 125_000);
  });

  test("テストごとに、spec のファイル・入れ子の見出しをつないだ名前・状態・流し直し・所要時間（再試行を含む）を持つ", () => {
    const { tests } = summarizeReport(report());
    const byId = Object.fromEntries(tests.map((t) => [t.id, t]));
    assert.deepEqual(byId["dice-stage.spec.ts › 揺れる A [chromium]"], {
      id: "dice-stage.spec.ts › 揺れる A [chromium]",
      file: "dice-stage.spec.ts",
      status: "flaky",
      retries: 1,
      durationMs: 63_000,
    });
    assert.equal(byId["dice-stage.spec.ts › 4 人 › 揺れる B | 縦棒 [chromium]"].status, "flaky");
    assert.equal(byId["poker.spec.ts › 落ちる [chromium]"].retries, 1);
    assert.equal(byId["poker.spec.ts › 飛ばす [chromium]"].retries, 0);
  });

  test("test.status が無い古い形は、結果から判定する（流し直して最後に通れば flaky・最後も落ちれば failed）", () => {
    const noStatus = (results) => ({ projectName: "", expectedStatus: "passed", results });
    const r = {
      stats: { duration: 1 },
      suites: [
        {
          title: "a.spec.ts",
          specs: [
            { title: "x", file: "a.spec.ts", tests: [noStatus([run("failed", 1), run("passed", 1, 1)])] },
            { title: "y", file: "a.spec.ts", tests: [noStatus([run("failed", 1), run("timedOut", 1, 1)])] },
          ],
        },
      ],
    };
    assert.deepEqual(summarizeReport(r).tests.map((t) => t.status), ["flaky", "failed"]);
  });

  test("JSON reporter の形でなければ投げる（空の要約で緑にしない）", () => {
    for (const bad of [null, {}, [], "x", { suites: {} }]) assert.throws(() => summarizeReport(bad), /JSON reporter/);
  });

  test("reporter の errors（globalSetup の失敗など）は先頭行だけを控え、色の符号を外す", () => {
    const s = summarizeReport(report({ errors: [{ message: "\u001b[31mError: boom\u001b[39m\n  at x" }] }));
    assert.deepEqual(s.errors, ["Error: boom"]);
  });
});

describe("mergeSummaries", () => {
  test("件数と流し直しは足し、所要時間は最も遅い 1 本（シャードは並列なので）。シャードごとの所要も残す", () => {
    const a = summarizeReport(report());
    const b = summarizeReport(report({ stats: { duration: 400_000, expected: 1, unexpected: 0, flaky: 0, skipped: 0 } }));
    const m = mergeSummaries([a, b]);
    assert.equal(m.counts.tests, 10);
    assert.equal(m.counts.flaky, 4);
    assert.equal(m.counts.retries, 6);
    assert.equal(m.durationMs, 400_000);
    assert.deepEqual(m.shards, [
      { shard: 1, durationMs: 125_000 },
      { shard: 2, durationMs: 400_000 },
    ]);
    assert.equal(m.tests.length, 10);
  });

  test("要約が 0 本なら空の合算（件数 0）", () => {
    const m = mergeSummaries([]);
    assert.deepEqual(m.counts, { tests: 0, passed: 0, failed: 0, flaky: 0, skipped: 0, retries: 0 });
    assert.deepEqual(m.shards, []);
  });

  const shardOf = (shard, ms) => ({ ...summarizeReport(report({ stats: { duration: ms } })), shard });

  test("シャードの番号は要約が持つ番号を使う。1・3・4 だけなら 1・3・4 と出て、2 の欠けが分かる（番号を入力の並びで振らない）", () => {
    const m = mergeSummaries([shardOf(1, 10_000), shardOf(3, 30_000), shardOf(4, 40_000)], { total: 4 });
    assert.deepEqual(m.shards.map((s) => s.shard), [1, 3, 4]);
    assert.deepEqual(m.missingShards, [2]);
    const text = formatMarkdown(m, { title: "全シャード" });
    assert.match(text, /\| 1 \| 0 分 10 秒 \|/);
    assert.match(text, /\| 2 \| 要約なし \|/);
    assert.match(text, /\| 3 \| 0 分 30 秒 \|/);
    assert.match(text, /\| 4 \| 0 分 40 秒 \|/);
    assert.match(text, /要約の無いシャード: 2/);
    assert.match(text, /集計したシャード: 3 本（全 4 本）/);
    // 欠けた行も番号の順（1・2・3・4）
    const order = [...text.matchAll(/^\| ([1-4]) \| /gm)].map((x) => Number(x[1]));
    assert.deepEqual(order, [1, 2, 3, 4]);
  });

  test("1 本しか要約が無くても、全数が分かっていれば残りを「要約なし」と書く", () => {
    const m = mergeSummaries([shardOf(2, 5000)], { total: 3 });
    assert.deepEqual(m.missingShards, [1, 3]);
    assert.match(formatMarkdown(m), /\| 1 \| 要約なし \|/);
  });

  test("10 本以上でも、並びは番号の数の順（文字列順の 10 が 2 の前にならない）。入力が逆順でも同じ", () => {
    const input = Array.from({ length: 12 }, (_, i) => shardOf(12 - i, (12 - i) * 1000));
    const m = mergeSummaries(input, { total: 12 });
    assert.deepEqual(m.shards.map((s) => s.shard), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    assert.deepEqual(m.missingShards, []);
    const order = [...formatMarkdown(m).split("### シャードごとの所要時間")[1].matchAll(/^\| (\d+) \| /gm)].map((x) => Number(x[1]));
    assert.deepEqual(order, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  });
});

describe("formatMarkdown", () => {
  const md = formatMarkdown(summarizeReport(report()), { title: "e2e-shard (2)" });

  test("見出し・件数・流し直し・所要時間が出る", () => {
    assert.match(md, /^## E2E の結果: e2e-shard \(2\)/);
    assert.match(md, /flaky: 2 件/);
    assert.match(md, /流し直し: 3 回/);
    assert.match(md, /2 分 5 秒/);
    assert.match(md, /失敗: 1/);
  });

  test("flaky は spec のファイルごとの件数と、テストごとの流し直し・所要時間が出る。`|` は表を壊さない", () => {
    assert.match(md, /\| dice-stage\.spec\.ts \| 2 \|/);
    assert.match(md, /揺れる A/);
    assert.match(md, /揺れる B \\\| 縦棒/);
    // 失敗したテストは flaky の表に入れない
    const flakyTable = md.split("### 遅い順")[0];
    assert.doesNotMatch(flakyTable, /落ちる/);
  });

  test("遅い順の表の見出しに、所要時間は再試行を含むと書く", () => {
    assert.match(md, /### 遅い順の上位 \d+ 件（所要時間は再試行を含む）/);
  });

  test("遅い順の上位が出る（シャードをまたいで並べるための材料）。最も遅いものが先頭", () => {
    const section = md.split("### 遅い順")[1];
    const rows = section.split("\n").filter((l) => l.startsWith("| ") && !l.startsWith("| テスト") && !l.startsWith("|---"));
    assert.match(rows[0], /揺れる A/);
    assert.ok(rows.length <= 10);
  });

  test("flaky が無ければ、無いと書く（表を出さない）", () => {
    const none = summarizeReport(report());
    none.tests = none.tests.filter((t) => t.status !== "flaky");
    none.counts.flaky = 0;
    none.counts.retries = 1;
    const text = formatMarkdown(none, { title: "x" });
    assert.match(text, /flaky はありませんでした/);
    assert.doesNotMatch(text, /### flaky/);
  });

  test("合算では、シャードごとの所要時間の表が出る", () => {
    const merged = mergeSummaries([summarizeReport(report()), summarizeReport(report({ stats: { duration: 400_000 } }))]);
    const text = formatMarkdown(merged, { title: "全シャード" });
    assert.match(text, /### シャードごとの所要時間/);
    assert.match(text, /\| 2 \| 6 分 40 秒 \|/);
    // 要約に番号の無い古い形は、入力の順の番号で代える
    assert.match(text, /\| 1 \| 2 分 5 秒 \|/);
    assert.doesNotMatch(md, /シャードごとの所要時間/);
  });

  test("打ち切られた（interrupted）テストは飛ばしに数えられるが、別に数えて出す。無ければ出さない", () => {
    const r = report();
    r.suites[1].specs.push(spec("poker.spec.ts", "途中で止まる", "skipped", [run("interrupted", 1000)]));
    const s = summarizeReport(r);
    assert.equal(s.tests.find((t) => t.id.includes("途中で止まる")).interrupted, true);
    assert.equal(s.counts.skipped, 2);
    assert.match(formatMarkdown(s, { title: "x" }), /打ち切られた（interrupted）: 1 件/);
    assert.doesNotMatch(md, /interrupted/);
  });

  test("reporter の errors があれば出す（テストの結果とは別）", () => {
    const text = formatMarkdown(summarizeReport(report({ errors: [{ message: "setup failed" }] })), { title: "x" });
    assert.match(text, /reporter のエラー: 1 件/);
    assert.match(text, /setup failed/);
  });
});

describe("コンパクトな要約の読み書き", () => {
  test("loadSummary は、生の JSON も、書き出した要約も同じ形で返す。形が違えば投げる", () => {
    const s = summarizeReport(report());
    assert.deepEqual(loadSummary(report()), { ...s, shard: null });
    assert.deepEqual(loadSummary(JSON.parse(JSON.stringify(s))), { ...s, shard: null });
    const numbered = { ...s, shard: 3 };
    assert.equal(loadSummary(JSON.parse(JSON.stringify(numbered))).shard, 3);
    for (const bad of [null, {}, { tests: [] }, { suites: {} }]) assert.throws(() => loadSummary(bad));
  });
});

describe("入力ファイルの探し方・配線（子プロセスで流す）", () => {
  const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "summarize-e2e-ci-"));
  const exec = (args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: "utf8" });

  test("findInputFiles は、ディレクトリを下りて results.json・summary.json を拾い、ファイルはそのまま返す。無いパスは空", () => {
    const dir = tmp();
    fs.mkdirSync(path.join(dir, "run-1"), { recursive: true });
    fs.mkdirSync(path.join(dir, "e2e-summary-2"));
    fs.writeFileSync(path.join(dir, "run-1", "results.json"), "{}");
    fs.writeFileSync(path.join(dir, "e2e-summary-2", "summary.json"), "{}");
    fs.writeFileSync(path.join(dir, "run-1", "other.json"), "{}");
    assert.deepEqual(findInputFiles([dir]).map((f) => path.relative(dir, f)).sort(), [path.join("e2e-summary-2", "summary.json"), path.join("run-1", "results.json")]);
    assert.deepEqual(findInputFiles([path.join(dir, "run-1", "other.json")]), [path.join(dir, "run-1", "other.json")]);
    assert.deepEqual(findInputFiles([path.join(dir, "nothing")]), []);
  });

  test("results.json のあるディレクトリを渡すと、Markdown を標準出力へ書き、--json-out に要約を書く。終了コード 0", () => {
    const dir = tmp();
    fs.mkdirSync(path.join(dir, "uuid"));
    fs.writeFileSync(path.join(dir, "uuid", "results.json"), JSON.stringify(report()));
    const out = path.join(dir, "out", "summary.json");
    const r = exec([dir, "--title", "e2e-shard (1)", "--json-out", out]);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /## E2E の結果: e2e-shard \(1\)/);
    assert.match(r.stdout, /flaky: 2 件/);
    assert.deepEqual(loadSummary(JSON.parse(fs.readFileSync(out, "utf8"))), { ...summarizeReport(report()), shard: null });
  });

  test("--shard の番号は、書き出す要約に入り、読み戻せる。--shard-total と合わせると欠けた番号が出る", () => {
    const dir = tmp();
    for (const n of [1, 3, 4]) {
      fs.mkdirSync(path.join(dir, "in", `e2e-summary-${n}`), { recursive: true });
      fs.mkdirSync(path.join(dir, `raw-${n}`));
      fs.writeFileSync(path.join(dir, `raw-${n}`, "results.json"), JSON.stringify(report({ stats: { duration: n * 1000 } })));
      const out = path.join(dir, "in", `e2e-summary-${n}`, "summary.json");
      const r = exec([path.join(dir, `raw-${n}`), "--json-out", out, "--shard", String(n)]);
      assert.equal(r.status, 0, r.stderr);
      assert.equal(JSON.parse(fs.readFileSync(out, "utf8")).shard, n);
    }
    const r = exec([path.join(dir, "in"), "--title", "全シャード", "--shard-total", "4"]);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /\| 2 \| 要約なし \|/);
    assert.match(r.stdout, /\| 4 \| 0 分 4 秒 \|/);
  });

  test("--shard・--shard-total は 1 以上の整数。違えば終了コード 1", () => {
    for (const bad of [["--shard", "0"], ["--shard", "x"], ["--shard-total", "-1"], ["--shard-total", "2.5"]]) {
      const r = exec([tmp(), ...bad]);
      assert.equal(r.status, 1, bad.join(" "));
      assert.match(r.stderr, /1 以上の整数/);
    }
  });

  test("書き出した要約を複数まとめて渡すと、合算の表を出す", () => {
    const dir = tmp();
    for (const [name, ms] of [["e2e-summary-1", 100_000], ["e2e-summary-2", 300_000]]) {
      fs.mkdirSync(path.join(dir, name));
      fs.writeFileSync(path.join(dir, name, "summary.json"), JSON.stringify(summarizeReport(report({ stats: { duration: ms } }))));
    }
    const r = exec([dir, "--title", "全シャード"]);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /### シャードごとの所要時間/);
    assert.match(r.stdout, /flaky: 4 件/);
  });

  test("入力が 1 つも無いときは、無いと書いて終了コード 0（コードに関わらない変更では結果が出ない）", () => {
    const r = exec([path.join(tmp(), "nothing"), "--title", "x"]);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /結果のファイルがありません/);
  });

  test("読めない・形の違う入力は、要約を出さず終了コード 1（空の要約で緑にしない）", () => {
    const dir = tmp();
    fs.writeFileSync(path.join(dir, "results.json"), "{ broken");
    const r = exec([dir]);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /summarize-e2e-ci/);
    assert.equal(r.stdout, "");
  });

  test("引数が無いときは使い方を出して終了コード 1", () => {
    const r = exec([]);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /使い方/);
  });
});
