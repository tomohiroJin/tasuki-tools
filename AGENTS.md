# Tasuki — AI エージェント向けガイド

Tasuki は二本柱で成り立つ。**実用ツール集**（timer・poker 等、実務で使うツール群を提供する）と
**AI 駆動開発の実践場**（MCP・複数 AI エージェントによる開発プロセス自体の実践・実証）。

## 絶対規則

正本は [`docs/constitution.md`](docs/constitution.md)。以下は
その見出し（原則 I〜XI）を転記したものに過ぎない。内容・詳細は必ず正本を参照すること。

- I. テスト駆動開発（NON-NEGOTIABLE）
- II. 技術選定は ADR を通す
- III. 揮発インメモリと単純運用
- IV. 境界の型安全
- V. 実画面検証
- VI. 依存は内向き
- VII. 検査は壊して確かめる
- VIII. 記録が正本
- IX. 小さく回す
- X. 抽象は実需で
- XI. 秘密と個人情報を持ち込まない

### AI 運用規則

決定と根拠は [`docs/adr/0030`](docs/adr/0030-ai-driven-development-operations.md)、
価値観の要約は [`docs/ai-manifesto.md`](docs/ai-manifesto.md)。ここは今日どう動くかの正本。

**人の役割**（`docs/adr/0030` 決定 1 の 2026-12-20 の追記）

- 利用者が確かめるのは **main へのマージだけ**。動くものは PR ごとに見せ、フィードバックは次の小さな PR で直す
- それ以外の判断はまとめ役が決め、PR とその本文に記録する。判断や承認を求めて聞くのは、下の (a)「取り返しのつかない操作」だけ。ほかに人へ聞くのは、`docs/adr/0030` 決定 5 のレビューを通せないときと、同じ ISSUE の先行の作業を見つけたとき
- 「人に聞く」と「動くものを見てもらう」は別。判断や承認を求めるのは悪い依存で、動くものを見せてフィードバックをもらうのは正しい輪

**作業の始めに**

- 依頼の ISSUE・関係する ADR とガイドを読む。作業ブランチを確かめる
- 繰り返す作業（レビュー・実画面での確認・変異）は、記憶でなく手順書（`docs/guides/procedures/`）に従う
- ISSUE 本文の件数・「無い」という主張・仮説は、実行して確かめてから設計に使う。件数は実行して数え、識別子（SHA・番号）は出力から写す（[`docs/guides/counting-and-writing.md`](docs/guides/counting-and-writing.md)）
- 人に聞く前に、正本（`AGENTS.md`・ADR・ガイド）に決まっていないかを確かめる。決まっていれば聞かず、それに従う
- 会話で利用者が決めたことは、その場で正本（`AGENTS.md`・ADR・ガイド・ISSUE・振り返りのどれか）へ書く。メモリだけに置かない
- 同じブランチ・作業ツリーを別のエージェントが触っていないか確かめる。並行するなら分ける
- 同じ ISSUE の開いた PR・マージ済みの PR・リモートの枝を確かめる。確かめる時は、**始め**と、**PR を立てる前・終わりを報告する前**。見つけたら（途中でも）、続ける前に人へ伝える。
  引くコマンド（`gh pr list`・`git ls-remote`）と、検査・フックが何を聞くかは [`docs/guides/procedures/prior-work.md`](docs/guides/procedures/prior-work.md)。
  `git fetch --prune` はしない（他の作業ツリーの参照を消す）。検査とフック（`docs/adr/0030` 決定 5）があっても、人が確かめる操作は残る

**コマンドの書き方**（フックの確認で作業が止まらないため。まとめ役もサブエージェントも同じ。#612）

- Bash は 1 呼び出しに 1 操作。確認（`git status --porcelain`・`git log`）と操作（`checkout`・`stash`・`worktree remove`）を `&&`・`;`・for でつながない。
  つなぐと、未コミットの変更を消す git の判定（`docs/adr/0037` 決定 3）が形を読み切れず、変更の有無にかかわらず人に聞く
  （#612 の実測の記録は `docs/adr/0037` 決定 3 の追記）
