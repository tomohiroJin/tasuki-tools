/**
 * 未コミットの変更を消しうる git の手前で人に聞く（実際に消すとき）・確かめられない形は deny で書き直させる判定（#578・docs/adr/0037）。
 *
 * ## 作り（許可リスト・fail closed）
 *
 * 禁止の形を数え上げる作りは、`cd`・`GIT_DIR`・`-c core.worktree`・入れ子の文字列・省略形ほか、すり抜けの形が尽きなかった
 * （3 回の敵対的レビューで穴が出た）ので、**確かめてよい単純な形だけを許可リストに書き、ほかは全部止めて書き直させる**作りにした。
 *
 * 1. **候補**: コマンドを字句に分けた語（包むコマンド・`bash -c`・`xargs`・`ssh` の中も読む。`agent-guard.mjs` の `findGitInvocations`）で、
 *    `git` の下位コマンドが `checkout`・`restore`・`stash`・`reset`・`clean`・`switch` ほか（`OPERATION_WORDS.gitDiscard`）の呼び出しだけ。
 *    名前が文字列に出るだけ（`grep 'git stash'`・`git commit -m "…reset…"`・`rm -rf x/.git`・`git status && pnpm clean`・`node -e "…push('reset')"`）は候補にしない
 *    （2026-12-20・#804 の PR #817 のレビュー。字を読めない `$'…'` があるときだけ、文字列に名前が出るかで見る）
 * 2. **確かめてよい単純な形**（1 つのコマンドだけ・先頭が `git`・全体の選択肢は `-C` 1 つまで）なら、`cwd` で未コミットの変更を見る。
 *    変更があれば聞き（ask）、無ければ通す。**確かめ自体が失敗したら聞く**。破棄の操作そのもの（`git clean -f`・`git stash drop`・`git checkout -f`・
 *    `git switch -f|-C`・`git reset --keep|--merge`・`git rm -f`・`git worktree remove --force` ほか）は、変更の有無を読み切れないので ask
 * 3. **単純でない形**（つないだ・展開した・`cd`・環境変数・`-c`・`bash -c`・`for` ほか）は、候補の呼び出しがすべて消さない形（読むだけ・枝の切り替えほか）なら通し、
 *    確かめが要る形・消す操作そのものが 1 つでもあれば、聞かずに deny にして書き直し方を返す（`REWRITE_GUIDE`）。誤って止めるのは許容し、誤って通すのをなくす。
 *    **deny は書き直せば読める形だけ**。破棄の操作そのものを単独の単純な形で書いたものを deny にすると、人が承認する道が消える（PR #817 のレビュー）
 *
 * ## 確かめてよい単純な形
 *
 * - `git checkout [<rev>] -- <path>…`・`git checkout <path>`（実在するパス 1 つ）: そのパスの**作業ツリーの未コミットの変更**（index との差）を見る。
 *   `git checkout -b|-B <名前> [<開始点>]`・`git checkout <枝>`（実在するパスでない 1 語）・`git checkout --detach [<rev>]` は枝の操作で、git 自身が上書きを拒むので通す
 * - `git restore [--worktree|-W] [--source <rev>] [--] <path>…`: 同じく作業ツリーの変更。`git restore --staged|-S [--] <path>…` は作業ツリーを消さないので通す。
 *   `--staged --worktree`（`-SW`・`-WS` も）は index も戻すので、ステージ済みの変更も見る（#836）
 * - `git stash [push|save] [-u|--include-untracked] [-m <文>]`: 追跡中の変更（index も含む。`-u` は追跡外も）を見る。
 *   `stash list|show`・`pop`・`apply`（引数なし）は通す。`drop`・`clear`・`branch` ほかは聞く（変更の有無を読み切れない）
 * - `git reset --hard [-q] [<rev>]`: 追跡中の変更を見る。`--soft`・`--mixed`・`-q` と rev・path だけの reset は通す。ほかの選択肢（`--merge`・`--keep`・省略形）は聞く
 *   （`<rev>` が HEAD 以外のときは、push していないコミットを落とすので、`agent-guard.mjs` の `HISTORY_COMMANDS` が別に聞く）
 * - `git clean`: `-n`・`--dry-run` があれば通す。ほかは聞く
 * - `git switch <枝>`・`git switch -c <名前> [<開始点>]`・`git switch --detach|-d [<rev>]`（どれも `-q` 可）は通す。ほかの選択肢（`-f`・`--discard-changes`・`-C`）は聞く
 * - 引数が `-h`・`--help` の 1 つだけの形（`git restore -h` ほか）は、使い方を出すだけなので通す（#836 のレビュー）
 * - 先頭の `git -C <リテラルのパス>` は 1 つだけ読み、そのパスを作業ツリーとして上の形を確かめる（#612。兄弟の作業ツリーでは
 *   Claude Code の `cd` が次の呼び出しに残らないため）。`-C` が 2 つ以上・ほかの全体の選択肢・`$`・先頭の `~`・波括弧のある形と、
 *   `-C` の先が実在するディレクトリでない形（グロブほか、シェルが展開する語）は聞く
 *
 * ## 手順書との関係
 *
 * #837 以降、手順書は往復しない（重ねたらコミットする）。作業ツリー側の差だけを見るこの決まりは、往復していた頃からのもので、今も正しい。
 * 往復（`git checkout origin/main -- <テスト>` → `git checkout HEAD -- <テスト>`）は、
 * 1 回目で index と作業ツリーを書き換える（HEAD との差は **ステージ済みの変更**になる）ので、2 回目を止めないよう、
 * `checkout`・`restore` では**作業ツリーの未コミットの変更（index との差）だけ**を見る。ステージ済みだけの変更を
 * `git checkout <rev> -- <path>` が上書きするときは聞かない（ADR-0037 の残余）。stash と reset --hard は index の変更も見る。
 *
 * 歯止めであって壁ではない: `rm`・エディタでの上書き・`git checkout -- .` 以外の別の言語からの呼び出しは対象外。
 */
