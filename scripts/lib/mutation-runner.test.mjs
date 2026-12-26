import { test, describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { detectRunner, buildCommand, controlKeyOf, runTests } from "./mutation-runner.mjs";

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

  // vitest の入口は対象のパッケージから解くので、実在するパッケージを指す。先頭の 1 つは入口のパス
  const v = { id: 2, pkg: "packages/web-kit", tests: ["tests/a.test.ts"] };
  const vitestArgs = (...rest) => buildCommand("vitest", v, ...rest).args.slice(1);

  test("vitest には --maxWorkers を、node --test には --test-concurrency を足す", () => {
    assert.deepEqual(vitestArgs(false, 1), ["run", "--maxWorkers=1", "tests/a.test.ts"]);
    assert.deepEqual(buildCommand("node", m, false, 2).args, ["--test", "--test-concurrency=2", "lib/a.test.mjs"]);
    assert.deepEqual(vitestArgs(true, 1), ["run", "--maxWorkers=1"]);
  });

  test("上限が無ければ今までのコマンドのまま（直列の実行は変えない）", () => {
    assert.deepEqual(vitestArgs(false), ["run", "tests/a.test.ts"]);
    assert.deepEqual(buildCommand("node", m, false, null).args, ["--test", "lib/a.test.mjs"]);
  });

  test("bun test は 1 つのプロセスの中でファイルを順に流すので、足さない", () => {
    const sync = { id: 3, pkg: "apps/tasuki-sync", tests: ["test/a.test.ts"] };
    assert.deepEqual(buildCommand("bun", sync, false, 1).args, ["test", "test/a.test.ts"]);
  });
});

describe("最初の失敗で止める（検出の実行だけ・#856）", () => {
  const web = { id: 2, pkg: "packages/web-kit", tests: ["tests/a.test.ts"] };
  const sync = { id: 3, pkg: "apps/tasuki-sync", tests: ["test/a.test.ts"] };
  const scripts = { id: 1, pkg: "scripts", tests: ["lib/a.test.mjs"] };

  test("vitest には --bail=1 を足す。bun test と node --test には足さない", () => {
    assert.deepEqual(buildCommand("vitest", web, false, 1, true).args.slice(1), ["run", "--maxWorkers=1", "--bail=1", "tests/a.test.ts"]);
    // bun は --bail で終わるとき afterAll を流さず、テストが起こしたサーバーの子プロセスが残る（#856 のレビュー）
    assert.deepEqual(buildCommand("bun", sync, false, 1, true).args, ["test", "test/a.test.ts"]);
    assert.deepEqual(buildCommand("node", scripts, false, null, true).args, ["--test", "lib/a.test.mjs"]);
  });

  test("指定しなければ足さない（対照の実行）。--full は指定しても足さない（全体を流すための指定）", () => {
    assert.equal(buildCommand("vitest", web, false, 1).args.includes("--bail=1"), false, "対照");
    assert.equal(buildCommand("vitest", web, true, 1, true).args.includes("--bail=1"), false, "--full");
  });

  test("runTests は、指定をコマンドまで渡す（切れても判定は変わらず、黙って遅くなるだけなので見る）", () => {
    // Given: 起動だけを偽物にする（子プロセスは起こさない）
    const calls = [];
    const spawn = (cmd, args) => (calls.push(args), { status: 1, stdout: "", stderr: "" });
    // When: 検出の実行と、対照の実行
    runTests(web, false, 1, true, spawn);
    runTests(web, false, 1, false, spawn);
    // Then
    assert.deepEqual(calls.map((args) => args.includes("--bail=1")), [true, false]);
  });
});

describe("vitest の入口（npx を挟まない・#856）", () => {
  test("対象のパッケージ自身の node_modules の vitest を、いまの Node で起動する", () => {
    const { cmd, args } = buildCommand("vitest", { id: 2, pkg: "packages/web-kit", tests: [] }, false);
    assert.equal(cmd, process.execPath);
    assert.equal(args[0], path.resolve(SCRIPTS_DIR, "..", "packages/web-kit/node_modules/vitest/vitest.mjs"));
    assert.ok(fs.existsSync(args[0]));
  });

  test("パッケージに vitest が無ければ例外（上の階層や別の版へ倒さない）", () => {
    // Given: vitest を持たない scripts/（上の階層にあっても使わない）
    assert.throws(() => buildCommand("vitest", { id: 1, pkg: "scripts", tests: ["a"] }, false), /vitest が見つかりません（scripts\/node_modules/);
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
