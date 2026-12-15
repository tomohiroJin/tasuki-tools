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
    サブエージェントの「単純な安全な形」（決定 2）は `-C` を読まないまま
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

`scripts/lib/pnpm-filter-guard.mjs`。pnpm は filter が 0 件に当たっても成功で終わる。`--filter`・`-F`・`--filter-prod` の値を、
`pnpm-workspace.yaml` の `packages:` から読んだパッケージ名と突き合わせる（完全一致・スコープ無しは `@*/名前`・`*` は全文への glob。pnpm 11 で確かめた）。
どれにも当たらなければ `ask`。パス（`./dir`）・git の参照・除外・読めない glob の workspace は通す（pnpm に任せる）。

### 5. `gh pr create` の直前に、閉鎖キーワードの事故を `ask` で知らせる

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
いずれも `ask`（人が承認すれば進める）で、`deny` にはしない。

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

## 追記（2026-12-16） — 本当に危ないものだけを聞く（Proposed）

- **ステータス**: Proposed（採択は人が決める）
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

- **聞く**: 本番デプロイ（ADR-0032。変えない）・`AGENTS.md` の「人の明示の指示か承認を待つ操作」・未コミットの変更を実際に消す git（変更があるときだけ。決定 3 の仕組みは保つ）・
  OS を落としうるもの・出どころの分からないプロセスを止めるもの（`kill <PID>`・`kill 1`・`kill -9 -1`・`pkill`・`killall`・`fuser -k`・`kill-port`・tmux の停止）・
  サブエージェントの `git push`・`gh pr merge|close`・枝の切り替え（`checkout --detach` を含む）・`git reset --hard`・`git worktree remove`・枝の削除
- **聞かない**: 何も止めない・壊さない形（`kill -0`・`kill -l`・`ps`・`pgrep`）・止まった command のうち上に当たらないもの
- サブエージェントの `kill <数字の PID>`（シグナルを送る形）は、通さない。測った 9 日間でサブエージェントが書いたのは 0 件で、通す実需が無い（原則 X）。PID が自分の起こしたものかをフックは見分けられない

### 変えた判定

いずれも「通す形の許可リストを足す」か「聞く範囲を名前で狭める」形で、文字列を賢く読む方向にはしていない。

1. **決定 2 の宣言 `kill`**: シグナル 0（`-0`・`-s 0`・`-n 0`・`-s0`・`-n0`）と一覧（`-l`・`-L`・`--list`）を通す（`scripts/lib/agent-guard.mjs` の `isKillProbe`）。シグナル 0 の対象は字どおりの PID（`--` の後ろは負の数も）と `%job` だけで、
   展開（`kill -0 $PID`・`kill -0 $(pgrep …)`）・グロブ・`-` で始まる語（`kill -0 -9 1`）があれば通さない（自動のセキュリティレビュー）。ほかの `kill` は今までどおり聞く
2. **決定 2「迷う形は聞く」**: 文字列全体でなく、**単純なコマンドごと**に当てる（`subagentResidualAsks`）。危ない操作の名前を自分の語に含まないコマンド（`cd`・`pnpm test`・`sleep`）は連鎖の中にあっても見ない。
   展開が名前になりうる形（頭の語が `$…`・`git`/`gh`/引数を走らせる語〈`eval`・シェル・`sudo`・`xargs` ほか〉の引数に展開）は、文字列のどこかに名前があれば聞く（`expandsIntoOperation`）。
   文字列のどこかに名前があり、どれかのコマンドの頭が引数・標準入力・ファイルを走らせる語（`echo 'git push' | bash`・`echo push | xargs git`・`bash x.sh`・`timeout` ほかの包む語も）なら、コマンドごとに読まず聞く（`headRunsArguments`。自動のセキュリティレビュー）。
   置換の中も同じ規則で読む。読めない引用・取り除けない heredoc は今までどおり文字列全体で判定する
3. **読むだけ・記録するだけの許可リスト（`isTameWords`）と単純な安全な git**: 先頭の `git -C <dir>` を 1 つだけ読む（2 つ目の `-C`・ほかの全体の選択肢は今までどおり読み切れない）。
   サブエージェントの `git -C <dir> checkout [<rev>] -- <path>`・`reset --soft|--mixed|-q`・`worktree add|list` も通す（#612 の決め「決定 2 の単純な安全な形は `-C` を読まない」を改める。消すかは決定 3 が `-C` の先で別に見る）
