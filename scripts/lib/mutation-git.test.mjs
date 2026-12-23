import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { isRestoredToHead, hiddenChangesRefusal } from "./mutation-git.mjs";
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
  });

  test("中身も index と一致していれば止めない", (t) => {
    const { dir } = repo(t);
    assert.equal(hiddenChangesRefusal(["a.ts", "b.ts"], dir), null);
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
});
