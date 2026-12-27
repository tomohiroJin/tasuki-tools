# ADR-0037: AI の事故を止める歯止めを、本番デプロイの外へ広げる

- **ステータス**: Accepted（2026-11-12。利用者が PR #583 のマージをもって採択すると決めた。#578 の 2026-11-12 のコメント）
- **関連**: [#578](https://github.com/tomohiroJin/tasuki-tools/issues/578) /
  [ADR-0032](./0032-agent-guard-for-production-commands.md)（本番デプロイの歯止め。この ADR は決定 1 の「止める範囲」を広げる） /
  [ADR-0030](./0030-ai-driven-development-operations.md)（決定 1・2・5） /
  [ADR-0011](./0011-threat-model-and-data-classification.md)（資格情報の分類）

## 背景

ADR-0032 は、`AGENTS.md`「人の明示の指示か承認を待つ操作」のうち**本番デプロイ**だけを、PreToolUse フックで人に聞くと決めた。
#578（メモリの棚卸し）で、繰り返し起きた事故のうち文章だけで守っているものが見つかった。どれも本番デプロイではないので、
ADR-0032 の範囲の外にある。

- サブエージェントが `git push`・`gh pr merge`・枝の切り替え・`git reset --hard`・`git worktree remove`・`kill`/`pkill` を走らせ、
  まとめ役の枝・作業ツリー・利用者の dev サーバーが壊れた（メモリ「サブエージェントにプロセスと枝を触らせない」「サブエージェントにマージさせない」）
- `git checkout -- <path>`・`git restore`・`git stash` で、別のエージェントや自分の未コミットの変更が消えた
- `pnpm --filter @tasuki/tasuki-sync`（実在しない名前）が 0 件に当たり、何も走らずに緑になった
- 閉鎖キーワードの事故が両方向にある。バッククォートで囲むと効かず、説明のつもりで地の文に書くと squash マージで ISSUE を勝手に閉じる
- 構造監査の合否の無い指標は、悪くなっても監査が緑のままで、後退に誰も気づかない

## 決定

### 1. サブエージェントの呼び出しは、フックの入力の `agent_id` で見分ける

- **実測**（2026-11-11・Claude Code 2.1.321・`claude -p --setting-sources ""` に確かめ用の PreToolUse フックだけを渡し、入力をそのまま書き出した）:
  サブエージェント（Agent ツールで起こした `general-purpose`）の中の Bash 呼び出しの入力には `agent_id`（例 `aa2c43bc26cb36705`）と
  `agent_type`（例 `general-purpose`）がある。まとめ役（メインのセッション）の同じ Bash 呼び出しの入力には**どちらも無い**。
  そのほかの項目は同じ（`session_id`・`transcript_path`・`cwd`・`permission_mode`・`tool_name`・`tool_input`・`tool_use_id`・`effort`）
- **MUST**: `agent_id` が空でない文字列のときだけ「サブエージェントの呼び出し」と扱う。無ければ（まとめ役・人の端末）止めない
- 残余: `agent_id` を持たない形で呼ばれるサブエージェント（将来の版・チームメイトの形）は見分けられない。版が変わったら実測し直す

### 2. サブエージェントからの次の操作は `ask` で人に聞く

`git push`・`gh pr merge|close`・`git switch`・`git checkout`（`--` の後ろに pathspec が無い形・`-b`/`-B`/`--orphan`/`--detach` の形＝枝の操作）・
`git reset --hard`（`--h` などの省略形も）・`git worktree remove`・`kill`/`pkill`/`killall`。

- 一覧の正本は `scripts/lib/agent-guard.mjs` の `SUBAGENT_GUARDED_COMMANDS`（ADR-0032 決定 1 の `GUARDED_COMMANDS` と同じ置き場・同じ読み方）。
  本番デプロイの判定が先で、当たらなかったときだけ見る
- 入口の束ね方（`scripts/lib/hook-combine.mjs`）: 本番デプロイに当たったときだけ他を省いて返す（ADR-0032）。それ以外は、判定（サブエージェント・未コミットの変更・`pnpm --filter`・閉鎖キーワード・先行 PR）ごとに try を分け、**投げた判定は `ask`（判定に失敗しました）に倒し**、当たった理由を**全部まとめて**出す（先に返して後を捨てない・通る側に倒さない。PR 2 のレビュー I1・/code-review 583 の 3・4）
- **迷う形は聞く**: 危ない操作の名前（`push`・`merge`・`kill` ほか）が文字列にあるのに、宣言で読み切れず、
  許可リストの「読むだけ・記録するだけ」（`grep`・`git log`・`git commit -m …`・`gh pr view` ほか。`isTameCommand`）でも
  単純な安全な形（`git checkout [<rev>] -- <path>`・`git reset` の `--soft`/`--mixed`・`git worktree add|list`）でもなければ `ask`

背景の事故の型に合わせ、次も一覧に足した: 枝の削除・改名・付け替え（`git branch -d/-D/-m/-M/-f/-c/-C`。一覧・現在の枝・作成〈`git branch <名前> [<開始点>]`〉は通す。**上流の付け替え**〈`-u`・`--set-upstream-to`・`--unset-upstream`〉と `--edit-description` は通す形に含めない）、プロセスを止める別の道（`npx|bunx|pnpm dlx kill-port`・`fuser -k`・tmux の停止〈サブコマンドが `kill` で始まるもの〈`kill-server`・`kill-session`・`kill-window`・`kill-pane`・別名 `killw`・`killp`・前方一致の省略〉・`send-keys`〈別名 `send`〉の `C-c`・`^C`・`C-\`・`respawn-pane|respawn-window` の `-k`〉）、GitHub への書き込み（`gh api` の GET 以外・フィールド付き。**ただし** `-X GET`／`--method GET` を明示したフィールド付きの検索は読む形として通す。`gh api graphql` は query でも聞く（POST で、`mutation` の語を部分文字列で判定すると、シェルが渡す文字列との食い違い〈`$'…'`・波括弧の展開・バックスラッシュ〉で素通りしうるので、判定を賢くせず狭くした）。`--input`・方法が不明は聞く、`gh pr review --approve|--request-changes`）。**`git merge`・`git rebase`・`git commit --amend` は足さない**（実装役が自分の枝でふつうに使うので、聞くと日常の作業を止める。他人の枝・main へのそれらは push とマージの歯止めが守る）。

### 3. 未コミットの変更を消す git は、変更があるときだけ `ask`（許可リスト・fail closed）

`scripts/lib/discard-guard.mjs`。対象は `git checkout -- <path>`・`git restore`・`git stash`・`git reset --hard`・`git clean`・`git switch -f`、`git rm -f`・`git mv -f`・`git checkout-index -f`・`git read-tree --reset/-u`・`git submodule … --force`・`git worktree … -f`（`git help -a` の下位コマンドを洗った。候補の語の一覧は `scripts/lib/agent-guard.mjs` の `OPERATION_WORDS` が唯一の置き場）。`merge`・`pull`・`rebase`・`apply` は変更があると git 自身が拒むので含めない。シェルが展開する pathspec（`{a,b}`・先頭の `~`）は展開前の文字では確かめられないので聞く。

- 許可リストの「おとなしい形」（サブエージェントの受け皿より前で通す形）は、先頭に環境変数の代入が無く、git の全体の選択肢が `-C <dir>` だけの `git branch`（一覧・作成）、`fuser`（`-k` 無し）、`gh pr review` の決めない形、`gh api` の読む形だけ。`cat > <パス> <<[ ]'TAG'`・`cat <<[ ]'TAG' > <パス>`（前に `mkdir -p <パス> &&` を置いてよい。パスは引用符・`$`・区切りを含まない）の本文も文章として扱う。**ただし終端の行の後ろに何も続かないときだけ**（書いたスクリプトを同じコマンドで `bash x.sh` と走らせる形は、本文も隠さず判定する。`git branch` の `--format <値>`・`--column`・`--abbrev` は読む形）。前の行が `\` で終わる行（継続）は決まった形として隠さない
- ヒアドキュメントの本文は、**データとして使われる形**（消費者が `cat`・`<<` が引用符とコメントの外・終端の語が引用符つきか本文に `$(`・バッククォートが無い。`git commit -m "$(cat <<'EOF' …)"`）だけ文章として隠す。
  `bash <<EOF`・パイプで渡す形・終端の後ろに続く行・引用符の中の `<<` で、本文に危ない操作の名前があれば読めないとして聞く
- 「読むだけ」の許可リストの `git branch`・`git fetch` は、枝・参照を消す・動かす形（`-d/-D/-f/-m`・`--prune`）を除く
- 作りは**許可リスト**: ①候補（`git` と対象の下位コマンドの語が文字列のどこかにある）→ ②読むだけ・記録するだけなら通す →
  ③**確かめてよい単純な形**（単一のコマンド・先頭が `git`・全体の選択肢なし・既知の少数の選択肢）だけ `cwd` で未コミットの変更を見て、あれば `ask`・無ければ通す →
  ④**それ以外の候補は全部 `ask`**（「形が単純でないので確かめられない」）。確かめ自体が失敗しても `ask`。
  禁止の形を数え上げる作りは、`cd`・`GIT_DIR`・`-c core.worktree`・入れ子の文字列・省略形ほか、3 回の敵対的レビューで穴が尽きなかったので退けた
- （追記・#612・2026-11-14 利用者の承認）③の単純な形に 2 つを足す。いずれも、変更を見て、あれば `ask` するのは同じ:
  - 先頭の `git -C <リテラルのパス>` が **1 つだけ**の形は、そのパスを（`cwd` からの相対なら解決して）作業ツリーとして確かめる。
    兄弟の作業ツリー（`Tasuki-wt-*`・`Tasuki-review-*`）は Claude Code の作業ディレクトリの外にあり、`cd` が次の呼び出しに残らないので、`-C` を書くしかない。
    `-C` が 2 つ以上・ほかの全体の選択肢・`$`・先頭の `~`・波括弧の展開がある形と、`-C` の先が実在するディレクトリでない形（グロブ `../wt-6*` ほか、シェルが展開する語）は、今までどおり④で聞く。
    `git checkout <1 語>` の語が `^`・`~` を含む（zsh の extendedglob の否定・除外。`^b.ts`・`src/^b.ts`・`*.ts~b.ts`。git の pathspec の字ではないので `git status` で確かめても当たらない）ときは、
    `~<数>` の接尾辞の形（ref に使える字だけの名前の後ろ。`HEAD~1`・`origin/main~3`）で、前の部分が実在するパスでないときを除いて、確かめずに聞く（`*.ts~1`・`a.ts~1`・`a.t^x`・`main^` は聞く。`^` は途中でも否定になるので、どこにあっても聞く）。
    聞きすぎ（`git checkout main^`）は決定 7 の許容範囲。判定を賢くすると穴が出続けた（自動のセキュリティレビューで 3 回）ので、許可リストに倒した。
    さらに 1 語に使える字そのものを許可リストにした（ref とパスの字・`@{-1}`・`~`・git もグロブとして読む `*?[]`。先頭の `=`〈zsh の =cmd〉と、どこにあっても `^`・`#`・`(`・`|` は聞く）。
    `checkout -- <path>`・`restore <path>` の pathspec の語に zsh だけが展開する字（`#`・`^`・`|`・`(`・`~`、先頭の `=`）があるときも聞く（5 回目の敵対的レビュー。main からの穴）。
    `<` を含むコマンド（入力のリダイレクト・zsh の数の範囲 `file<1-9>.ts`）は単純な形にしない（4 回目の敵対的レビュー）。Claude Code のシェルは extendedglob を無効にして起動する（2026-11-15 に `setopt` で確かめた）が、利用者のシェルの設定には依らない。
    同じ理由で、`git checkout <1 語>` の語がグロブ（`*`・`?`・`[`。git の pathspec も同じ字をグロブとして読む）を含むか `:` で始まる（魔法の pathspec `:/a.ts`）ときは、文字どおりに実在しなくても枝とみなさず、パスとして変更を確かめる（敵対的レビューで、main からあった穴として見つかった）。`cd x && git …` を読む形は**足さない**（上の理由のとおり）。
    サブエージェントの「単純な安全な形」（決定 2）は `-C` を読まないまま（2026-12-16 の追記で改めた: `-C` を 1 つ読む → [追記](./0037-agent-guard-beyond-production.md#追記2026-12-16--本当に危ないものだけを聞くaccepted)）
  - 残余（#612 の /code-review）: 作業ツリーから消した追跡下のファイルを `git checkout <その名前>` で戻す形は、名前が実在しないので枝とみなして聞かない（消した変更だけが戻る。main からある形）
  - `git checkout --detach [<rev>]`・`git switch --detach|-d [<rev>]`・`-q` つきの `switch` は、git 自身が上書きを拒む枝の操作として通す（`-f`・`-m`・`--discard-changes` があれば聞く）
  - 実測（2026-11-12〜11-14 のトランスクリプト）: この判定の「形が単純でない」で止まった Bash は 117 件。1 行の連鎖 59 件のうち 29 件は分けるだけで通り、分けても止まる部分 32 か所のうち 21 か所がこの 2 つ（`checkout --detach` 18・`-C` 2・`switch -q` 1）だった。残りの書き方（つなぎ書き・heredoc で書いて同じ呼び出しで走らせる形）は判定を変えず、手順書で避ける（#612 の 2 本目）
- 手順書の往復（`docs/guides/procedures/adversarial-review.md` の `git checkout origin/main -- <テスト>` → `git checkout HEAD -- <テスト>`）を止めないため、
  `checkout`・`restore` は**作業ツリーの未コミットの変更（index との差）だけ**を見る。1 回目で index に載った変更は、2 回目では変更に数えない。
  `stash`・`reset --hard` は index の変更も見る
- path 指定の `checkout`/`restore` は、同じ名前の追跡外のファイル（ignore されないもの）も変更に数えて聞く。**残余**: `.gitignore` の対象のファイルを上書きする形は聞かない
- 追跡外のファイルを数えるのは **rev つきの形**（`git checkout <rev> -- <path>`・`git restore --source <rev>`）だけ。rev の無い `checkout -- .`・`restore .` は index から戻すので追跡外に触れない。理由の文は「追跡外のファイルを上書きします」と「未コミットの変更があります」で分ける
- 残余: rev つきの `checkout` が、rev の側に無い名前の追跡外のファイルでも聞く（追跡外の同名ファイルがあるだけで、上書きされるか分からないので聞く側に倒れる）
- 残余: ステージ済みだけの変更を `git checkout <rev> -- <path>` が上書きするときは聞かない。
  `docs/guides/procedures/mutations.md` の `git checkout -- <壊したファイル>` は、壊したファイルに未コミットの変更があるので**聞かれる**（意図した破棄なので承認する）。
  （追記・#603: 手順書の戻し方は、壊す前に `git add` で index に載せ、作ったパッチを `git apply -R` で逆に当てる形とする。この形は聞かれないので、上の `git checkout --` の記述は手順書の現在の戻し方ではない。壊す前の変更は手順 0 の `git add` で守る）同じ手順書の `kill -KILL -- -<PGID>`・`kill -TERM <PID>` も、サブエージェントが流すと聞かれる（承認する人がいない走り方では変異検査を止められない。止めるのはまとめ役か人）

### 4. 名前が当たらない `pnpm --filter` は `ask`

（2026-12-16 の追記で改めた: `ask` をやめ、止めずに知らせる → [追記](./0037-agent-guard-beyond-production.md#追記2026-12-16--本当に危ないものだけを聞くaccepted)）

`scripts/lib/pnpm-filter-guard.mjs`。pnpm は filter が 0 件に当たっても成功で終わる。`--filter`・`-F`・`--filter-prod` の値を、
`pnpm-workspace.yaml` の `packages:` から読んだパッケージ名と突き合わせる（完全一致・スコープ無しは `@*/名前`・`*` は全文への glob。pnpm 11 で確かめた）。
どれにも当たらなければ `ask`。パス（`./dir`）・git の参照・除外・読めない glob の workspace は通す（pnpm に任せる）。（2026-12-16 の追記で改めた: 止めずに知らせる → [追記](./0037-agent-guard-beyond-production.md#追記2026-12-16--本当に危ないものだけを聞くaccepted)）

### 5. `gh pr create` の直前に、閉鎖キーワードの事故を `ask` で知らせる

（2026-12-16 の追記で改めた: `ask` をやめ、止めずに知らせる → [追記](./0037-agent-guard-beyond-production.md#追記2026-12-16--本当に危ないものだけを聞くaccepted)）

`scripts/lib/closing-keywords.mjs`。コマンドの全文（ヒアドキュメントの中を含む）・`--body-file`・枝のコミットメッセージ（`git log origin/main..HEAD`）に、
GitHub が閉鎖と読む形（`Closes`/`Fixes`/`Resolves` の活用形＋`#N`・`owner/repo#N`・URL）があるとき、
バッククォートの中（効かない）と地の文（squash で勝手に閉じる）を分けて知らせる。PR 本文の行頭の単独の閉鎖（`Closes #578`）は意図した閉鎖として通す。
コミットメッセージは行頭でも知らせる（squash が全コミットの本文を連結するため）。先行 PR の確認（ADR-0032 の追記・#504）と理由を 1 つにまとめる。

### 6. 構造監査の合否の無い指標の後退を `pnpm check:fast` の最後に知らせる

`scripts/lib/structure-metrics.mjs`。比べる指標の一覧は同ファイルの `METRICS` が持つ（ここに写さない）。merge-base の構造監査を `git archive` した一時ディレクトリで走らせた値（SHA で控える）と今の値を比べ、
今の側は**追跡下のファイルと、追跡外で ignore されないファイル**（未コミットの変更は含む。新しいファイルは `git add` 前でも）を一時ディレクトリへ写して測る（`git ls-files --cached --others --exclude-standard`）。`.gitignore` の対象（coverage ほか）で偽の後退を出さず、新しいファイルによる後退を `git add` 前に見落とさない。残余: ignore されない試しのファイルは数えられる（偽の後退が出うる）。比較は `pnpm check:fast` の開始と同時に別プロセス（`scripts/structure-metrics-notices.mjs`）で走らせ、最後に待つ（検査の後ろに直列で足さない）。後退（小さいほど良い指標の増加・大きいほど良い指標の減少）を `⚠` の知らせにする。**落とさない。** コードの差分が無ければ比べない。
表の形が変わって読めなくなった指標も、今の側・基準の側のどちらでも `⚠` で知らせる（検査が黙って外れない）。基準の控え（OS の一時ディレクトリに SHA ごと）は、一時ファイルへ書いて rename し、読むときも宣言した指標の過半が読めなければ捨てて取り直す。空の控えで偽の緑を出さない。

### 7. 脅威の範囲 —— 事故の防止であり、悪意への境界ではない

決定 2〜5 の歯止めは、ADR-0032 と同じく**協力的なエージェントの事故を止めるもの**である。悪意のあるエージェントへの境界ではない
（最後の壁は、資格情報がエージェントの環境に無いこと。ADR-0011）。

- **誤って聞くのは許容する。協力的なエージェントが実際に書きうる形で、誤って通すのを無くす。**
- 範囲外（意図的な回避）: sed の `e`・`w` コマンド、git の `--upload-pack`・`-c` で別のプログラムを走らせる形、変数・別名・別の言語・
  エージェントが書いたスクリプトの中の呼び出し（ADR-0032 の「何を止めないか」と同じ）。`agent_id` を外した呼び出し、`disableAllHooks`
- 指摘をこの基準で振り分ける。テストの冒頭に同じ一文を置いた（`scripts/lib/agent-guard.test.mjs`・`scripts/lib/discard-guard.test.mjs`）

### 8. 配線の検査

`scripts/audit-agent-guard.mjs` は、入口（`scripts/agent-guard-hook.mjs`）が `import` でたどる部品を**すべて**追跡下にあるかを見る
（一覧を手で持たず import をたどるので、部品を足して一覧に足し忘れない）。`.claude/settings.json` の配線（matcher `Bash|Monitor`・入口のコマンド）は
ADR-0032 のまま変えない。判定は入口の中で順に流れる（本番デプロイ → サブエージェント → 未コミットの変更を消す git → `pnpm --filter` → 閉鎖キーワードと先行 PR）。
いずれも `ask`（人が承認すれば進める）で、`deny` にはしない。（2026-12-16 の追記で改めた: 決定 4・5 は止めずに知らせる → [追記](./0037-agent-guard-beyond-production.md#追記2026-12-16--本当に危ないものだけを聞くaccepted)）

## 影響
- `$'`・`$"`（ANSI-C・ロケールの引用）は `lex` が読めず、引用符の内外が食い違うので、**引用符の外にある**ときは前の文字を問わず「読めない引用」として扱う（語の途中の `echo x$'\''` も）。引用符の内外は状態（外・単一引用符・二重引用符・`$(…)`・バッククォート・コメント）をたどって決める。引用符の**中**の `$` に続く引用符（`grep "main$"`・`grep -E 'reset$'` のような正規表現の行末の錨）は bash でも引用にならないので聞かない（2026-11-12 の利用者の決定。前の文字で見分ける形は `echo x$'\''` がすり抜けたので使わない）。状態をたどれない形（取り除けない heredoc・`${…}`・閉じない引用符）は、どこかに 1 つでもあれば読めない側へ倒す。データとして証明できる `git commit -m "$(cat <<'EOF' …)"` の本文の中の `$'…'` は取り除いた後に判定するので聞かない
- 記録のみ（PR #583 の敵対的レビュー 5・6）:
  - 行頭の閉鎖キーワードは、説明文でも意図した閉鎖として通す（機械では見分けられない。「閉じないつもりで行頭に書く」事故は防げない）
  - 複合コマンド（`&&`・`;`）は、まとめ役でも変更の有無にかかわらず聞かれる（単純な形だけ確かめるため）。承認する人がいない走り方（クラウドのセッション・`claude -p`）では、その操作は止まる

- Claude Code のサブエージェントが決定 2 の操作を走らせようとすると、承認を求められる（承認する人がいない走り方では走らない）。
  まとめ役の操作は変わらない
- 未コミットの変更があるのに `git stash`・`git restore` などを使うと、聞かれる。単純でない形（`cd x && git stash`・`-C` が 2 つ以上の `git -C …`）は、変更の有無にかかわらず聞かれる（`-C` が 1 つの形は #612 から、その先の変更を確かめる）
- 誤って聞く例: サブエージェントの `pnpm run kill-dev` のように、危ない操作の名前が文字列に出て、許可リストに載らない語のコマンド。許可リストは足す
- 確かめたこと（2026-11-11）: 上の判定は `scripts/lib/*.test.mjs` と入口を実際に起動する `scripts/agent-guard-hook.test.mjs` で守り、
  変異 1500〜 で壊して赤になることを確かめた。`agent_id` の実測は決定 1。
- 確かめていないこと: Claude Code が実際のセッションで、サブエージェントの `git push` のフックの `ask` を人に提示すること（入力の JSON を渡した確認まで）。
  `agent_id` を持たない呼び出しの形が将来あること。`pnpm --filter` の照合は pnpm 11.28 での確認で、他の版の規則は確かめていない

## 追記（2026-12-16） — 本当に危ないものだけを聞く（Accepted）

- **ステータス**: Accepted（利用者が採択した・2026-12-17）
- **背景**: 並行実装の間、サブエージェントの `while kill -0 <PID> 2>/dev/null; do sleep 10; done`（生きているかを見るだけ）がフックの `ask` で止まり、利用者に何度も確認の画面が出た。
  利用者の依頼（2026-12-16）: 「本当に危険性のあるものだけにして出ないように」「尋ねるのは OS が落ちる危険を伴うものや判断できていないプロセスを切断する場合に」「プロセスの停止を伴うから出ているものもオーケストレータで判断して」

### 測ったこと

2026-12-08〜12-16 のトランスクリプト（本体のセッションと subagents の jsonl、176 ファイル・Bash と Monitor の呼び出し 17,102 件〈サブ 15,217〉）から、
`attachment.hookName` が `PreToolUse:*` で入口（`agent-guard-hook`）の `stdout` が `ask` だったものを `toolUseID` で command に結び、理由の文で分けた。
`ask` は 199 件（サブ 145・まとめ役 54）。1 件に理由が複数あれば、理由ごとに数える。

| 理由 | 件数（サブ/まとめ役） | 例 | 振り分け |
|---|---|---|---|
| 決定 3「形が単純でない」 | 123（75/48） | `cd <wt> && git rm -q <patch>`・`mv <spec> <scratch> && git -C <wt> status --porcelain`・`git -C <wt> checkout -q --detach <rev>` を含む連鎖・`git -C <wt> commit -m …` | 大半は聞きすぎ（連鎖のどのコマンドも消さない）。残り 15 件は消しうる（`checkout --theirs`・`git rm -f`・`stash` を含む連鎖ほか） |
| 決定 2 の宣言 `kill` | 50（50/0） | `while kill -0 <PID> 2>/dev/null; do sleep 5; done; …`（49 件が `kill -0 <数>`、1 件が `kill -0 $(pgrep …)`） | 聞きすぎ（シグナル 0 は何も止めない） |
| 決定 2「迷う形は聞く」 | 12（12/0） | `git -C <wt> grep -n "…reset…"`・`git -C <wt> commit -m "…kill…"`・`git -C <wt> reset -q HEAD <path>` | 聞きすぎ 9・危ないかもしれない 3 |
| 決定 4 `pnpm --filter` | 10（10/0） | `for p in poker-web …; do pnpm --filter $p …`（ループの変数を名前と取り違えた） | 聞きすぎ（何も壊さない。偽の緑になるだけ） |
| 決定 5 閉鎖キーワード | 3（0/3） | `gh pr create … --body "…"` | 聞きすぎ（閉じるのはマージ時＝人の承認の後。本文は後から直せる） |
| 先行 PR（ADR-0032 の追記・#504） | 3（0/3） | `gh pr create …` | 危ない（同じ ISSUE の重複。今回は変えない） |
| 決定 2 `git-checkout-branch` | 2（2/0） | `cd <wt> && git checkout 2>/dev/null; git status --short`（引数なし） | 1 件は聞きすぎ（引数の無い checkout）、1 件は heredoc の中の語 |
| 決定 2 `pkill`・`git-branch-modify`・`gh-api-write` | 各 1 | `pkill -f "until ! pgrep -f"`・`git branch -D <tmp>`・`gh api … -o <file>` | 危ない（名前で止める・枝の削除・未知の選択肢） |
| 決定 3「変更がある」 | 1（0/1） | `git -C <wt> checkout -q HEAD -- <dir>` | 危ない（実際に変更を消す） |

### 物差し

- **呼び出し元を問わず聞く**（まとめ役でもサブエージェントでも）:
  - 本番デプロイ（ADR-0032。変えない）
  - OS を落としうるもの: 頭が `reboot`・`shutdown`・`poweroff`・`halt`（`sudo` ほかの後ろも）・`init`・`telinit`（引数の形を問わず。`-t <秒>` の後ろの runlevel・`init 1`・`init S` も。敵対的レビュー）・WSL から呼べる Windows 側の停止コマンドの語（`wsl`・`wsl.exe`・`shutdown.exe`・`powershell.exe`・`pwsh.exe`・`cmd.exe`。大文字・小文字を問わず、引数の形を問わない。PR #790 の 2 回目の /code-review）・`wslconfig`・`wslconfig.exe`・`loginctl`・`kexec` の語と `sysrq-trigger` の字（`loginctl` を読むだけの形も聞く。決定 7。PR #790 の 3 回目の /code-review）
  - `kill` の字（例外の語〈`skills`（大文字・小文字を問わない）と `SKILL.md`〉を先に消し、残りに大文字・小文字を問わず `kill` の字があるもの。例外はこの 2 語だけで、`skill -KILL`・`xkill`・`SIGKILL`・`pkill`・`killall` も聞く）を含み、文字列全体が許可リストに当たらないもの（下の判定 5）
  - 未コミットの変更を実際に消す git（変更があるときだけ。決定 3 の仕組みは保つ）
- **サブエージェントだけ聞く**（決定 2）: `git push`・`gh pr merge|close`・枝の切り替え（`checkout --detach` を含む）・`git reset --hard`・`git worktree remove`・枝の削除・
  `-C` つきの `reset`・`worktree add` のうち許可リストの外の形（他の作業ツリーの枝の先を動かす・枝を作る。`worktree add -b|-B`）・許可リストに当たる `kill <PID>`（シグナルを送る形）・`fuser -k`・tmux の停止
- **聞かない**: まとめ役の、許可リストに当たる単一の `kill [-<SIG>|-s <SIG>] <正の PID>…`（1 を除く。利用者の決め「プロセスの停止はオーケストレータで判断して」）・
  呼び出し元を問わず字どおりの単一の `kill -0 <PID>`・`kill -s 0 <PID>`・`kill -n 0 <PID>`・`kill -l`・`kill -L`・`ps`・`pgrep`・止まった command のうち上に当たらないもの
- `AGENTS.md` の「人の明示の指示か承認を待つ操作」は、フックが見る上の形に加えて、エージェントが自分で聞く（フックが全部を見るわけではない）
- サブエージェントの `kill <数字の PID>`（シグナルを送る形）は、通さない。測った 9 日間でサブエージェントが書いたのは 0 件で、通す実需が無い（原則 X）。PID が自分の起こしたものかをフックは見分けられない
- 聞かない形は、**字どおりの単一のコマンドの許可リスト**か、聞く範囲を名前で狭める形だけで足す。連鎖・入れ子をコマンドごとに読んで通す作りは採らない（下の「途中で捨てた作り」）

### 変えた判定

1. **サブエージェントの字どおりの許可リスト**（`scripts/lib/agent-guard.mjs` の `isLiteralHarmlessCommand`）: 文字列**全体**が次のどれかに一致するときだけ、決定 2 を通す。
   `kill -0 <数字の PID>…`・`kill -s 0 <PID>…`・`kill -n 0 <PID>…`・`kill -l [<数>]`・`kill -L`。つなぎ（`;`・`&&`・`|`・改行）・置換・展開・リダイレクト・引用符・グロブは字として許さないので、一致しない。
   `while kill -0 <PID> 2>/dev/null; do sleep 10; done` のように組み立てた形は、今までどおり聞く。終わりを待つのは `while ps -p <PID> > /dev/null; do sleep 10; done` と書く（`ps` は操作の名前を含まないので、ループに組んでも聞かれない。`AGENTS.md` のコマンドの書き方・手順書 `orchestration.md`）
2. **読むだけ・記録するだけの許可リスト（`isTameWords`）と単純な安全な git**: 先頭の `git -C <dir>` を 1 つだけ読む（2 つ目の `-C`・ほかの全体の選択肢は今までどおり読み切れない）。
   サブエージェントの `git -C <dir> checkout [<rev>] -- <path>`・`worktree list` と、下の許可リストの `reset`・`worktree add` も通す（#612 の決め「決定 2 の単純な安全な形は `-C` を読まない」を改める。消すかは決定 3 が `-C` の先で別に見る）。
   `-C` つきで通る `reset` は rev の無い `reset [-q] [-- <path>…]` だけ、`worktree add` は `--detach` を付け（`-q` は可）パスと rev を書いた形だけ（`--detach` の無い形は、rev がリモートにだけある枝の名前なら git が枝を作る。PR #790 の 2 回目の /code-review）（ほかは聞かれる）。宣言 `git-reset-other-worktree`・`git-worktree-add-other` が許可リストの外を聞く（敵対的レビュー・自動のセキュリティレビュー。`-fB`・`--force -B` のような束ねた形を禁止の形で数えると漏れたため、許可リストに倒した）。`-C` の無い形は main のまま
3. **引数の無い `git checkout`**: 枝の操作にも、消す操作にも数えない（今の状態を出すだけ）
4. **決定 3 の単純な形**: `git stash -q`・`git stash pop|apply -q`（変更と食い違えば git 自身が拒む）・`git stash push [-q] -- <path>`（そのパスの変更を見る）を足した。連鎖は今までどおり聞く
5. **OS を落としうる操作**（`OS_DOWN_COMMANDS`）: 本番デプロイと同じ読み方で文字列全体を見て、呼び出し元を問わず聞く（入口の `decideOsDownOutput`。すぐ返す近道は本番デプロイだけで、これはほかの判定〈未コミットの変更を消す git・先行 PR・閉鎖キーワード・サブエージェントの宣言〉と並ぶ独立した判定として、理由を合わせて出す。本番デプロイと同じ command にあれば、すぐ返す ask の理由に足す。PR #790 の /code-review）。
   `kill` は宣言に入れず、文字列全体で見る（`killNeedsAsk`）。command から例外の語（`skills`〈大文字・小文字を問わない〉と `SKILL.md`）を消し、残りに `/kill/i` が当たれば聞き、通すのは次の 2 つだけ。
   (a) command 全体（前後の空白を除く）が `^kill( -[A-Z0-9]+| -s [A-Z0-9]+)?( [1-9][0-9]{0,6})+$` に完全に一致し、対象に `1` も 4194304（pid_max の上限）を超える値も無い（PID は 7 桁まで。32 ビットで折り返して `-1` になる `4294967295` ほかを通さない。PR #790 の 3 回目の /code-review）。
   (b) サブエージェントの字どおりの許可リスト（`isLiteralHarmlessCommand`。`kill -n 0 <PID>`・`kill -l`・`kill -L` ほか）。
   つなぎ・包み・引用符・`xargs`・`parallel`・ループのどれがあっても聞く。まとめ役が組んだ `kill` の形も聞くので、終わりを待つのは `ps -p <PID>` と書く（手順書）。
   この形に至るまで、対象の語を数える・語の位置から読む作りを試したが、`001`・`+1`・`0x1`・空白つきの語・`xargs` が足す対象・heredoc の本文で、自動のセキュリティレビューが同じ種類の指摘を 4 回続けたので、
   まとめ役の決めで文字列全体の許可リストだけにした。reboot ほかの宣言は heredoc の本文を剥がさず、生の command 全体で見る（`bash <<'EOF'` の本文は走る。本文に字があるだけで聞くのは許容する。決定 7）
6. **決定 4・決定 5**: `ask` をやめ、**止めずに知らせる**（`permissionDecision` を付けない出力。#622 と同じ形で `systemMessage`・`additionalContext` に載せる）。ほかの判定の `ask` と重なれば理由に足す

### 途中で捨てた作り

同じ変更の途中で、連鎖を**単純なコマンドごと**に読み、危ない操作の名前を含まないコマンドは見ない作り（決定 2 の受け皿と決定 3）を試した。`ask` は 33 件まで減ったが、
自動のセキュリティレビューが 2 回続けて素通りの穴を出した（1 回目: 引数・標準入力を走らせる頭〈`echo 'git push' | bash`・`echo push | xargs git`〉と、`kill -0 $PID` の展開。
2 回目: 入れ子の文字列の再帰に外側の条件が渡らず、走らせる道具が素通りする）。直すたびに穴が出る作りは「賢い検査ほど穴が増える」に当たるので、
文字列全体で見る受け皿に戻し、聞きすぎは字どおりの許可リストだけで減らすことにした（まとめ役の決め・2026-12-16）。マージの前に取り下げたので、main に入った作りは上の 1〜5 だけ。

### 結果（測ったトランスクリプトの command を新しい判定に流し直した）

`scratch` に置いたスクリプトで、各 command を入口と同じ順の判定に通した。当時の状態を再現できない所は、未コミットの変更は「当時変更があると聞かれた呼び出しだけ有り」、`-C` の先は「実在する」、先行 PR は「当時の結果のまま」とした。

| 理由 | 前（サブ/まとめ役） | 後（サブ/まとめ役） |
|---|---|---|
| 決定 3「形が単純でない」 | 123（75/48） | 99（64/35） |
| 決定 2 `kill`・`pkill` | 51（51/0） | 0（呼び出し元を問わない `kill` の判定へ） |
| 決定 2「迷う形は聞く」 | 12（12/0） | 5（5/0） |
| 決定 4 `pnpm --filter` | 10（10/0） | 0（知らせへ） |
| 決定 5 閉鎖キーワード | 3（0/3） | 0（知らせへ） |
| 先行 PR | 3（0/3） | 3（0/3） |
| 決定 2 `git-checkout-branch` | 2（2/0） | 1（1/0） |
| 決定 2 `pkill`・`git-branch-modify`・`gh-api-write` | 3（3/0） | 3（3/0） |
| 決定 3「変更がある」 | 1（0/1） | 1（0/1） |
| 決定 2 `git-reset-other-worktree`（`-C` つきの rev のある reset） | 0 | 2（2/0） |
| 呼び出し元を問わない `kill`（文字列全体の許可リストの外） | 0 | 73（71/2） |
| OS を落としうる操作（reboot ほか） | 0 | 0 |
| **`ask` の呼び出し（合計）** | **199（145/54）** | **184（143/41）** |

「後」は、敵対的レビューの直し（`kill` の字は例外の 2 語〈`skills`・`SKILL.md`〉を消してから見る・`init`・`telinit` は形を問わず聞く）を入れた判定で、同じ 176 ファイルを数え直した値（直す前と同じ件数。記録の中に、例外の語や `xkill`・`SIGKILL` を含む呼び出しは無く、`init` の語は `git -C <dir> init -q` の引数だけだった）。

止めずに知らせる出力は 14 件。当時は通り、新しい判定で聞くのは 20 件。多くは、`grep -E "…killed|survived…"` のように、変異検査の結果を探す語に `kill` の字があるだけの形（文字列全体の許可リストに倒した代わりに、誤って聞くのを許容した分。決定 7）。
ほかは、ループに組んだ `kill -0`・まとめ役の `kill -KILL -- -<pgid>`・サブエージェントの `git -C <wt> reset -q <rev|path> <path>`（`--` の無い形は rev のある reset として聞く。`git -C <wt> reset -q -- <path>` と書けば通る）。

### 残余

- `kill` の 73 件は、ループに組んだ `kill -0` と、出力を探す語の `killed` が大半。書き方で避ける（`ps -p <PID>` で待つ。探す語は `survived|検出` ほか `kill` の字を含まない語にする。`AGENTS.md`・手順書に書いた）。書き方を変えれば大半は 0 件になる見込み（推測。次の並行実装で測り直す）
- 字をわざとばらして `kill` の判定を避ける形（`k''ill`・`k\ill`・変数に入れた名前）は範囲外（決定 7 の意図的な回避）
- 決定 3 の 100 件は、ほとんどが連鎖（`cd <wt> && git rm -q …`・`mv … && git -C <wt> status`・`git -C <wt> status … ; git -C <wt> checkout -q --detach …`）か、heredoc のスクリプトを同じ呼び出しで走らせる形。
  `AGENTS.md` の「1 呼び出しに 1 操作」で避けられる。単一のコマンドは `git -C <wt> checkout --theirs|--ours <path>`（衝突の印を上書きする）と `rm <追跡下のファイル>` だけで、どちらも消しうるので足していない
- 決定 7 の範囲は変えない。許可リストは字どおりの一致だけで、語の分け方（`lex`）を信じる新しい読み方は足していない
- 決定 4・5 は知らせになったので、承認する人がいない走り方でも止まらない。知らせを読まずに進めると、偽の緑と閉鎖の事故は残る（マージ前の人のレビューで拾う）
- `git worktree add -f …`（既にある登録やロックを押し切る）は、`-C` の無い形では聞かない（main のまま。`-C` つきは判定 2 の許可リストの外なので聞く。敵対的レビュー・記録だけ）
- OS を落とす経路の列挙は既知の経路まで。新しい経路が見つかれば語を足す（PR #790 の 3 回目の /code-review で止めた。`busybox`・`systemd-run` の後ろの形は語として足していない）。
- `git stash pop` は、同じリポジトリの他の作業ツリーが積んだ退避を取りうる（退避の積み場はリポジトリで 1 つ。main から変わらない。敵対的レビュー・記録だけ）

## 追記（2026-12-20・#804） — 人に聞くのは固定の一覧だけ

- **ステータス**: Accepted（2026-12-20 起草。PR #817 のマージで採択）。`AGENTS.md` の (b)（検査を弱める変更）にも当たる: 変異 27 件の宣言とパッチを消した（下の「消した変異」）
- **背景**: 2026-12 の大反省会で、フックの止めすぎが分かった。12-08〜12-17 の 9.4 日で 219 回人に聞き、拒否は 0 回だった（生きているかを見るだけの `kill -0` が 55 回、コマンドをつないだ形が 113 回）。
  PR #790 の後も誤検知が続いた（2.5 日で 19 回。`WSL`・`Skill` などの字に当たった）。`AGENTS.md` の約 28% が、フックに止められないための書き方の細目だった。
  承認のたびに止めるのは、判断を人に預ける悪い依存で、拒否が 0 回なら歯止めの役も果たしていない。止めるべきなのは取り返しのつかない操作だけ（`AGENTS.md` の (a)）

### 決めたこと

1. **人に聞く（ask）のは、固定の次の一覧だけ。** どれも呼び出し元（まとめ役・サブエージェント）を問わない
   - 本番デプロイ（`GUARDED_COMMANDS`。変えない）
   - OS を落とす操作（`OS_DOWN_COMMANDS`。**コマンドの位置に出た語**だけを見る。`reboot`・`shutdown`・`poweroff`・`halt`・`init`・`telinit`・`killall5`・`loginctl`・`kexec`・`wslconfig`・Windows 側の `wsl`・`shutdown.exe`・`powershell.exe`・`pwsh.exe`・`cmd.exe`〈大文字・小文字を問わない〉と、`sysrq-trigger` への書き込み）と、`kill` のうち PID 1（`01`・`001` も）・`0`・`-` で始まる負の数（`-1` は全プロセス。`-- -1234` も）を狙う形と、`xargs`・`parallel` を経た `kill`（対象を読まず全部）、`pkill`・`killall`・`skill`（**引数を読まず全部**。2026-12-21 に旗の読み分けをやめた。下の「PR #817 の 2 回目のレビュー」「3 回目のレビュー」）
   - main へのマージ（`MERGE_COMMANDS`）: `gh pr merge`（`--auto` を含む。`gh pr -R <repo> merge` も。宛先は引かない）・`gh api` での main へのマージ（`pulls/<番号>/merge`・`repos/<o>/<r>/merges`・graphql の `mergePullRequest`・`enablePullRequestAutoMerge`・`mergeBranch`・`createCommitOnBranch`。メソッドは読まず、語の一致）と、宛先が main と分かる `git push`（`main`・`HEAD:main`・`+main`・`refs/heads/main`・全部の枝を送る `--all`・`--branches`・`--mirror`〈省略形も〉・matching の `:`・glob の refspec）。`AGENTS.md` の (a) に 2026-12-20 に入った項目。理由の文は「main へのマージは利用者の確かめの後」
   - push していないコミットを落とす・他人の枝の履歴を書き換える操作（`HISTORY_COMMANDS`。`AGENTS.md` の (a)）: `git reset --hard <HEAD 以外の rev>`・リモートへの force push（`git push -f|--force|--force-with-lease|+<ref>`）・リモートの枝の削除（`git push --delete|-d|:<枝>|--prune`）・`gh api` での ref の削除・書き換え（パスに `git/refs` を含む形と graphql の `deleteRef`・`updateRef`・`updateRefs`。メソッドは読まず、大文字小文字・URL エンコードも問わない）。`xargs`・`parallel` を経た `git reset`・`git push` は、後から足される引数を読めないので全部聞く。無状態で形だけを見る（`git rev-list` で push 済みかは引かない）
   - 実際に未コミットの変更を消す操作（決定 3。変更が見つかったとき・確かめ自体が失敗したときだけ）
2. **それ以外の ask はやめる。** 字面や形が読めないことを理由に聞かない。次をやめた:
   - サブエージェント専用の宣言（`SUBAGENT_GUARDED_COMMANDS` のうち `gh pr merge` と main への `push` 以外の 18 件: 枝の切り替え・`reset --hard`・`worktree remove`・`-C` つきの `reset`・`worktree add`・枝の削除・`gh pr close`・`gh api` の書き込み・`gh pr review` の決める形・`kill-port`・`fuser -k`・tmux の停止・`kill`・`pkill`・`killall`）と、「迷う形は聞く」の受け皿。これらをサブエージェントに任せないのは、フックでなく手順書（`orchestration.md`）の規則
   - `kill` の字の判定（`kill -0` ほか。字が文字列のどこかにあれば聞いた作り）と、Windows 側・`wslconfig` ほかの語の、文字列全体への一致（`WSL`・`skills` ほかの誤検知。コマンドの位置の語だけに絞った）
   - 先行 PR の確認（`prior-pr-hook`）の ask。止めずに知らせる形に変えた（決定 4・5 と同じ。知らせを見たら、続ける前に人へ伝える。`AGENTS.md` の「作業の始めに」）
3. **書き直せば読める形の git は、聞かずに deny にして、書き直し方を返す。** 未コミットの変更を消しうる git（`checkout`・`restore`・`stash`・`reset`・`clean`・`switch` ほか）が、単純でない形（つないだ・環境変数や `cd` を前に付けた・`bash -c`・変数や展開・`-C` の先が無い）で書かれたとき、
   deny の理由に直し方を書く（`REWRITE_GUIDE`）: 未コミットの変更を消しうる git は 1 呼び出しに 1 つ・先頭を `git`・別の作業ツリーは `git -C <パスそのまま>`・変数・`~`・グロブ・波括弧・`$(…)`・`$'…'` を使わない・別名を使わず組み込みの名前で書く・`xargs`・`parallel` を経た git は下位コマンドにかかわらず止まる（対象を並べて 1 回の git に書く）。消さない git・読むだけの `git status`・`git log`・git 以外のコマンドは何とつないでもよい。
   `AGENTS.md` の「コマンドの書き方」の細目はここへ移した。deny は人が承認する道が無いので、直し方が理由に無いと詰まる（変異 `scripts--discard-deny-without-rewrite-guide` が守る）。
   **deny にするのは書き直せば読める形だけ**（PR #817 の /code-review で直した）。単独の単純な git で書かれた破棄の操作そのもの（`git clean -f`・`git stash drop|clear`・`git checkout -f`・`git switch -f|-C`・`git reset --keep|--merge`・`git rm -f`・`git worktree remove --force`・`git restore --worktree`〈2026-12-24 の [追記](./0037-agent-guard-beyond-production.md#追記2026-12-24836--作業ツリーを明示した-restore-も変更を見る)で、変更を見る形へ移した〉・`git submodule update --force` ほか）は、書き直しても確かめられず、人が承認する道が要るので、変更の有無にかかわらず **ask**（変異 `scripts--discard-ask-form-denied` が守る）。
   `git reset --hard -q HEAD` のように並びが違うだけの形は `git reset --hard` と同じに変更を見る。候補の判定は、文字列全体の素朴な走査でなく、字句に分けたコマンドの語（`findGitInvocations`）で行う: `git` の破棄の下位コマンドを実際に流すときだけ候補にし、`rm -rf x/.git`・`git status && pnpm clean`・heredoc の本文の文章は deny にしない（変異 `scripts--discard-candidate-by-naive-string-scan`）。
   つないだ形でも、候補の呼び出しがすべて消さない形（読むだけ・枝の切り替えほか）なら通す（変異 `scripts--discard-connected-safe-forms-denied`・`scripts--discard-connected-checkout-word-as-branch`）
4. **フックは無状態のまま、許可リストに倒す。** 賢い解析（連鎖を単純なコマンドごとに読む作り・宛先の PR を引く作り）は足さない（決定 7・「途中で捨てた作り」）

### 今の ask の分類（変更前の `agent-guard.mjs`・`discard-guard.mjs`・`prior-pr-hook.mjs`・`hook-combine.mjs`・入口を読んで数えた）

| 出どころ | 件数（宣言・分岐） | 振り分け |
|---|---|---|
| 本番デプロイ（`GUARDED_COMMANDS`） | 6 宣言 | 残す |
| 入力・command が読めない（`readShellCommand`）・入れ子が 8 段を超える（`UNREADABLE`） | 3 分岐・1 | 残す（本番デプロイの判定が読めないときに、通さない側へ倒す。実際に起きるのはフックの入力が壊れたときと、入れ子の深い文字列だけ） |
| OS を落とす操作の宣言（`OS_DOWN_COMMANDS`） | 6 宣言 | 残す（Windows 側・`loginctl`・`kexec`・`wslconfig` の 10 語も宣言へ移し、`kill-all` を足した。計 17 宣言） |
| 文字列全体への一致（Windows 側の語・`wslconfig`・`loginctl`・`kexec`・`sysrq-trigger`） | 2 正規表現 | やめる（コマンドの位置の宣言へ。`sysrq-trigger` だけは書き込み先なので字のまま残す） |
| `kill` の字（`killNeedsAsk`・許可リスト 2 種） | 1 判定 | やめる（PID 1・`-1` を狙う形だけ残す） |
| サブエージェント専用の宣言 | 20 宣言 | `gh pr merge`・`git push`（main 宛て）の 2 件は main へのマージとして呼び出し元を問わず残す。18 件はやめる |
| 「迷う形は聞く」の受け皿（`decideSubagentOutput`） | 1 判定 | やめる |
| 未コミットの変更を消す git: 変更あり・確かめ失敗 | 1 分岐（理由 3 つ） | 残す |
| 未コミットの変更を消す git: 形が単純でない（つないだ・展開した・`cd`・環境変数）・`-C` の先が無い | 2 分岐 | deny（直し方つき）。消す形が 1 つも無い連鎖は通す |
| 未コミットの変更を消す git: 破棄の操作そのもの（`clean -f`・`stash drop`・`checkout -f` ほか）を単独で書いた形 | 1 分岐（PR #817 の /code-review で足した） | ask（変更の有無を読み切れない。人が承認する道を残す） |
| 履歴を失わせる操作（`reset --hard <HEAD 以外>`・force push・リモートの枝の削除）。`AGENTS.md` の (a) | 3 宣言（PR #817 の /code-review で足した） | 残す（呼び出し元を問わず ask） |
| 先行 PR の確認: 先行あり・引けなかった・登録外の `cd`・時間切れ | 3 分岐 | やめる（止めずに知らせる） |
| 判定が例外を投げたとき（`combineDecisions`） | 1 分岐 | 残す（想定外の失敗は、通さない側へ倒す） |

変更後に ask が出るのは、本番デプロイ・OS を落とす操作・main へのマージ・履歴を失わせる操作・変更が見つかった（または読み切れない破棄の）未コミットの変更を消す git・読めない入力・判定の失敗だけ（deny は決定 3 の書き直せば読める形）。

### 試験で示したこと

- 固定の一覧の操作は今までどおり止まる（`agent-guard.test.mjs`「人に聞くのは固定の一覧だけ」・`discard-guard.test.mjs`・`agent-guard-hook.test.mjs`）
- 今の ask のうちやめたものは通る（代表: `kill -0 <PID>`・`while kill -0 …`・`git push origin HEAD`〈サブエージェント〉・`git switch main`・`git branch -D`・`tmux kill-server`・`gh api -X DELETE …/issues/comments/…`・`echo WSL の話`・`cat .claude/skills/…/SKILL.md`・変数や別名を経た `git push`）
- deny の理由に直し方がある（`discard-guard.test.mjs`。変異 `scripts--discard-unknown-form-asks-instead-of-denies`・`scripts--discard-deny-without-rewrite-guide`）
- 試験の件数: `agent-guard.test.mjs` 80 → 67（サブエージェントの判定の試験を外し、部品の試験は残した）・`discard-guard.test.mjs` 27 → 38・`agent-guard-hook.test.mjs` 26 → 28・`prior-pr-hook.test.mjs` 32 → 32

### 消した変異

検査を弱める変更（`AGENTS.md` の (b)）に当たるので、消したものと理由を書く。当たらなくなった 44 件のうち、守る性質が残る 18 件（765・847・869・870・872・1507・1539・1707・1956・5674・5675・5678・5681・5684・5685・5687・5690・1532）はパッチを作り直した。
性質ごと無くなった次の 26 件の宣言とパッチは消した: サブエージェントの判定が `agent_id` を見る（1500）・`checkout` の `--` の後ろが空（1502）・受け皿（1506・1547・1552・1553・1556・1557）・
`git branch` の変更・`gh api` の書き込み・tmux の停止・`gh pr review` の決める形・名前の一覧の語（1541〜1545・1548・1555）・先行 PR の past が ask になる（1953）・
許可リストの `kill -0`（5671・5672）・`kill` の字の判定（5679・5680・5682・5683・5689）・`-C` つきの `reset`・`worktree add` の許可リスト（5676・5677・5688）。
データの heredoc の取り除き（1532）は、同じ `stripHeredocBodies(command) ?? command` が `findMergeCommands`（と `findHistoryCommands`）に残るので消さず、`findMergeCommands` の式へ作り直した（PR #817 の /code-review の指摘。最初は消した一覧に入れていたのが誤り）。
足した変異は、名前の ID（`docs/adr/0043`。数字の ID は使わない）で `scripts/mutations/scripts--<名前>.patch` にした: main へのマージ（`scripts--merge-*`）・deny の直し方と分類（`scripts--discard-*`）・`kill`（`scripts--kill-guard-*`）・履歴を失わせる操作（`scripts--history-*`）・OS を落とす操作（`scripts--os-down-*`）・語と語の間の選択肢（`scripts--args-skip-no-options-between-words`）。最初に数字の帯で足した 36 件は、マージのときに同じ名前へ付け替えた（宣言から `id` を消し、パッチを改名）。
この判定に関わる変異が、新しい試験で検出されることを `mutation-check.mjs --id` で確かめた。数え方: `scripts/mutations/*.patch` のうち、パッチの本文に `scripts/lib/agent-guard.mjs`・`scripts/lib/discard-guard.mjs`・`scripts/lib/prior-pr-hook.mjs` の名前があるファイルを数えた
（2026-12-21 の 3 回目の直しのあと **147 件**。同じ数の ID〈数字の ID は番号、ほかは名前〉を `--id` に渡し、結果の「検出: ○」の行を数えて **147/147 すべて検出**。生き残りは 0。前の回は 138 件・139 行と書いたが、数え方を書いておらず、今回の現物の数え直しとは一致しない）。初回に検出されなかった `git --config-env` つきの push と `gh api graphql` の変異は、試験を足して検出された

### 残余

- 宛先を引かないので、main 以外が宛先の PR の `gh pr merge` も聞く（積み上げ PR の途中のマージ。まとめ役は人の承認で進める）。宛先を書かない `git push`（上流が main の枝）は聞かない
- 履歴を失わせる操作のうち、聞かないもの（残余。それぞれ理由がある）: 手元の `git branch -D|-f`（reflog で戻せる）・`gh pr close`（再び開ける）・`tmux kill-server`・`fuser -k`（OS を落とさない。手順書の規則「プロセスを止めない」で守る）。
  `git push origin $(…)`・変数を宛先にした push（`git push -f origin $B` の `-f` は読める）は、値が分からないので読まない（`xargs git push|reset` は後から足される引数を読めないので、全部聞く）。リモートの `main` の削除や force push は、サーバー側の ruleset が守る。
  `git checkout -B <枝> <rev>`・`git update-ref refs/heads/<枝> <rev>` は `reset --hard <rev>` と同じく枝を動かすが、聞かない（`git branch -D|-f` と同じく reflog で戻せる）。`gh api graphql -F query=@<ファイル>` のようにファイルから渡す query は読めない
- 次も聞かない（PR #817 の 3 回目のレビューで名指しにした。決めの範囲外）。手元の `git branch -d|-D|-f|-m|-M`・`git checkout|switch -B|-C`・`git update-ref`（reflog で戻せる）・
  `tmux kill-server`・`fuser -k`・`npx kill-port`（OS を落とさない）・`gh pr close`・`gh pr review --approve`・GET 以外の `gh api`（固定の一覧に入れないと決めた）・
  main をチェックアウトした作業ツリーからの `git push origin HEAD`（宛先を書かない）と `gh api -X PUT repos/<o>/<r>/contents/…`（main の ruleset〈PR 必須・迂回なし〉がサーバー側で拒む）・
  `bash -c` の中の `xargs`（文字列の中は読める範囲で読むが、読み切れない形は保証しない）・二重のエンコード（`git%252Frefs`。URL エンコードは 1 回だけ戻す）
- `git reset --hard <rev>` は、push 済みかを引かない（無状態）ので、push 済みの rev へ動かす形も聞く。`git reset --hard HEAD`（rev を書かない形を含む）は、未コミットの変更の判定が見る
- `pkill`・`killall`・`killall5`・`skill` は、引数を読まずに全部聞く（2026-12-21）。`pkill '^.*$'`・`'..*'`・`'[a-z]*'`・`-s 0`・`-g 0`・`-P 1` も、`pkill` なので全部聞く。聞かないのは、`kill` の PID が 0・1・負の数でない形（`kill <PID>`。下）
- `kill` は PID 1（`01`・`001` も）・`0`・負の数を狙う形と、`xargs`・`parallel` を経た形だけ聞く（3 回目のレビューで広げた）。`kill <PID>` は、利用者の dev サーバーを止めうるが、聞かない（手順書の規則「プロセスを止めない」で守る。測った 9 日間にサブエージェントが書いた `kill <PID>` は 0 件）
- Windows 側の `wsl`・`cmd.exe` などは、コマンドの位置に出たときだけ聞く（`echo y | cmd.exe` は聞く）。`bash -c 'cmd.exe …'`・変数を経た形は、読める範囲で聞く（コマンドの位置の読み方は `GUARDED_COMMANDS` と同じ）
- deny は、単純な形に書き直せない操作（`for` ループ・`xargs` を経た `git`〈`-- <path>` の有無・下位コマンドを入力から入れる `-I{}` を問わず〉）を止める。そのときは、ループを展開して 1 つずつ流す（直し方に書いた）。
  `xargs` を経た git は、読むだけの下位コマンドも例外にしない（足された引数 `--output`・`--upload-pack` でファイルを書く・コマンドを走らせうる）
- 2026-12-16 の追記の 200 行目は `echo 'git push' | bash`・`echo push | xargs git` を「穴」としたが、この追記で標準入力やヒアストリングでシェルへ渡す形（`echo 'git stash' | bash`・`bash <<<'…'`・`bash x.sh`）は再び範囲外にした（データとして渡される文字列は読まない）。`xargs git` だけは、後から引数が足される形を読めないので聞く側へ戻した
- 変更前後の `ask` の件数は、トランスクリプトに流し直していない（測り直しは、次の並行実装のあとに同じ方法〈`attachment.hookName` が `PreToolUse:*` のもの〉で行う）

### PR #817 の 2 回目のレビュー（2026-12-21）

- **`xargs` を経た git は、下位コマンドの語にかかわらず常に候補にして deny にする**（例外なし）。`git diff --name-only | xargs git checkout`（`--` なし）・`xargs git reset`・`echo stash | xargs git`・`xargs -I{} git {} …` は、標準入力から引数が足されるので、語の並びだけでは何が渡るか読めない。
  履歴・マージの判定（`reset`・`push`）も `xargs` を経た形を全部聞く。変異: `scripts--discard-xargs-git-treated-as-safe`・`scripts--discard-xargs-bare-git-not-candidate`・`scripts--discard-xargs-candidate-only-for-known-sub`・`scripts--history-xargs-reset-not-read`・`scripts--history-xargs-push-not-read`・`scripts--merge-xargs-push-not-read`
- **`<1-9>`・`<->`（zsh の数の範囲）の確かめを戻した。** つないだ形で `git checkout <1-9>.ts` は、字句の段で `<1-9>` と `.ts` がリダイレクトとして落ち、語が `git checkout` だけになって「通す形」に見える。`daab60ea3` のコミット文の「変異で検出できない冗長な確かめ」は誤りだった（試験は `file<1-9>.ts` の形しか見ていなかった）。変異: `scripts--discard-number-range-redirect-not-checked`
- **旗を読む判定をやめて、単純な形に倒した**（3 回以上穴が出たため。リポジトリの教訓「無状態＋許可リストへ倒す」）。
  - `pkill`・`killall`・`killall5` は、引数を読まずに全部聞く。`-v`・`--inverse`（当たらない全部）・束ねた旗（`-Acu`・`-9U1000`）・値をつなげた `-U<値>`・シグナル名との見分けは、読み分けるたびに穴が出た。このリポジトリではプロセスを止めない決まりで日常に使わないので、全部聞いても止まる回数は増えない。変異: `scripts--os-down-pkill-not-declared`・`scripts--os-down-killall-not-declared`・`scripts--os-down-killall5-not-declared`
  - `gh api` は、引数のどれかがパスに `git/refs`（大文字小文字を問わず、URL エンコードを戻した形も）を含むか、graphql の `deleteRef`・`updateRef`・`updateRefs` を含めば、メソッドを読まずに聞く（`-X PATCH`・`-X=PATCH`・`--method=patch` の旗の形を読み分けない）。ref を読むだけの `gh api …/git/refs/…` も聞く。変異: `scripts--history-gh-api-ref-case-sensitive`・`scripts--history-gh-api-encoded-path-not-decoded`・`scripts--history-gh-api-tag-ref-not-read`・`scripts--history-gh-api-graphql-ref-not-read`
- **消した変異**（判定を単純にして、守る性質が無くなったため。`AGENTS.md` の (b) に当たる）: `scripts--os-down-pkill-user-not-read`・`scripts--os-down-pkill-match-all-not-read`・`scripts--os-down-pkill-any-name-asks`（pkill の旗・パターン・名前の読み分け）・
  `scripts--history-gh-api-delete-any-endpoint`・`scripts--history-gh-api-get-ref-asks`（gh api のメソッドと GET の読み分け）。同じ回で足してすぐ消した旗の読み分けの変異 7 件（pkill の `-v`・`--inverse`・値をつなげた `-U`・束ねた旗・シグナル名の除外・gh api の PATCH・メソッドの旗の形）も、同じ理由で残していない
- **記録（決めの範囲外と判定したもの）**: 標準入力・ヒアストリング・別のスクリプトの経由（`echo 'git stash' | bash`・`bash <<<'git stash'`・`bash x.sh`・`python3 - <<'EOF' …subprocess…`・`node -e …execSync('git stash')`・変数を使った `G=git; $G stash`・`git config alias.nuke …`）は読まない（協力的なエージェントの事故が対象。決定 7）。`xargs` だけは上のとおり聞く側へ戻した（`git -c alias.x='…' x` のように別名を呼ぶ形は、3 回目のレビューで読む側へ戻した。下）

### PR #817 の 3 回目のレビューと /code-review（2026-12-21）

旗を読み分けない方針（上の 2 回目の節）のまま、語の一致で塞いだ。

- **`parallel` を `xargs` と同じに扱う**（`viaXargs` と包むコマンドの表）。`git diff --name-only | parallel git checkout`・`parallel git {} ::: stash` は deny、`parallel git push -f ::: origin`・`parallel gh pr merge ::: 817`・`parallel reboot ::: 1`・`parallel pkill ::: node` は ask。変異: `scripts--discard-parallel-not-via-xargs`・`scripts--args-parallel-not-wrapper`
- **deny の直し方に足した**（`REWRITE_GUIDE`）: 「`xargs`・`parallel` を経た git は下位コマンドにかかわらず止まる（対象を並べて 1 回の git に書く）」「別名を使わず組み込みの名前で書く」。変異: `scripts--discard-rewrite-guide-no-xargs`
- **OS を落とす判定**: `skill` を `pkill`・`killall` と同じく引数を読まず全部聞く。`xargs`・`parallel` を経た `kill` は引数を読まずに聞く（以前は `echo 1 | xargs kill 1234` を通していた）。
  `kill` の対象に `0`・`-` で始まる負の数（`-- -1234` を含む）・先頭の 0 を除くと 1 になる値（`01`・`001`）があれば聞く。変異: `scripts--os-down-skill-not-declared`・`scripts--kill-guard-xargs-kill-not-read`・`scripts--kill-guard-zero-target-not-read`・`scripts--kill-guard-negative-target-not-read`・`scripts--kill-guard-leading-zero-not-read`
- **main へのマージ**: `gh api` の引数に `/merges`（`repos/<o>/<r>/merges`）・`mergeBranch`・`createCommitOnBranch` を含めば聞く（語の一致。メソッドは読まない）。変異: `scripts--merge-gh-api-merges-endpoint-not-read`・`scripts--merge-gh-api-merge-branch-not-read`・`scripts--merge-gh-api-create-commit-on-branch-not-read`
- **git の別名**: 組み込みの下位コマンドの許可リスト（`GIT_BUILTIN_SUBS`。`git --list-cmds=…` の全部〈git 2.43〉。1 か所の定数）の外の名前は、候補にして deny にする（直し方: 別名を使わず組み込みの名前で書く）。`git co -f`・`git -c alias.zz='checkout -f' zz`・`git nuke` は deny、`git status`・`git log` ほかの組み込みは通る。外部の `git-<名前>`（`git lfs` など）も同じく deny になる。
  変異: `scripts--discard-git-alias-not-candidate`・`scripts--discard-git-alias-classified-safe`・`scripts--discard-git-builtin-list-lacks-status`
- **作り直した変異**: コードの行がずれて当たらなくなった 15 件（`m1533`・`m1709`・`m5675`・`m5678` と `scripts--` の 11 件）は、同じ壊し方でパッチを作り直した（`m5675` は `kill 1` を聞かない壊し方、`m5678` は負の数を読まない壊し方に当たりが変わった）。
  `scripts--discard-variable-subcommand-not-candidate` は、組み込みの許可リストが `$S` も候補にするため、変数と別名の両方を落とす壊し方にした

## 追記（2026-12-24・#836） — 作業ツリーを明示した restore も変更を見る

- **ステータス**: Accepted（2026-12-24 起草。PR #841 のマージで採択）
- **背景**: `git restore` の許可リストに `--worktree`/`-W` が無く、`git restore --source origin/main --worktree -- <path>` が、対象に未コミットの変更が無くても読み切れない破棄の操作として ask になった。
  #826 のレビュー役 2 体が main と比べるためにこの形を使い、4 件聞いた（うち 2 件は作業ツリーが clean で、失う変更は無かった）。1 件目は承認まで約 12 時間止まった
- **決めたこと**: `restore` の許可リストに `--worktree`/`-W` を足す（追記（#804）の決定 3 の「破棄の操作そのもの」の例の `git restore --worktree` は、例に残したまま、変更を見る形へ移した旨の注をこの追記へのリンクつきで付けた）
  - `--worktree` だけ（`--source`/`-s` つきも）は、既定の動き（作業ツリーを戻す）を明示するだけなので、rev 無し・rev つきの今の形と同じく、作業ツリーの変更（index との差）を見る（scope `worktree`）
  - `--staged --worktree`（束ねた `-SW`・`-WS` も）は index と作業ツリーの両方を戻すので、ステージ済みの変更も見る（scope `any`）。`--staged` だけは今までどおり通す
  - 長い選択肢の省略形（`--work`）・値を取る `-s` を束ねた形（`-Ws <rev>`）・ほかの選択肢を束ねた形（`-SWp`）は、今までどおり読み切れない形として ask
  - 未コミットの変更を消しうる git（`restore`・`checkout`・`reset`・`clean`・`stash`・`switch` ほか）で、引数が `-h`・`--help` の 1 つだけの形は、使い方を出すだけなので聞かずに通す（#836 のレビュー。`git restore -h` が人に聞いた。
    レビュー役が実際の git で、この 6 つに `-h` を付けても使い方を出すだけで何も消さないことを確かめた）。変異: `scripts--discard-help-with-other-words-passes`
- **試験で示したこと**: `discard-guard.test.mjs` の「確かめてよい単純な形」に 9 形を足し、実際の git で、clean なら通す・作業ツリーに変更があれば聞く・`--staged --worktree` はステージ済みだけでも聞く・`--worktree` だけはステージ済みだけなら通す、を確かめた。
  変異: `scripts--discard-restore-worktree-passes`・`scripts--discard-restore-staged-worktree-passes`・`scripts--discard-restore-staged-worktree-scope-worktree`
- **残余**: 聞かずに通す形が増える（clean な作業ツリーでの `--worktree`）。変更があれば今までどおり聞くので、決定 1 の「実際に未コミットの変更を消す操作」の範囲は変わらない
  `--staged` だけの restore（`-S` も）は、index だけを戻して作業ツリーを消さないので、今も変更を見ずに通す（ステージ済みの変更は index から外れるが、作業ツリーに残る）
  `-h`・`--help` を 1 つだけ渡す形も、聞かずに通す形として増えた。`-h`・`--help` がほかの語と並ぶ形（`git restore -h a.ts`・`git checkout -h -- a.ts`・`git clean -h -f`）は、使い方を出すだけとは限らないので今までどおり聞く

## 追記（2026-12-24・#835） — コマンドの書き方を見る判定

- **ステータス**: Accepted（2026-12-24 起草。この追記を入れる PR のマージで採択）
- **背景**: `AGENTS.md` の「コマンドの書き方」は、heredoc でファイルを書いて同じ呼び出しで走らせること・for でつなぐことを避けると決めているが、フックは通していた。
  2026-12-22 の並列で実装役 2 体が heredoc・`python3 -` を使い、#828 の実装役は heredoc・for・`mv` を 3 回続けて使って作業メモをリポジトリに入れた（どれも自己申告）。
  一方で heredoc を一律に止めると、`gh pr create --body "$(cat <<'EOF' …)"` などの正当な使い方まで止まる。
  上の「PR #817 の 2 回目のレビュー」の記録は、標準入力でインタプリタへ渡す形（`python3 - <<'EOF' …`）を範囲外としていた。この追記で、その形を書き方の判定として deny の側へ移す（未コミットの変更の判定は、今までどおり本文を読まない）

### 数えたこと

2026-12-20〜12-23 のサブエージェントの記録（15 体・Bash の呼び出し 1763 件。まとめ役が手元で数えた）:
数えた範囲は、2026-12-24 に、まとめ役の 1 セッション（#829〜#838 の前の並行実装。Claude Code のセッション `351cb919-…` の `subagents/*.jsonl` 35 本。実装役とレビュー役の全部）。
assistant の `Bash` の呼び出しを、`timestamp` が 2026-12-20T00:00Z 以上・2026-12-24T00:00Z 未満のものに限った。
「15 体」は 35 本のうち、下の形のどれかに当たった記録の数。分類はまとめ役の手元のスクリプト（`count-shell-forms.mjs`。正規表現での分類で、フックの判定とは別）。2026-12-24 に実装役が同じ範囲で流し直し、下の数と一致した:

| 形 | 件数 | 別の書き方 |
|---|---|---|
| `for` | 35 | ほとんどはパッチに `git apply --check` を並べる読むだけの形。1 回のコマンドに対象を並べるか、1 つずつ流せば済んだ |
| heredoc でファイルを書く | 21 | 多くは `cat >> <リポジトリのテストのファイル> <<'EOF'`。Edit で済んだ |
| heredoc でスクリプトを流す | 13 | ソースの書き換え。Edit で済んだ |
| `python3 -` | 12 | ソースの書き換え。Edit で済んだ |
| `node -e` | 7 | ファイルに置いたスクリプトで済んだ |

どれも別の書き方（Write・Edit・ファイルに置いたスクリプト）で済んだ。

### 決めたこと

判定は `scripts/lib/command-style-guard.mjs`（入口は `scripts/agent-guard-hook.mjs`）。

0. **この判定は、正直なエージェントの書き方の癖を直す歯止めであって、意図したすり抜けを塞ぐ境界ではない。** 境界は既存の判定
   （未コミットの変更を消す git・本番デプロイ・main へのマージ・OS を落とす操作・履歴を失わせる操作）で、そちらは今の作りのまま変えない。
   この判定はシェルの文法を読み切らない。引用・展開・複合コマンド・包む語ほかで書き換えれば通る形が残る。それは境界ではないので塞がない。
   記録に実際に出た形（下の 1）を確実に deny にし、知らせる形（下の 2）を確実に知らせる。**それ以外の読みにくい形は通す**（fail open。読めないものを deny にしない。
   終端の行が無い・終端の語が読めない heredoc は、演算子の行までを読んで後ろを本文とみなす。知らない選択肢は値を取らないとして読む）
1. **deny（書き直し方を返す）**: 標準入力（heredoc・`<<<`）の本文を、インタプリタにコードとして流す形。`python3 - <<…`・`python3 <<…`・`node <<…`・`node - <<…`・`bash <<…`・`sh <<…`・`bash -s <<…` ほか
   （`python*`・`node`・`bun`・シェル・`perl`・`ruby`・`php`。`cd <パス> &&`・環境変数の代入・`env`・`sudo`・`timeout`・`nice` ほかを前に付けた形も。
   包む語と予約語は、宣言の判定と同じ表〈`agent-guard.mjs` の `WRAPPERS`・`KEYWORDS`・`skipOptions`〉を `commandHeadIndex` で共有して読む。既存の判定の振る舞いは変えていない）。
   引用符・注釈の中の `<<` は演算子と読まない。fd の番号つき（`0<<`・`0<<<`）・標準入力の別名（`/dev/stdin`・`/dev/fd/0`・`/proc/self/fd/0`）も `-` と同じに扱う（最初の自動のセキュリティレビューの 1・2・3・5）。
   理由: 本文のコードはフックから読めず、歯止めの外になる。記録の 25 件（heredoc でスクリプトを流す 13・`python3 -` 12）はどれも Edit で済んだ。
   返す文に書き直し方を書く: ファイルは Write・Edit で書く。スクリプトは Write で置いて、別の呼び出しで `node <パス>`・`python3 -I <パス>` を流す
2. **止めずに知らせる**: heredoc でファイルを書く形（`cat > / >> <パス> <<…`・`cat <<… > <パス>`・`tee`）・`for … in …; do`・`python3 -c`・`node -e`（`--eval`・`-p`・`--print` も）。
   知らせる文に、決まり（`AGENTS.md`「コマンドの書き方」）と書き直し方を書く。件数が多く（heredoc でファイルを書く 21・for 35・`node -e` 7）、読むだけの形も混ざるので、止めずにモデルへ知らせる
3. **今までどおり通す（知らせもしない）**: `$(cat <<'EOF' … EOF)` を引数にする形（`git commit -m "$(cat <<'EOF' …)"`・`gh pr create --body "$(cat <<'EOF' …)"`）・
   `while ps -p <PID> > /dev/null; do sleep 10; done`・ファイルに置いたスクリプト（`node <パス>`・`python3 -I <パス>`）・
   スクリプトのファイルや `-m` を渡したうえで標準入力にデータを渡す形（`node a.mjs <<'EOF'`・`python3 -m json.tool <<'EOF'`）・heredoc の本文の文章（本文の行はコマンドとして読まない）
4. **既存の判定が今の形のまま優先する。** ほかの判定（本番デプロイ・OS を落とす操作・main へのマージ・履歴を失わせる操作・未コミットの変更を消す git）が決定（ask・deny）を返したときは、
   書き方の判定を流さない。`bash <<'EOF'` の中の `reboot`・`./deploy/deploy.sh` は今までどおり ask で、deny に化けない（deny は人が承認する道が無い）。
   決定が無いときだけ、ほかの判定の知らせ（`pnpm --filter`・先行 PR・閉鎖キーワード）と書き方の判定を `combineDecisions` で束ねる
5. **知らせはモデルに届く形で出す。** Claude Code の PreToolUse フックの出力の仕様（[公式の文書](https://code.claude.com/docs/en/hooks)、2026-12-24 に読んだ）:
   「The `additionalContext` field passes a string from your hook into Claude's context window.」（PreToolUse では「next to the tool result」に入る）・
   `systemMessage` は「Warning message shown to the user」・`permissionDecisionReason` は「For `"deny"`, shown to Claude. For `"allow"` and `"defer"`, written to the debug log only」。
   そこで知らせは `permissionDecision` を付けずに `hookSpecificOutput.additionalContext`（モデル）と `systemMessage`（人）に同じ文を書く（`pnpm-filter-guard.mjs` と同じ形）。
   `permissionDecision: "allow"` は使わない（理由がモデルに届かず、許可の確認も飛ばしてしまう）。
   既存の知らせ（先行 PR の `systemMessage`）も、入口の `combineDecisions` が知らせだけのときに同じ文を `additionalContext` に写すので、モデルに届いている

### 試験で示したこと

- `scripts/lib/command-style-guard.test.mjs`: deny・知らせる・通すの各形と、deny の理由・知らせの文の書き直し方
- `scripts/agent-guard-hook.test.mjs`: 入口の配線（deny・知らせ・通す）と、既存の ask（本番デプロイ・OS を落とす操作・main へのマージ・履歴）・deny（未コミットの変更）が今の形のまま返ること。知らせ同士（`pnpm --filter` と for）は 1 つにまとまること
- 足した変異（`scripts--style-*` の 16 件）は `mutation-check.mjs --id` で 16/16 検出: `-` を標準入力と読む・`<<<` を読み後ろのコマンドも読む・スクリプトのファイルへのデータは通す・`$(cat <<'EOF' …)` は知らせない・for と `-c`/`-e` を知らせる・本文の行を読まない・deny の直し方・`additionalContext`・既存の決定を上書きしない・
  包む語を読み飛ばす・単一引用符と注釈の中の `<<` を読まない・終端の無い heredoc でも演算子の行は読む・fd の番号・標準入力の別名

### 残余

- **この判定は境界ではない（決めたこと 0）。** シェルの文法を読み切らないので、書き換えれば通る形が残り、塞がない。
  自動のセキュリティレビューが 2 回目に挙げた形（`python -i`・`python -m code`・ANSI-C の `$'…'` で書いた演算子や引数・コマンドの語より前のリダイレクト・
  複合コマンド〈`{ …; }`・`( … )`・`while`〉に付けた heredoc・heredoc の中の `$(…)`・`/proc/<pid>/fd/0`・算術と入れ子の取り違え・`env -S` ほか）は塞がない。
  最初のレビューの 6（知らない選択肢が前にある `perl -I lib <<'EOF'`・`ruby -r json <<'EOF'` ほか）と、読めない heredoc を deny にする直し（2・4 の fail closed の部分）も、一度直してから fail open の方針で戻した。
  継ぎはぎでは収束しなかったため（直すたびにシェルの文法の別の隙間が出た。`docs/guides/procedures/adversarial-review.md`「同じ所から 3 回穴が出たら作りを変える」・憲法 X）
- パイプでインタプリタへ渡す形（`cat x | python3 -`・`echo '…' | bash`）・`bash -c` の文字列の中の heredoc・変数を経た呼び出し・`source /dev/stdin` は読まない（歯止めであって壁ではない。決定 7）
- 知らせは止めないので、読まずに進めれば守られない。終わりの報告の自己申告（`orchestration.md` §3）と併せて見る
- 既存の決定（ask・deny）があるときは、書き方の知らせを出さない（決定の理由を今の形のまま保つため）
- この判定の後の、止まった回数・書き直した回数は測っていない（次の並行実装のあとに、同じ記録で数える）

## 追記（2026-12-27・#856） — 指標の後退を PR の Summary にも出す

決定 6 の知らせを、`pnpm check:fast` の最後に加えて、PR では CI の `quality` の job summary にも出す（`structure-metrics-notices.mjs --markdown`）。手元で `check:fast` を流さない変更でも、後退が見えるようにするため。

- **落とさない**のは同じ。後退しても、基準を測れなくても、段は成功で終わる
- main への push では流さない（比べる相手が自分自身になる）。文書だけの差分でも流さない
- 比べる相手は PR の base によらず `origin/main` との merge-base なので、枝を積み上げた PR には、親の枝の後退もまとめて出る
- 大きさ（SC040）と写し（SC041）は、増えたファイルを名指しする。比べる指標の一覧は、いままでどおり `METRICS` が持つ
