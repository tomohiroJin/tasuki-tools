/**
 * AI のエージェントに人の承認なしで走らせないコマンドの宣言と、その判定（#490・docs/adr/0032）。
 *
 * **止めるコマンドの一覧の正本はここ（{@link GUARDED_COMMANDS}）。** ツールごとの設定は一覧を写さず、
 * ここを読む入口（Claude Code なら `.claude/settings.json` の PreToolUse フック →
 * `scripts/agent-guard-hook.mjs`）だけを持つ。配線のずれは `scripts/audit-agent-guard.mjs` が見る。
 *
 * ## 何を止めるか
 *
 * `AGENTS.md`「AI 運用規則」の「人の明示の指示か承認を待つ操作」のうち、**人に聞く固定の一覧**（2026-12-20・#804。docs/adr/0037）:
 * ① 本番デプロイ（{@link GUARDED_COMMANDS}）・② OS を落とす操作（{@link OS_DOWN_COMMANDS}）・③ main へのマージ（{@link MERGE_COMMANDS}）・
 * ④ push していないコミットを落とす・他人の枝の履歴を書き換える操作（{@link HISTORY_COMMANDS}）。
 * 未コミットの変更を実際に消す操作は `scripts/lib/discard-guard.mjs` が聞く。一覧に無いものは、字面や形が読めないことを理由に聞かない。
 * 止め方は「拒む」ではなく「人に聞く」（Claude Code の `permissionDecision: "ask"`）。人が明示に指示したときは、
 * その場で承認すれば設定を書き換えずに進められる（#490 の EARS 2）。
 *
 * ## 何を止めないか — **「足りる」とは言わない**
 *
 * 判定は事故（うっかり本番へ流す）を止める歯止めであって、迂回を止める壁ではない。次は素通りする。
 *
 * - 変数・別名・関数を経た呼び出し（`$CMD restart`・`alias s=systemctl`）。値はシェルを走らせないと分からない
 * - 別の言語からの呼び出し（`python -c "os.system('systemctl …')"`・`node -e …`）
 * - エージェントが書いたスクリプトの中の呼び出し（スクリプトを走らせる行には名前が出ない）
 * - 標準入力やヒアストリングでシェルへ渡す形（`echo 'systemctl …' | bash`・`bash <<<'…'`）
 * - 読んでいない包むコマンド（`flock`・`strace`・`script -c`・`nsenter`・`unbuffer` ほか。PR #498 のレビュー 3 で記録のみとした）
 * - 宣言に無いコマンド（`kill`・`rsync` で本番へ直接送るなど）。足すときはここに足す
 *
 * 読み方はシェルの部分集合である（引用符・バックスラッシュ・区切り・コマンド置換・リダイレクト・
 * 包むコマンド）。**読み切れないときは当てる側に倒す**（入れ子が深すぎる・入力が読めない）。
 *
 * 設計方針: 純粋関数だけを置く（I/O は `scripts/agent-guard-hook.mjs`）。追加依存は禁止。
 */
import path from "node:path";

/**
 * 止めるコマンドの宣言。
 *
 * - `script`: リポジトリの中のスクリプト（リポジトリ相対）。**起動の位置に出た語のファイル名**で当てる
 *   （`cd deploy && ./deploy.sh` も当てるため。同じ名前の別のスクリプトも当たるが、聞く側に倒す）
 * - `program`: PATH から呼ぶプログラムの名前。`subcommands` があれば、最初の引数がそのどれかのときだけ当てる
 *
 * `deploy/` の下の実行するスクリプトは、宣言から漏れていないかを `scripts/audit-agent-guard.mjs` が見る。
 */
export const GUARDED_COMMANDS = [
  { id: "deploy-script", script: "deploy/deploy.sh", why: "本番へのデプロイ（ビルドを転送し、サービスを再起動する）" },
  { id: "setup-script", script: "deploy/setup.sh", why: "本番の初回セットアップ（systemd のユニット・sudoers を書く）" },
  { id: "firewall-script", script: "deploy/firewall/connlimit.sh", why: "本番の firewall の規則を書き換える" },
  { id: "systemctl", program: "systemctl", why: "systemd のサービスの起動・停止・再起動" },
  { id: "service", program: "service", why: "サービスの起動・停止・再起動（systemctl の古い入口）" },
  { id: "caddy-reload", program: "caddy", subcommands: ["reload", "stop"], why: "Caddy の設定の入れ替え・停止" },
];

/**
 * OS を落としうるコマンド（docs/adr/0037。利用者の言葉「尋ねるのは OS が落ちる危険を伴うもの」）。
 * 本番デプロイ（{@link GUARDED_COMMANDS}）と同じ読み方で、**コマンドの位置に出た語**だけを見て、呼び出し元（まとめ役・サブエージェント）を問わず聞く
 * （2026-12-20・#804: 字が文字列のどこかにあるだけでは当てない。`WSL`・`skills`・`kill -0` の誤検知をやめた。聞く形は固定の一覧だけ）。
 * `ci` の宣言は、Windows 側の名前なので大文字・小文字を区別しない。
 */
export const OS_DOWN_COMMANDS = [
  { id: "reboot", program: "reboot", why: "OS を再起動する" },
  { id: "shutdown", program: "shutdown", why: "OS を止める・再起動する" },
  { id: "poweroff", program: "poweroff", why: "OS の電源を切る" },
  { id: "halt", program: "halt", why: "OS を止める" },
  // init・telinit は語として現れたら、引数の形を問わず聞く（`-t <秒>` の後ろの runlevel・`init 1`・`init S` も。runlevel を読み分けない。敵対的レビュー）
  { id: "init", program: "init", why: "init は runlevel を切り替え、OS を止める・再起動する・単一ユーザーへ落としうる" },
  { id: "telinit", program: "telinit", why: "telinit は runlevel を切り替え、OS を止める・再起動する・単一ユーザーへ落としうる" },
  // PR #790 の /code-review で足した、ほかに OS・セッションを落としうるコマンド（語が現れたら引数の形を問わず聞く）
  { id: "loginctl", program: "loginctl", why: "loginctl は OS・セッションを止める・切り替えうる（loginctl reboot ほか）" },
  { id: "kexec", program: "kexec", why: "kexec は OS のカーネルを入れ替える（kexec -e）" },
  { id: "wslconfig", program: "wslconfig", ci: true, why: "wslconfig は WSL の配布を止める・消す（wslconfig /terminate ほか）" },
  { id: "wslconfig-exe", program: "wslconfig.exe", ci: true, why: "wslconfig は WSL の配布を止める・消す（wslconfig /terminate ほか）" },
  // WSL から呼べる Windows 側の停止コマンド
  { id: "wsl", program: "wsl", ci: true, why: "wsl は WSL から Windows 側を止める・再起動する（wsl --shutdown ほか）" },
  { id: "wsl-exe", program: "wsl.exe", ci: true, why: "wsl.exe は WSL から Windows 側を止める・再起動する（wsl --shutdown ほか）" },
  { id: "shutdown-exe", program: "shutdown.exe", ci: true, why: "shutdown.exe は Windows 側を止める・再起動する" },
  { id: "powershell-exe", program: "powershell.exe", ci: true, why: "powershell.exe は Windows 側を止める・再起動する（Stop-Computer ほか）" },
  { id: "pwsh-exe", program: "pwsh.exe", ci: true, why: "pwsh.exe は Windows 側を止める・再起動する（Restart-Computer ほか）" },
  { id: "cmd-exe", program: "cmd.exe", ci: true, why: "cmd.exe は Windows 側を止める・再起動する（shutdown /r ほか）" },
  {
    // 全プロセス（`kill -9 -1`）・自分のプロセスグループ（`kill 0`）・負の数（プロセスグループ。`kill -- -1234`）・init（`kill 1`・`kill 01`）を狙う形だけ。
    // ほかの kill（`kill -0`・PID を指す形）は固定の一覧に入らない。`xargs`・`parallel` を経た kill は、後から足される対象を読めないので引数を読まずに全部聞く
    id: "kill-all", program: "kill", args: [], when: (words, start) => viaXargs(words, start) || killTargetsEveryone(words),
    why: "kill の対象に 0（プロセスグループ）・負の数（グループ・-1 は全プロセス）・PID 1（init）があるか、xargs・parallel で対象を足しており、OS・セッションごと落としうる",
  },
  { id: "killall5", program: "killall5", why: "killall5 は init とセッション以外の全プロセスに信号を送る（OS・セッションごと落としうる）" },
  // pkill・killall は引数を読まずに全部聞く（-u・-U・-v・--inverse・束ねた旗・パターンの読み分けは、穴が 3 回以上出たので許可リスト側へ倒した。
  // このリポジトリではプロセスを止めない決まりなので、日常で使わず、全部聞いても止まる回数は増えない。素の `kill` は上の `kill-all` の形だけ）
  { id: "pkill", program: "pkill", why: "pkill は名前に当たるプロセスを止める（-u・-v・パターンしだいでセッションごと落としうる）" },
  { id: "killall", program: "killall", why: "killall は名前に当たるプロセスを止める（-u・-r しだいでセッションごと落としうる）" },
  // procps の旧い `skill`（`skill -KILL -u <user>`）。pkill と同じ作りで、引数を読まずに全部聞く
  { id: "skill", program: "skill", why: "skill は名前・端末・利用者に当たるプロセスへ信号を送る（-u・-t しだいでセッションごと落としうる）" },
];

