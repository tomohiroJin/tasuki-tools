/**
 * audit-domain-side-effects.mjs の、共有の純粋な置き場（`SHARED_PURE_DIRS`・#723）の配線を見るテスト。
 *
 * 純粋関数の単体テスト（`audit-domain-side-effects.test.mjs`）だけでは、`main` が置き場を走査しなくなった・
 * 判定の結果を終了コードへつながなくなった状態を検知できない（#158）。検査の複製を書き換えて子プロセスで走らせる
 * （補助は `lib/script-copy-harness.mjs`。`scan-target-wiring.test.mjs` を検査ごとに分けた形と同じ。#544）。
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { createScriptCopyHarness, assertBrokenBy, countOf } from "./lib/script-copy-harness.mjs";

const { runScriptCopy } = createScriptCopyHarness(".wiring-domside-");

const SCRIPT = "audit-domain-side-effects.mjs";
const PURE_DIR_LINE = 'dir: "packages/web-kit/src/pure",';

describe("共有の純粋な置き場の配線: scripts/audit-domain-side-effects.mjs", () => {
  test("対照実行: 書き換えない複製は exit 0 で、置き場の走査量も出す", () => {
    // Given / When
    const r = runScriptCopy(SCRIPT, (s) => s);
    // Then
    assert.equal(r.status, 0, `対照実行が緑になりません:\n${r.stderr}`);
    const m = r.stdout.match(
      /\[audit-domain-side-effects\] 走査対象: (\d+) パッケージ \/ (\d+) ファイル、共有の純粋な置き場 (\d+) か所 \/ (\d+) ファイル/,
    );
    assert.ok(m, `走査量の行を読めません:\n${r.stdout}`);
    for (const n of m.slice(1)) assert.ok(Number(n) > 0, `走査量に 0 があります: ${m[0]}`);
  });

  test("置き場に時計を読むファイルがあると非ゼロで終了し、その行を名指しする（判定が main へ配線されている）", () => {
    // Given: 置き場の宣言を、時計を読むファイルが実在するディレクトリ（同期サーバーのアダプタ）へ向ける。
    //        ドメインパッケージの走査は変えないので、赤になるなら置き場の走査と判定が効いている
    const mutate = (s) => s.replace(PURE_DIR_LINE, 'dir: "apps/tasuki-sync/src/adapters",');
    // When
    const r = runScriptCopy(SCRIPT, mutate);
    // Then: まず「壊れたこと自体」を確かめる
    assertBrokenBy(SCRIPT, r.source, PURE_DIR_LINE, "置き場の宣言");
    assert.equal(countOf(r.source, 'dir: "apps/tasuki-sync/src/adapters",'), 1, "書き換えが 1 か所に入っていません");
    // Then
    assert.notEqual(r.status, 0, `落ちていません。stdout:\n${r.stdout}`);
    assert.match(r.stderr, /共有の純粋な置き場で環境から直接値を読んでいます/);
    assert.match(r.stderr, /apps\/tasuki-sync\/src\/adapters\/system-clock\.ts:\d+ {2}Date\.now\(/);
    assert.doesNotMatch(r.stderr, /ドメイン内で環境から直接値を読んでいます/);
  });

  test("置き場のディレクトリが実在しなくなると非ゼロで終了し、名指しする（改名で空振りする経路）", () => {
    // Given: 全単射照合はパッケージ名しか見ないので、置き場の改名は照合を素通りする
    const mutate = (s) => s.replace(PURE_DIR_LINE, 'dir: "packages/web-kit/src/pure-moved",');
    // When
    const r = runScriptCopy(SCRIPT, mutate);
    // Then
    assertBrokenBy(SCRIPT, r.source, PURE_DIR_LINE, "置き場の宣言");
    assert.notEqual(r.status, 0, `落ちていません。stdout:\n${r.stdout}`);
    assert.match(r.stderr, /宣言にあるが実在しない: packages\/web-kit\/src\/pure-moved/);
  });

  test("置き場の宣言を空にすると非ゼロで終了する（置き場の検査が丸ごと空振りする経路）", () => {
    // Given
    const mutate = (s) =>
      s.replace(/export const SHARED_PURE_DIRS = \[[\s\S]*?\n\];/, "export const SHARED_PURE_DIRS = [];");
    // When
    const r = runScriptCopy(SCRIPT, mutate);
    // Then: まず「壊れたこと自体」を確かめる
    assert.equal(countOf(r.source, "export const SHARED_PURE_DIRS = [];"), 1, "宣言を空にできていません");
    assertBrokenBy(SCRIPT, r.source, PURE_DIR_LINE, "置き場の宣言");
    // Then: 実在確認では止まらず、0 件ガードが置き場の内訳を名指しして落とす
    assert.notEqual(r.status, 0, `落ちていません。stdout:\n${r.stdout}`);
    assert.doesNotMatch(r.stderr, /宣言にあるが実在しない/);
    assert.match(r.stdout, /共有の純粋な置き場 0 か所 \/ 0 ファイル/);
    assert.match(r.stderr, /走査対象が 0 件です.*共有の純粋な置き場/);
  });

  test("置き場はあるがファイルが 0 件になると非ゼロで終了する", () => {
    // Given: 実在するが `.ts` を 1 つも持たないディレクトリ（書体の置き場）へ向ける
    const mutate = (s) => s.replace(PURE_DIR_LINE, 'dir: "scripts/fonts",');
    // When
    const r = runScriptCopy(SCRIPT, mutate);
    // Then
    assertBrokenBy(SCRIPT, r.source, PURE_DIR_LINE, "置き場の宣言");
    assert.notEqual(r.status, 0, `落ちていません。stdout:\n${r.stdout}`);
    assert.match(r.stdout, /共有の純粋な置き場 1 か所 \/ 0 ファイル/);
    assert.match(r.stderr, /走査対象が 0 件です.*共有の純粋な置き場のファイル/);
  });
});
