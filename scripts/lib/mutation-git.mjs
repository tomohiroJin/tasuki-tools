/**
 * 変異検査（`scripts/mutation-check.mjs`）が git に聞くこと（読むだけ）: 作業ツリーの汚れ・戻ったか・`--changed` の差分・基準の新しさ。
 * 入口から出した（#723）。変異を当てる git の操作（`git apply`）は入口、戻す操作（`git checkout --`）は `mutation-marker.mjs` の `checkoutFromIndex`。
 * 「戻ったか」「clean か」は `git status` に加えて中身のハッシュでも見る（#831。`contentMismatches`）。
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
 * files のうち、作業ツリーの**中身**が index と違うものを返す（#831）。stat（大きさ・時刻）でなく、ハッシュで比べる。
 *
 * **なぜ `git status` だけでは足りないか。** git は stat が index と一致したファイルの中身を読み直さない。変異は `<` を `>` に替えるような
 * 同じ大きさの置き換えが多く、時刻が秒の粒度で一致すると、変異が当たったままでも `git status` は clean を返す
 * （2026-12-22、#771 のレビューで実測。#683 のレビューでも再現していた）。
 *
 * **比べ方: `git hash-object`（作業ツリーの中身。`.gitattributes` の clean フィルタを通す）と、`git ls-files -s` の index の blob。**
 * `git update-index --refresh` の後の比較にしなかった理由:
 * - `--refresh` も stat が一致したエントリは読み直さない（`ie_match_stat` で一致すれば最新とみなす）。この穴そのものを塞がない
 * - index を書き換え、`.git/index.lock` を取る。このファイルは読むだけで、復元の再試行が相手にしている index.lock の競合を自分で増やす
 *   （並列の作業ツリー〈`mutation-worktrees.mjs`〉は index が別なので競合はしないが、上の 1 つ目の理由で使えない）
 *
 * **変換後と生の 2 つのハッシュを取り、両方が blob と違うときだけ「違う」とする。** git は index に CRLF のままあるファイルを、
 * `core.autocrlf=true`・`text=auto` の下でも変換しない（`git status` は clean）。`hash-object` はこの特例を見ずに LF へ変換するので、
 * 変換後のハッシュだけでは触っていないファイルを「違う」とする（#831 のレビュー）。生のハッシュ（`--no-filters`）が blob と一致すれば、
 * 作業ツリーのバイト列はコミットした中身そのものなので「同じ」でよい。clean フィルタを通す側の一致は、変換されて入ったファイルのため。
 *
 * index に無いのに作業ツリーにある・index にあるのに作業ツリーに無い・衝突中（stage が 0 でない）も「違う」に数える。
 * シンボリックリンク（mode 120000）は中身を比べない（hash-object はリンク先を読むため。stat の変化は `git status` が拾う）。
 *
 * @param {string[]} files - cwd からの相対パス
 * @param {string} [cwd] - リポジトリのルート（試験は一時リポジトリを渡す）
 * @returns {string[]} 中身が違うファイル（files の順）
 */
