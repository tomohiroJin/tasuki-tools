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
 * **先に mtime を、index の mtime と必ず違う遠い過去へずらす（#831）。** `git checkout --` は stat（大きさ・時刻）が index と一致した
 * ファイルを「最新」とみなし、中身を読まずに飛ばす。同じ大きさの変異が秒の粒度で同じ時刻に当たると、変異が当たったままでも書き戻さない
 * （`git update-index --refresh`・`--really-refresh` も stat が一致したものは読み直さない。2026-12-24 に一時リポジトリで実測）。
 * stat が index と食い違えば、git は中身を比べて書き戻す。戻ったかは呼び出し側が中身のハッシュで確かめる
 * （`mutation-git.mjs` の `isRestoredToHead`）。無いファイルは触らない（作らない）。
 *
 * ずらす先は epoch 0（1970-01-01）。index の mtime が 0 のエントリだけは 1 秒にする（`staleTimeFor`）。
 * **「今」にしない理由**（#831 の /code-review）: git は mtime を秒の粒度で比べる。変異を当てて戻すまでが index の mtime と同じ秒に
 * 収まると、「今」も同じ秒になって stat が一致したままになり、1 回目が書き戻さない（300ms の再試行が秒の境目を越えるかに頼る）。
 * **決め打ちの epoch 0 にしない理由**（#831 の最後の確かめ）: index の mtime が 0 のエントリでは一致してしまい、何度試しても戻らない。
 *
 * 後始末: 書き戻しの後、前触りの遠い過去の時刻のまま残ったファイルは、時刻を「今」へ戻す（時刻で見るビルドの道具が古いファイルと読むため）。
 * git 2.43.0 では、前触りした同じ中身のファイルも checkout が書き直すので、ここに入るのは主に `git checkout --` が失敗したとき
 * （index.lock の競合など。呼び出し側の `restoreWithRetry` が再試行する）。
 *
 * @param {string[]} files - cwd からの相対パス
 * @param {{ cwd?: string, stdio?: import("node:child_process").StdioOptions }} [opts]
 */
export function checkoutFromIndex(files, { cwd = REPO_ROOT, stdio = "inherit" } = {}) {
  const touch = (f, time) => {
    try {
      fs.utimesSync(path.join(cwd, f), time, time);
    } catch {
      // 無い（消えた）ファイルは時刻を変えられない。git checkout -- が作り直す
    }
  };
  const stale = staleTimeFor(files, cwd);
  for (const f of files) touch(f, stale.get(f));
  try {
    execFileSync("git", ["checkout", "--", ...files], { cwd, stdio });
  } finally {
    const now = new Date();
    for (const f of files) {
      try {
        if (fs.statSync(path.join(cwd, f)).mtimeMs === stale.get(f).getTime()) touch(f, now);
      } catch {
        // 無いファイルは見ない
      }
    }
  }
}

/**
 * 前触りの時刻を files ごとに決める: epoch 0。ただし index の mtime（秒）が 0 のエントリは 1 秒（index と必ず違う値にする）。
 * index の mtime は `git ls-files --debug` で読む。読めなければ（index に無いファイル・git の失敗）epoch 0 のまま。
 *
 * @param {string[]} files
 * @param {string} cwd
 * @returns {Map<string, Date>}
 */
function staleTimeFor(files, cwd) {
  const result = new Map(files.map((f) => [f, new Date(0)]));
  let out = "";
  try {
    out = execFileSync("git", ["-c", "core.quotePath=false", "ls-files", "--debug", "--", ...files], {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
  } catch {
    return result;
  }
  let current = null;
  for (const line of out.split("\n")) {
    if (!line.startsWith(" ")) {
      current = line;
      continue;
    }
    const m = line.match(/^\s+mtime: (\d+):/);
    if (m && current !== null && result.has(current) && Number(m[1]) === 0) result.set(current, new Date(1000));
  }
  return result;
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
