/**
 * 遅い単体テストの要約（`summarize-unit-test-times.mjs`・#856）の自己テスト。ログの行の形は CI の実物から写した。
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { formatMarkdown, parseTestLog } from "./summarize-unit-test-times.mjs";

const SCRIPT = fileURLToPath(new URL("./summarize-unit-test-times.mjs", import.meta.url));
const log = (...lines) => lines.map((l) => `2026-12-28T11:52:31.5847838Z ${l}`).join("\n");
const ran = (...lines) => log("##[group]Run pnpm test", "##[endgroup]", ...lines);

describe("parseTestLog", () => {
  test("vitest のファイルの行を、色の符号・project の名札つきでも読み、遅い順に並べる", () => {
    const result = parseTestLog(
      ran(
        "##[group]@tasuki/timer-core:test",
        " \u001b[32m✓\u001b[39m test/evolve.test.ts \u001b[2m(\u001b[22m\u001b[2m84 tests\u001b[22m\u001b[2m)\u001b[22m\u001b[32m 147\u001b[2mms\u001b[22m\u001b[39m",
        "     \u001b[33m✓\u001b[39m 遅いテストの行は数えない \u001b[33m 305\u001b[2mms\u001b[22m\u001b[39m",
        " Test Files  1 passed (1)",
        "##[endgroup]",
        "##[group]@tasuki/timer-web:test",
        " ✓  dom  tests/a.test.tsx (12 tests | 1 skipped) 1855ms",
        " ❯  node  tests/b.test.ts (2 tests | 1 failed) 2.5s",
        " Test Files  1 failed | 1 passed (2)",
      ),
    );

    assert.deepEqual(result.files, [
      { pkg: "@tasuki/timer-web", file: "tests/b.test.ts", tests: 2, ms: 2500 },
      { pkg: "@tasuki/timer-web", file: "tests/a.test.tsx", tests: 12, ms: 1855 },
      { pkg: "@tasuki/timer-core", file: "test/evolve.test.ts", tests: 84, ms: 147 },
    ]);
    assert.deepEqual([result.stopped, result.short], [[], []]);
  });

  test("bun test は、ファイルの見出しの下のテストの時間をファイルごとに足す", () => {
    const result = parseTestLog(
      ran(
        "##[group]@tasuki/sync:test",
        "##[group]test/room.test.ts:",
        "(pass) 部屋 > 入れる [17.33ms]",
        "(fail) 部屋 > 出る [2.00ms]",
        "##[endgroup]",
        "##[group]test/hello.test.ts:",
        "(pass) あいさつ [1.50s]",
        "##[endgroup]",
      ),
    );

    assert.deepEqual(
      result.files.map((f) => [f.pkg, f.file, f.tests, Math.round(f.ms)]),
      [["@tasuki/sync", "test/hello.test.ts", 1, 1500], ["@tasuki/sync", "test/room.test.ts", 2, 19]],
    );
  });

  test("総数はパッケージごとに比べ、総数の行が無いパッケージは途中で止まったと挙げる（別のパッケージの余りで隠さない）", () => {
    const result = parseTestLog(
      ran(
        "##[group]@tasuki/a:test",
        " ✓ tests/a1.test.ts (1 test) 5ms",
        " ✓ tests/a2.test.ts (1 test) 5ms",
        "##[group]@tasuki/b:test",
        " ✓ tests/b1.test.ts (1 test) 5ms",
        " Test Files  1 passed (2)",
        "##[group]@tasuki/ui:test",
        "ℹ tests 3",
        "##[group]@tasuki/c:test",
      ),
    );

    assert.deepEqual(result.stopped, ["@tasuki/a", "@tasuki/c"]);
    assert.deepEqual(result.short, ["@tasuki/b は 2 ファイルのうち 1 件"]);
  });

  test("turbo の締めの行の成功と全体が揃ったときだけ、最後まで流れたとする（始まる前に止まったパッケージはログに名前が無い）", () => {
    const body = ["##[group]@tasuki/a:test", " ✓ tests/a1.test.ts (1 test) 5ms", " Test Files  1 passed (1)"];
    const parse = (...rest) => parseTestLog(ran(...body, ...rest));

    assert.equal(parse(" Tasks:    52 successful, 52 total").completed, true);
    assert.equal(parse(" Tasks:    40 successful, 52 total").completed, false);
    assert.equal(parse().completed, false);
    // 名前の出ているパッケージだけを見ると、欠けが分からない
    assert.deepEqual([parse(" Tasks:    40 successful, 52 total").stopped, parse(" Tasks:    40 successful, 52 total").short], [[], []]);
  });

  test("bun test は時間の無い行も数え、複数行の名前は後ろの行の時間を拾う。総数に足りなければ注記する", () => {
    const body = ["##[group]@tasuki/sync:test", "##[group]test/a.test.ts:", "(pass) 速すぎて時間が無い", "##[endgroup]", "##[group]test/b.test.ts:", "(pass) 名前が", "複数行 [3.00ms]", "##[endgroup]"];
    const parse = (total) => parseTestLog(ran(...body, total));

    const all = parse("Ran 2 tests across 2 files. [1.00s]");
    assert.deepEqual(all.files.map((f) => [f.file, f.tests, f.ms]), [["test/b.test.ts", 1, 3], ["test/a.test.ts", 1, 0]]);
    assert.deepEqual([all.stopped, all.short], [[], []]);
    assert.deepEqual(parse("Ran 3 tests across 2 files. [1.00s]").short, ["@tasuki/sync は 3 件・2 ファイルのうち 2 件・2 ファイル"]);
    assert.deepEqual(parse("Ran 2 tests across 3 files. [1.00s]").short, ["@tasuki/sync は 2 件・3 ファイルのうち 2 件・2 ファイル"]);
  });

  test("bun の終わりの失敗の並べ直しは、二重に数えない", () => {
    const result = parseTestLog(ran("##[group]@tasuki/sync:test", "##[group]test/a.test.ts:", "(fail) x [1.00ms]", "##[endgroup]", "1 tests failed:", "(fail) x [1.00ms]", "Ran 1 test across 1 file. [1.00s]"));

    assert.deepEqual(result.files.map((f) => [f.tests, f.ms]), [[1, 1]]);
  });

  test("pnpm test の段の外（後の build の段）は読まない", () => {
    const result = parseTestLog(ran("##[group]Run pnpm build", " ✓ tests/a.test.ts (1 test) 9ms"));

    assert.deepEqual(result.files, []);
  });

  test("pnpm test を流していないログは ran: false。ジョブのログでない入力は throw する", () => {
    assert.equal(parseTestLog(log("##[group]Run node scripts/ci-scope.mjs")).ran, false);
    assert.throws(() => parseTestLog('{"message":"Not Found"}'), /ジョブのログではありません/);
  });
});

test("formatMarkdown は上位 10 件だけを出し、止まったパッケージと読み落としを書く", () => {
  const files = Array.from({ length: 11 }, (_, i) => ({ pkg: "@tasuki/x", file: `t${i}.test.ts`, tests: 1, ms: 100 - i }));

  const text = formatMarkdown({ ran: true, files, stopped: ["@tasuki/s"], short: ["@tasuki/x は 12 ファイルのうち 11 件"], completed: false });

  assert.equal(text.split("\n").filter((l) => l.startsWith("| @tasuki/x |")).length, 10);
  assert.doesNotMatch(text, /t10\.test\.ts/);
  assert.match(text, /`pnpm test` は最後まで流れていません/);
  assert.match(text, /途中で止まったパッケージ 1 件\*\*.*: @tasuki\/s\n/);
  assert.match(text, /読み切れていません\*\*.*: @tasuki\/x は 12 ファイルのうち 11 件\n/);
  assert.doesNotMatch(formatMarkdown({ ran: true, files, stopped: [], short: [], completed: true }), /途中で止まった|読み切れて|最後まで流れていません/);
});

test("CLI: pnpm test を流したのに 1 件も読めなければ終了コード 1。流していなければ 0", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "unit-times-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const run = (content) => {
    const file = path.join(dir, "job.log");
    fs.writeFileSync(file, content);
    return spawnSync(process.execPath, [SCRIPT, file], { encoding: "utf8" });
  };

  const unread = run(ran("##[group]@tasuki/x:test", "形の違う出力"));
  assert.equal(unread.status, 1);
  assert.equal(unread.stdout, "");
  const skipped = run(log("##[group]Run node scripts/ci-scope.mjs"));
  assert.equal(skipped.status, 0, skipped.stderr);
  assert.match(skipped.stdout, /流れていません/);
});
