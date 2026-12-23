import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { isRestoredToHead, hiddenChangesRefusal, refuseHiddenChangesBeforeRun } from "./mutation-git.mjs";
import { checkoutFromIndex } from "./mutation-marker.mjs";

/**
 * `scripts/lib/mutation-git.mjs` の「戻ったか」を、実際の git の一時リポジトリで確かめる（#831）。
 *
 * **背景**: 2026-12-22、#771 のレビュー役が、変異を止めた後に変異が当たったままなのに `git status` が clean を返す状態を見つけた。
 * ファイルの stat（大きさ・時刻）が index と一致したため、git が中身を読み直さなかった。当たったままの変異に気付かないと、
 * 次のテストが壊れたコードを相手に流れる。ここでは同じ状況（stat が一致して中身が違う）を作り、判定が「戻っていない」を返すことを見る。
 */

const ORIGINAL = "const x = 1 < 2;\n";
const MUTATED = "const x = 1 > 2;\n"; // 変異と同じ形: 同じ大きさで中身だけ違う

const git = (cwd, ...a) => execFileSync("git", a, { cwd, stdio: "pipe", encoding: "utf8" });

/** a.ts・b.ts を ORIGINAL でコミットした一時リポジトリ。置き場は OS の一時ディレクトリ（作業ツリーの外）で、試験の終わりに消す。 */
function repo(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mutation-git-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  git(dir, "init", "-q");
  git(dir, "config", "user.email", "t@example.com");
  git(dir, "config", "user.name", "t");
  // **ctime は戻せない**（書き込みで必ず進む）ので、一時リポジトリだけ ctime を比べさせない。実際の事故は ctime が秒の粒度で
  // 一致した（同じ秒の書き込み・9p の時刻）ときに起きる。秒の境目に左右されず毎回作るための代わり
  git(dir, "config", "core.trustctime", "false");
  const past = new Date("2020-01-01T00:00:00Z");
  for (const f of ["a.ts", "b.ts"]) {
    fs.writeFileSync(path.join(dir, f), ORIGINAL);
    // mtime を過去へ固定してからコミットする（index の時刻より古いので、racy-git の読み直しが起きない）
    fs.utimesSync(path.join(dir, f), past, past);
  }
  git(dir, "add", ".");
  git(dir, "commit", "-qm", "init");
  return { dir, past };
}

/** stat が index と一致したまま中身が違うファイルを作る: 同じ大きさの別の中身で上書きし、mtime を元へ戻す。 */
function mutateKeepingStat(dir, file, past) {
  fs.writeFileSync(path.join(dir, file), MUTATED);
  fs.utimesSync(path.join(dir, file), past, past);
}

