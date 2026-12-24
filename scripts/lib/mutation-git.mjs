/**
 * 変異検査（`scripts/mutation-check.mjs`）が git に聞くこと（読むだけ）: 作業ツリーの汚れ・戻ったか・`--changed` の差分・基準の新しさ。
 * 入口から出した（#723）。変異を当てる・戻す git の操作（`git apply`・`git checkout --`）は入口と `mutation-marker.mjs` の側。
 */
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { checkBaseFreshness } from "./base-freshness.mjs";
import { REPO_ROOT } from "./mutation-paths.mjs";
import { mechanismFilesFrom } from "./mutation-select.mjs";

/**
 * 作業ツリーの汚れを見る。ただし入口のスクリプト自身の置き場（scripts/mutation-check.mjs・
 * 宣言の表 scripts/lib/mutation-declarations.mjs と、置き場ごとに割った先 scripts/lib/mutation-declarations/・
 * scripts/mutations/）は除外する（表は #380 で分け、#723 で置き場ごとのファイルへ割った）。
 *
 * 理由（鶏と卵の問題）: T004〜T006（入口のスクリプトと変異パッチの新設）は、この安全確認の
 * 対象になる「作業ツリーの変更」そのものである。これらは patch の適用・復元が一切
 * 触らないパスであり、除外しても「変異を適用してから git checkout -- で戻す」際の
 * 安全性には影響しない。真に守るべきは、パッチが触る製品/テストコードに既存の
 * 未コミット変更が残っていないことである。
 */
export const DIRTY_CHECK_EXCLUDES = Object.freeze([
  "scripts/mutation-check.mjs",
  "scripts/lib/mutation-declarations.mjs",
  "scripts/lib/mutation-declarations",
  "scripts/mutations",
]);

export function gitStatusPorcelain() {
  return execFileSync(
    "git",
    ["status", "--porcelain", "--", ".", ...DIRTY_CHECK_EXCLUDES.map((p) => `:(exclude)${p}`)],
    {
      cwd: REPO_ROOT,
      encoding: "utf8",
    },
  );
}

/** 本体の作業ツリーが HEAD と一致しているか（未追跡を含め、除外なしで見る）。並列は HEAD の写しで流すため。 */
export function gitStatusPorcelainStrict() {
  return execFileSync("git", ["status", "--porcelain"], { cwd: REPO_ROOT, encoding: "utf8" });
}

/**
 * files が HEAD と一致しているか（`git status --porcelain` の出力が空かどうかで見る）。
 *
 * **将来の注意（Minor・レビュー指摘）**: 変異パッチが**新規ファイルを追加する**形になると、
 * `git checkout --` では新規ファイルは消えず `git status --porcelain` が「?? 」行を
 * 返し続けるため、`isRestoredFn` が永久に false を返し `restoreWithRetry` が
 * 毎回致命的終了する（安全側の誤検知であり本番へは出ないが、そのままでは復旧不能）。
 * 現行の `MUTATIONS`（既存ファイルの変更のみ）には該当が無い。新規ファイルを追加する
 * 変異を足す場合は、`git clean` 等で未追跡ファイルも戻す手当てが別途必要になる。
 */
export function isRestoredToHead(files) {
  const out = execFileSync("git", ["status", "--porcelain", "--", ...files], {
    cwd: REPO_ROOT,
    encoding: "utf8",
  });
  return out.trim() === "";
}

/**
 * `--changed` の差分: 基準と HEAD の merge-base から HEAD までのコミット済みの変更に、
 * 未コミットの変更と未追跡のファイルを足したもの（#387）。
 * `gitStatusPorcelain` が入口・宣言の表・パッチの置き場（`DIRTY_CHECK_EXCLUDES`）を除外するので、そこの未コミットの変更は
 * 実行が止まらない。数えないと変異を書き足した直後の `--changed` が新しい変異を選ばない。
 * **`--no-renames`**: 既定の改名検出は旧パスを出さず、パッケージの外へ移したファイルの元の側を落とす。
 * 取れなければ null を返し、選び方の側が全件に倒す。
 */
export function changedFilesSince(base) {
  try {
    const opts = { cwd: REPO_ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] };
    const mergeBase = execFileSync("git", ["merge-base", base, "HEAD"], opts).trim();
    const lines = (args) =>
      execFileSync("git", ["-c", "core.quotePath=false", ...args], opts)
        .split("\n")
        .map((s) => s.trim())
        .filter((s) => s.length > 0);
    return [
      ...new Set([
        ...lines(["diff", "--name-only", "--no-renames", mergeBase, "HEAD"]),
        ...lines(["diff", "--name-only", "--no-renames", "HEAD"]),
        ...lines(["ls-files", "--others", "--exclude-standard"]),
      ]),
    ];
  } catch {
    return null;
  }
}

/**
 * `--changed` の基準の宣言を読む（#829）。基準と HEAD の merge-base（{@link changedFilesSince} と同じ起点）から、
 * 宣言の入口 `entryRelPath` とその相対 import（割った先・予約の帯・ID の決め方）を `git show` で取り出し、
 * 一時ディレクトリに同じ相対パスで置いて読み込み、その `MUTATIONS` を返す。一時ディレクトリは読み終えたら消す。
 *
 * 読み込みは同期の `require`（Node の require(esm)）で行う。入口の `main()` が同期のため。宣言のファイルはトップレベルの await を使わない。
 * 読めなければ投げる（基準や入口が無い・git が失敗した・読み込みが例外）。呼び出し側（選び方）は全件に倒す。
 */
export function loadDeclarationsAt(base, entryRelPath, { cwd = REPO_ROOT } = {}) {
  // cwd は試験が一時のリポジトリを指すためのもの（基準と HEAD で宣言が違う局面を作る。#829 のレビュー）
  const opts = { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] };
  const mergeBase = execFileSync("git", ["merge-base", base, "HEAD"], opts).trim();
  const sources = new Map();
  const show = (rel) => {
    if (!sources.has(rel)) sources.set(rel, execFileSync("git", ["show", `${mergeBase}:${rel}`], opts));
    return sources.get(rel);
  };
  mechanismFilesFrom(show(entryRelPath), entryRelPath, show);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tasuki-mutation-base-"));
  try {
    for (const [rel, text] of sources) {
      const dest = path.join(dir, rel);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, text);
    }
    const { MUTATIONS } = createRequire(import.meta.url)(path.join(dir, entryRelPath));
    if (!Array.isArray(MUTATIONS)) throw new Error(`基準の ${entryRelPath} が MUTATIONS（配列）を export していません`);
    return MUTATIONS;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

/** git の ref（コミットを指すもの）が存在するか。--base の打ち間違いを検出する。 */
export function refExists(ref) {
  try {
    execFileSync("git", ["rev-parse", "--verify", "--quiet", `${ref}^{commit}`], {
      cwd: REPO_ROOT,
      stdio: "ignore",
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * `--changed` の基準がリモートと同じかを見る（#508）。ls-remote はネットワークに出るので、時間を区切り、
 * 資格情報を尋ねさせない。分からなければそう知らせる（止めない）。
 */
export function baseFreshnessLine(base) {
  const git = (args) =>
    execFileSync("git", args, {
      cwd: REPO_ROOT,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      timeout: 15_000,
      // ssh のリモートでも鍵のパスフレーズ・ホスト鍵の確認で /dev/tty に尋ねさせない
      env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GIT_SSH_COMMAND: process.env.GIT_SSH_COMMAND ?? "ssh -o BatchMode=yes" },
    });
  return checkBaseFreshness(base, git)?.message ?? null;
}