- ファイルは編集の道具（Claude Code なら Write・Edit）で書く。heredoc で書いて同じ呼び出しで走らせない。
  スクリプトはファイルに置き、別の呼び出しで `node <パス>`・`python3 -I <パス>` を流す。**フックが止める操作（git・gh の書き込み・`kill`・本番デプロイ）はスクリプトに入れず、Bash で 1 つずつ流す**（スクリプトの中はフックが見ない。回避の道に使わない）
- 別の作業ツリーの git は `cd <パス> && git …` でなく `git -C <パス> …` と書く。パスは実在する作業ツリーをそのまま書き（変数・`~`・グロブ・波括弧を使わない）、`-C` は 1 つだけ（それ以外の形は聞かれる。条件の正本は `docs/adr/0037` 決定 3 の追記）。
  **ただしサブエージェントでは、`-C` があっても枝の切り替え（`switch`・`checkout <枝>`・`checkout --detach`）・許可リストの外の `reset`・`worktree add`・`worktree remove` は止まる**（`-C` を外すと本体の作業ツリーで動くので外さない。その操作はまとめ役が流す。
  `git -C <パス> checkout [<rev>] -- <path>` の取り出しは、その先に未コミットの変更があれば止まり、無ければ止まらない。`-C` つきで通る `reset` は rev の無い `reset [-q] [-- <path>…]` だけ、`worktree add` は `--detach` を付け（`-q` は可）パスと rev を書いた形だけ（`--detach` の無い形は、rev がリモートにだけある枝の名前なら git が枝を作る。PR #790 の 2 回目の /code-review）（ほかは聞かれる）〈`docs/adr/0037` の 2026-12-16 の追記〉。細目は `docs/guides/procedures/orchestration.md` の共通の指示）
- プロセスの終わりを待つのは、まとめ役もサブエージェントも `while ps -p <PID> > /dev/null; do sleep 10; done` と書く。command に `kill` の字（`pkill`・`killall`・`grep killed` も）があると、
  まとめ役でも聞かれる。通るのは字どおりの単一の `kill [-<SIG>|-s <SIG>] <正の PID>…`（1 を除く。サブエージェントでは聞かれる）と、`kill -0 <PID>`・`kill -s 0 <PID>`・`kill -n 0 <PID>`・`kill -l [<数>]`・`kill -L` だけ。
  出力を探す語にも `kill` の字を入れない（`killed` でなく `survived|検出` ほか）。`reboot`・`shutdown`・`init`・`telinit`（引数の形を問わず）・Windows 側の `wsl`・`shutdown.exe`・`powershell.exe`・`pwsh.exe`・`cmd.exe`・`wslconfig`・`loginctl`・`kexec`・`sysrq-trigger` も、まとめ役でも聞かれる（`docs/adr/0037` の 2026-12-16 の追記）
- 別の作業ツリーで検査やテストを流すときも、相対パスにしない（cwd は本体なので、本体のスクリプトが本体を見て、比べないまま緑になる）。
  `node <作業ツリー>/scripts/<スクリプト>`・`pnpm -C <作業ツリー> …` と書く。ただし `audit-agent-entries.mjs` など呼び出しの cwd で根を決めるスクリプトは、
  パスを付けても本体を見るので、別の作業ツリーではまとめ役が流す（#612 の 3 回目のレビュー）
- サブエージェントへの指示に写す細目（heredoc で本文を文章として扱う形・`node -e` の語ほか）は [`docs/guides/procedures/orchestration.md`](docs/guides/procedures/orchestration.md) の共通の指示

**人の明示の指示か承認を待つ操作**（基準は `docs/adr/0030` 決定 1 とその 2026-12-20 の追記。二つに分ける）

(a) **取り返しのつかない操作。** エージェントは自分の判断では行わず、人の明示の指示か承認の後に行う。一覧に無くても、取り消せない・外へ出る・秘密に触れる操作なら聞く