/**
 * `kill` の引数に、広く効く対象があるか: `0`（自分のプロセスグループ）・先頭の 0 を除くと 1 になる値（`1`・`01`・`001`。init）・
 * `-` で始まる負の数（プロセスグループ。`-1` は全プロセス。`kill -9 -1234`・`kill -- -1234` も）。
 * `-s <名前>`・`-n <番号>` の値は数えない（`kill -s 1 123` は SIGHUP の指定）。先頭の `-<数>` はシグナル（`kill -1 123`・`kill -0 123`）、
 * 2 つ目以降（と `--` の後ろ）の `-<数>` は対象。
 * @param {string[]} words コマンドの語（`sudo kill …` のように前に包むコマンドがあってもよい）
 */
function killTargetsEveryone(words) {
  const at = words.findIndex((w) => path.posix.basename(w) === "kill");
  const args = words.slice(at + 1);
  for (let i = 0; i < args.length; i += 1) {
    const w = args[i];
    if (w === "-s" || w === "-n") {
      i += 1; // 値（シグナル）は対象でない
      continue;
    }
    if (w === "--") continue;
    if (i === 0 && w.startsWith("-")) continue; // 先頭の旗はシグナル（`-9`・`-TERM`・`-0`）
    if (/^0*[01]$/.test(w) || /^-\d+$/.test(w)) return true;
  }
  return false;
}

/**
 * `git` の、値を次の語に取る全体の選択肢（`git -C dir push`）。`git --help` の一覧と `man git` で洗った
 * （`--exec-path`・`--list-cmds` は `=` でしか値を取らない。全体の選択肢は省略形を受け付けない。2.43 で確認）。
 */
export const GIT_ARG_OPTS = ["-C", "-c", "--git-dir", "--work-tree", "--namespace", "--config-env", "--attr-source", "--super-prefix"];
const GH_ARG_OPTS = ["-R", "--repo"];

/**
 * 語が長いオプション `full` の（省略形を含む）綴りか。git の parse-options は、一意に決まる前方一致の省略形を受け付ける
 * （`git reset --h` は `--hard`）。`--opt=値` の `=` より前を見る。曖昧な短い形（`--s`）は git が拒むので、3 文字以上を前方一致で拾う。
 */
export function isLongOption(word, full) {
  if (!word.startsWith("--")) return false;
  const name = word.split("=")[0];
  return name.length >= 3 && full.startsWith(name);
}

/** 語の並びのうち `--` より前（選択肢の部分）。 */
export function beforeDashDash(words) {
  const k = words.indexOf("--");
  return k === -1 ? words : words.slice(0, k);
}

/**
 * main へのマージ（docs/adr/0037 の 2026-12-20 の追記・#804。`AGENTS.md` の (a)「人の明示の指示か承認を待つ操作」）。
 * 利用者が確かめるのは main へのマージだけなので、まとめ役でもサブエージェントでも、呼び出し元を問わず聞く。
 * 宛先は引かない（無状態。`gh pr merge` の PR の宛先が main でなくても聞く）。`git push` は宛先が main と分かる形
 * （`HEAD:main`・`+main`・`refs/heads/main`・全部の枝を送る `--all`・`--branches`・`--mirror`〈省略形も〉・`:`・`refs/heads/*`）だけ聞く
 * （宛先を書かない `git push` は、今の枝の上流を見ないと分からないので聞かない。限界）。
 * `gh api` でマージする形（`…/pulls/<番号>/merge`・graphql の `mergePullRequest`）も聞く。
 */
export const MERGE_COMMANDS = [
  { id: "gh-pr-merge", program: "gh", args: ["pr", "merge"], argOpts: GH_ARG_OPTS, why: "PR のマージ（--auto・--squash・--merge・--rebase のどれも）" },
  {
    id: "gh-api-merge", program: "gh", args: ["api"], argOpts: GH_ARG_OPTS, when: (words, start) => ghApiMerges(words.slice(start + 1)),
    why: "gh api での main へのマージ（pulls/<番号>/merge・repos/<o>/<r>/merges・mergePullRequest・enablePullRequestAutoMerge・mergeBranch・createCommitOnBranch）",
  },
  {
    id: "git-push-main", program: "git", args: ["push"], argOpts: GIT_ARG_OPTS, when: (words, start) => viaXargs(words, start) || pushesToMain(words.slice(start + 1)),
    why: "main への直接の push（main へのマージと同じ）",
  },
];

/**
 * `gh api` の引数が、main へのマージ（REST の `pulls/<番号>/merge`・枝のマージ `repos/<o>/<r>/merges`・graphql の `mergePullRequest`・
 * `enablePullRequestAutoMerge`・`mergeBranch`・`createCommitOnBranch`）か。メソッドは読まず、語の一致で見る（URL エンコードは戻してから）。
 */
function ghApiMerges(args) {
  return args.some((w) => {
    const d = decodeUrl(w);
    return /pulls\/[^/\s]+\/merge/.test(d) || d.includes("/merges") || /mergePullRequest|enablePullRequestAutoMerge|mergeBranch|createCommitOnBranch/.test(d);
  });
}

/**
 * `git push` の引数が、main を宛先にするか。refspec の宛先（`HEAD:main`・`feature:main`・`:main`・`+main`・`refs/heads/main`）か、
 * 全部の枝を送る形（`--all`・`--branches`・`--mirror`〈省略形 `--al`・`--mirr` も。git の parse-options は一意な前方一致を受け付ける〉・
 * matching の `:`・宛先の glob `refs/heads/*`）。
 * 宛先は「最後の `:` の後ろ」か語そのもの。`main-fix`・`mainline` のような別の名前には当てない。
 * @param {string[]} args `push` の後ろの語
 */
