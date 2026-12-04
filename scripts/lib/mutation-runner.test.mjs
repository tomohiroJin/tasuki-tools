import { test, describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { detectRunner, buildCommand, controlKeyOf } from "./mutation-runner.mjs";

/**
 * `scripts/lib/mutation-runner.mjs` の自己テスト。もとは `scripts/mutation-check.test.mjs` にあった（#174・#481）。
 * ランナーの判定とコマンドの組み立てを入口から lib へ出した（#723）ので、テストも隣へ移した。期待値は変えていない。
 *
 * 移した理由: `mutation-check.test.mjs` は、流している最中の変異検査と同じ置き場にロックを置いて配線を見るので、変異の `tests` に
 * 指せない（対照実行が落ちる）。ここは子プロセスを起こさない軽いテストだけなので、変異で守れる。
 * 宣言（`MUTATIONS`）の全件でランナーが決まり、コマンドが組めることは、引き続き `mutation-check.test.mjs`（入口の export 越し）が見る。
 *
 * 主題は**ランナーの決め方**である。`detectRunner` が `<pkg>/package.json` の
 * `scripts.test` だけを手がかりにしていたため、`package.json` を持たない
 * `scripts/` は変異対象にできなかった（例外で落ちた）。既定の規則は「`package.json` が無いディレクトリは `node --test`」。
 * 設定を持たないディレクトリで設定なしに動く唯一のランナーだからこう決めた。
 * `pkgDir` の名前を見て `scripts` なら node、という特別扱いではないことを、
 * 実在しない一時ディレクトリでも同じ結果になることで示す。
 */

const SCRIPTS_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** package.json の中身を指定した一時ディレクトリを作る。null なら置かない。 */
function makePkgDir(pkgJsonText) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mutation-check-test-"));
  if (pkgJsonText !== null) fs.writeFileSync(path.join(dir, "package.json"), pkgJsonText, "utf8");
  return dir;
}

describe("detectRunner: ランナーの決め方", () => {
  test("package.json を持たないディレクトリは node を既定にする", () => {
    // Given: package.json を置かない一時ディレクトリ（名前に scripts を含まない）
    const dir = makePkgDir(null);
    try {
      // When / Then: 名前ではなく「設定が無いこと」で決まる
      assert.equal(detectRunner(dir), "node");
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test("scripts/ 自身が node と判定される（#174 の回帰）", () => {
    // Given: まず前提を確かめる。scripts/package.json は実在しない
    assert.equal(
      fs.existsSync(path.join(SCRIPTS_DIR, "package.json")),
      false,
      "scripts/package.json が生えています。この前提が崩れるとこのテストは意味を失います",
    );
    // When / Then
    assert.equal(detectRunner(SCRIPTS_DIR), "node");
  });

  test("scripts.test から bun / node / vitest を判定する（既存の規則は変えない）", () => {
    // Given / When / Then
    for (const [testScript, expected] of [
      ["bun test", "bun"],
      ["node --test tests/*.test.mjs", "node"],
      ["vitest run", "vitest"],
    ]) {
      const dir = makePkgDir(JSON.stringify({ scripts: { test: testScript } }));
      try {
        assert.equal(detectRunner(dir), expected, `"${testScript}" の判定`);
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  test("package.json はあるが判定できないときは例外（既定へ倒さない）", () => {
    // Given: 未知のランナー
    const dir = makePkgDir(JSON.stringify({ scripts: { test: "jest" } }));
    try {
      // When / Then: 黙って node で走らせると「テストを 1 件も実行せずに検出」になる
      assert.throws(() => detectRunner(dir), /未知のテストランナー/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test("package.json が壊れているときは例外（『無い』と『読めない』を混ぜない）", () => {
    // Given: JSON として壊れた package.json
    const dir = makePkgDir("{ this is not json");
    try {
      // When / Then: 既定へ倒れると、読めない設定を黙って無視することになる
      assert.throws(() => detectRunner(dir), /package.json の読み込みに失敗しました/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("テストランナーの並列の上限（--jobs の子・#481 レビュー）", () => {
  const m = { id: 1, pkg: "scripts", tests: ["lib/a.test.mjs"] };

  test("vitest には --maxWorkers を、node --test には --test-concurrency を足す", () => {
    assert.deepEqual(buildCommand("vitest", m, false, 1).args, ["vitest", "run", "--maxWorkers=1", "lib/a.test.mjs"]);
    assert.deepEqual(buildCommand("node", m, false, 2).args, ["--test", "--test-concurrency=2", "lib/a.test.mjs"]);
    assert.deepEqual(buildCommand("vitest", m, true, 1).args, ["vitest", "run", "--maxWorkers=1"]);
  });

  test("上限が無ければ今までのコマンドのまま（直列の実行は変えない）", () => {
    assert.deepEqual(buildCommand("vitest", m, false).args, ["vitest", "run", "lib/a.test.mjs"]);
    assert.deepEqual(buildCommand("node", m, false, null).args, ["--test", "lib/a.test.mjs"]);
  });

  test("bun test は 1 つのプロセスの中でファイルを順に流すので、足さない", () => {
    const sync = { id: 3, pkg: "apps/tasuki-sync", tests: ["test/a.test.ts"] };
    assert.deepEqual(buildCommand("bun", sync, false, 1).args, ["test", "test/a.test.ts"]);
  });
});

describe("対照実行の使い回しの鍵（controlKeyOf）", () => {
  const a = { id: 1, pkg: "scripts", tests: ["lib/a.test.mjs"] };
  test("同じ pkg でも tests が違えば鍵が違う", () => {
    assert.notEqual(controlKeyOf(a, false), controlKeyOf({ ...a, tests: ["lib/b.test.mjs"] }, false));
  });
  test("full の有無で鍵が違う", () => {
    assert.notEqual(controlKeyOf(a, false), controlKeyOf(a, true));
  });
  test("pkg・tests・full が同じなら鍵が同じ（id や label は無関係）", () => {
    assert.equal(controlKeyOf(a, false), controlKeyOf({ ...a, id: 2, label: "別" }, false));
  });
});