describe("戻ったかの判定（isRestoredToHead）: stat が一致して中身が違うファイル（#831）", () => {
  test("git status が clean を返しても、中身が index と違えば「戻っていない」と判定する", (t) => {
    // Given: 変異が当たったまま、git が読み直さない状態
    const { dir, past } = repo(t);
    mutateKeepingStat(dir, "a.ts", past);
    // 前提: git status は実際に clean を返す（ここが崩れたら、この試験は穴を作れていない）
    assert.equal(git(dir, "status", "--porcelain"), "", "前提が作れていない: git status が変更を報告した");
    assert.equal(fs.readFileSync(path.join(dir, "a.ts"), "utf8"), MUTATED);
    // When / Then
    assert.equal(isRestoredToHead(["a.ts"], dir), false, "中身が違うのに「戻った」と判定した");
  });

  test("中身も index と一致していれば「戻った」と判定する（常に false を返す実装を通さない）", (t) => {
    const { dir } = repo(t);
    assert.equal(isRestoredToHead(["a.ts", "b.ts"], dir), true);
  });

  /**
   * index に CRLF のままコミットされたファイルは、改行の変換（`core.autocrlf=true`・`text=auto`）の下でも git は変換しない
   * （「index に CRLF があるファイルは変換しない」特例）。`hash-object` はこの特例を見ずに LF へ変換してハッシュを取るので、
   * 変換後のハッシュだけで比べると、触っていないファイルを「違う」とする（流す前の確かめが毎回止め、復元も止まる）。
   */
  for (const [name, setup] of [
    ["core.autocrlf=true", (dir) => git(dir, "config", "core.autocrlf", "true")],
    ["info/attributes の text=auto", (dir) => fs.writeFileSync(path.join(dir, ".git", "info", "attributes"), "* text=auto\n")],
  ]) {
    test(`CRLF のままコミットされたファイルは、${name} の下でも、触っていなければ「戻った」と判定する`, (t) => {
      // Given: 変換なしで CRLF のままコミットし、そのあと変換を有効にする
      const { dir } = repo(t);
      git(dir, "config", "core.autocrlf", "false");
      fs.writeFileSync(path.join(dir, "c.ts"), "const y = 1;\r\nconst z = 2;\r\n");
      git(dir, "add", "c.ts");
      git(dir, "commit", "-qm", "crlf");
      setup(dir);
      // 前提: git status は clean を返す
      assert.equal(git(dir, "status", "--porcelain"), "", "前提が作れていない: git status が変更を報告した");
      // When / Then
      assert.equal(isRestoredToHead(["c.ts"], dir), true, "触っていないのに「戻っていない」と判定した");
    });
  }
});

/**
 * 流し始める前の「作業ツリーが clean か」（入口の main の冒頭）も、同じく `git status` だけでは見えない。
 * 前の実行が残した変異（印〈.applied〉を消した後に気付かれなかったもの）や、見えない未コミットの変更を、変異を当てる前に止める。
 */
describe("流す前の clean の確かめ（hiddenChangesRefusal）: stat が一致して中身が違うファイル（#831）", () => {
  test("git status が clean でも、中身が index と違うファイルがあれば、そのファイルと戻し方を示して止める", (t) => {
    // Given
    const { dir, past } = repo(t);
    mutateKeepingStat(dir, "a.ts", past);
    assert.equal(git(dir, "status", "--porcelain"), "", "前提が作れていない: git status が変更を報告した");
    // When
    const reason = hiddenChangesRefusal(["a.ts", "b.ts"], dir);
    // Then: 止める。中身が違うファイルだけを挙げ、見えるようにする手（時刻を進めてから git diff）を添える
    assert.notEqual(reason, null, "中身が違うのに止めなかった");
    assert.match(reason, /^ {2}- a\.ts$/m);
    assert.doesNotMatch(reason, /b\.ts/);
    assert.match(reason, /touch a\.ts/);
    assert.match(reason, /git diff/);
    // 示すコマンドはリポジトリ直下からの相対パス。下位のディレクトリで流すと別のパスを指す（#831 のレビュー）
    assert.match(reason, /リポジトリの直下で/);
  });

  test("中身も index と一致していれば止めない", (t) => {
    const { dir } = repo(t);
    assert.equal(hiddenChangesRefusal(["a.ts", "b.ts"], dir), null);
  });
});

/**
 * 流す前の確かめを、変異を 1 件も当てない実行（`--changed` の 0 件）では走らせない（#831 のレビュー）。
 * 当てなければ復元の `git checkout --` も流れず、消す危険が無い。全パッチが触るファイル（約 640 件）のハッシュは、
 * 9p の上で 6〜16 秒かかった（`check:fast` の変異の段が毎回払う）。
 */
