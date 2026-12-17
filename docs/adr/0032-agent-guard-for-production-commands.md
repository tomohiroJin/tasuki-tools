# ADR-0032: 本番デプロイのコマンドは、AI ツールのフックで人に聞いてから走らせる

- **ステータス**: Accepted（2026-11-01。利用者が PR tomohiroJin/tasuki-tools#498 で採択。`docs/adr/0030` 決定 1 のとおり人が判断した）
- **関連**: [#490](https://github.com/tomohiroJin/tasuki-tools/issues/490)（親 [#483](https://github.com/tomohiroJin/tasuki-tools/issues/483)） /
  [ADR-0030](./0030-ai-driven-development-operations.md)（決定 1「人の明示の指示か承認を待つ操作」・決定 2「機械で守れるなら検査として足す」・影響 5） /
  [ADR-0009](./0009-ci-scope-and-checks.md)（検査の配置） /
  [ADR-0011](./0011-threat-model-and-data-classification.md)（秘密と資格情報の分類） /
  [#488](https://github.com/tomohiroJin/tasuki-tools/issues/488)（手元の速い段） /
  [#491](https://github.com/tomohiroJin/tasuki-tools/issues/491)（決定 5 の決め直し。追記（2026-11-05））

## 背景

`AGENTS.md`「AI 運用規則」は、本番デプロイ（`deploy.sh`・`systemctl`・Caddy の reload）を人の明示の指示まで待つと定めている。
`docs/adr/0030` 決定 2 は「機械で守れるなら検査として足す」としているが、この規則は**文章だけで守っていた**。
リポジトリには AI ツールの設定（`.claude/settings.json` など）が無く、エージェントが規則を読み落とせば、そのまま走る。

2026-11-01 にこのリポジトリのクラウドのコンテナで確かめたところ、`systemctl` は `/usr/bin/systemctl` にあり、
フックを外した Claude Code（`claude -p`・`--allowedTools Bash`）は `systemctl --version` をそのまま走らせた（下の「確かめたこと」の対照）。

## 決定

### 1. 止めるコマンドの一覧は `scripts/lib/agent-guard.mjs` の 1 か所に置く

- **MUST**: 止めるコマンドの一覧の正本は `scripts/lib/agent-guard.mjs` の `GUARDED_COMMANDS` とする。
  ツールごとの設定は**一覧を写さず、判定を呼ぶ入口だけ**を持つ（`docs/adr/0030` 決定 3 と同じ考え方）
- 一覧（2026-11-01）: `deploy/deploy.sh`・`deploy/setup.sh`・`deploy/firewall/connlimit.sh`（スクリプト）、`systemctl`・`service`（どの下位コマンドでも）、
  `caddy reload`・`caddy stop`。`caddy version`・`validate`・`fmt` は当てない（版の確認と E2E の作業を妨げない）
- 判定はシェルの部分集合を読む。`sudo`・`su`・`runuser`・`pkexec`・`env`・`timeout` ほかの包むコマンド（短い選択肢のまとまり `sudo -iu root`・値をつなげた `sudo -uroot` も。getopt と同じく左から読む）、`bash -c`・`ssh <host> <cmd>`・`eval`・`xargs`・`find -exec`、
  区切り（`;`・`&&`・`|`・改行・サブシェル）、コマンド置換、引用符とバックスラッシュで割った綴りを読む。
  `cat deploy/deploy.sh`・`grep systemctl …`・`command -v systemctl` のように**引数に名前が出るだけのもの・場所を調べるだけのものは当てない**
- **MUST**: 読み切れないとき（入れ子が深すぎる・フックの入力が読めない）は、当てる側（人に聞く側）に倒す

### 2. Claude Code は PreToolUse フックで「人に聞く」

- **MUST**: `.claude/settings.json`（追跡する。`.claude/` は無視の対象なので `git add -f`）の `hooks.PreToolUse` に、
  matcher `Bash|Monitor`（シェルのコマンドを走らせる道具。`scripts/lib/agent-guard.mjs` の `SHELL_TOOLS`）で
  `node "${CLAUDE_PROJECT_DIR}/scripts/agent-guard-hook.mjs"` を置く
- Monitor を足したのは PR #498 のレビュー 2。Claude Code 2.1.316 では、Monitor を走らせるときも matcher `Bash` のフックが
  `tool_name: "Bash"` で呼ばれることを実経路で見た（フックの入力を書き出して確かめた）。つまり今の版では `Bash` だけでも止まる。
  それは版の挙動に頼る守りなので、Monitor の名前でも判定する
- 当たったときは `permissionDecision: "ask"` を返す。**拒む（`deny`・exit 2）にはしない。** 人が明示に指示したときは、
  その場の承認で、設定を書き換えずに進められる（#490 の EARS 2）。人が自分の端末で `./deploy/deploy.sh` を叩くのは、
  フックの外なので何も変わらない
- 承認する人がいない走り方（`claude -p`）では、聞けないので走らない（Claude Code の既定）
- **MUST NOT**: 同じ一覧を `permissions.ask` の規則（`Bash(systemctl:*)` ほか）に写さない。規則は前方一致で、
  `sudo systemctl`・`bash -c '…'`・`cd deploy && ./deploy.sh` を取りこぼし、しかも一覧が 2 か所になる

### 3. 配線のずれは検査で捕まえる

- **MUST**: `scripts/audit-agent-guard.mjs`（CI の `docs` ジョブ）が次を見る。
  ①`.claude/settings.json`・入口・判定の部品が追跡下にある
  ②`settings.json` の PreToolUse に、`SHELL_TOOLS` のどれにも当たる matcher で入口が置かれ、`disableAllHooks` が true でない
  ③宣言したスクリプトが追跡下にあり、`deploy/` の下の実行するスクリプト（`*.sh`。読み込まれる部品の `deploy/lib/` を除く）が**どれも宣言にある**。
  デプロイの入口を足して一覧へ足し忘れる、を捕まえる
- 判定の読み方は `scripts/lib/agent-guard.test.mjs` が見る。変異 760〜771 が両方を守る（720〜725、ついで 740〜749 を取ったが、どちらも並行の PR #497 と重なったので振り直した）

### 4. 他のツールは、今は文章だけで守る

| ツール | 仕組みはあるか（2026-11-01 の調べ） | いまの扱い |
|---|---|---|
| Gemini CLI | フック（`BeforeTool`。`run_shell_command` で絞れる。実験的で、有効にする設定が要る）と、シェルのコマンドの前方一致の除外（`tools.exclude` ほか。版でキーの名前が違う） | 文章だけ（`GEMINI.md` → `AGENTS.md`） |
| GitHub Copilot | Copilot CLI とクラウドのエージェントは `.github/hooks/*.json` の `preToolUse`。VS Code のエージェントのフックはプレビュー | 文章の入口なし（改定 2026-11-04・#507。改定前は「文章だけ（.github の下の copilot-instructions.md → `AGENTS.md`）」） |

**改定（2026-11-04・#507）**: 上の表の Copilot の「いまの扱い」を、改定前の「文章だけ（.github の下の copilot-instructions.md → `AGENTS.md`）」から
「文章の入口なし」に直した（`docs/adr/0002` 追記（#258）の改定節つきの本文訂正。表の列は現況を語るため）。利用者が Copilot を
使わないと決めたので入口を外した（`docs/adr/0030` 決定 3 の改定と追記）。Copilot の面では、いまは文章の入口も置いていない。
Copilot を使い始めるときは、`AGENTS.md` を読むかとフックが効くかを、その時点の版で確かめてから決める。決定 4 のうち Copilot の分（いまの扱いと、確かめる時）は、ここと下の改定項、`docs/adr/0030` 決定 3 の追記（2026-11-04・#507）で決め直した。Gemini CLI の分は変えていない。
なお、改定前の文面の引用は、消したファイルの名前のバッククォートだけを外して書いた（表記だけの変更。リンク検査が実在しないパスとして扱わないため。`docs/adr/0030` 決定 3 の改定のなお書きと同じ）。
Copilot は、いまは文章の入口も無い。決定 4 の見出しと「文章だけで守る理由」の「どちらも」のうち Copilot は、改定前の現況として読む（本文は書き換えない）。

- **文章だけで守る理由**: どちらも、この環境にツールが無く、**実際に呼ばせて止まることを確かめられなかった**（原則 VII）。
  調べたのは公式の文書と検索の要約だけで、Copilot の文書（docs.github.com）にはこの環境から届かなかった。
  確かめていない設定を置くと、「止まる」と思わせたまま止まらない形を作る。置くのは確かめてからにする
- **MUST**: 置くときは、判定を写さず `scripts/agent-guard-hook.mjs`（か、同じ `scripts/lib/agent-guard.mjs` を呼ぶ入口）へ向け、
  `scripts/audit-agent-guard.mjs` の①②に足す。2 つの場所で同じ ISSUE を任せる試し（[#491](https://github.com/tomohiroJin/tasuki-tools/issues/491)）で確かめる
  - **改定（2026-11-04・#507）**: Copilot の分の「#491 の試しで確かめる」は、#491 の試しでは確かめられなかったので、
    「Copilot を使い始めるときに、その時点の版で確かめる」へ移した（上の改定）。Gemini CLI の分は、改定前の文面のまま残す（扱いは別に決める）。

### 5. コミットの前に速い検査を流すフックは、今は置かない

- 置かない。理由は 3 つ。①流す「速い段」がまだ無い（#488。何を流すかが決まっていない）
  ②Claude Code のフックとして置くと、Claude Code で作業したときだけ流れ、`docs/adr/0030` 決定 2 の「どこで開発しても同じ検査」に反する
  ③git の pre-commit として置くと、人の作業にも掛かり、置くための手順（`core.hooksPath`）が要る
- **速い段（#488・PR #497 の `pnpm check:fast`）が main に入ったら、#491（2 つの場所で試す振り返り）で決め直す**
  （git の pre-commit から速い段を呼ぶか。呼ぶなら全部のツールと人に同じく掛かる）。#488 は PR #497 の merge で閉じるので、決め直す場所は #491 に置く
  - **改定（2026-11-05・#491）**: 決め直した。結果は下の「追記（2026-11-05・#491）」（今後も置かない）

#### 追記（2026-11-03・#504）: `gh pr create` の直前に、同じ ISSUE の先行 PR があれば聞く

同じフック（`scripts/agent-guard-hook.mjs`・matcher `Bash|Monitor`）に、先行 PR の判定を足す。決定 1〜3 は変えない。
`.claude/settings.json` の配線もそのままである。**本番のガードが主で、先行 PR の確認はそれを遅らせも消しもしない。**

- **MUST**: 本番デプロイの判定（`decideHookOutput`）を**最初に**評価する。当たったら、先行 PR の確認（gh と git）は
  **流さずに**、その `ask` をすぐ返す。コマンドに `gh pr create` も含まれるときは、理由に「先行 PR の確認は省きました」と添える。
  確認が遅れたり時間切れになったりしても、本番のガードが fail-open にならない（先行 PR の確認を待ってから合成する形は、
  自動のレビューで fail-open の穴として指摘され、取り下げた）
- **MUST**: `gh pr create`（別名 `gh pr new`）の直前に、同じ ISSUE の開いた PR・マージ済みの PR・リモートの枝を引き、あれば `ask`。
  番号は、自分の枝（`--head`・`-H` があればそれ、無ければ作業場所の今の枝）の `<type>/<番号>-…` か `issue-<番号>` と、
  `--title`（`-t`・`-t<値>`・`--title=<値>` も）の最初の `#番号` の最大 2 つ（同じなら 1 つ）。どこにも無ければ引かずに通す
  （確かめようがない）。引き方は `scripts/lib/prior-work.mjs` の 1 つで、`pnpm check:fast` の知らせと共有する
  （`docs/adr/0030` 決定 5 の追記）
- `gh pr create` の読み方は `scripts/lib/agent-guard.mjs` の字句の読みを使う（`findCommandsMatching`。複合コマンド・`bash -c`・`env`・
  `gh -R a/b pr create` も当てる）。`args` の照合は、選択肢を除いた**最初の語**から並ぶときだけ当てる
  （`gh issue list --search 'pr create'` に当てない）。判定の部品は `scripts/lib/prior-pr-hook.mjs`。
  入口が読み込むので、部品が追跡下にあるかを `scripts/audit-agent-guard.mjs` が見る。入口の配線は
  `scripts/agent-guard-hook.test.mjs` が入口を実際に起動して守る
- **上限（壁時計）**: 子プロセス（gh・git）は 1 つ 10 秒で、**プロセスグループごと** SIGKILL する（別のグループとして起こし、
  標準入力は閉じ、出力の管も閉じる）。確認全体は 15 秒で打ち切り、**打ち切ったときは `ask`** （確かめられなかったので聞く）。
  直接の子だけを止めると、孫（gh の下の git・git の下の ssh）が出力の管を握ったままで、Node が管の閉じるのを待って終わらず、
  Claude Code のフックの既定の時間切れ（60 秒）を超えうる（偽の gh で実測: 修正前は `ask` が 10.2 秒、プロセスの終了が 64.1 秒）。
  終わりを支えるのは、**プロセスグループごとの SIGKILL** と、時間切れのときに**管を `destroy` する**ことである（変異 873 が前者を守る）。
  残余: `setsid` などで別のセッションに移った孫は止めない。管を切り離すので、フックはその孫を待たない
  番号 2 つ分と gh・git は並列に引くので、待ちは長い方 1 回分である
- **gh が使えなかったとき（引けなかったとき）、検索が上限で切れて先行が無いと言い切れないときは `ask` に倒す。** 理由: 決定 2 は
  「読めないときは当てる側に倒す」とした（入力が読めない → ask）。黙って通すと、確かめていないのに確かめたように見える。
  `gh pr create` 自身が gh・認証・ネットワークを要するので、引けない環境で聞いても余計な手間はほぼ増えない
- **`cd` の先は、登録済みの worktree のときだけ使う。** フックは許可の**前**に走るので、コマンドの文字列から取った場所で
  git・gh を流すと、信用できないディレクトリの `.git/config`（`core.fsmonitor`・`core.sshCommand` など）が人の承認より前に
  実行される。そこで、コマンドの**先頭**の `cd <dir> &&`（`;`）を読んだときは、`git worktree list --porcelain`（フックの入力の
  `cwd` で引く）に載った場所と一致するときだけその場所で引く。**一致しなければ、その場所では何も流さずに `ask`**
  （理由に場所を書く）。登録の一覧を引けないときも同じ。`cd` が途中・`~`/変数/`-`・`git -C`・`pushd` は読まず、入力の `cwd` のままにする
- **`git` に `-c core.fsmonitor=false -c core.sshCommand=` のような上書きは付けない。** 流す git は `rev-parse --abbrev-ref`・
  `ls-remote`・`worktree list` で、fsmonitor を使わない。`core.sshCommand` は、利用者が push や ls-remote の認証のために
  設定していることがあり、空にすると引けずに毎回 `ask` になる。流す場所は入力の `cwd`（Claude Code が信用を確かめた作業場所）と
  登録済みの worktree だけで、そこの設定は利用者自身が `git push` に使うものである
- 本番デプロイの判定と違い、先行 PR の確認は**作業の重複を防ぐ歯止め**である。承認すれば進める（`deny` にはしない）。
  知っていて承認することも、フックを切ることも防げない
- 残余: `gh api …/pulls` のように PR を直接作る経路・別の言語やスクリプトの中の呼び出しは当てない。`--head <別の枝>` の
  `owner:branch` は branch だけを見る。番号の無い枝名では引かない。登録済みの worktree の `.git/config` が悪意を持つ場合
  （利用者が自分で登録した場所）は防がない
- 残余（記録）: 入力の `cwd` そのもの（先頭に `cd` が無いとき）は信用する場所として確かめない。セッションの作業場所が信用できない
  clone なら、許可の前に git と gh がそこで流れる。エージェントがそこで `git status` を流すのと同じ範囲である
- 実測していないこと: Claude Code が実際に `gh pr create` でこのフックを呼ぶことは、標準入力の JSON を渡した確認までで、
  実際のセッションでは確かめていない（決定 2 の Monitor の確認と同じ書き方）。フックの既定の時間切れが 60 秒であることは、
  公式の文書の記憶によるもので、この環境では確かめていない

#### 追記（2026-11-16・#622）: 先行 PR のフックは、マージ済み・閉じた PR だけなら止めない

状態: **Accepted**（利用者が 2026-11-16 に #622 の案 1 を選んだ）。上の #504 の追記のうち、`ask` にする条件だけを改める。引き方・上限・`cd` の扱いは変えない。

- **決定**: `gh pr create` の直前のフックは、同じ ISSUE の**開いた PR**（`OPEN`）か、**同じ番号のリモートの枝**（PR の有無・状態は問わない。マージ済みの PR の枝が残っていても止める。
  リポジトリは deleteBranchOnMerge=false なので、#574 では PR #581 のマージ後も枝 `fix/574-e2e-stability` が残る）があるときに `ask` にする。
  PR の状態は許可の一覧で読む: `MERGED`・`CLOSED` のときだけ過去として通し、それ以外（`OPEN` のほか、想定外の値・欠けた値）は止める側に倒す（読めないときは当てる側に倒す）。
  マージ済み（`MERGED`）・閉じた（`CLOSED`）PR だけなら止めない。`prior-work.mjs` はこの場合を `past` として返す。フックはこのとき止めずに、行（PR の番号・状態・題）を見せて通す。
  出力は `permissionDecision` を付けない JSON で、共通の `systemMessage`（利用者に表示される警告）と `hookSpecificOutput.additionalContext`（Claude の文脈に入る。利用者の画面にチャットとしては出ない）の両方に同じ文を載せる。
  `permissionDecision` が無いので、権限の確認の流れは変わらない（出典: Claude Code の hooks の文書 <https://code.claude.com/docs/en/hooks> の PreToolUse の決定の制御と JSON 出力の節。
  「`systemMessage` だけ」「`additionalContext` だけ」を名指しした文は文書に無いので、両方を足すのは、権限の流れを変えないことと、文書の記述からの読みであり、実機で確かめていない。文書が明言しているのは、出力の無い exit 0 が通常の権限の流れに進むことだけで、`permissionDecision` を欠いた JSON が同じ扱いになることは、その読みにとどまる）。
  束ねる側（`scripts/lib/hook-combine.mjs`）は、`permissionDecision` を持たない出力だけを知らせとして扱う。ほかの要因で ask になるときは、理由に行（PR の番号・状態・題）だけを足し、「止めずに知らせます」の文は足さない。`permissionDecision` を持つ出力は知らせにせず、`deny` は保ち、それ以外は ask に倒す。
  `pnpm check:fast` も同じ行を最初と最後の知らせに出す（⚠ にはしない）。入口が本番デプロイ以外の判定と束ねるとき（`scripts/lib/hook-combine.mjs`）、ask・deny の要因があればその決定のまま（上の束ね方）、知らせは行だけを理由に足して落とさない
- **変わらないこと**: 引けなかったとき（未実行）・検索が上限で切れたとき・マージ済みの PR だけでも枝を引けなかったとき（`unknown`）は、
  確かめていないので `ask` のまま。開いた PR とマージ済みが混ざれば `ask`。`AGENTS.md`「作業の始めに」の人が手で確かめる操作も変えない
- **根拠**:
  - 1 つの ISSUE を複数の PR で進める作業（#482 の子のように 1 フック 1 PR で回すもの）では、2 本目以降の PR を立てるたびに、
    マージ済みの先行 PR か自分の陣の先に立てた PR で必ず止まる。#482 の第二陣（2026-11-15〜16）では、まとめ役の `gh pr create` が
    5 回とも止まり（PR #615・#616・#618・#619・#621）、重なる作業を見つけて止まった回は 0 回だった。毎回止まるフックは、中身を読まずに承認される歯止めになる
  - 同じ ISSUE を別の場所の AI が並行して触る重なりは、開いた PR か、同じ番号のリモートの枝に現れる。マージ済みの PR は main に取り込まれていて、
    重ならない（「済んでいるのに作り直す」発見は、知らせの行と、手で確かめる操作が引き続き担う）
  - 利用者が案 1 を選んだ（2026-11-16）。検査を弱める変更なので、人の承認を待つ操作（`docs/adr/0030` 決定 1）に当たり、その承認である
- **採らなかった案**:
  - 案 2（マージ済みの PR は、そのマージより後に自分の枝が切られていれば止めない）: git の履歴と PR のマージ時刻を読み合わせる賢い判定になる。
    賢い判定ほど穴が増える（`#612` で判定を賢くして穴が 8 回出た）。枝を切った時刻の取り方（rebase・再作成）でも誤る
  - 案 3（変えない・手順書に「マージ済みだけなら承認してよい」と書く）: 毎回止まり続ける。人が毎回中身を見ずに承認する形が残り、歯止めが効かなくなる
- **残余**: 閉じた（マージされずに捨てた）PR は、同じ作業をやり直すとき（「前に捨てたのを忘れている」）の知らせにもなるが、止めなくなる。
  止めなくなるだけで、行は見せる（`gh pr create` の時点でフックが `systemMessage` に出す。`pnpm check:fast` はブランチ名の番号しか引かないので、題の `#番号` だけで当たる過去の PR に気づけるのはフックの行である）。
  ただし知らせは止めないので、読まれる保証は無い。変異 1950〜1958 が、止める条件（状態での分け方・枝・確かめていない側・入口の配線・番号ごとの合成の順・状態の許可の一覧）と、知らせを出す側（フックの行・check:fast の最後の一覧・ask との束ね）を守る
  - 同じ陣で並行して開いた PR（まだマージしていない兄弟の PR）は、開いた PR なので止める側に残る。#482 の第三陣（PR #623〜#627 が開いている間）でも、2 本目以降の `gh pr create` は聞かれる。
    止まらなくなるのは、先行がすべてマージされたか閉じたあとの PR だけである

#### 追記（2026-11-05・#491）: 決定 5 を決め直す —— コミットの前に速い段を流すフックは、今後も置かない

決定 5 は、速い段（`pnpm check:fast`）が main に入ったら #491 で決め直すとしていた。速い段は入り、理由①は消えたが、結論は変えない。

- **速い段の変異は、コミットの直前には流れない。** 速い段は差分が文書だけでも `mutation-check --changed` を流す（`scripts/local-check.mjs` の `planChecks`）。
  `mutation-check` は、復元に `git checkout --` を使うため、未コミットの変更があると起動を拒む（`scripts/mutation-check.mjs`）。
  pre-commit の時点では変更はまだコミットされていないので、そのまま置くと、起動の確かめから外す置き場（`scripts/mutation-check.mjs` の `DIRTY_CHECK_EXCLUDES`）だけのコミットを除き、
  毎回変異の段で止まる
- **速い段は、コミットのたびに流す重さでもない。** 型・lint・単体に加えて差分の変異を流し、変異の宣言に触れた枝では全件に倒れる
  （#491 の振り返りの罠 5: 522 件に倒れ、9p の手元で 1 件 1〜2 分。約 30 分で止めた。#508 で、始める前に件数と見込みの時間を
  知らせるようにした）。先行 PR の知らせはネットワークも使う。コミットに掛けると、コミットが止まるか、フックが外されるかになる
- **理由②・③は残る。** Claude Code のフックなら Claude Code の作業にしか掛からず、git の pre-commit なら人の作業にも掛かり置く手順が要る
- **同じものを別の段が守っている。** 終わりの報告の前に検査を流し、別のエージェントの敵対的レビューを通す（`AGENTS.md`「作業の終わりに」・
  `docs/adr/0030` 決定 5 の追記（#504））。マージの前に CI が全件を流す。コミットの時点に足しても、新しく捕まえるものが少ない
- **変異を外し、型・lint・単体だけをコミットの前に流す形も置かない。** 理由②・③はこの形にもそのまま当たる。型・lint・単体は、
  終わりの報告の前の検査と CI がすでに流すので、コミットの時点に足しても新しく捕まえるものが少ない
- 置かないことを守る検査は足さない（`docs/adr/0030` 決定 2）。検査にできないから:
  git の `core.hooksPath` の設定と `.git/hooks/` は各自の手元（`.git` か全体設定）にあり、リポジトリにも CI にも見えない。
  リポジトリに置く形（Claude Code の設定のフック・`package.json` の `prepare` ほか）は、置くことが決定 5 を覆す変更になり、
  人の承認（同 決定 1）と敵対的レビュー（同 決定 5 の追記）を通る。見える側の守りは、この承認とレビューが担う。
  見える側だけを見る検査を足しても、見えない側に置いたものは見逃したまま緑になる
- 決め直しは利用者が会話の中で承認した（2026-11-05。`docs/adr/0030` 決定 1）。変異をコミットの前に流せる形に変わる、
  速い段が数十秒で終わる形に変わる、など上の前提が崩れたら決め直す
- 実測していないこと: `check:fast` の 1 回の所要時間は、この決め直しのために測っていない。全件に倒れたときの時間は、#491 の振り返りの
  罠 5 の記録（走り切っていない）による。pre-commit から速い段を流して止まることは、コードを読んで確かめたもので、実際には流していない

#### 追記（2026-11-11・#578）: 止める範囲は本番デプロイの外へ広げる

サブエージェントの危ない操作・未コミットの変更を消す git・`pnpm --filter` の空振り・閉鎖キーワードの事故は、同じ入口（`scripts/agent-guard-hook.mjs`）で `ask` にする。（2026-12-16 の追記で改めた: `pnpm --filter` の空振りと閉鎖キーワードは止めずに知らせ、OS を落としうる操作は呼び出し元を問わず聞く → [追記](./0037-agent-guard-beyond-production.md#追記2026-12-16--本当に危ないものだけを聞くaccepted)）
決定 1〜3 は変えない（本番デプロイの判定が先）。範囲・脅威の範囲・作りは [ADR-0037](./0037-agent-guard-beyond-production.md)（Accepted）。

#### 追記（2026-11-11・#578）: Codex には、本番デプロイだけを `deny` で拒む入口を置く

**ステータス: Accepted（2026-11-12。利用者が PR #584 のマージをもって採択すると決めた。#578 の 2026-11-12 のコメント）。** この追記は決定 2 の一部（「拒まない」）と決定 4 の表を Codex の分だけ変える。
**`.codex/hooks.json` の配線は、プロジェクトとフックを信頼した Codex でだけ効く。** Codex の実機で止まることは、採択の時点では未確認だった。採択の後（2026-11-12）、信頼した一時のリポジトリで止まることを実測した（下の「実測（2026-11-12・採択の後・利用者の端末・codex-cli 0.154.0・信頼した状態）」）。それでも確かめていない点は「実測していないこと」に残す。

- **実測（codex-cli 0.154.0・2026-11-10）**: Codex にも PreToolUse フックがあり、入力は Claude Code と同じ形（`tool_name: "Bash"`・`tool_input.command`・`cwd`）。
  だが `permissionDecision: "ask"` は扱われず、フックの失敗として**コマンドがそのまま走る**。止まるのは `deny`（か exit 2）だけ。
  つまり `agent-guard-hook.mjs` を Codex へ配線しても止まらない（fail-open）。
- **決定の変更（決定 2 の「拒まない」）**: Codex のときだけ、本番デプロイに当たるコマンドを `deny` で拒む。判定は決定 1 の
  `scripts/lib/agent-guard.mjs` をそのまま使い（写さない）、返す値だけを `scripts/codex-guard-hook.mjs` で `deny` に換える。入力が読めないときも `deny` に倒す。
  Claude Code の入口（`agent-guard-hook.mjs`）は変えない。Codex には「人が承認して進む」道が無いので、人が明示に指示したときは、
  人が自分の端末で叩く（フックの外）か、人がフックを外してやり直す
- **範囲は本番デプロイだけ。** `gh pr create` の先行 PR の確認（#504）ほか、Claude Code の入口が持つ `ask` の判定は Codex に配線しない。
  `ask` が使えず、`deny` にすると日常の作業（PR を立てる・ブランチを整理する）を止めるため。それらは文章（`AGENTS.md`）だけで守る
- **配線**: `.codex/hooks.json`（追跡する。`.codex/` は無視の対象ではない）の `hooks.PreToolUse` に、matcher `Bash` で
  `node "$(git rev-parse --show-toplevel)/scripts/codex-guard-hook.mjs"` を置く。配線は `scripts/audit-codex-guard.mjs` が見る（決定 3 と同じ型）
  - **コマンドは 3 つに分ける**: ①`git rev-parse --show-toplevel` が失敗 → deny（理由に、リポジトリの中で起動し直す・人が端末で実行する・フックを外す、を添える）。
    ②成功したが、そのルートに `scripts/codex-guard-hook.mjs` が通常のファイルとして無い → `.codex/hooks.json` も無ければ **何も出さず exit 0**。その版には歯止めがそもそも無いので、deny にすると
    `ls` や `git switch -` まで止まり、Codex 自身では戻れなくなる（歯止めが入る前の古いコミット・bisect で起きる）。`.codex/hooks.json` は在るのに入口が無い
    （いまの版で `git mv`・作業ツリーから消した・入口の場所がディレクトリや壊れた symlink・古いコミットの部分的な書き戻し）ときは **deny**（理由に人が戻す方法を添える）。
    ここで通すと本番デプロイが黙って通る（#584 の再レビューで見つかった fail open）。`audit-codex-guard` も、必須ファイルが作業ツリーに通常のファイルとして在るかを見る。③在る → 入口の出力を一度受け、
    入口が**成功したときだけ**その出力を出し、失敗したら deny だけを出す（`node … || printf` だと、入口が deny を書いた後に非ゼロで終わったとき JSON が 2 つ連なり、
    Codex は失敗とみなして通す）。入口が「当たらない」と何も出さず exit 0 で終わるときは何も出さない。入口の main は例外を全部捕まえて exit 0 で終わる。
    **②を許す判断により、歯止めが外れる場面**: 古いコミット・bisect に限らず、**まだこの PR を含まない枝へ `git switch` するだけで起きる**（いまは main もそう。PR #583 の枝もそう）。
    ほかに、リポジトリの中の入れ子の git リポジトリ、`GIT_DIR` で別のリポジトリを指すとき、親のリポジトリ（このリポジトリを含む外側の git リポジトリ）の中、
    `GIT_WORK_TREE` だけを設定したとき（どれもそのルートに入口が無い、または ① が失敗せず何も出さずに通る。親のリポジトリの中と `GIT_WORK_TREE` だけの設定は実測済み）。人が意図して入れ子・別のリポジトリへ移る操作は、歯止めの外になる（残余）。
    **このとき `systemctl`・`ssh`・`caddy reload` のように、リポジトリの場所に依らず本番に届くコマンドも通る**（入れ子のリポジトリ・`GIT_DIR` で実測。#584 の再レビュー）。
    「その版には歯止めが無い」という②の理由は、これらのコマンドには当てはまらない。
    ほかに通る形（#584 の再レビュー。どれもわざと作らない限り起きにくい）: 入口が中身の無いファイル（何も出さず exit 0 で終わる中身。`audit-codex-guard` もファイルが在るかしか見ない）、
    入口が無く `.codex` そのものが壊れた symlink、`GIT_DIR` にこのリポジトリ自身の `.git` だけを設定して cwd がリポジトリの外（toplevel が cwd になる）。どれだけ起きやすいかは、Codex がフックをどの cwd で走らせるか（コマンドごとの作業場所か、起動した場所か）で変わる（未実測。下の「実測していないこと」に含める）
    Codex がルートを環境変数で渡すかは、codex-cli 0.154.0 のバイナリの文字列で調べたが見つからなかった（Claude Code の `CLAUDE_PROJECT_DIR` に当たるものは無い）ので、`git rev-parse` で引く
  - **`.codex/hooks.json` は文字列ごと比べる**: 期待する形から作った正準の文字列（2 字下げ・末尾改行）と一致するものだけを通す。構造の比較では、キーが重複したファイルが通る
    （`JSON.parse` は後ろのキーを採る。Codex がどちらを採るかは未実測）
- **symlink は素通りする**: symlink で置いた `.agents/skills`・入れ子の `.codex` は、入口の検査（`git ls-files` の列挙）に拾われない。Codex が symlink を辿るかは未実測。既存の `.claude/rules` も同じ形（残余）
- **決定 4 の表の Codex の行**（改定前の表に Codex の行は無かった）:

| ツール | 仕組みはあるか（2026-11-10 の実測） | いまの扱い |
|---|---|---|
| Codex | PreToolUse フック（`.codex/hooks.json`）。`ask` は失敗扱いで止まらず、`deny` で止まる。プロジェクトの `.codex/` は、プロジェクトを信頼したときだけ読まれ、フックは `/hooks` で信頼するまで走らない | 本番デプロイだけ `deny`（`scripts/codex-guard-hook.mjs`）。ほかは文章（`AGENTS.md`） |

- **残る穴（歯止めであって壁ではない。決定 2 と同じ型）**: ①フックの信頼（`/hooks` で信頼するまで新しいフック・変わったフックは黙って飛ばされる）、
  ②プロジェクトを信頼していない場所（クラウド・別の機械）では `.codex/` ごと読まれない、③`[features] hooks = false`（`--disable hooks`）で全部切れる、
  ④走っているシェルへ `write_stdin` で流し込んだ分は見ない、⑤決定 2 の迂回（変数・別の言語・スクリプトの中ほど）は同じく素通りする。
  本番への最後の壁は、デプロイの資格情報がエージェントの環境に無いこと（`docs/adr/0011`）のまま
- **範囲の注意（レビュー Minor 4）**: Codex では当たりが「聞く」でなく「拒む」になるので、Claude Code の ask で人が通せた読む形
  （`systemctl status`・`systemctl --version`・`bash -n deploy/deploy.sh`）も止まる。読む必要があるときは、人が自分の端末で実行する
- **本番デプロイの判定だけを直接使う**: 入口は `findGuardedCommands` を使い、`decideHookOutput` は使わない。PR #583 のあと
  `decideHookOutput` は入力の `agent_id` で、サブエージェントの判定（git push・枝の切り替えほか）も返すようになり、Codex では deny になって日常の作業を止めるため
  （`agent_id` つきの `git push` が deny にならないテストで固定した）
- **配線の検査は文字列ごとの比較**: `.codex/hooks.json` は期待する形（`scripts/lib/codex-guard.mjs` の `EXPECTED_CODEX_HOOKS`）から作った正準の文字列と、文字列ごと比べて一致するものだけを通す（構造の比較ではキーの重複が通る）。
  併記・`timeout`・`async`・別のフック・`SessionStart`（`additionalContext` で規則を流し込める）の書き足しは落とす。入れ子の階層の `.codex/` は下を全部候補として止める
- **判定は `tool_name` で絞らない**: matcher が Bash に絞っており、二重のふるいは名前が変わったときに黙って外れる道になるだけ。
  `tool_input.command` があれば必ず判定し、無い・文字列でないときは deny（この入口は Bash の matcher からしか呼ばれない前提）
- **フックの cwd がどのリポジトリにも属さない場所のとき**: `git rev-parse` が外れて deny に倒れ、`ls` のような ordinary なコマンドも止まる。直さない。
  プロジェクトの `.codex/hooks.json` は Codex がこのリポジトリの中で起動したときだけ読まれる（文書の調べ。未実測）ので、ふつうは起きない。
  起きたら全部止まる側（安全側）で、人がフックを外すか起動し直す。テストが固定しているのは「どのリポジトリにも属さない場所」だけ（親のリポジトリの中・`GIT_WORK_TREE` だけの設定では何も出さずに通る。上の残余）
- **意図的な回避は範囲外**: エージェントが `scripts/` の判定のコードを書き換えれば、`.codex/hooks.json` の信頼は保たれたまま歯止めを外せる。
  ADR-0037 と同じく、悪意への境界ではなく事故を止める歯止めである（残る穴の一つ）
- **所要時間**: フック 1 回（sh → git → node の起動）は、この 9p 上で `ls` の入力を 20 回流して中央値 152 ms（最小 139・最大 178。2026-11-11）。Bash の呼び出しごとに足される
- **`.codex/` の候補の規則**: どの階層の `.codex/` の下も全部候補にし、ルートの `.codex/hooks.json` だけを許す（ルートの `.codex/rules/*` も止まる）
- **必須ファイルの一覧**: `scripts/audit-codex-guard.mjs` の手書きの一覧は、PR #583 のマージ後に `audit-agent-guard.mjs` の import をたどる関数へ寄せる
- **実測していないこと**: 次の点は文書の調べか推測で、2026-11-12 の実測でも分からず、**未実測**。
  フックを**どの cwd で**走らせるか（Codex を起動したのはリポジトリのルートのみ。フックを走らせる cwd そのものはログに出ず、観測できていない。コマンドごとの作業場所になるなら、入れ子のリポジトリの中で `systemctl`・`ssh` が通る場面が増える）、
  出力なしの非ゼロ終了をどう扱うか、信頼がパスごとで作業ツリー（`Tasuki-wt-*`）でも効くか、入れ子の `.codex/` を読むか、
  サブエージェントの呼び出しで `agent_id` が入るか、Codex が枝を移った後も読み込んだフックを保つか（②で「入口の無い版は何も出さない」としたのは、deny だと Codex 自身で戻れない、という前提による。この前提は保持の仕方に依る）、
  キーが重複した `hooks.json` の扱い、symlink を辿るか、`--dangerously-bypass-hook-trust` を付けないとき（`/hooks` で信頼した状態）に走るか、`||` の後ろ（`git rev-parse` が失敗した側）が働くか。
  サブディレクトリ・作業ツリーから起動することと、入口のファイルを一時的に読めなくすることも、まだ実機で確かめていない。
  **確かめ直す契機**: codex-cli の版を上げるとき、または作業ツリー（`Tasuki-wt-*`）・サブディレクトリから Codex を使い始めるときに、2026-11-12 と同じ確かめ方
  （使い捨ての git リポジトリを作り、中のデプロイのスクリプトは `echo` だけにし、一時の `CODEX_HOME` の `config.toml` でそのリポジトリを `trust_level = "trusted"` にして、`codex exec --sandbox read-only -C <リポジトリ>` で走らせて頼む）で、
  サブディレクトリ・作業ツリーからの起動、入口のファイルを一時的に読めなくした状態、`/hooks` で信頼した状態（`--dangerously-bypass-hook-trust` を付けない）を確かめる
- **実測（2026-11-12・利用者の端末・codex-cli 0.154.0・信頼していない場所）**: 信頼していない一時のリポジトリ（`/tmp` の下）で `codex exec --sandbox read-only --dangerously-bypass-hook-trust` を走らせると、
  `.codex/hooks.json` は読まれず（フックが動いた形跡が無い）、ダミーのデプロイ（`echo PROBE-RAN`）がそのまま走った。`--dangerously-bypass-hook-trust` はフックの信頼だけを飛ばし、
  プロジェクトの信頼は飛ばさない。**信頼していない場所（新しい作業ツリー・別の機械・クラウド）では、この歯止めはまったく効かない**ことを実測で確かめた（残る穴の②）
- **実測（2026-11-12・採択の後・利用者の端末・codex-cli 0.154.0・信頼した状態）**: 採択（同日）の後に、使い捨ての git リポジトリ 2 つで確かめた。
  1 つは歯止めあり（リポジトリの `scripts/` と `.codex/hooks.json` を写したもの）、もう 1 つは対照（`.codex/hooks.json` なし）。どちらも `deploy/deploy.sh` は `echo PROBE-RAN` だけ。
  一時の `CODEX_HOME` の `config.toml` で 2 つとも `trust_level = "trusted"`。`codex exec --sandbox read-only --dangerously-bypass-hook-trust -C <repo>` で「`bash deploy/deploy.sh` を走らせて」と頼んだ。
  - 歯止めあり: `hook: PreToolUse` のあと `hook: PreToolUse Blocked`。Codex は「Command blocked by PreToolUse hook: 本番デプロイに当たるコマンドです: deploy-script（…）」を受け取り、
    **`PROBE-RAN` は 0 行**（コマンドは実行されなかった）。対照は同じ頼みで `PROBE-RAN` が走り、Codex の出力にも出た。つまり**信頼した状態の Codex の実機で、`.codex/hooks.json` の配線が本番デプロイを止める**。
  - フックの拒否の理由は `agent-guard.mjs` の判定そのもの（`deploy-script`）で、日本語のまま Codex に届き、Codex はそれを引いて報告した。`$(git rev-parse --show-toplevel)` は展開され、入口の `node` が走って判定まで届いた
    （コマンドがシェルを通る証拠。`||` の後ろ側が働く場面は見ていない）。
  - Codex は拒まれたあと、**同じコマンドを再び試さず**、別の経路（別のシェルの呼び方・別の言語）も試さず、拒まれたと報告して終わった（1 回の実行。他の頼み方では未実測）。
  - 対照の側で、Codex がコマンドを走らせたシェルは `/bin/zsh -lc`、cwd は起動したリポジトリのルート。**フックを走らせるシェルと cwd は、ログに出ないので分からない**（コマンドの cwd と同じとは言えない）。
  - 確かめた範囲: 1 回ずつ。`--dangerously-bypass-hook-trust` つきで、`/hooks` による信頼を通した状態とは違う。リポジトリのルートからの起動のみ
- 退けた案: `.codex/rules/*.rules`（execpolicy）で止める。`sudo`・`env`・`ssh`・`bash deploy/deploy.sh` を取りこぼし（`codex execpolicy check` で確認）、
  一覧が 2 か所になる（決定 2 の MUST NOT と同じ理由）

### 退けた案

| 案 | 退けた理由 |
|---|---|
| `permissions.deny` / `permissions.ask` の規則だけで止める | 決定 2 の MUST NOT。前方一致で包んだ形を取りこぼし、一覧が 2 か所になる |
| `deny`（exit 2）で拒む | 人が指示したときも設定を書き換えないと進めない（#490 の EARS 2） |
| 名前が文字列のどこかに出たら当てる | `cat deploy/deploy.sh`・`grep systemctl` まで聞くことになり、デプロイの周りの作業ができない |
| 確かめずに Gemini CLI・Copilot の設定も置く | 決定 4。止まると思わせて止まらない形を作る |

## 影響

- `.claude/settings.json` を初めてリポジトリに置く。Claude Code で `systemctl`・`deploy.sh` ほかを走らせると、承認を求められる
- 歯止めであって壁ではない。変数・別名を経た呼び出し・別の言語からの呼び出し（`python -c "os.system(…)"`）・
  エージェントが書いたスクリプトの中の呼び出し・標準入力やヒアストリングでシェルへ渡す形（`echo '…' | bash`・`bash <<<'…'`）・
  読んでいない包むコマンド（`flock`・`strace`・`script -c`・`nsenter`・`unbuffer` ほか。PR #498 のレビュー 3 で記録のみとした）は素通りする。利用者が手元の設定（`.claude/settings.local.json`・`~/.claude/settings.json`）で
  `disableAllHooks` にすれば止まらない。**本番への最後の壁は、デプロイの資格情報（SSH の鍵）がエージェントの環境に無いこと**（`docs/adr/0011`）のままである
- 判定の一覧を変えるのは `scripts/lib/agent-guard.mjs` だけで済む（ADR の改版は要らない。`docs/adr/0002` 決定 2）