import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { findGitInvocations, simpleGitCommand, mentionsDiscardOperation, hasUnreadableQuote, hasShellExpansion, viaXargs, stripHeredocBodies, OPERATION_WORDS, SHELL_TOOLS } from "./agent-guard.mjs";

/** 通す（確かめなくてよい）ときの結果。 */
const SAFE = Object.freeze({ verdict: "safe" });
/**
 * 形が読めず（シェルの展開・zsh だけの字・単純でない並び）、確かめられないときの結果。deny にして書き直させる。
 * 書き直せば読める形だけがここに来る（破棄の操作そのものは {@link ASK_DISCARD}）。
 */
const UNKNOWN_FORM = Object.freeze({ verdict: "unknown-form" });
/**
 * 形は読めるが、未コミットの変更の有無を確かめられない破棄の操作（`git clean -f`・`git stash drop`・`git checkout -f`・`git reset --keep` ほか）。
 * 書き直しても確かめられないので、deny でなく ask にする（2026-12-20・#804 の PR #817 のレビュー）。
 */
const ASK_DISCARD = Object.freeze({ verdict: "ask-discard" });

/** 候補にする下位コマンド（未コミットの変更を消しうる git の操作の名前。`agent-guard.mjs` の唯一の置き場から取る）。 */
const DISCARD_SUBS = new Set(OPERATION_WORDS.gitDiscard);

/**
 * git の組み込みの下位コマンドの名前（許可リスト。`git help -a` の Main Porcelain・Ancillary・Low-level ほか、`git --list-cmds=…` の全部。2.43 で数えた）。
 * これの外の名前は、利用者の設定の別名（`git co`・`git -c alias.zz='checkout -f' zz`）か外部の `git-<名前>` で、何を走らせるか読めないので、
 * 候補にして書き直させる（組み込みの名前を別名で覆うことはできない。2026-12-21・PR #817 の 3 回目のレビュー）。
 */