function pushesToMain(args) {
  for (const w of args) {
    if (isLongOption(w, "--all") || isLongOption(w, "--branches") || isLongOption(w, "--mirror")) return true;
    if (w.startsWith("-")) continue;
    const bare = w.replace(/^\+/, "");
    if (bare === ":") return true; // matching: 同じ名前の枝を全部送る
    const dst = bare.split(":").at(-1).replace(/^refs\/heads\//, "");
    if (dst === "main" || dst.includes("*")) return true;
  }
  return false;
}

/**
 * push していないコミットを黙って落とす操作と、他人の枝の履歴の書き換え・削除（`AGENTS.md` の (a)。2026-12-20・#804）。
 * 呼び出し元を問わず聞く。無状態で、形だけを見る（`git rev-list` で push 済みかは引かない）。
 */
export const HISTORY_COMMANDS = [
  {
    id: "git-reset-hard-rev", program: "git", args: ["reset"], argOpts: GIT_ARG_OPTS, when: (words, start) => viaXargs(words, start) || resetsHardToOtherRev(words.slice(start + 1)),
    why: "git reset --hard <HEAD 以外> は、push していないコミットを黙って落とす",
  },
  {
    id: "git-push-rewrite", program: "git", args: ["push"], argOpts: GIT_ARG_OPTS, when: (words, start) => viaXargs(words, start) || pushRewritesRemote(words.slice(start + 1)),
    why: "リモートの枝の履歴の書き換え（force push）・削除（--delete・:<枝>・--prune）",
  },
  {
    id: "gh-api-delete-branch", program: "gh", args: ["api"], argOpts: GH_ARG_OPTS, when: (words, start) => ghApiDeletesBranch(words.slice(start + 1)),
    why: "gh api での ref（枝・タグ）の削除・書き換え（…/git/refs/…・graphql の deleteRef・updateRef・updateRefs。メソッドは読まず、ref を指す形は全部聞く）",
  },
];

/**
 * `xargs`・`parallel` を経た呼び出しか（`… | xargs git reset`・`git diff --name-only | parallel git checkout`）。
 * 標準入力（`parallel` は `:::` の後ろも）から後ろの引数が足されるので、語の並びだけでは何が渡るか読めない
 * （`echo --hard origin/main | xargs git reset`・`git diff --name-only | xargs git checkout`。PR #817 の 2・3 回目のレビュー）。
 * @param {string[]} words 呼び出しの語の並び
 * @param {number} start 下位コマンドの位置（`git` の後ろ）
 */
export function viaXargs(words, start) {
  return words.slice(0, start).some((w) => ["xargs", "parallel"].includes(path.posix.basename(w)));
}

/** `git reset` の引数が、`--hard`（省略形も）で HEAD 以外の rev へ動かすか。rev を書かない形・`HEAD`・`@` は HEAD のままなので当てない（未コミットの変更の判定が見る）。 */
function resetsHardToOtherRev(args) {
  if (!args.some((w) => isLongOption(w, "--hard"))) return false;
  return beforeDashDash(args).some((w) => !w.startsWith("-") && w !== "HEAD" && w !== "@");
}

/** `git push` の引数が、リモートの履歴を書き換える（force）か、枝を消す（`--delete`・`-d`・`:<枝>`・`--prune`）か。 */
function pushRewritesRemote(args) {
  for (const w of args) {
    if (w === "--") continue;
    if (w.startsWith("--")) {
      if (["--force", "--force-with-lease", "--force-if-includes", "--delete", "--prune"].some((full) => isLongOption(w, full))) return true;
      continue;
    }
    if (w.startsWith("-")) {
      if (/^-[A-Za-z]*[fd][A-Za-z]*$/.test(w)) return true; // 束ねた短い選択肢（-f・-fu・-d）
      continue;
    }
    if (w.startsWith("+") || (w.startsWith(":") && w.length > 1)) return true; // +<ref>（force）・:<枝>（削除）
  }
  return false;
}

/** URL エンコード（`git%2Frefs`）を戻す。戻せない語はそのまま。 */
function decodeUrl(w) {
  try {
    return decodeURIComponent(w);
  } catch {
    return w;
  }
}

/**
 * `gh api` の引数のどれかが、ref を指す（`git/refs`。大文字小文字を問わず、`%2F` のエンコードを戻してから見る）か、
 * graphql の ref を変える mutation（`deleteRef`・`updateRef`・`updateRefs`）を含むか。メソッド（`-X`・`--method` の形）は読まない:
 * 旗の形の読み分けは穴が 3 回以上出たので、許可リスト側へ倒した（ref を読むだけの `gh api …/git/refs/…` も聞く）。
 * `-F query=@file` のようにファイルから渡す query は読めない（残余）。
 */
function ghApiDeletesBranch(args) {
  return args.some((w) => /git\/refs/i.test(decodeUrl(w)) || /\b(?:deleteRef|updateRefs?)\b/.test(w));
}

/**
 * シェルのコマンド（`tool_input.command`）を走らせる Claude Code の道具。`.claude/settings.json` の matcher は
 * これを全部覆う（`scripts/audit-agent-guard.mjs` が見る）。Monitor は PR #498 のレビュー 2 で足した。
 */
export const SHELL_TOOLS = ["Bash", "Monitor"];

/** 入れ子（`bash -c`・`ssh`・コマンド置換ほか）をこれより深く読まない。越えたら読めなかったとして当てる。 */
const MAX_DEPTH = 8;

/** 読み切れなかったときに返す当たり。 */
const UNREADABLE = Object.freeze({ id: "unreadable", why: "コマンドを読み切れなかった（入れ子が深すぎる）" });

/** 起動の位置に来ても、次の語が本当のコマンドになる予約語。 */
const KEYWORDS = new Set(["if", "then", "else", "elif", "fi", "do", "done", "while", "until", "!", "{", "}", "time", "coproc"]);

/** `su`・`runuser` の値を取る選択肢。`-c` は別に扱う（文字列として読み直す）。 */
const SU_ARG_OPTS = ["-u", "-g", "-G", "-s", "-w", "--user", "--group", "--supp-group", "--shell", "--whitelist-environment"];

/** 引数を 1 つ取る選択肢（`-u root` のように次の語を値にとるもの）を、包むコマンドごとに並べる。 */
const WRAPPERS = {
  sudo: { argOpts: ["-u", "-g", "-h", "-p", "-C", "-D", "-r", "-t", "-U", "-T", "--user", "--group", "--host", "--prompt", "--chdir"] },
  doas: { argOpts: ["-u", "-C"] },
  pkexec: { argOpts: ["--user"] },
  env: { argOpts: ["-u", "-C", "--unset", "--chdir"], splitOpts: ["-S", "--split-string"] },
  nohup: { argOpts: [] },
  command: { argOpts: [] },
  builtin: { argOpts: [] },
  exec: { argOpts: ["-a"] },
  nice: { argOpts: ["-n", "--adjustment"] },
  ionice: { argOpts: ["-c", "-n", "-p", "--class", "--classdata"] },
  setsid: { argOpts: [] },
  stdbuf: { argOpts: ["-i", "-o", "-e"] },
  timeout: { argOpts: ["-s", "-k", "--signal", "--kill-after"], positional: 1 },
  xargs: { argOpts: ["-a", "-d", "-E", "-I", "-L", "-n", "-P", "-s", "--arg-file", "--delimiter", "--max-args", "--max-procs", "--max-lines"] },
  // GNU parallel。`parallel <コマンド> ::: <引数>` の形で、xargs と同じく後ろから引数が足される
  parallel: { argOpts: ["-a", "-j", "-n", "-N", "-L", "-I", "-S", "--arg-file", "--jobs", "--max-args", "--max-replace-args", "--max-lines", "--sshlogin", "--delimiter", "-d"] },
};

/** 残りの語を 1 つの文字列として読み直すコマンド。 */
const REJOINERS = { eval: { argOpts: [] }, watch: { argOpts: ["-n", "-d", "--interval"] } };

/** 引数のスクリプトか `-c` の文字列を走らせるシェル。 */
const SHELLS = new Set(["bash", "sh", "zsh", "dash", "ksh", "ash", "fish"]);
const SHELL_ARG_OPTS = ["-o", "+o", "-O", "+O", "--rcfile", "--init-file"];

/** ssh の、値を取る選択肢（`ssh -p 2222 host cmd`）。 */
const SSH_ARG_OPTS = ["-b", "-c", "-D", "-E", "-e", "-F", "-I", "-i", "-J", "-L", "-l", "-m", "-O", "-o", "-p", "-Q", "-R", "-S", "-W", "-w"];

/** find の、残りをコマンドとして走らせる選択肢。 */
const FIND_EXEC = new Set(["-exec", "-execdir", "-ok", "-okdir"]);

/**
 * 対応する閉じ括弧を探す。引用符の中の括弧は数えない。
 * @returns {[string, number]} 中身と、閉じ括弧の次の位置（閉じていなければ末尾）
 */
function readParen(src, start) {
  let depth = 1;
  let quote = null;
  for (let i = start; i < src.length; i += 1) {
    const c = src[i];
    if (quote) {
      if (c === "\\" && quote === '"') i += 1;
      else if (c === quote) quote = null;
      continue;
    }
    if (c === "\\") i += 1;
    else if (c === "'" || c === '"') quote = c;
    else if (c === "(") depth += 1;
    else if (c === ")") {
      depth -= 1;
      if (depth === 0) return [src.slice(start, i), i + 1];
    }
  }
  return [src.slice(start), src.length];
}

/** 閉じのバッククォートを探す。 */
function readBacktick(src, start) {
  for (let i = start; i < src.length; i += 1) {
    if (src[i] === "\\") i += 1;
    else if (src[i] === "`") return [src.slice(start, i), i + 1];
  }
  return [src.slice(start), src.length];
}

/**
 * コマンドの文字列を、単純なコマンド（語の並び）の列と、置換の中身（読み直す文字列）に分ける。
 * 引用符とバックスラッシュは剥がす。リダイレクトの先の語とコメントは捨てる。
 */
export function lex(src) {
  const commands = [];
  const nested = [];
  let words = [];
  let cur = null;
  let redirectNext = false;

  const pushWord = () => {
    if (cur === null) return;
    if (redirectNext) redirectNext = false;
    else words.push(cur);
    cur = null;
  };
  const endCommand = () => {
    pushWord();
    if (words.length > 0) commands.push(words);
    words = [];
    redirectNext = false;
  };

  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === "\\") {
      if (src[i + 1] !== "\n") cur = (cur ?? "") + (src[i + 1] ?? "");
      i += 2;
      continue;
    }
    if (c === "'") {
      const end = src.indexOf("'", i + 1);
      const stop = end === -1 ? src.length : end;
      cur = (cur ?? "") + src.slice(i + 1, stop);
      i = stop + 1;
      continue;
    }
    if (c === '"') {
      cur = cur ?? "";
      i += 1;
      while (i < src.length && src[i] !== '"') {
        if (src[i] === "\\" && i + 1 < src.length) {
          cur += src[i + 1];
          i += 2;
        } else if (src[i] === "$" && src[i + 1] === "(") {
          const [inner, next] = readParen(src, i + 2);
          nested.push(inner);
          cur += "$()";
          i = next;
        } else if (src[i] === "`") {
          const [inner, next] = readBacktick(src, i + 1);
          nested.push(inner);
          cur += "$()";
          i = next;
        } else {
          cur += src[i];
          i += 1;
        }
      }
      i += 1;
      continue;
    }
    if (c === "$" && src[i + 1] === "(") {
      const [inner, next] = readParen(src, i + 2);
      nested.push(inner);
      cur = (cur ?? "") + "$()";
      i = next;
      continue;
    }
    if (c === "`") {
      const [inner, next] = readBacktick(src, i + 1);
      nested.push(inner);
      cur = (cur ?? "") + "$()";
      i = next;
      continue;
    }
    if ((c === "<" || c === ">") && src[i + 1] === "(") {
      const [inner, next] = readParen(src, i + 2);
      nested.push(inner);
      cur = (cur ?? "") + "$()";
      i = next;
      continue;
    }
    if (c === "#" && cur === null) {
      const nl = src.indexOf("\n", i);
      i = nl === -1 ? src.length : nl;
      continue;
    }
    if (c === "\n") {
      endCommand();
      i += 1;
      continue;
    }
    if (/\s/.test(c)) {
      pushWord();
      i += 1;
      continue;
    }
    if (c === "<" || c === ">") {
      // `2>` の 2 はリダイレクトの番号で、語ではない
      if (cur !== null && /^\d+$/.test(cur)) cur = null;
      else pushWord();
      i += 1;
      while (i < src.length && "<>&|".includes(src[i])) i += 1;
      redirectNext = true;
      continue;
    }
    if (";&|()".includes(c)) {
      endCommand();
      i += 1;
      continue;
    }
    cur = (cur ?? "") + c;
    i += 1;
  }
  endCommand();
  return { commands, nested };
}

/** 環境変数の代入（`FOO=bar`）か。 */
function isAssignment(word) {
  return /^[A-Za-z_][A-Za-z0-9_]*=/.test(word);
}

/**
 * 選択肢の語が、次の語を値として取るか。
 *
 * 短い選択肢のまとまりは getopt と同じく**左から 1 文字ずつ読み、最初に値を取る文字が出たところで止める。**
 * そこが末尾なら次の語が値（`-iu root`）、途中ならその語の残りが値（`-uroot`・`-sKILL`）で、次の語はコマンドである。
 * 最後の文字だけを見ると `-uroot` の `t` を値を取る選択肢と読み、コマンドを値として飛ばす（PR #498 の再レビュー 1）。
 */
function takesNextWord(w, argOpts) {
  if (argOpts.includes(w)) return true;
  if (!/^-[A-Za-z0-9]{2,}$/.test(w)) return false;
  for (let k = 1; k < w.length; k += 1) {
    if (argOpts.includes(`-${w[k]}`)) return k === w.length - 1;
  }
  return false;
}

