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
    checkoutFn: () =>
      execFileSync("git", ["checkout", "--", ...files], { cwd: REPO_ROOT, stdio: "inherit" }),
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