const GIT_BUILTIN_SUBS = new Set([
  "add", "am", "annotate", "apply", "archive", "bisect", "blame", "branch", "bugreport", "bundle", "cat-file", "check-attr", "check-ignore", "check-mailmap",
  "check-ref-format", "checkout", "checkout--worker", "checkout-index", "cherry", "cherry-pick", "citool", "clean", "clone", "column", "commit", "commit-graph",
  "commit-tree", "config", "count-objects", "credential", "credential-cache", "credential-cache--daemon", "credential-store", "daemon", "describe", "diagnose",
  "diff", "diff-files", "diff-index", "diff-tree", "difftool", "difftool--helper", "fast-export", "fast-import", "fetch", "fetch-pack", "filter-branch",
  "fmt-merge-msg", "for-each-ref", "for-each-repo", "format-patch", "fsck", "fsck-objects", "fsmonitor--daemon", "gc", "get-tar-commit-id", "grep", "gui",
  "hash-object", "help", "hook", "http-backend", "http-fetch", "http-push", "imap-send", "index-pack", "init", "init-db", "instaweb", "interpret-trailers",
  "log", "ls-files", "ls-remote", "ls-tree", "mailinfo", "mailsplit", "maintenance", "merge", "merge-base", "merge-file", "merge-index", "merge-octopus",
  "merge-one-file", "merge-ours", "merge-recursive", "merge-recursive-ours", "merge-recursive-theirs", "merge-resolve", "merge-subtree", "merge-tree",
  "mergetool", "mktag", "mktree", "multi-pack-index", "mv", "name-rev", "notes", "p4", "pack-objects", "pack-redundant", "pack-refs", "patch-id", "pickaxe",
  "prune", "prune-packed", "pull", "push", "quiltimport", "range-diff", "read-tree", "rebase", "receive-pack", "reflog", "remote", "remote-ext", "remote-fd",
  "remote-ftp", "remote-ftps", "remote-http", "remote-https", "repack", "replace", "request-pull", "rerere", "reset", "restore", "rev-list", "rev-parse",
  "revert", "rm", "send-email", "send-pack", "sh-i18n", "sh-i18n--envsubst", "sh-setup", "shell", "shortlog", "show", "show-branch", "show-index", "show-ref",
  "sparse-checkout", "stage", "stash", "status", "stripspace", "submodule", "submodule--helper", "svn", "switch", "symbolic-ref", "tag", "unpack-file",
  "unpack-objects", "update-index", "update-ref", "update-server-info", "upload-archive", "upload-archive--writer", "upload-pack", "var", "verify-commit",
  "verify-pack", "verify-tag", "version", "web--browse", "whatchanged", "worktree", "write-tree",
]);

/** `:` で始まる魔法の pathspec（`:/a.ts`・`:(icase)A.TS`）。枝の名前は `:` で始まれない（#612 の再レビュー）。 */
const isMagicPathspec = (w) => w.startsWith(":");

/**
 * 通してよい rev の接尾辞の形（ref に使える字だけの名前の後ろに `~<数>` が 1 つ以上）。`HEAD~1`・`origin/main~3`。
 * `^` は extendedglob では途中でも否定になる（`a.t^x` は a.ts に当たる）ので、SINGLE_WORD に含めない（`main^` も聞く側に倒す）。
 * 前の部分にグロブの字（`*.ts~1`）があれば当たらない。前の部分が実在するパス（`a.ts~1`）のときは、呼び出し元が別に聞く（#612 の自動のセキュリティレビュー 3 回）。
 */
const REV_SUFFIX = /^[A-Za-z0-9._/@-]+(?:~\d*)+$/;

/**
 * 1 語の `git checkout <語>` に使ってよい字（許可リスト）。ref とパスの字・`@{-1}` の波括弧・`~`（上の REV_SUFFIX で絞る）と、
 * git の pathspec もグロブとして読む `*`・`?`・`[`・`]`。先頭の `=`（zsh の =cmd）と、どこにあっても `^`・`#`・`(`・`|`・`<` ほかは含めない（#612 の 4・5 回目のレビュー）。
 */
const SINGLE_WORD = /^(?!=)[A-Za-z0-9._/@{}+,%=~*?[\]-]+$/;

/**
 * pathspec の語（`checkout -- <path>`・`restore <path>`）に、zsh だけが展開する字（`#`・`^`・`|`・`(`・`~`、先頭の `=`）があるか。
 * git の pathspec の字ではないので、`git status` で確かめても当たらない（#612 の 5 回目のレビュー。main からの穴）。rev（`HEAD~1`）は pathspec の語ではないので見ない。
 */
