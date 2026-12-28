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
    assert.deepEqual([result.vitestRead, result.vitestTotal], [3, 3]);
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

  test("pnpm test の段の外（後の build の段）は読まない", () => {
    const result = parseTestLog(ran("##[group]Run pnpm build", " ✓ tests/a.test.ts (1 test) 9ms"));

    assert.deepEqual(result.files, []);
  });

  test("pnpm test を流していないログは ran: false。ジョブのログでない入力は throw する", () => {
    assert.equal(parseTestLog(log("##[group]Run node scripts/ci-scope.mjs")).ran, false);
    assert.throws(() => parseTestLog('{"message":"Not Found"}'), /ジョブのログではありません/);
  });
});

test("formatMarkdown は上位 10 件だけを出し、読み落としがあれば数を書く", () => {
  const files = Array.from({ length: 11 }, (_, i) => ({ pkg: "@tasuki/x", file: `t${i}.test.ts`, tests: 1, ms: 100 - i }));

  const text = formatMarkdown({ ran: true, files, vitestRead: 11, vitestTotal: 12 });

  assert.equal(text.split("\n").filter((l) => l.startsWith("| @tasuki/x |")).length, 10);
  assert.doesNotMatch(text, /t10\.test\.ts/);
  assert.match(text, /12 ファイルのうち 11 件しか/);
  assert.doesNotMatch(formatMarkdown({ ran: true, files, vitestRead: 12, vitestTotal: 12 }), /しか時間を読めて/);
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
