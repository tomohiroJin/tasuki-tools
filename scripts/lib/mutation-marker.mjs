/**
 * 適用中の変異の印（`scripts/mutations/.applied`）と、前回の異常終了からの回復。`scripts/mutation-check.mjs` から出した（#723）。
 * 戻ったことの判定と、印を消す時点の規則は `mutation-restore.mjs`。
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { isRestoredToHead } from "./mutation-git.mjs";
import { MUTATIONS_DIR, REPO_ROOT } from "./mutation-paths.mjs";
import { decideCrashRecovery, sleepSync, RESTORE_RETRY_DELAY_MS } from "./mutation-restore.mjs";

/** パッチ本文から、変更対象ファイル（REPO_ROOT からの相対パス）を抽出する。 */
export function affectedFilesOf(patchPath) {
  const content = fs.readFileSync(patchPath, "utf8");
  const files = new Set();
  for (const line of content.split("\n")) {
    const m = line.match(/^\+\+\+ b\/(.+)$/);
    if (m) files.add(m[1]);
  }
  return [...files];
}

/**
 * files を index の中身へ書き戻す（変異を戻す 1 回の試み）。通常サイクルの復元（入口の `restoreCurrentMutation`）と
 * 前回の異常終了からの回復（下の `recoverFromCrashedRun`）の両方がこれを通る。
 *
 * **先に mtime を epoch 0（1970-01-01）にずらす（#831）。** `git checkout --` は stat（大きさ・時刻）が index と一致したファイルを「最新」とみなし、
 * 中身を読まずに飛ばす。同じ大きさの変異が秒の粒度で同じ時刻に当たると、変異が当たったままでも書き戻さない
 * （`git update-index --refresh`・`--really-refresh` も stat が一致したものは読み直さない。2026-12-24 に一時リポジトリで実測）。
 * stat が index と食い違えば、git は中身を比べて書き戻す。戻ったかは呼び出し側が中身のハッシュで確かめる
 * （`mutation-git.mjs` の `isRestoredToHead`）。無いファイルは触らない（作らない）。
 *
 * **「今」にしない理由**（#831 の /code-review）: git は mtime を秒の粒度で比べる。変異を当てて戻すまでが index の mtime と同じ秒に
 * 収まると、「今」も同じ秒になって stat が一致したままになり、1 回目が書き戻さない（300ms の再試行が秒の境目を越えるかに頼る）。
 * epoch 0 は、作業ツリーのファイルの index の mtime と一致しない値として選んだ。
 *
 * 書き戻した後、epoch 0 のまま残ったファイル（中身がすでに index と同じで、git が書き直さなかったもの）は時刻を「今」へ戻す。
 * 遠い過去の時刻のまま残すと、時刻で見るビルドの道具が古いファイルと読む。stat が index と食い違っても、git は中身を比べて clean とする。
 *
 * @param {string[]} files - cwd からの相対パス
 * @param {{ cwd?: string, stdio?: import("node:child_process").StdioOptions, clock?: () => Date }} [opts]
 *   clock は「今」（試験が同じ秒の場合を作るために渡す）
 */
export function checkoutFromIndex(files, { cwd = REPO_ROOT, stdio = "inherit", clock = () => new Date() } = {}) {
  const touch = (f, time) => {
    try {
      fs.utimesSync(path.join(cwd, f), time, time);
    } catch {
      // 無い（消えた）ファイルは時刻を変えられない。git checkout -- が作り直す
    }
  };
  for (const f of files) touch(f, new Date(0));
  try {
    execFileSync("git", ["checkout", "--", ...files], { cwd, stdio });
  } finally {
    const now = clock();
    for (const f of files) {
      try {
        if (fs.statSync(path.join(cwd, f)).mtimeMs === 0) touch(f, now);
      } catch {
        // 無いファイルは見ない
      }
    }
  }
}

/**
 * 適用中の変異をディスクに残すマーカー。
 *
 * **なぜメモリだけでは足りないか。** 入口（`mutation-check.mjs`）の signal ハンドラは SIGINT/SIGTERM/SIGHUP しか捕まえられない。
 * **SIGKILL と、親プロセスごと殺される形の中断は捕捉できず**、入口の `currentlyAppliedFiles` は
 * 復元されないまま失われる。実際にこれが起き、変異を適用したままの製品コードが
 * 作業ツリーに残った（`deriveConnectionStatus` の分岐が反転したまま）。
 *
 * そのときの唯一の防波堤は main() 冒頭の「未コミット変更があれば実行を拒否する」検査だが、
 * これは**次の実行を止めるだけで、変異が残っていること自体は教えてくれない**。
 * マーカーを残せば、次回起動時に何が適用されたままかが分かり、自動で戻せる。
 */
export const MARKER_PATH = path.join(MUTATIONS_DIR, ".applied");

export function writeMarker(files) {
  fs.writeFileSync(MARKER_PATH, files.join("\n"), "utf8");
}

export function clearMarker() {
  if (fs.existsSync(MARKER_PATH)) fs.rmSync(MARKER_PATH);
}

/**
 * 前回の実行が変異を適用したまま異常終了していないかを調べ、していれば復元する。
 * **未コミット変更の検査より前に呼ぶこと。** そうしないと自分が残した変異で自分が止まる。
 * @returns {boolean} 戻した（または戻すものが無かった）なら true。戻らなかったら false（致命的。呼び出し側が `exitCode` を立てて戻る）
 */
export function recoverFromCrashedRun() {
  if (!fs.existsSync(MARKER_PATH)) return true;
  const files = fs
    .readFileSync(MARKER_PATH, "utf8")
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);

  const outcome = decideCrashRecovery(files, {
    checkoutFn: () => checkoutFromIndex(files),
    isRestoredFn: () => isRestoredToHead(files),
    waitFn: () => sleepSync(RESTORE_RETRY_DELAY_MS),
    clearMarkerFn: clearMarker,
    // eslint-disable-next-line no-console
    logFn: (msg) => console.error(msg),
  });

  // 致命的（戻らなかった）ときだけ偽を返す。マーカーは decideCrashRecovery が
  // 意図的に残しているので、ここで消さない。
  return outcome.restored !== false;
}