4. **引数の無い `git checkout`**: 枝の操作にも、消す操作にも数えない（今の状態を出すだけ）
5. **決定 3**: 連鎖でも、**どの単純なコマンドも消さないと読み切れる**なら通す（`scripts/lib/discard-guard.mjs` の `everyCommandInert`。候補の語を含まないコマンド・読むだけのコマンド・`classify` が場所に依らず `safe` とする git〈`-f` の無い `rm`/`mv`・`--detach`・`worktree add` ほか〉）。
   消しうるコマンドが 1 つでもあれば、今までどおり単純な形だけ確かめ、ほかは聞く。2 と同じく、頭が引数・標準入力を走らせる語のコマンドがあれば、連鎖を通さない（自動のセキュリティレビュー）。あわせて `git stash -q`・`git stash pop|apply -q`・`git stash push [-q] -- <path>`（そのパスの変更を見る）を単純な形に足した
6. **決定 4・決定 5**: `ask` をやめ、**止めずに知らせる**（`permissionDecision` を付けない出力。#622 と同じ形で `systemMessage`・`additionalContext` に載せる）。ほかの判定の `ask` と重なれば理由に足す

### 結果（測ったトランスクリプトの command を新しい判定に流し直した）

`scratch` に置いたスクリプトで、各 command を入口と同じ順の判定に通した。当時の状態を再現できない所は、未コミットの変更は「当時変更があると聞かれた呼び出しだけ有り」、`-C` の先は「実在する」、先行 PR は「当時の結果のまま」とした。
今の main の判定に流すと 201 件（当時の 199 件＋その後の変更で 2 件）だった。

| 理由 | 前（サブ/まとめ役） | 後（サブ/まとめ役） |
|---|---|---|
| 決定 3「形が単純でない」 | 123（75/48） | 22（12/10） |
| 決定 2 `kill` | 50（50/0） | 1（1/0。`kill -0 $(pgrep …)`） |
| 決定 2「迷う形は聞く」 | 12（12/0） | 3（3/0） |
| 決定 4 `pnpm --filter` | 10（10/0） | 0（知らせへ） |
| 決定 5 閉鎖キーワード | 3（0/3） | 0（知らせへ） |
| 先行 PR | 3（0/3） | 3（0/3） |
| 決定 2 `git-checkout-branch` | 2（2/0） | 1（1/0） |
| 決定 2 `pkill`・`git-branch-modify`・`gh-api-write` | 3（3/0） | 3（3/0） |
| 決定 3「変更がある」 | 1（0/1） | 1（0/1） |
| **`ask` の呼び出し（合計）** | **199（145/54）** | **33（19/14）** |

当時は通り、新しい判定で聞くようになった呼び出しは 0 件。止めずに知らせる出力は 14 件。

### 残余

- 決定 3 の 22 件のうち 7 件は、自動のセキュリティレビューの直し（頭が引数を走らせる語のある連鎖は聞く）で戻った分で、`timeout 300 pnpm …` のような包む語を、`git rm`・`git commit -m "…"` と同じ呼び出しにつないだ形。1 呼び出しに 1 操作で避けられる
- 残った 33 件の多くは、実際に変更を消しうる形（`git -C <wt> checkout --theirs|--ours <path>`・`git rm -f` を含む連鎖・`git stash` を含む連鎖・ループの中の `git worktree remove`）と、heredoc で書いたスクリプトを同じ呼び出しで走らせる形（`python3 - <<'EOF'` の本文に操作の名前がある）。後者は書き方で避ける（`AGENTS.md` のコマンドの書き方）
- `git checkout --theirs|--ours <path>` は、衝突の解消でまとめ役が使う日常の形だが、未コミットの変更（衝突の印）を上書きするので、今回は足していない
- 決定 7 の範囲は変えない。単純なコマンドごとに当てる作りは、`lex` の語の分け方を信じる。読めない引用・取り除けない heredoc は文字列全体の判定へ戻すが、`lex` とシェルの食い違いの新しい形が見つかれば、受け皿を文字列全体へ戻すのが先
- 決定 4・5 は知らせになったので、承認する人がいない走り方でも止まらない。知らせを読まずに進めると、偽の緑と閉鎖の事故は残る（マージ前の人のレビューで拾う）