- **main へのマージ。** 利用者が確かめた後にだけ行う（利用者が自分でマージするか、利用者の明示の指示を受けてまとめ役がマージする）。まとめ役もサブエージェントも、自分の判断で main へマージしない。`gh pr merge --auto` も使わない。マージを頼むのは、CI の必須チェックが全部緑になってから
- 本番デプロイ（deploy.sh / systemctl / Caddy reload）。Claude Code ではフックが人に聞く（一覧の正本は `scripts/lib/agent-guard.mjs`。`docs/adr/0032`）
  - Codex には `.codex/hooks.json` で本番デプロイを `deny` する歯止めを置いている（`docs/adr/0032` の追記）。プロジェクトとフックを信頼しないと効かない。効いていても、人の承認を待つ操作のまま（実測の記録と手元の用意は [`docs/guides/development-environments.md`](docs/guides/development-environments.md) の「Codex で作業するとき」）
- 秘密・資格情報（`docs/adr/0011` の分類）を読む・書く・移す
- 他人のブランチの履歴の書き換え・force push
- データや記録の削除
- 依頼に含まれない ISSUE・PR・コメントの投稿、外部のサービスへの送信

(b) **PR に入れて、main へのマージの確かめで見ていただくもの。** 事前に聞かず、別の承認の場も作らない。PR 本文に「これは (b) に当たる。マージをもって採択する（確かめる）」と明記する

- ADR の採択・却下（Proposed → Accepted / Rejected）・憲法の改版。「マージで採択」と書けるのは**追記**だけ。新しい ADR は Proposed で入れ、別の PR で Accepted に書き換える（`docs/adr/0030` 決定 1 の 2026-12-20 の追記の「ステータスの書き方」）
- 検査を飛ばす・無効にする・弱める変更（テストの skip・変異の宣言の削除・走査対象の除外の追加）。何を弱めるか・なぜかを PR 本文に書く

**作業の終わりに**

- 触った範囲の検査を流す（下の「基本コマンド」。段ごとの使い分けは `docs/guides/checks.md`）
- 誤字・リンク・記録の状態の書き換え**だけ**の変更を除く、すべての変更は、**終わりを報告する前に**、実装したのとは別のエージェントの敵対的レビューを通す（`docs/guides/procedures/adversarial-review.md`）。PR を立てるかどうかに依らない。差分とコードを渡し、実装した側の結論は渡さない。通せない理由は別のエージェントを起こせない環境に限る。その時は報告の**前に**人へ聞く（「PR が無い」「時間が無い」は理由にしない。`docs/adr/0030` 決定 5）
- push を求められた作業では、コミットを溜めずに push する（作業の途中でもよい。保留中に PR がマージされ、修正が落ちた例がある）。終わりを報告するのは、検査とレビューを通したあと。報告の前に、`git ls-remote origin <枝>` が手元の HEAD と一致することと、PR が open のままであること（`gh pr view <番号> --json state,mergedAt`）を確かめる。サブエージェントに任せた作業では、push はまとめ役が行う（`docs/guides/procedures/orchestration.md`）
- 報告は次の 3 つに分けて書く（PR 本文・ISSUE・会話のどれでも）
  - **変えたこと**
  - **確かめたこと** — 流したコマンドと結果。レビューを通したなら、誰に何を渡し、指摘が何件で、どう扱ったか
  - **確かめられなかったこと** — 流せなかった検査とその理由。無ければ「なし」と書く。レビューを通せなかったなら、人に聞いた結果と理由

**環境について**

- 9p マウント（`/workspaces` など）上で検査が遅いときは、ソースを移さず
  **依存の実体だけ**をコンテナ側へ逃がす（手順は
  [`docs/guides/development-environments.md`](docs/guides/development-environments.md) の「9p 越しで実行するとき」）
- クラウドのセッション（claude.ai/code）では、プロキシで届かない取得先がある。`check-toolchain` が止めたら、
  [`docs/guides/development-environments.md`](docs/guides/development-environments.md) の「クラウドのセッションで道具を揃える」に従う。
  そこにある取得先で揃わない道具（どれが揃わないかは同じ節の表）は、**別の取得先や別の版で代えず**、
  その検査を CI に任せ、「確かめられなかったこと」に止まった道具と届かなかった取得先を書く（`docs/adr/0033`）
- 起動した dev サーバーは使い終わったら止める（`ss -tlnp` で確認）

## 文書地図

- 憲法: [`docs/constitution.md`](docs/constitution.md) —
  何を守るか（原則 I〜XI）
- マニフェスト: [`docs/ai-manifesto.md`](docs/ai-manifesto.md) —
  AI と開発するときの価値観の要約。新しい義務は持たず、憲法と ADR を指す（`docs/adr/0030` 決定 6）