const hasZshOnlyPattern = (w) => /[#^|(~]/.test(w) || w.startsWith("=");

const hasShort = (w, c) => /^-[A-Za-z]+$/.test(w) && w.includes(c);

/**
 * git の呼び出し（{ sub, rest }）を、許可リストで分類する（下位コマンドは {@link DISCARD_SUBS} のどれか）。
 * - `safe`: 消さない・git 自身が上書きを拒む
 * - `check`: 対象に未コミットの変更があるかを見る
 * - `ask-discard`: 破棄の操作そのもので、変更の有無を読み切れない（変更が無くても聞く）
 * - `unknown-form`: シェルの展開・zsh だけの字があり、書き直せば読める形（deny）
 * @returns {{ verdict: "safe" } | { verdict: "unknown-form" } | { verdict: "ask-discard" } | { verdict: "check", target: object }}
 */
function classify({ sub, rest }, exists) {
  // シェルが展開する語（`{a,b}`・`{a..c}`・先頭の `~`）は、展開前の文字のままでは git status に渡せない（コードレビュー 1）
  if (rest.some(hasShellExpansion)) return UNKNOWN_FORM;
  // 組み込みの外の名前（別名・外部コマンド）は、何を走らせるか読めない（候補の側と同じ許可リスト）
  if (!GIT_BUILTIN_SUBS.has(sub)) return UNKNOWN_FORM;
  // 選択肢が -h・--help の 1 つだけなら、使い方（`git help <sub>`）を出すだけで何も消さない（#836 のレビュー）。
  // ほかの語と並ぶ形（`git restore -h a.ts`）は、使い方を出すだけとは限らないので下の判定に任せる
  if (rest.length === 1 && (rest[0] === "-h" || rest[0] === "--help")) return SAFE;
  const quiet = (w) => w === "-q" || w === "--quiet";
  if (sub === "checkout") {
    const words = rest.filter((w) => !quiet(w));
    const dd = words.indexOf("--");
    if (dd !== -1) {
      const before = words.slice(0, dd);
      const paths = words.slice(dd + 1);
      if (paths.some(hasZshOnlyPattern)) return UNKNOWN_FORM;
      if (before.length > 1 || before.some((w) => w.startsWith("-")) || paths.length === 0) return ASK_DISCARD;
      return { verdict: "check", target: { kind: "paths", paths, scope: "worktree", ...(before.length === 1 ? { withRev: true } : {}) } };
    }
    // 引数の無い `git checkout` は今の状態を出すだけ（2026-12-16 の追記）
    if (words.length === 0) return SAFE;
    if ((words[0] === "-b" || words[0] === "-B") && words.length >= 2 && words.length <= 3 && words.slice(1).every((w) => !w.startsWith("-"))) return SAFE;
    // `git checkout --detach [<rev>]`: HEAD を切り離すだけ。枝の切り替えと同じく、git 自身が上書きを拒む（#612）
    if (words[0] === "--detach" && words.length <= 2 && words.slice(1).every((w) => !w.startsWith("-"))) return SAFE;
    if (words.length === 1 && (words[0] === "-" || !words[0].startsWith("-"))) {
      // 1 語の字は許可リストに倒す（#612 の 3・4 回目のレビュー・自動のセキュリティレビュー）。シェルの展開（zsh の `^`・`#`・`(a|b)`・先頭の `=` ほか）は
      // git の pathspec の字ではないので、git status で確かめても当たらない。許可リストの外の字を含む語は、書き直させる（deny）
      if (words[0] !== "-" && !SINGLE_WORD.test(words[0]) && !isMagicPathspec(words[0])) return UNKNOWN_FORM;
      // `~` は zsh の extendedglob では除外（`*.ts~b.ts`）。通すのは `~<数>` の接尾辞の形（`HEAD~1`・`origin/main~3`）だけで、前の部分が実在するパスでないもの
      if (words[0].includes("~") && (!REV_SUFFIX.test(words[0]) || exists(words[0].replace(/~.*$/, "")))) return UNKNOWN_FORM;
      // グロブ（`*`・`?`・`[`）を含む語は、文字どおりには実在しなくてもシェルや git が実在するパスへ展開しうるので、
      // 枝とみなさずパスとして確かめる（#612 の敵対的レビュー）。git の pathspec も同じ字をグロブとして読むので、git status が当たる
      return words[0] !== "-" && (/[*?[]/.test(words[0]) || isMagicPathspec(words[0]) || exists(words[0])) ? { verdict: "check", target: { kind: "paths", paths: words, scope: "worktree" } } : SAFE;
    }
    // 選択肢つき・語が 2 つ以上の形（`-f`・`--force`・`-m`・`-p`・`git checkout a b`）。消すかどうかを読み切れない
    return ASK_DISCARD;
  }
  if (sub === "restore") {
    // 許可リスト: --staged/-S・--worktree/-W（束ねた -SW・-WS も）・--source <rev>/-s <rev>（`=`・つなげた形も）・`--`・path だけ。
    // ほかの選択肢（-p・省略形の --work・-s を束ねた -Ws ほか）は読み切れない
    let staged = false;
    let worktree = false;
    let withRev = false;
    const paths = [];
    let ended = false;
    for (let i = 0; i < rest.length; i += 1) {
      const w = rest[i];
      if (ended || !w.startsWith("-")) paths.push(w);
      else if (w === "--") ended = true;
      else if (w === "--staged" || w === "-S") staged = true;
      // --worktree/-W は既定の動き（作業ツリーを戻す）を明示するだけ（#836）
      else if (w === "--worktree" || w === "-W") worktree = true;
      else if (w === "-SW" || w === "-WS") {
        staged = true;
        worktree = true;
      } else if (w === "-s" || w === "--source") {
        withRev = true;
        i += 1; // 値は次の語
      } else if (/^--source=./.test(w) || /^-s[^-\s]/.test(w)) withRev = true;
      else return ASK_DISCARD;
    }
    if (paths.some(hasZshOnlyPattern)) return UNKNOWN_FORM;
    if (paths.length === 0) return ASK_DISCARD;
    // --staged だけは index だけを戻し、作業ツリーを消さない
    if (staged && !worktree) return SAFE;
    // --staged --worktree は index と作業ツリーの両方を戻すので、ステージ済みの変更も見る（#836）
    return { verdict: "check", target: { kind: "paths", paths, scope: staged ? "any" : "worktree", ...(withRev ? { withRev: true } : {}) } };
  }
  if (sub === "stash") {
    const [first, ...tail] = rest;
    if (first === "list" || first === "show") return SAFE;
    // pop・apply は、変更と食い違えば git 自身が拒む（`-q` は出力を減らすだけ。2026-12-16 の追記）
    if (first === "pop" || first === "apply") return tail.every(quiet) ? SAFE : ASK_DISCARD;
    const body = first === "push" || first === "save" ? tail : rest;
    let untracked = false;
    for (let i = 0; i < body.length; i += 1) {
      const w = body[i];
      // `git stash push [-q] [-m <文>] -- <path>…`: そのパスの変更（index も）を見る（2026-12-16 の追記）
      if (w === "--" && first === "push") {
        const paths = body.slice(i + 1);
        if (paths.some(hasZshOnlyPattern)) return UNKNOWN_FORM;
        if (paths.length === 0) return ASK_DISCARD;
        return { verdict: "check", target: { kind: "paths", paths, scope: "any", ...(untracked ? { untracked: true } : {}) } };
      }
      if (w === "-u" || w === "--include-untracked") untracked = true;
      else if (quiet(w)) continue; // 出力を減らすだけ（2026-12-16 の追記）
      else if (w === "-m" || w === "--message") i += 1;
      else if (first === "save" && !w.startsWith("-")) continue; // save <文>
      else return ASK_DISCARD; // drop・clear・branch・未知の選択肢（-k ほか）
    }
    return { verdict: "check", target: { kind: "all", scope: "any", ...(untracked ? { untracked: true } : {}) } };
  }
  if (sub === "reset") {
    if (rest.includes("--hard")) {
      // `-q` は出力を減らすだけ。並び（`--hard -q HEAD`・`-q --hard HEAD`）は問わない
      const others = rest.filter((w) => w !== "--hard" && !quiet(w));
      return others.length <= 1 && others.every((w) => !w.startsWith("-")) ? { verdict: "check", target: { kind: "all", scope: "any" } } : ASK_DISCARD;
    }
    // ほかの選択肢（`--merge`・`--keep`・省略形 `--har`）は読み切れない
    return rest.every((w) => !w.startsWith("-") || ["--soft", "--mixed", "-q", "--quiet", "--"].includes(w)) ? SAFE : ASK_DISCARD;
  }
  if (sub === "clean") {
    return rest.some((w) => w === "-n" || w === "--dry-run" || hasShort(w, "n")) && !rest.some((w) => w === "-f" || w === "--force") ? SAFE : ASK_DISCARD;
  }
  if (sub === "switch") {
    const words = rest.filter((w) => !quiet(w));
    if (words.length === 1 && !words[0].startsWith("-")) return SAFE;
    if (words[0] === "-c" && words.length >= 2 && words.length <= 3 && words.slice(1).every((w) => !w.startsWith("-"))) return SAFE;
    // `git switch --detach|-d [<rev>]`（#612）
    if ((words[0] === "--detach" || words[0] === "-d") && words.length <= 2 && words.slice(1).every((w) => !w.startsWith("-"))) return SAFE;
    return ASK_DISCARD; // -f・--discard-changes・-C ほか
  }
  // 下の 5 つは -f/--force（や --reset）が無ければ変更があると git 自身が拒む。ある形は対象を絞れないので聞く（コードレビュー 5）
  if (sub === "rm" || sub === "mv" || sub === "checkout-index" || sub === "submodule" || sub === "worktree") {
    return rest.some((w) => w === "--force" || hasShort(w, "f")) ? ASK_DISCARD : SAFE;
  }
  if (sub === "read-tree") return rest.some((w) => w === "--reset" || hasShort(w, "u")) ? ASK_DISCARD : SAFE;
  // 候補（{@link DISCARD_SUBS}）の外は、作業ツリーの変更を上書きしない（別名は組み込みの名前を覆えない）
  return SAFE;
}

/** 実在するディレクトリか（`git -C` の先の確かめ。本番の `dirExists`）。 */
function isDirectory(p) {
  try {
    return fs.statSync(p).isDirectory();
  } catch {
    return false;
  }
}

function ask(reason) {
  return { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "ask", permissionDecisionReason: reason } };
}

/** 確かめられない形は聞かずに止め、書き直し方を返す（2026-12-20・#804。deny は人が承認する道が無いので、直し方を必ず添える）。 */
function deny(reason) {
  return { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: reason } };
}