/**
 * 選択肢を読み飛ばし、最初の選択肢でない語の位置を返す。
 * `-u root`（値を取る）・`-uroot`・`--user=root`・`--`（ここで終わり）を扱う。
 */
function skipOptions(words, start, argOpts) {
  let i = start;
  while (i < words.length) {
    const w = words[i];
    if (w === "--") return i + 1;
    if (!w.startsWith("-") || w === "-") return i;
    i += takesNextWord(w, argOpts) ? 2 : 1;
  }
  return i;
}

/** 起動の位置の語が、宣言のどれに当たるか。 */
function matchHead(words, i, decls) {
  const name = path.posix.basename(words[i]);
  const hits = [];
  for (const g of decls) {
    // `ci`: Windows 側の名前は大文字・小文字を区別しないので、宣言が望めば区別せずに当てる
    const sameProgram = g.program !== undefined && (g.ci ? name.toLowerCase() : name) === g.program;
    if (g.script && name === path.posix.basename(g.script)) hits.push(g);
    if (sameProgram) {
      if (!g.subcommands && !g.args) hits.push(g);
      else if (g.subcommands) {
        const sub = words.slice(i + 1).find((w) => !w.startsWith("-"));
        if (sub !== undefined && g.subcommands.includes(sub)) hits.push(g);
      }
    }
    // `args`: 選択肢（`argOpts` は値を取るもの。`gh -R a/b`）を除いた最初の語から並ぶ語（`gh pr create`）。
    // 語と語の間の選択肢も読み飛ばす（`gh pr -R a/b merge`・`gh pr --repo=a/b merge`。2026-12-20・#804）。
    // 位置を固定する（`gh issue list --search pr create` の引数の中の並びには当てない）。
    // 当たった語を `words` に持たせる（題の取り出しに使う。#504）。`start` は最初の語の位置
    if (sameProgram && g.args) {
      const start = skipOptions(words, i + 1, g.argOpts ?? []);
      let at = start;
      let ok = true;
      for (const a of g.args) {
        at = skipOptions(words, at, g.argOpts ?? []);
        if (words[at] !== a) {
          ok = false;
          break;
        }
        at += 1;
      }
      if (ok && (g.when === undefined || g.when(words, start))) hits.push({ ...g, words, start });
    }
  }
  return hits;
}

/** 単純なコマンド 1 つ（語の並び）を読む。 */
function analyzeWords(words, depth, decls) {
  let i = 0;
  for (;;) {
    while (i < words.length && (isAssignment(words[i]) || KEYWORDS.has(words[i]))) i += 1;
    if (i >= words.length) return [];
    const name = path.posix.basename(words[i]);

    if (Object.hasOwn(WRAPPERS, name)) {
      const spec = WRAPPERS[name];
      // command -v / -V は場所を調べるだけで走らせない（PR #498 のレビュー 5）
      if (name === "command" && (words[i + 1] === "-v" || words[i + 1] === "-V")) return [];
      // env -S は残りを 1 つの文字列として読み直す（`--split-string=…` の形も）
      if (spec.splitOpts) {
        const eq = words.findIndex((w, k) => k > i && w.startsWith("--split-string="));
        if (eq !== -1) return analyzeString([words[eq].slice("--split-string=".length), ...words.slice(eq + 1)].join(" "), depth + 1, decls);
        const split = words.findIndex((w, k) => k > i && spec.splitOpts.includes(w));
        if (split !== -1 && split + 1 < words.length) return analyzeString(words.slice(split + 1).join(" "), depth + 1, decls);
      }
      i = skipOptions(words, i + 1, spec.argOpts) + (spec.positional ?? 0);
      continue;
    }
    if (Object.hasOwn(REJOINERS, name)) {
      const next = skipOptions(words, i + 1, REJOINERS[name].argOpts);
      return analyzeString(words.slice(next).join(" "), depth + 1, decls);
    }
    if (SHELLS.has(name) || name === "source" || name === ".") {
      let k = i + 1;
      let inline = false;
      while (k < words.length && /^[-+]/.test(words[k]) && words[k] !== "-" && words[k] !== "--") {
        if (/^-[A-Za-z]*c[A-Za-z]*$/.test(words[k])) inline = true;
        k += SHELL_ARG_OPTS.includes(words[k]) ? 2 : 1;
      }
      if (words[k] === "--") k += 1;
      if (k >= words.length) return [];
      if (inline) return analyzeString(words[k], depth + 1, decls);
      return matchHead(words, k, decls).filter((g) => g.script);
    }
    if (name === "su" || name === "runuser") {
      // -c の文字列は読み直す。runuser -u <user> [--] <cmd> は残りをコマンドとして読む（PR #498 のレビュー 3）
      const c = words.findIndex((w, k) => k > i && (w === "-c" || w === "--command" || /^-[A-Za-z]*c$/.test(w)));
      if (c !== -1 && c + 1 < words.length) return analyzeString(words[c + 1], depth + 1, decls);
      const cEq = words.find((w, k) => k > i && w.startsWith("--command="));
      if (cEq) return analyzeString(cEq.slice("--command=".length), depth + 1, decls);
      if (name === "runuser" && words.slice(i + 1).some((w) => w === "-u" || w === "--user")) {
        i = skipOptions(words, i + 1, SU_ARG_OPTS);
        continue;
      }
      return [];
    }
    if (name === "ssh") {
      const host = skipOptions(words, i + 1, SSH_ARG_OPTS);
      if (host + 1 >= words.length) return [];
      return analyzeString(words.slice(host + 1).join(" "), depth + 1, decls);
    }
    if (name === "find") {
      const hits = [];
      words.forEach((w, k) => {
        if (FIND_EXEC.has(w) && k + 1 < words.length) {
          const rest = words.slice(k + 1);
          const end = rest.findIndex((x) => x === ";" || x === "+");
          hits.push(...analyzeWords(end === -1 ? rest : rest.slice(0, end), depth + 1, decls));
        }
      });
      return hits;
    }
    return matchHead(words, i, decls);
  }
}