- ADR: [`docs/adr/`](docs/adr/README.md)（横断。主題別の地図と一覧）・`docs/<app>/adr/`（アプリ固有） —
  なぜそう決まっているか。参照は置き場つき（例: `docs/adr/0002`）。「◯◯ の追記」の所在は [`docs/adr/addenda.md`](docs/adr/addenda.md)
- ガイド: [`docs/guides/`](docs/guides/README.md) —
  今日どう書くか。一覧と「いつ読むか」は入口の README。件数の数え方・文書の書き方は [`counting-and-writing.md`](docs/guides/counting-and-writing.md)、機能を選ぶ物差しは [`product-positioning.md`](docs/guides/product-positioning.md)
- 手順書: [`docs/guides/procedures/`](docs/guides/procedures/README.md) —
  繰り返す作業の手順（敵対的レビュー・実画面で確かめる・変異の足し方・先行する作業の確認・並行実装のまとめ役）。
  `.claude/skills/` のスキルはここへ向ける薄い入口で、手順を書かない
- 設計文書: [`docs/superpowers/`](docs/superpowers/) —
  機能ごとの設計経緯（日付つきファイル）
- 全体像・目的別の入口は [`docs/README.md`](docs/README.md) を参照

## 基本コマンド

- `pnpm check:fast` — 速い段。型・lint・単体・監査・リンク・差分の変異をまとめて流し、成功・失敗・省略理由を最後に示す。文書だけの差分では型・lint・単体を省く
- `pnpm check:full` — 全件の段。CI からコマンドと変異のシャードを導いて同じ引数で流す。依存・ブラウザの導入は先に済ませる。両方とも版が合わなければ検査を始めない。`--list` で実行予定だけを確認できる。E2E と変異の全件は CI に任せ、PR の前は触った範囲だけを流す（`check:full` は手元で全件を流したいときの道具。`docs/guides/checks.md`）
- `pnpm test` — 全パッケージのテスト
- `pnpm e2e` — E2E テスト
- `pnpm e2e:webkit` — E2E の `@core`・`@webkit` を WebKit（iPhone 15）で流す。OS の依存に sudo が要り、揃わない手元では CI（`e2e-webkit`）に任せる（`docs/adr/0031` の追記（#674））
- `TASUKI_E2E_BASE_URL=https://<公開ドメイン> pnpm verify:prod` — 本番に配った後の、読むだけの確かめ（公開中の道具の配信ハッシュと手元のビルドの一致・公開パス・`/ws` の 426。`--e2e` で続けて `pnpm e2e:prod`。配る時の確認の一覧は [`deploy/README.md`](deploy/README.md)）
- `pnpm changes:since <前のタグ>` — 前のタグから HEAD までのコミットを、wire・同期サーバー・`deploy/` に触れたかの印つきで並べる（配る順を決める材料。読むだけで、順は人が決める）
- `node scripts/check-toolchain.mjs <test|e2e|e2e-webkit|mutation>` — 開発環境の版（Node・pnpm・Bun・Chromium・WebKit・ffmpeg・Caddy）が宣言と合うか。`pnpm test`・`pnpm e2e`・`pnpm e2e:webkit`・変異検査は先にこれを通し、合わなければ始めない（`docs/adr/0031`）
- `node scripts/mutation-check.mjs` — 変異検査（全件。手元の実装中は `--changed` / `--pkg <dir>` / `--id <名前か番号,…>` で絞る。`--jobs <数>` で作業ツリーを分けて並列に流せる。CI は `--shard k/n` で分ける。段ごとの使い分けは `docs/guides/checks.md`）

個別の監査（`node scripts/audit-*.mjs`）・リンク検査（`node scripts/check-links.mjs`）・scripts の自己テストのコマンドと、それぞれが何を見るかは
[`docs/guides/checks.md`](docs/guides/checks.md)（検査系）。対象の決まり方・新しいパッケージを足したときの直し方も同じ。
CI のジョブと結果の読み方は [`docs/guides/ci.md`](docs/guides/ci.md)。ガイドの入口は [`docs/guides/development.md`](docs/guides/development.md)。