/** 確かめられる単純な形の書き方（deny の理由に添える）。 */
const REWRITE_GUIDE =
  "次のように書き直してください: 未コミットの変更を消しうる git は 1 呼び出しに 1 つだけ（&&・;・|・for・bash -c・eval でつながない。確認と操作も別の呼び出しにする）、" +
  "先頭を git にする（環境変数・cd・sudo を前に付けない）、別の作業ツリーは `git -C <パスそのまま> …`（-C は 1 つ・-c や --git-dir は付けない）、" +
  "変数・~・グロブ・波括弧・$(…)・$'…' と、zsh だけが展開する字（^・#・|・括弧）を使わない、" +
  "別名を使わず組み込みの名前で書く（git co でなく git checkout。外部の git-<名前> も同じ）、" +
  "xargs・parallel を経た git は下位コマンドにかかわらず止まる（対象を並べて 1 回の git に書く）。読むだけの git status・git log などや、消さない git・git 以外のコマンドは、何とつないでもかまいません";

const describeTarget = (t) => (t.kind === "paths" ? t.paths.join("・") : "作業ツリー全体");

/** 形が単純でない（つないだ・展開した・`cd` や環境変数を前に付けた）ときの deny。 */
const denyUnknownForm = () =>
  deny(`未コミットの変更を消しうる git（checkout・restore・stash・reset・clean・switch ほか）かもしれませんが、形が単純でないので（複数のコマンド・入れ子・環境変数や -C/-c・展開・未知の選択肢ほか）確かめられません。${REWRITE_GUIDE}（docs/adr/0037）。`);