/** 文字列を読み、当たった宣言を出現順に返す（重複は除く）。 */
function analyzeString(src, depth, decls) {
  if (depth > MAX_DEPTH) return [UNREADABLE];
  const { commands, nested } = lex(src);
  const hits = [];
  for (const words of commands) hits.push(...analyzeWords(words, depth, decls));
  for (const inner of nested) hits.push(...analyzeString(inner, depth + 1, decls));
  // `words` を持つ当たりは呼ぶたびに新しいオブジェクトなので、同じ宣言と同じ語の並びを 1 つにまとめる
  const seen = new Set();
  return [...new Set(hits)].filter((h) => {
    if (h.words === undefined) return true;
    const key = `${h.id}\0${h.words.join("\0")}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * コマンドの文字列が、宣言（{@link GUARDED_COMMANDS}）のどれを走らせうるかを返す。
 * @param {string} command シェルに渡るコマンドの文字列
 * @returns {{ id: string, why: string }[]} 当たった宣言（出現順・重複なし）。当たらなければ空
 */
export function findGuardedCommands(command) {
  return analyzeString(command, 0, GUARDED_COMMANDS);
}

/** あらゆる `git` の呼び出し（下位コマンドを問わない）。未コミットの変更を消す git の候補を、コマンドの語から探すのに使う。 */
const GIT_ANY = [{ id: "git", program: "git", args: [], argOpts: GIT_ARG_OPTS, why: "git の呼び出し" }];

/**
 * コマンドの文字列に出る `git` の呼び出しを、包むコマンド（`sudo`・`env`・`bash -c`・`xargs`・`ssh` ほか）の中も読んで返す（2026-12-20・#804）。
 * 文字列に `git` と下位コマンドの名前が出るだけ（`grep 'git stash'`・`rm -rf x/.git`・`pnpm clean`）は当てない。
 * データとして使われる heredoc の本文は取り除いてから読む。読み切れなければ（入れ子が深すぎる）`id: "unreadable"` の当たりを含める。
 * @param {string} command
 * @returns {{ id: string, words?: string[], start?: number }[]} `words` は呼び出しの語の並び・`start` は下位コマンドの位置（全体の選択肢の後ろ）
 */
export function findGitInvocations(command) {
  return analyzeString(stripHeredocBodies(command) ?? command, 0, GIT_ANY);
}

/**
 * 宣言の一覧を指定して、コマンドの文字列が当てるものを返す（読み方は {@link findGuardedCommands} と同じ）。
 * 先行 PR の確認のフック（`scripts/lib/prior-pr-hook.mjs`・#504）が、`gh pr create` の宣言を渡して使う。
 * @param {string} command
 * @param {readonly object[]} decls
 * @returns {object[]} 当たった宣言。`args` を持つ宣言は `words`（そのコマンドの語の並び）を足したコピー
 */
export function findCommandsMatching(command, decls) {
  return analyzeString(command, 0, decls);
}

/**
 * 「読むだけ・記録するだけ」と分かる語の許可リスト（#578・docs/adr/0037）。コマンドの文字列に危ない操作の名前（`push`・`stash` ほか）が
 * 出ても、先頭がこれらの語だけなら、名前は引数の文字列にすぎない（`grep 'git stash' docs`・`git commit -m "…restore…"`）。
 * 許可リストに書くのは「当てない」側の例外だけで、載っていない語は読めないものとして扱う（fail closed）。
 *
 * **脅威の範囲**: 協力的なエージェントの事故を止める歯止めであって、悪意への境界ではない（docs/adr/0032 の限界と同じ。最後の壁は
 * 資格情報がエージェントの環境に無いこと）。誤って聞くのは許容し、**協力的なエージェントが実際に書きうる形**で誤って通すのを無くす。
 * 意図的な回避（sed の `e`・`w` コマンド、git の `--upload-pack`・`-c` で別のプログラムを走らせる形）は範囲外。
 */
const TAME_HEADS = new Set([
  "grep", "egrep", "fgrep", "rg", "cat", "echo", "printf", "ls", "head", "tail", "wc", "less", "more", "diff", "sort", "uniq", "nl",
  "file", "stat", "which", "type", "true", "false", "test", "[", "pwd", "basename", "dirname", "date", "sleep", "tr", "cut", "jq", "column",
  "cd", "pushd", "popd", "mkdir", // mkdir は作るだけ（消さない・戻さない）。後ろに && で続くコマンドは別に判定される
]);
/** 先頭が git（全体の選択肢なし）のとき、下位コマンドがこれなら読むだけ・記録するだけ。branch・fetch・tag・remote・reflog は選択肢が既知の読む形のときだけ（isReadOnly…）。 */
const TAME_GIT_SUBS = new Set([
  "status", "log", "diff", "show", "blame", "grep", "branch", "tag", "remote", "rev-parse", "ls-files", "ls-remote", "ls-tree",
  "describe", "shortlog", "reflog", "cat-file", "for-each-ref", "merge-base", "rev-list", "name-rev", "fetch", "add", "commit", "mv",
]);
/** gh の、読む・投稿する形（マージ・閉じる・API の書き込みを含まない）。`api` は別に見る。 */
const TAME_GH = {
  pr: ["view", "list", "status", "checks", "diff", "create", "edit", "comment", "ready"],
  issue: ["view", "list", "status", "create", "comment", "edit"],
  run: ["view", "list", "watch"],
  repo: ["view"],
  auth: ["status"],
  release: ["view", "list"],
  workflow: ["view", "list"],
  search: null, // どの下位コマンドも読む
  browse: null,
};

/** `sed` の印字だけの形（`-n` と `1,5p`・`/re/p`・`$p`）。`-i`・`-f`・`e`/`w` コマンドは tame でない。 */
function isPrintOnlySed(words) {
  const args = words.slice(1);
  if (!args.includes("-n") || args.some((w) => /^-[A-Za-z]*[ifsz]/.test(w) && w !== "-n" && !/^-n$/.test(w)) || args.some((w) => w.startsWith("--"))) return false;
  const script = args.find((w) => !w.startsWith("-"));
  return script !== undefined && /^(\d+|\$|\/[^/]*\/)?(,(\d+|\$|\/[^/]*\/))?p$/.test(script);
}

/** gh の選択肢のうち、既知のもの（許可リスト）。未知の選択肢と、2 文字を超える短い選択肢の束（`-XPUT`・`-Ra/b`）は読み切れない。 */
const GH_LONG = [
  "--json", "--jq", "--template", "--repo", "--state", "--limit", "--search", "--title", "--body", "--body-file", "--base", "--head",
  "--label", "--assignee", "--reviewer", "--milestone", "--draft", "--web", "--comments", "--fill", "--project", "--author", "--app",
  "--mention", "--branch", "--workflow", "--status", "--event", "--user", "--log", "--log-failed", "--interval", "--exit-status", "--name-only", "--color",
];
const GH_SHORT = ["-R", "-s", "-L", "-S", "-t", "-b", "-B", "-H", "-l", "-a", "-r", "-m", "-d", "-w", "-q", "-p", "-A", "-e", "-c", "-F"];
const GH_API_LONG = ["--method", "--header", "--jq", "--include", "--template", "--paginate", "--slurp", "--cache", "--hostname", "--silent", "--verbose"];
const GH_API_SHORT = ["-X", "-H", "-q", "-i", "-t"];

/** `from` 以降の選択肢が、すべて既知か。 */
function ghOptionsKnown(words, from, long, short) {
  for (let i = from; i < words.length; i += 1) {
    const w = words[i];
    if (!w.startsWith("-") || w === "-" || w === "--") continue;
    if (w.startsWith("--")) {
      if (!long.includes(w.split("=")[0])) return false;
    } else if (w.length > 2 || !short.includes(w)) return false;
  }
  return true;
}

/**
 * `gh api` が読む形か（許可リスト）: 既知の選択肢だけ・`--input` なし。
 * - フィールド（`-f`・`-F`・`--field`・`--raw-field`）なし: メソッドは GET のまま（明示するなら GET）
 * - フィールドあり: `-X GET`／`--method GET` を明示したときだけ（GET ではフィールドは問い合わせの値になる）。
 * - `gh api graphql` は query でも読む形に含めない（全部聞く）
 */
function isReadOnlyGhApi(words, from) {
  const valued = new Set(["-H", "--header", "-q", "--jq", "-t", "--template", "--cache", "--hostname"]);
  let method = null;
  let endpoint = null;
  const fields = [];
  for (let i = from; i < words.length; i += 1) {
    const w = words[i];
    if (w === "--input" || w.startsWith("--input=")) return false;
    if (w === "-X" || w === "--method") {
      method = words[i + 1] ?? "";
      i += 1;
    } else if (/^-X./.test(w) || w.startsWith("--method=")) method = w.replace(/^-X|^--method=/, "");
    else if (w === "-f" || w === "-F" || w === "--field" || w === "--raw-field") {
      fields.push(words[i + 1] ?? "");
      i += 1;
    } else if (/^-[fF]./.test(w) && !w.startsWith("--")) fields.push(w.slice(2));
    else if (/^--(field|raw-field)=/.test(w)) fields.push(w.slice(w.indexOf("=") + 1));
    else if (valued.has(w)) i += 1;
    else if (w.startsWith("--") && valued.has(w.split("=")[0])) continue;
    else if (w.startsWith("-")) {
      if (!(GH_API_LONG.includes(w.split("=")[0]) || (w.length === 2 && GH_API_SHORT.includes(w)))) return false;
    } else if (endpoint === null) endpoint = w;
  }
  if (method !== null && method.toUpperCase() !== "GET") return false;
  // graphql は query でも全部聞く（POST で、種類を部分文字列で判定すると、シェルが渡す文字列との食い違い〈`$'…'`・`{a,b}`・`\\` ほか〉で mutation が通る）
  if (endpoint === "graphql") return false;
  if (fields.length === 0) return true;
  return method !== null; // GET を明示したときだけ（ここまで来て method があれば GET）
}

const READ_FLAGS = new Set(["-p", "--patch", "--stat", "--name-only", "--name-status", "--oneline", "--abbrev-commit", "--no-abbrev-commit", "-q", "--quiet", "--no-color", "--color"]);
/** 選択肢（`-` で始まる語）がすべて既知の読む選択肢か。`reflog`・`stash list|show` の引数に使う（`-` で始まる語を何でも通さない）。 */
function hasOnlyReadFlags(args) {
  return args.every((w) => !w.startsWith("-") || READ_FLAGS.has(w) || /^--(date|format|pretty|max-count)=\S*$/.test(w) || /^-n\d*$/.test(w) || /^-\d+$/.test(w));
}
/**
 * `git reflog` の読む形（許可リスト）: 引数なし／読む選択肢だけ（`-n 5` を含む。裸の語は無い）／`show [<ref>…]` と読む選択肢。
 * 裸の語は下位コマンド（`expire`・`delete`・`drop`・`list` ほか、版で増える）でありうるので、`show` の後ろ以外では通さない。
 */
function isReadOnlyGitReflog(args) {
  const [first, ...rest] = args;
  if (first === "show") return hasOnlyReadFlags(rest);
  const flags = [];
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === "-n" && /^\d+$/.test(args[i + 1] ?? "")) {
      i += 1;
      continue;
    }
    if (!args[i].startsWith("-")) return false;
    flags.push(args[i]);
  }
  return hasOnlyReadFlags(flags);
}
const BRANCH_FLAGS = new Set(["-a", "-r", "-l", "--list", "-v", "-vv", "--verbose", "--show-current", "--no-color", "--color", "--all", "--remotes"]);
const BRANCH_VALUED = new Set(["--contains", "--merged", "--no-merged", "--points-at"]);
/** `git branch` の読む形: 選択肢がすべて既知で、名前の引数が無い。 */
function isReadOnlyGitBranch(args) {
  for (let i = 0; i < args.length; i += 1) {
    const w = args[i];
    if (BRANCH_FLAGS.has(w) || /^--(format|sort|contains|merged|no-merged|points-at|color)=\S*$/.test(w)) continue;
    if (BRANCH_VALUED.has(w) && args[i + 1] !== undefined && !args[i + 1].startsWith("-")) {
      i += 1;
      continue;
    }
    return false;
  }
  return true;
}
const TAG_FLAGS = new Set(["-l", "--list", "-n", "--no-color", "--color"]);
/** `git tag` の読む形: 一覧の選択肢だけ（作る・消す引数が無い）。 */
function isReadOnlyGitTag(args) {
  return args.every((w) => TAG_FLAGS.has(w) || /^--(sort|format|contains|merged|no-merged|points-at)=\S*$/.test(w) || /^-n\d+$/.test(w));
}
const FETCH_FLAGS = new Set(["-q", "--quiet", "-v", "--verbose", "--all", "--dry-run"]);
/** `git fetch` の安全な形: 既知の選択肢（`--prune`・`--force` を含まない）と、`:` も先頭の `+` も無い remote・枝名だけ。 */
function isSafeGitFetch(args) {
  return args.every((w) => FETCH_FLAGS.has(w) || /^--depth=\d+$/.test(w) || (!w.startsWith("-") && !w.startsWith("+") && !w.includes(":")));
}

/** 1 つの単純なコマンド（語の並び）が、許可リストの「読むだけ・記録するだけ」か。 */
function isTameWords(words) {
  if (words.length === 0) return true;
  const name = path.posix.basename(words[0]);
  if (name === "sed") return isPrintOnlySed(words);
  if (name === "find") return !words.some((w) => FIND_EXEC.has(w) || w === "-delete" || w.startsWith("-fprint") || w.startsWith("-fls"));
  if (TAME_HEADS.has(name)) return true;
  if (name === "git") {
    // 先頭の `-C <dir>` は 1 つだけ読む（作業ツリーの指定。読むだけ・記録するだけかは場所に依らない。2026-12-16 の追記）
    if (words[1] === "-C" && words.length > 3 && !words[3].startsWith("-")) return isTameWords([words[0], ...words.slice(3)]);
    if (words[1] === undefined || words[1].startsWith("-")) return false; // ほかの全体の選択肢（-c・--git-dir ほか）・2 つ目の -C があれば読み切れない
    const sub = words[1];
    // 全部の下位コマンドに共通: ファイルへ書く選択肢（--output と、その省略形）は読むだけでない
    if (words.some((w) => isLongOption(w, "--output"))) return false;
    // 読むだけの下位コマンドも、選択肢と引数が既知の読む形のときだけ（拒否リストでなく許可リスト。省略形 `--del`・`+refspec` を通さない）
    if (sub === "mv") return !words.slice(2).some((w) => w === "--force" || (/^-[A-Za-z]+$/.test(w) && w.includes("f")));
    if (sub === "branch") return isReadOnlyGitBranch(words.slice(2));
    if (sub === "fetch") return isSafeGitFetch(words.slice(2));
    if (sub === "tag") return isReadOnlyGitTag(words.slice(2));
    if (sub === "remote") return words.slice(2).every((w) => w === "-v" || w === "--verbose") || ["show", "get-url"].includes(words[2]);
    if (sub === "reflog") return isReadOnlyGitReflog(words.slice(2));
    if (TAME_GIT_SUBS.has(sub)) return true;
    if (sub === "stash") return ["list", "show"].includes(words[2]) && hasOnlyReadFlags(words.slice(3));
    if (sub === "worktree") return ["list", "add"].includes(words[2]);
    return false;
  }
  if (name === "gh") {
    const at = skipOptions(words, 1, GH_ARG_OPTS);
    const group = words[at];
    if (group === "api") return isReadOnlyGhApi(words, at + 1);
    if (!Object.hasOwn(TAME_GH, group)) return false;
    if (!(TAME_GH[group] === null || TAME_GH[group].includes(words[at + 1]))) return false;
    return ghOptionsKnown(words, at + 2, GH_LONG, GH_SHORT);
  }
  return false;
}

/**
 * 危ない操作の名前の一覧（唯一の置き場。未コミットの変更を消す git の候補・ヒアドキュメント本文の確かめが、
 * ここから正規表現を作る。コードレビュー 10: 3 か所に写していた）。
 * git の語は `git` が文字列にあるときだけ、gh の語は `gh` があるときだけ当てる（2026-12-20・#804: 聞くのは固定の一覧だけなので、kill 系・サブエージェントの候補は無い）。
 */
export const OPERATION_WORDS = Object.freeze({
  /** main へのマージになりうる git の操作（push）。 */
  gitMerge: ["push"],
  /**
   * 未コミットの変更を消しうる git の操作。`git help -a` の下位コマンドを洗った（2026-11-11・git 2.43）:
   * 作業ツリーのファイルを上書き・削除するもの（checkout・restore・switch・reset・clean・stash・rm -f・mv -f・checkout-index -f・
   * read-tree --reset -u・submodule update --force・worktree remove -f）。merge・pull・rebase・cherry-pick・revert・apply・am は
   * 変更があると git 自身が拒む（`--abort`・`--quit` は消すが日常の作業を止めるので含めない）。
   */
  gitDiscard: ["checkout", "restore", "stash", "reset", "clean", "switch", "rm", "mv", "checkout-index", "read-tree", "submodule", "worktree"],
  /** gh の操作: PR のマージ（`gh pr merge`）と、`gh api`（PR のマージ・枝の削除になりうる。2026-12-20・#804）。 */
  gh: ["merge", "api"],
});

const wordsRe = (words) => new RegExp(`(?<![\\w-])(?:${words.join("|")})(?![\\w-])`);
const RE = {
  gitDiscard: wordsRe(OPERATION_WORDS.gitDiscard),
  gitAny: wordsRe([...new Set([...OPERATION_WORDS.gitMerge, ...OPERATION_WORDS.gitDiscard])]),
  gh: wordsRe(OPERATION_WORDS.gh),
};
const hasGit = (t) => /\bgit\b/.test(t);
const hasGh = (t) => /\bgh\b/.test(t);

/** 未コミットの変更を消しうる git の操作の名前が出るか。 */
export function mentionsDiscardOperation(text) {
  return hasGit(text) && RE.gitDiscard.test(text);
}
/** どちらかの危ない操作の名前が出るか（ヒアドキュメント本文の確かめ）。 */
export function mentionsGuardedOperation(text) {
  return (hasGit(text) && RE.gitAny.test(text)) || (hasGh(text) && RE.gh.test(text));
}
function looksLikeGuardedOperation(text) {
  return mentionsGuardedOperation(text);
}

/**
 * ヒアドキュメントの本文（`<<TAG` の次の行から、`TAG` だけの行まで）を取り除く。本文は文章で、実行されない。
 * 終端が見つからないとき（`<<` が文字列の中にあるだけの可能性）は null — 後ろの行を本文として隠さない（fail closed）。
 * `<<<`（ヒアストリング）は対象外。
 */
export function stripHeredocBodies(src) {
  const lines = src.split("\n");
  const out = [];
  const operator = /<<(?!<)(-?)\s*(?:'([^']+)'|"([^"]+)"|([A-Za-z_][\w-]*))/g;
  for (let i = 0; i < lines.length; i += 1) {
    const tags = [...lines[i].matchAll(operator)];
    // 演算子の行が `\` で終わる、または前の行の継続の続きのとき、bash は継続されたコマンドが終わってから本文を始める。
    // 行の分け方が食い違い、本文でない部分を取り除いてしまうので、取り除かない（fail closed。本文の語の有無に依らない）
    if (tags.length > 0 && (lines[i].endsWith("\\") || (i > 0 && lines[i - 1].endsWith("\\")))) return null;
    // 演算子そのものも取り除く（取り除いた後の文字列を読み直しても、終端の行を探さなくてよい）
    out.push(lines[i].replace(operator, ""));
    for (const m of tags) {
      const tag = m[2] ?? m[3] ?? m[4];
      const end = lines.findIndex((l, k) => k > i && (m[1] === "-" ? l.trim() === tag : l === tag));
      if (end === -1) return null;
      const body = lines.slice(i + 1, end).join("\n");
      // 本文が危ない操作の名前を含むとき、データとして使われる決まった形（DATA_HEREDOC_LINE）だけ文章として隠す。それ以外は読めないとする（fail closed）
      if (looksLikeGuardedOperation(body) && !heredocIsData(lines[i], tag, lines.slice(end + 1))) return null;
      i = end; // 本文と終端の行を飛ばす
    }
  }
  return out.join("\n");
}

/**
 * 本文を文章として隠してよい、唯一の形（許可リスト）。行全体が次のどれかに一致し、`'TAG'`（単一引用符つき。展開されない）で終わる:
 * `git commit … -m|--message "$(cat <<'TAG'`、`gh pr|issue create|edit|comment … --body "$(cat <<'TAG'`（前に `git add … &&` を置いてよい）。
 * 続けて終端の行が `TAG`、その次の行が `)"` で始まる。それ以外のヒアドキュメントは、本文に危ない操作の名前があれば読めないとして聞く。
 * 状態機械で引用符を追う作りは、`echo '$(cat <<EOF'` や `# $(cat <<EOF` で穴が出たので退けた（#578 の自動レビュー）。
 */
// 区切り・コメント・引用符・展開（$ とバッククォート）・リダイレクト・バックスラッシュ・改行を含まない 1 文字
const PLAIN = "[^;&|$" + "`" + "\"'()<>#\\\\\\n]";
// 平文か、展開を含まない対の "…" の並び
const WORDS = "(?:" + PLAIN + "|\"[^\"$" + "`" + "\\\\\\n]*\")*";
const DATA_HEREDOC_LINE = new RegExp(
  "^\\s*(?:git add " + PLAIN + "* && )?(?:git commit\\b" + WORDS + "\\s(?:-m|--message)|gh (?:pr|issue) (?:create|edit|comment)\\b" + WORDS + "\\s--body)\\s+\"\\$\\(cat <<'([A-Za-z_]+)'$",
);

/** @param {string[]} after 終端の行より後ろの行 */
const CAT_PATH = "[^\\s\"'$`;&|()<>\\\\]+";
const CAT_PREFIX = "(?:mkdir -p [^;&|$`\"'()<>#\\\\\\n]+ && )?"; // 前に置いてよいのは `mkdir -p <パス> &&` だけ
const CAT_HEREDOC_LINES = [
  new RegExp(`^\\s*${CAT_PREFIX}cat\\s+>>?\\s+${CAT_PATH}\\s+<<\\s*'([A-Za-z_]+)'$`), // cat > f <<'TAG'（<< の後ろの空白も）
  new RegExp(`^\\s*${CAT_PREFIX}cat\\s+<<\\s*'([A-Za-z_]+)'\\s+>>?\\s+${CAT_PATH}$`), // cat <<'TAG' > f
];

function heredocIsData(line, tag, after) {
  // 演算子の行の継続は、呼び出し元の stripHeredocBodies が先に null（取り除かない）にしている
  const m = DATA_HEREDOC_LINE.exec(line);
  // 終端の次の行は `)"` と空白だけ。その後ろに別のコマンドがあれば隠さない
  if (m !== null && m[1] === tag && after.length > 0 && /^\)"\s*$/.test(after[0]) && after.slice(1).every((l) => l.trim() === "")) return true;
  // `cat > <パス>`・`cat <<'TAG' > <パス>` の行（前に `mkdir -p <パス> &&` 可）
  // 隠すのは、終端の行の後ろに何も続かないときだけ（書いたスクリプトを同じコマンドで走らせる形は、本文も隠さず判定する）
  if (!after.every((l) => l.trim() === "")) return false;
  return CAT_HEREDOC_LINES.some((re) => re.exec(line)?.[1] === tag);
}

/**
 * コマンドの文字列が、すべて「読むだけ・記録するだけ」（許可リスト）か。読み切れない（置換・入れ子の実行・未知の語・閉じないヒアドキュメント）ものは false。
 * 名前に当たる語が文字列にあっても、これが true なら引数の文字列にすぎない。
 */
export function isTameCommand(command, depth = 0) {
  if (depth > MAX_DEPTH || hasUnreadableQuote(command)) return false;
  const stripped = stripHeredocBodies(command);
  if (stripped === null) return false;
  const { commands, nested } = lex(stripped);
  return commands.every(isTameWords) && nested.every((inner) => isTameCommand(inner, depth + 1));
}

/**
 * シェルが展開する語か（`{a,b}`・`{a..c}`・先頭か `:`・`=` の後ろの `~`）。展開前の文字のままでは場所もパスも決められない。
 * 未コミットの変更の判定（`discard-guard.mjs` の pathspec）と `git -C` のパスが共有する唯一の置き場（#612 の /code-review）。
 * @param {string} word
 */
export function hasShellExpansion(word) {
  return /\{[^}]*(?:,|\.\.)[^}]*\}/.test(word) || /(?:^|[:=])~/.test(word);
}

/**
 * コマンドの文字列が、先頭が `git`（前に環境変数・`cd`・`sudo` ほかが無い）の**単一の単純なコマンド**で、
 * 全体の選択肢（`-C`・`-c` ほか）が無いなら、`{ sub, rest }`。それ以外は null（確かめてよい単純な形ではない）。
 *
 * `allowDir` のときだけ、先頭の `-C <パス>` を 1 つに限って読み、`{ sub, rest, dir }` を返す。パスが空・先頭の `~`・波括弧の展開を含む形と、
 * `-C` が 2 つ以上・ほかの全体の選択肢が続く形は null。渡すのは、未コミットの変更の判定（#612。そのパスを作業ツリーとして確かめる）と、
 * （2026-12-20・#804 で、サブエージェントの判定は無くなった）。
 * @param {string} command
 * @param {{ allowDir?: boolean }} [options]
 */
export function simpleGitCommand(command, { allowDir = false } = {}) {
  // `<` は入力のリダイレクトか zsh の数の範囲（`file<1-9>.ts`）。字句の段で語が欠けて見えるので、単純な形にしない（#612 の 4 回目のレビュー）
  if (hasUnreadableQuote(command) || command.includes("<")) return null;
  const { commands, nested } = lex(command);
  if (commands.length !== 1 || nested.length > 0) return null;
  const words = commands[0];
  if (words[0] !== "git") return null;
  // 展開されていない変数（`-- $F`）は、何を指すか分からない
  if (words.some((w) => /[$`]/.test(w))) return null;
  let at = 1;
  let dir;
  if (allowDir && words[1] === "-C") {
    dir = words[2];
    // シェルが展開する語（先頭の `~`・`{a,b}`・`{a..c}`）は、展開前の文字のままでは場所を決められない
    if (dir === undefined || dir === "" || hasShellExpansion(dir)) return null;
    at = 3;
  }
  if (words.length < at + 1 || words[at].startsWith("-")) return null;
  return { sub: words[at], rest: words.slice(at + 1), ...(dir === undefined ? {} : { dir }) };
}

/** `lex` が読めない引用（`$'…'`・`$"…"`）を含むか。含めば lex の結果を信じない（引用符の内外が食い違い、`git push` が引用符の中と読まれる）。 */
export function hasUnreadableQuote(command) {
  // ① 元のコマンド（`lex`・`isTameCommand` と同じ行の分け方）から、データとして証明できる heredoc の本文だけを取り除く
  //    （取り除けないときは元のまま。fail closed）。本文の中の `$'…'` は実行されない。
  const text = stripHeredocBodies(command) ?? command;
  // ② 行の継続（`\` と改行）は**つながずに**、状態をたどる中で扱う（コメントの中・単一引用符の中の `\` と改行は継続にならない。
  //    先につなぐと、`# x\` の次の行がコメントに飲まれて読み飛ばされる）。③ `$'`・`$"` が**引用符の外に**あれば読めない（`echo $'x'`・語の途中の `echo x$'\''`・
  //    `$` と引用符の間に継続を挟んだ形も）。引用符の中の `$` に続く引用符（`grep "main$"`・`grep -E 'reset$'` の行末の錨）は、bash でも ANSI-C の引用にならないので
  //    聞かない（2026-11-12 の利用者の決定）。引用符の内外を前の文字で見分けると食い違うので、内外の状態をたどる（`unquotedDollarQuote`）。
  //    たどれない形では、どこかに 1 つでもあれば読めないとする（fail closed）
  if (!/\$['"]/.test(text.replace(/\\\r?\n/g, ""))) return false;
  const found = unquotedDollarQuote(text);
  return found === null ? true : found;
}

/**
 * 引用符の外に `$'`・`$"` があるかを、bash の引用の状態をたどって決める。たどれない形では `null`（呼び手は読めない側へ倒す）。
 * たどれない形: 取り除けなかった heredoc の演算子（本文に `'` があると状態がずれる）・`${…}`（中の引用の扱いが別）・
 * 閉じない引用符・閉じない置換・対応しない `)`。
 * たどる状態: 外（`top`）・単一引用符（`sq`。`'` でだけ閉じる）・二重引用符（`dq`。`\` が次の 1 字を守る。`$(`・バッククォートで外へ入れ子）・
 * 置換 `$(…)`（外と同じ規則。括弧の深さを数える）・バッククォート（外と同じ規則）。外の `#` は、語の頭なら行末までコメント。
 * 行の継続（`\` と改行）は、外・二重引用符・置換の中では `\` が次の 1 字（改行）を守る規則で読み飛ばす。コメントの中では改行でコメントが終わる
 * （bash はコメントの末尾の `\` を継続にしない）。単一引用符の中では `\` も改行もそのまま。
 * @param {string} text データの heredoc の本文を取り除いた後の文字列（行の継続はつながない）
 * @returns {boolean | null}
 */
export function unquotedDollarQuote(text) {
  if (/(^|[^<])<<(?!<)/.test(text) || text.includes("${") || text.includes("\r")) return null;
  // `$( … )`・バッククォートの中の `case x in x) …` は、パターンの `)` を置換の閉じと取り違えうる（bash との差分テストで見つかった食い違い）
  if (/(^|[^A-Za-z0-9_])case([^A-Za-z0-9_]|$)/.test(text.replace(/\\\r?\n/g, "")) && (text.includes("$(") || text.includes("`"))) return null; // ca\<改行>se も bash は case と読む
  const stack = [{ kind: "top" }];
  const top = () => stack[stack.length - 1];
  /** j から、行の継続（`\` と改行）を読み飛ばした次の字の位置。bash は継続をつないでから読むので、`$` の次の字はこれで見る。 */
  const nextSig = (j) => {
    while (text[j] === "\\" && (text[j + 1] === "\n" || (text[j + 1] === "\r" && text[j + 2] === "\n"))) j += text[j + 1] === "\n" ? 2 : 3;
    return j;
  };
  // 直前の意味のある字（行の継続は語の切れ目にしない。`echo a\<改行>#…` は語の途中で、コメントではない）
  let prev = "";
  const wordStart = () => prev === "" || /[\s;&|()]/.test(prev);
  for (let i = 0; i < text.length; i += 1) {
    const ctx = top();
    const c = text[i];
    if (ctx.kind === "sq") {
      if (c === "'") stack.pop();
      prev = c;
      continue;
    }
    if (c === "\\") {
      if (stack.some((f) => f.kind === "bt")) return null; // バッククォートの中の \ は bash が先に外してから読む（食い違う）
      const n = text[i + 1];
      if (n === "\n") i += 1; // 行の継続: 語の切れ目にしない（prev はそのまま）
      else if (n === "\r" && text[i + 2] === "\n") i += 2;
      else {
        i += 1; // 次の 1 字は守られる（外・二重引用符・置換の中とも）
        prev = "x";
      }
      continue;
    }
    if (ctx.kind === "dq") {
      if (c === '"') stack.pop();
      else if (c === "$" && text[nextSig(i + 1)] === "(") {
        stack.push({ kind: "sub", depth: 0 });
        i = nextSig(i + 1);
      } else if (c === "`") stack.push({ kind: "bt" });
      prev = c;
      continue; // 二重引用符の中の `$'`・`$"` は ANSI-C の引用にならない
    }
    // 外・置換・バッククォートの中は、外と同じ規則
    // バッククォートの中の # は、語の頭かどうかに依らずたどらない（コメントは閉じのバッククォートで終わり、開いた直後の `#'` もコメント。読み違えると内外が反転する）
    if (c === "#" && stack.some((f) => f.kind === "bt")) return null;
    if (c === "#" && wordStart()) {
      const nl = text.indexOf("\n", i); // コメントは改行で終わる（末尾の \ は継続にしない）
      if (nl === -1) break;
      i = nl;
      prev = "\n";
      continue;
    }
    if (c === "$") {
      const j = nextSig(i + 1);
      if (text[j] === "'" || text[j] === '"') return true;
      if (text[j] === "(") {
        stack.push({ kind: "sub", depth: 0 });
        i = j;
        prev = "(";
        continue;
      }
    }
    if (c === "'") stack.push({ kind: "sq" });
    else if (c === '"') stack.push({ kind: "dq" });
    else if (c === "`") {
      if (ctx.kind === "bt") {
        stack.pop();
        prev = "x"; // バッククォートの閉じも語の途中
        continue;
      }
      stack.push({ kind: "bt" });
    } else if (c === "(" && ctx.kind === "sub") ctx.depth += 1;
    else if (c === ")" && ctx.kind === "sub") {
      if (ctx.depth > 0) ctx.depth -= 1;
      else {
        stack.pop();
        prev = "x"; // 置換の閉じは語の途中（echo $(true)#… の # はコメントにならない）
        continue;
      }
    }
    prev = c;
  }
  return stack.length === 1 ? false : null;
}

const RULE_REF = "AGENTS.md「AI 運用規則」の「人の明示の指示か承認を待つ操作」に当たります（docs/adr/0032）。";

function ask(reason) {
  return {
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "ask",
      permissionDecisionReason: reason,
    },
  };
}

/**
 * 入力（標準入力の JSON）を読み、シェルのコマンドの文字列を取り出す。
 * @returns {{ ask: object } | { skip: true } | { input: object, command: string }}
 */
function readShellCommand(raw) {
  let input;
  try {
    input = JSON.parse(raw);
  } catch {
    return { ask: ask(`フックの入力を読めませんでした。念のため人に確かめます。${RULE_REF}`) };
  }
  if (input === null || typeof input !== "object") {
    return { ask: ask(`フックの入力の形が想定と違います。念のため人に確かめます。${RULE_REF}`) };
  }
  if (!SHELL_TOOLS.includes(input.tool_name)) return { skip: true };
  const command = input.tool_input?.command;
  // Monitor の WebSocket の形はシェルを走らせない（PR #498 の再レビュー 3）
  if (input.tool_name === "Monitor" && command === undefined && input.tool_input?.ws !== undefined) return { skip: true };
  if (typeof command !== "string") {
    return { ask: ask(`${input.tool_name} のコマンドを読めませんでした。念のため人に確かめます。${RULE_REF}`) };
  }
  return { input, command };
}

/**
 * 本番デプロイの判定（{@link GUARDED_COMMANDS}）。入力が読めない・command が文字列でないときも `ask`（黙って通さない）。
 * 入口はこれに当たったときだけ、ほかの判定を流さずにすぐ返す（docs/adr/0032 の追記）。
 * @param {string} raw 標準入力の中身
 * @returns {object | null}
 */
export function decideProductionOutput(raw) {
  const r = readShellCommand(raw);
  if (r.ask) return r.ask;
  if (r.skip) return null;
  const hits = findGuardedCommands(r.command);
  if (hits.length > 0) {
    const list = hits.map((h) => `${h.id}（${h.why}）`).join("・");
    return ask(`本番デプロイに当たるコマンドです: ${list}。人の明示の指示があるときだけ承認してください。${RULE_REF}`);
  }
  return null;
}

/**
 * `/proc/sysrq-trigger`（書き込むと OS を落としうる）。書き込み先はリダイレクト・引数の語で、コマンドの位置に出ないので、字として見る
 * （`echo b > /proc/sysrq-trigger`・`sudo tee /proc/sysrq-trigger`）。ほかの語はコマンドの位置だけを見る（{@link OS_DOWN_COMMANDS}）。
 */
const SYSRQ_TRIGGER = /sysrq-trigger/;

/**
 * OS を落としうる操作の当たり（呼び出し元を問わない。docs/adr/0037）。
 * heredoc の本文は剥がさず、生の command 全体で見る（`bash <<'EOF'` の本文は走る。本文に字があるだけで聞くのは許容する）。
 * @param {string} command
 * @returns {{ id: string, why: string }[]}
 */
export function findOsDownCommands(command) {
  const down = analyzeString(command, 0, OS_DOWN_COMMANDS);
  if (SYSRQ_TRIGGER.test(command)) down.push({ id: "sysrq-trigger", why: "/proc/sysrq-trigger への書き込みは OS を落としうる" });
  return down;
}

/** OS を落としうる操作の理由の文（{@link decideOsDownOutput} と、本番デプロイのすぐ返す ask の両方で使う）。 */
export function osDownReason(down) {
  const list = down.map((h) => `${h.id}（${h.why}）`).join("・");
  return `OS を落としうるコマンドです: ${list}。人の明示の指示があるときだけ承認してください（docs/adr/0037）。`;
}

/**
 * OS を落としうる操作の判定（呼び出し元を問わない）。入口では、本番デプロイのすぐ返す道に入れず、
 * `combineDecisions` の中の独立した判定として流す。ほかの判定（未コミットの変更を消す git・先行 PR・閉鎖キーワード・
 * main へのマージ）の理由を落とさないため（PR #790 の /code-review）。
 * @param {string} raw
 * @returns {object | null}
 */
export function decideOsDownOutput(raw) {
  const r = readShellCommand(raw);
  if (r.ask || r.skip) return null; // 読めない入力は本番デプロイの判定が ask に倒している
  const down = findOsDownCommands(r.command);
  return down.length > 0 ? ask(osDownReason(down)) : null;
}

/**
 * main へのマージの判定（{@link MERGE_COMMANDS}。呼び出し元を問わない。2026-12-20・#804）。
 * データとして使われる heredoc の本文（`gh pr create --body "$(cat <<'EOF' … EOF)"`）は文章なので、宣言を当てる前に取り除く。
 * @param {string} command
 * @returns {{ id: string, why: string }[]}
 */
export function findMergeCommands(command) {
  return analyzeString(stripHeredocBodies(command) ?? command, 0, MERGE_COMMANDS);
}

/**
 * main へのマージの判定（まとめ役でもサブエージェントでも聞く）。
 * @param {string} raw
 * @returns {object | null}
 */
export function decideMergeOutput(raw) {
  const r = readShellCommand(raw);
  if (r.ask || r.skip) return null; // 読めない入力は本番デプロイの判定が ask に倒している
  const hits = findMergeCommands(r.command);
  if (hits.length === 0) return null;
  const list = hits.map((h) => `${h.id}（${h.why}）`).join("・");
  return ask(`main へのマージは利用者の確かめの後に行います: ${list}。利用者が確かめて、マージを頼んだときだけ承認してください（AGENTS.md の (a)・docs/adr/0037）。`);
}

/**
 * push していないコミットを落とす・他人の枝の履歴を書き換える操作の宣言（{@link HISTORY_COMMANDS}）に当たるものを返す。
 * heredoc の本文の扱いは {@link findMergeCommands} と同じ。
 * @param {string} command
 * @returns {{ id: string, why: string }[]}
 */
export function findHistoryCommands(command) {
  return analyzeString(stripHeredocBodies(command) ?? command, 0, HISTORY_COMMANDS);
}

/**
 * push していないコミットを落とす・他人の枝の履歴を書き換える操作の判定（まとめ役でもサブエージェントでも聞く。`AGENTS.md` の (a)）。
 * @param {string} raw
 * @returns {object | null}
 */
export function decideHistoryOutput(raw) {
  const r = readShellCommand(raw);
  if (r.ask || r.skip) return null; // 読めない入力は本番デプロイの判定が ask に倒している
  const hits = findHistoryCommands(r.command);
  if (hits.length === 0) return null;
  const list = hits.map((h) => `${h.id}（${h.why}）`).join("・");
  return ask(`push していないコミット・他人の枝の履歴を失わせうる操作です: ${list}。人の明示の指示があるときだけ承認してください（AGENTS.md の (a)・docs/adr/0037）。`);
}

/**
 * 本番デプロイ・OS を落とす操作・main へのマージ・履歴を失わせる操作の判定をまとめた形（本番デプロイが先）。入口は別々に呼ぶ（束ね方は `scripts/lib/hook-combine.mjs`）。
 * @param {string} raw 標準入力の中身
 * @returns {object | null}
 */
export function decideHookOutput(raw) {
  return decideProductionOutput(raw) ?? decideOsDownOutput(raw) ?? decideMergeOutput(raw) ?? decideHistoryOutput(raw);
}

/**
 * 単純なコマンド（語の並び）の、本当に走るコマンドの位置を返す。代入・予約語（{@link KEYWORDS}）と、包むコマンド（{@link WRAPPERS}。
 * `sudo -u root`・`timeout 60`・`nice -n 5` ほか）の選択肢を、宣言の判定（`analyzeWords`）と同じ表で読み飛ばす。
 * 書き方の判定（`scripts/lib/command-style-guard.mjs`・#835）が使う。`command -v`（場所を調べるだけ）は語の数を返す（走るコマンドなし）。
 * @param {string[]} words
 * @returns {number} 位置（`words.length` なら走るコマンドが無い）
 */
export function commandHeadIndex(words) {
  let i = 0;
  for (;;) {
    while (i < words.length && (isAssignment(words[i]) || KEYWORDS.has(words[i]))) i += 1;
    if (i >= words.length) return words.length;
    const name = path.posix.basename(words[i]);
    if (!Object.hasOwn(WRAPPERS, name)) return i;
    if (name === "command" && (words[i + 1] === "-v" || words[i + 1] === "-V")) return words.length;
    i = skipOptions(words, i + 1, WRAPPERS[name].argOpts) + (WRAPPERS[name].positional ?? 0);
  }
}