describe("流す前の確かめの入口（refuseHiddenChangesBeforeRun）（#831）", () => {
  const mutations = [{ patch: "p1.patch" }, { patch: "p2.patch" }];
  const filesOf = (m) => (m.patch === "p1.patch" ? ["a.ts", "b.ts"] : ["b.ts", "c.ts"]);

  test("選んだ変異が 0 件なら、ファイルを読まず、確かめを呼ばない", () => {
    let calls = 0;
    const result = refuseHiddenChangesBeforeRun([], mutations, {
      filesOf: () => {
        calls += 1;
        return [];
      },
      refusalFn: () => {
        calls += 1;
        return "止める";
      },
    });
    assert.equal(result, null);
    assert.equal(calls, 0, "0 件なのにハッシュを取りに行った");
  });

  test("1 件でも選べば、宣言の全部のパッチが触るファイルを重複なしで確かめに渡す（残った変異は選んだ変異のテストも壊すため）", () => {
    const seen = [];
    const result = refuseHiddenChangesBeforeRun([{ patch: "p1.patch" }], mutations, {
      filesOf,
      refusalFn: (files) => {
        seen.push(files);
        return "止める";
      },
    });
    assert.equal(result, "止める");
    assert.deepEqual(seen, [["a.ts", "b.ts", "c.ts"]]);
  });
});

/**
 * 戻す側（`checkoutFromIndex`）。`git checkout --` も stat が index と一致したファイルを「最新」とみなして書き戻さない。
 * 判定だけを直すと、戻らないまま再試行を使い切って致命的に止まり、次の起動の回復も同じ所で止まり続ける。
 */
describe("戻す（checkoutFromIndex）: stat が一致して中身が違うファイル（#831）", () => {
  test("stat が一致していても、中身を index へ書き戻す", (t) => {
    // Given
    const { dir, past } = repo(t);
    mutateKeepingStat(dir, "a.ts", past);
    // When
    checkoutFromIndex(["a.ts"], { cwd: dir, stdio: "pipe" });
    // Then
    assert.equal(fs.readFileSync(path.join(dir, "a.ts"), "utf8"), ORIGINAL, "git checkout -- が書き戻さなかった");
    assert.equal(isRestoredToHead(["a.ts"], dir), true);
  });

  /**
   * 「今」が index の mtime と同じ秒の中にある場合（#831 の /code-review）。変異を当てて戻すまでが 1 秒に収まると、時刻を「今」へ
   * 進めても git は秒の粒度で比べて stat が一致したと見て、1 回目の `git checkout --` が書き戻さない（再試行が秒の境目を越えるかに頼る）。
   * 本物の時計で同じ秒を毎回作るのは境目に左右されるので、時計を注入して「index の mtime と同じ秒の半ば」を「今」として渡す。
   */
  test("「今」が index の mtime と同じ秒の中でも、1 回目の書き戻しで戻す", (t) => {
    // Given: index の mtime は past（秒ちょうど）。「今」を同じ秒の 0.5 秒後にする
    const { dir, past } = repo(t);
    mutateKeepingStat(dir, "a.ts", past);
    const sameSecond = new Date(past.getTime() + 500);
    // When: 1 回だけ書き戻す
    checkoutFromIndex(["a.ts"], { cwd: dir, stdio: "pipe", clock: () => sameSecond });
    // Then
    assert.equal(fs.readFileSync(path.join(dir, "a.ts"), "utf8"), ORIGINAL, "同じ秒の中で、1 回目の git checkout -- が書き戻さなかった");
  });

  test("中身が index と同じで書き戻されなかったファイルの mtime を、遠い過去のまま残さない", (t) => {
    // Given: 触っていないファイル（前回の異常終了からの回復で、すでに戻っていた場合）
    const { dir } = repo(t);
    const before = Date.now();
    // When
    checkoutFromIndex(["b.ts"], { cwd: dir, stdio: "pipe" });
    // Then: 中身はそのまま、時刻は「今」（ビルドの道具が古いファイルと見ない）、git status も clean
    assert.equal(fs.readFileSync(path.join(dir, "b.ts"), "utf8"), ORIGINAL);
    assert.ok(fs.statSync(path.join(dir, "b.ts")).mtimeMs >= before - 2000, "mtime が遠い過去のまま残った");
    assert.equal(git(dir, "status", "--porcelain"), "");
    assert.equal(isRestoredToHead(["b.ts"], dir), true);
  });
});