/**
 * Claude Code の PreToolUse フックの入力から、未コミットの変更を消しうる git なら `ask`（実際に消すとき・消す操作そのものを読み切れないとき）か
 * `deny`（書き直せば読める形）を返す。当たらなければ null。
 * @param {string} raw
 * @param {{ exists?: (p: string, cwd: string) => boolean, dirExists?: (dir: string) => boolean, isDirty: (cwd: string, target: object) => Promise<"yes" | "no" | "unknown"> | "yes" | "no" | "unknown", cwd?: string }} deps
 */
export async function decideDiscardOutput(raw, { exists, isDirty, cwd: defaultCwd = process.cwd(), dirExists = isDirectory }) {
  let input;
  try {
    input = JSON.parse(raw);
  } catch {
    return null; // 読めない入力は本番デプロイの判定が ask に倒している
  }
  if (input === null || typeof input !== "object" || !SHELL_TOOLS.includes(input.tool_name)) return null;
  const command = input.tool_input?.command;
  if (typeof command !== "string") return null;
  // 1. 候補: コマンドの語（字句に分けたもの）で、未コミットの変更を消しうる git の下位コマンドを実際に流すものだけ。
  //    `grep 'git stash'`・`rm -rf x/.git`・`git status && pnpm clean`・ヒアドキュメントの本文の文章は候補にしない（2026-12-20・#804 の PR #817 のレビュー）
  if (hasUnreadableQuote(command)) {
    // 字句に分けた語を信じられない（`$'…'`）。文字列に名前が出るときだけ、確かめられないとして書き直させる
    return mentionsDiscardOperation(command) ? denyUnknownForm() : null;
  }
  const invocations = findGitInvocations(command);
  const candidates = invocations.filter((h) => {
    if (h.id === "unreadable") return true; // 入れ子が深すぎて読み切れない
    const sub = h.words[h.start];
    // `xargs git …` は、下位コマンドの語にかかわらず常に候補にする（例外なし）。標準入力から後ろの引数が足され（`echo stash | xargs git`）、
    // 置き換えの印（`-I{}`）があれば下位コマンドそのものも入る（`echo checkout | xargs -I{} git {} -- a.ts`）。読むだけの語（diff・log・fetch ほか）も、
    // 足された引数（`--output`・`--upload-pack`）でファイルを書く・別のコマンドを走らせうる。まとめ役が日常で流す形は xargs を経ない
    if (viaXargs(h.words, h.start)) return true;
    // `git $S` の変数は何の下位コマンドか分からない。組み込みの外の名前（別名・外部コマンド）も同じ
    return sub !== undefined && (DISCARD_SUBS.has(sub) || sub.startsWith("$") || !GIT_BUILTIN_SUBS.has(sub));
  });
  if (candidates.length === 0) return null;
  const baseCwd = typeof input.cwd === "string" && input.cwd !== "" ? input.cwd : defaultCwd;
  // 2. 確かめてよい単純な形（1 つのコマンドだけ・先頭が git・全体の選択肢は `-C` 1 つまで）
  const simple = simpleGitCommand(command, { allowDir: true });
  if (simple === null) {
    // 単純でない形（つないだ・展開した・`cd`・環境変数・`-c` など）は、cwd で変更を確かめられない。消さない形（読むだけ・枝の切り替えほか）の
    // 呼び出しだけなら通し、確かめが要る形・消す操作そのものが 1 つでもあれば、書き直させる（deny）
    // `git checkout <1 語>` の 1 語が枝かパスかは、実際の作業場所（`cd` の先）で決まるので、つないだ形ではパスかもしれない側に倒す（`exists` は常に真）。
    // 入力のリダイレクト・zsh の数の範囲（`<1-9>.ts`・`<->`）は、字句の段で語が欠けて見え（`git checkout <1-9>.ts` が `git checkout` だけに見える）、
    // 引数なしの `git checkout` は通す形なので、パスを取る形が素通りする。zsh が `1.ts 2.ts` に展開する形は、確かめられない形として止める
    // （2026-12-21・PR #817 の 2 回目のレビュー。daab60ea3 の「確かめは冗長」は誤りだった）
    // `xargs git …` は標準入力から引数が足される（`git diff --name-only | xargs git checkout`）ので、何が渡るか読めない形として通さない
    const allSafe =
      !/<\d*-\d*>/.test(stripHeredocBodies(command) ?? command) &&
      candidates.every(
        (h) =>
          h.id !== "unreadable" && !viaXargs(h.words, h.start) && h.words[h.start] !== undefined && !h.words[h.start].startsWith("$") &&
          classify({ sub: h.words[h.start], rest: h.words.slice(h.start + 1) }, () => true).verdict === "safe",
      );
    return allSafe ? null : denyUnknownForm();
  }
  // `git -C <パス>` は、そのパスを作業ツリーとして確かめる（#612。パスの存在も変更もそこで見る）
  const cwd = simple.dir === undefined ? baseCwd : path.resolve(baseCwd, simple.dir);
  const existsIn = exists ? (p) => exists(p, cwd) : (p) => fs.existsSync(path.resolve(cwd, p));
  // -C の先が実在するディレクトリでなければ（グロブ・zsh の =cmd ほかシェルが展開する語・誤った場所）、git が実際に動く場所が分からない（#612 の敵対的レビュー 1）
  if (simple.dir !== undefined && !dirExists(cwd)) {
    return deny(`git -C の先（${simple.dir}）が実在するディレクトリでないので、どの作業ツリーの変更が消えるか確かめられません（グロブ・誤った場所ほか）。実在する作業ツリーのパスをそのまま書き直してください（docs/adr/0037）。`);
  }
  // 残余: -C のとき、後ろの引数のグロブはシェルが呼び出しの cwd（baseCwd）で展開するが、ここは -C の先でパスを見る。
  // 今はグロブの語を確かめる側（聞く側）に倒しているので誤って通さない。グロブを存在だけで判定する形に縮めるときは、この食い違いを先に塞ぐ
  const result = classify(simple, existsIn);
  if (result.verdict === "safe") return null;
  if (result.verdict === "unknown-form") return denyUnknownForm();
  if (result.verdict === "ask-discard") {
    return ask(`未コミットの変更を消す操作です（git ${simple.sub} ${simple.rest.join(" ")}）。変更の有無を確かめられない形（-f・--keep・drop ほか）なので、消してよいと人が決めたときだけ承認してください（docs/adr/0037）。`);
  }
  // 3. 変更を見る。確かめ自体が失敗したら聞く
  const state = await isDirty(cwd, result.target);
  if (state === "no") return null;
  const why =
    state === "untracked"
      ? `${describeTarget(result.target)} と同じ名前の追跡外のファイルを上書きします。必要ならコミットか退避してください。`
      : state === "yes"
      ? `${describeTarget(result.target)} に未コミットの変更があります。消える前にコミットするか、退避してください。`
      : `${describeTarget(result.target)} に未コミットの変更があるか確かめられませんでした（git が答えなかった）。`;
  return ask(`未コミットの変更を消しうる操作です: ${why}消してよいと人が決めたときだけ承認してください（docs/adr/0037）。`);
}