export function contentMismatches(files, cwd = REPO_ROOT) {
  if (files.length === 0) return [];
  const wanted = new Set(files);
  /** path → { mode, blob }。衝突中は blob を null にする。 */
  const indexed = new Map();
  const ls = execFileSync("git", ["ls-files", "-s", "-z"], { cwd, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
  for (const record of ls.split("\0")) {
    if (record === "") continue;
    const tab = record.indexOf("\t");
    const file = record.slice(tab + 1);
    if (!wanted.has(file)) continue;
    const [mode, blob, stage] = record.slice(0, tab).split(" ");
    indexed.set(file, { mode, blob: stage === "0" && !indexed.has(file) ? blob : null });
  }

  const exists = (f) => {
    try {
      return fs.lstatSync(path.join(cwd, f)).isFile();
    } catch {
      return false;
    }
  };
  const toHash = files.filter((f) => exists(f) && indexed.get(f)?.blob && indexed.get(f).mode !== "120000");
  const hashOf = (extra) => {
    const hashes = new Map();
    if (toHash.length === 0) return hashes;
    const out = execFileSync("git", ["hash-object", ...extra, "--stdin-paths"], {
      cwd,
      encoding: "utf8",
      input: toHash.join("\n") + "\n",
    });
    out
      .trim()
      .split("\n")
      .forEach((h, i) => hashes.set(toHash[i], h.trim()));
    return hashes;
  };
  const filtered = hashOf([]);
  const raw = hashOf(["--no-filters"]);

  return files.filter((f) => {
    const entry = indexed.get(f);
    if (entry === undefined) return exists(f); // index に無い: 作業ツリーにあれば違う
    if (entry.mode === "120000") return false;
    if (entry.blob === null) return true; // 衝突中
    if (!exists(f)) return true; // index にあるのに消えている
    return filtered.get(f) !== entry.blob && raw.get(f) !== entry.blob;
  });
}

/**
 * 流し始める前の「作業ツリーが clean か」の、`git status` に出ない側（#831）。変異のパッチが触るファイルのうち、
 * stat が index と一致したまま中身が違うものがあれば、止める理由を返す（無ければ null）。
 *
 * 前の実行が残した変異（戻ったと誤って判定し、印〈.applied〉を消したもの）なら、対照実行が壊れたコードを相手に流れる。
 * 本当の未コミットの変更なら、復元の `git checkout --` が消す。どちらか分からないので、自動では戻さず止める。
 * 見るのはパッチが触るファイルだけ（ほかのファイルは変異検査が書き換えない。全ファイルのハッシュは重い）。
 *
 * @param {string[]} files - パッチが触るファイル（cwd からの相対パス）
 * @param {string} [cwd]
 * @returns {string | null}
 */
export function hiddenChangesRefusal(files, cwd = REPO_ROOT) {
  const hidden = contentMismatches(files, cwd);
  if (hidden.length === 0) return null;
  return (
    "[mutation-check] 作業ツリーに、git status に出ない変更があります（stat が index と一致したまま、中身が違う）。\n" +
    "前の実行の変異が当たったまま残っているか、未コミットの変更です。変異検査は復元のために\n" +
    "git checkout -- を使うため、未コミット変更があると消えてしまいます。\n" +
    "時刻を進めると git status・git diff に出ます。中身を見て、変異なら戻し、自分の変更ならコミットしてから再実行してください。\n" +
    "（下のパスはリポジトリの直下からの相対です。コマンドはリポジトリの直下で流してください）\n\n" +
    "中身が index と違うファイル:\n" +
    hidden.map((f) => `  - ${f}`).join("\n") +
    "\n\n" +
    hidden.map((f) => `  touch ${f} && git diff -- ${f}`).join("\n")
  );
}

/**
 * 流す前の確かめ（{@link hiddenChangesRefusal}）の入口。入口 `mutation-check.mjs` の main がこれを呼ぶ（#831 のレビュー）。
 *
 * **選んだ変異が 0 件なら確かめない。** 当てなければ復元の `git checkout --` も流れず、消す危険が無い。全パッチが触るファイル
 * （約 640 件）のハッシュは 9p の上で 6〜16 秒かかり、`check:fast` の変異の段（`--changed`。docs だけの枝は 0 件）が毎回払っていた。
 * 1 件でも選べば、選んだ変異のでなく**宣言の全部の**パッチが触るファイルを見る。残った変異は、選んだ変異のテストが読む別のファイルにもありうる。
 *
 * @param {unknown[]} selected - 選んだ変異（件数だけを見る）
 * @param {object[]} mutations - 宣言の全部
 * @param {{ filesOf: (m: object) => string[], refusalFn?: (files: string[]) => string | null }} io
 * @returns {string | null}
 */
export function refuseHiddenChangesBeforeRun(selected, mutations, { filesOf, refusalFn = hiddenChangesRefusal }) {
  if (selected.length === 0) return null;
  return refusalFn([...new Set(mutations.flatMap((m) => filesOf(m)))]);
}

/**
 * files が HEAD と一致しているか。`git status --porcelain` の出力が空で、**かつ中身が index と一致する**（{@link contentMismatches} が空）ときだけ真。
 * status は index と HEAD の差（ステージした変更）と stat の違いを、中身の比較は stat が一致したまま中身が違うファイルを見る（#831）。
 *
 * **将来の注意（Minor・レビュー指摘）**: 変異パッチが**新規ファイルを追加する**形になると、
 * `git checkout --` では新規ファイルは消えず `git status --porcelain` が「?? 」行を
 * 返し続けるため、`isRestoredFn` が永久に false を返し `restoreWithRetry` が
 * 毎回致命的終了する（安全側の誤検知であり本番へは出ないが、そのままでは復旧不能）。
 * 現行の `MUTATIONS`（既存ファイルの変更のみ）には該当が無い。新規ファイルを追加する
 * 変異を足す場合は、`git clean` 等で未追跡ファイルも戻す手当てが別途必要になる。
 */
export function isRestoredToHead(files, cwd = REPO_ROOT) {
  const out = execFileSync("git", ["status", "--porcelain", "--", ...files], {
    cwd,
    encoding: "utf8",
  });
  return out.trim() === "" && contentMismatches(files, cwd).length === 0;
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
