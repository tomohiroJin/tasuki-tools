/**
 * audit-third-party-licenses.mjs の 0 件ガードと判定の配線を見るテスト（#740・ADR-0014 決定 8）。
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { assertBrokenBy, createScriptCopyHarness } from "./lib/script-copy-harness.mjs";

const SCRIPT = "audit-third-party-licenses.mjs";
const { runScriptCopy } = createScriptCopyHarness(".wiring-tplicense-");

/** 1 か所だけ書き換えて走らせ、壊れたことを確かめて結果を返す。 */
function runBroken(needle, replacement) {
  const r = runScriptCopy(SCRIPT, (s) => s.replace(needle, () => replacement));
  assertBrokenBy(SCRIPT, r.source, needle, needle);
  return r;
}

describe("0 件ガードと判定の配線: scripts/audit-third-party-licenses.mjs", () => {
  test("対照実行: 書き換えない複製は exit 0 で走査量を出す", () => {
    const r = runScriptCopy(SCRIPT, (s) => s);
    assert.equal(r.status, 0, `対照実行が緑になりません:\n${r.stderr}`);
    assert.match(r.stdout, /走査対象: 実行時の依存 \d+ 件 \/ 書体 \d+ 件/);
  });

  test("依存が 0 件になると非ゼロで終了する", () => {
    const r = runBroken("const dependencies = readDependencies();", "const dependencies = [];");
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /走査対象が 0 件です（実行時の依存/);
  });

  test("許可の一覧から ISC を外すと、ISC の依存を挙げて非ゼロで終了する", () => {
    const r = runBroken('new Set(["MIT", "ISC"])', 'new Set(["MIT"])');
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /許可していないライセンスです（ISC）/);
  });

  test("配信物に補助のコードを差し込むビルド道具が表記から抜けると非ゼロで終了する", () => {
    const r = runBroken('const BUILD_TOOLS = ["vite", "rolldown"];', 'const BUILD_TOOLS = ["vite"];');
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /いまの依存と一致しません/);
  });

  test("補助のコードの元の esbuild が表記から抜けると非ゼロで終了する", () => {
    const r = runBroken("return [...tools, esbuild];", "return tools;");
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /いまの依存と一致しません/);
  });

  test("表記がいまの依存と違うと非ゼロで終了する", () => {
    const r = runBroken('const RULE = "=".repeat(72);', 'const RULE = "=".repeat(71);');
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /third-party-licenses\.txt: いまの依存と一致しません/);
  });
});