/** git の問い合わせの上限（ミリ秒）。 */
const GIT_TIMEOUT_MS = 5000;

/**
 * 対象に未コミットの変更があるか。本番の `isDirty`。`scope: "worktree"` は作業ツリーの変更（index との差）だけ、`"any"` はステージ済みも。
 * @returns {Promise<"yes" | "untracked" | "no" | "unknown">}
 */
export function defaultIsDirty(cwd, target, env = {}) {
  // rev つきの checkout/restore（`git checkout <rev> -- <path>`・`git restore --source <rev>`）は、同じ名前の追跡外のファイル（ignore されないもの）も
  // 上書きしうるので、追跡外も見る。rev の無い形は index から戻すので追跡外に触れない（PR コメント 1）。ignore されたファイルを上書きする形は見ない（残余。ADR-0037）
  const untrackedMode = target.untracked || target.withRev ? "normal" : "no";
  const args = ["status", "--porcelain", `--untracked-files=${untrackedMode}`];
  if (target.kind === "paths") args.push("--", ...target.paths);
  return new Promise((resolve) => {
    const child = execFile("git", args, { cwd, timeout: GIT_TIMEOUT_MS, encoding: "utf8", windowsHide: true, env: { ...process.env, ...env } }, (error, stdout, stderr) => {
      if (!error) {
        const lines = stdout.split("\n").filter((l) => l !== "");
        // worktree 範囲: 作業ツリー側の変更（` M`・`??` ほか）。index だけの変更（`M `）は数えない
        const relevant = target.scope === "worktree" ? lines.filter((l) => l[1] !== " " || l.startsWith("??")) : lines;
        if (relevant.length === 0) return resolve("no");
        // 追跡下の変更があれば "yes"、追跡外のファイルだけなら "untracked"（上書きされるのは追跡外のファイル。理由の文を分ける）
        return resolve(relevant.every((l) => l.startsWith("??")) && !target.untracked ? "untracked" : "yes");
      }
      // 作業ツリーでない場所だけが、消すものが無い。ほかの 128（所有者の不一致・壊れた設定）・git が無い・場所が無い・時間切れは、確かめられなかった
      if (!error.killed && error.code === 128 && /not a git repository/i.test(String(stderr))) return resolve("no");
      return resolve("unknown");
    });
    child.stdin?.end();
  });
}
