# サイトのページ（紹介・使い方・データの行方・お問い合わせ）とフッター 設計・実装計画（第 1 段）

> マージ後の節は書き換えない。後から分かったことは末尾の補遺の節に書き、置き換えた古い節の末尾に改定の印を足す（`docs/guides/design-doc-revision.md`）。

- **日付**: 2026-12-07
- **ISSUE**: [#738](https://github.com/tomohiroJin/tasuki-tools/issues/738)（第 1 段だけ。第 2 段・第 3 段は扱わない）
- **枝・作業ツリー**: `feature/738-site-pages`（main `55ce9ca9` から）・`/home/vscode/wt/738`
- **変異 ID の帯**: 4380〜4439
- **関連**: [`docs/adr/0011`](../../adr/0011-threat-model-and-data-classification.md)（データの分類）/
  [`docs/adr/0012`](../../adr/0012-logging-secrets-and-disclosure.md)（ログ・CSP・公開窓口）/
  [`docs/adr/0015`](../../adr/0015-web-layer-structure.md)・[`docs/adr/0019`](../../adr/0019-web-layer-scope-includes-landing.md)（web 層）/
  [`docs/adr/0018`](../../adr/0018-single-entry-and-url-scheme.md)（単一の入口と URL）/
  [`docs/adr/0022`](../../adr/0022-ui-components-layer.md)・[`docs/adr/0025`](../../adr/0025-responsive-layout.md)（部品層・幅の段）/
  [`docs/guides/product-positioning.md`](../../guides/product-positioning.md) /
  `packages/ui/README.md`（書体の base 層）/ `SECURITY.md` / `deploy/caddy/tasuki.conf`・`deploy/landing/caddy/90-landing.conf`（#434）

---

## 1. 背景

Tasuki には道具そのもの以外のページが無い（ISSUE 本文）。招かれた人が「これは何か・何が残るか」を読む場所、
データの扱いを読める場所、要望や不具合を伝える窓口が無い。第 1 段では、紹介・使い方・データの扱い・お問い合わせの 4 ページと、
玄関と全部の道具の下端のフッターを置く。

### 1.1 まとめ役の決め（`decisions.md` の「#738」からの写し）

1. 窓口は **A（GitHub の Issues）**。要望・不具合のテンプレートを `.github/ISSUE_TEMPLATE/` に足す。Discussions は無効なので案内しない。脆弱性は `SECURITY.md` へ案内。メールアドレスは載せない
2. 玄関（`apps/landing`）の中の画面にする。URL は `/about/`・`/guide/`・`/privacy/`・`/contact/`。本文の正本はリポジトリの Markdown を第一候補にし、使えなければ理由を書いて TSX に置く。道具の一覧は `apps/landing/src/tools.ts` から作る
3. 検索エンジン: いまのまま全ページ `noindex`（#434 の決めを変えない）
4. データの扱いは、コードと設定から数えた事実だけを書く。法令の義務には触れず、透明性のために書く。図は 1 枚（字は base 層を実測）
5. 使い方はページにまとめる。各道具の画面の「？」は作らない
6. 商標の注記・クレジットは第 2 段（やらない）
7. ライセンスは #740（対象外）
8. 日本語だけ
- フッターは共通の部品 1 つ。玄関と全部の道具の画面の下端に置く。説明のページはルームに接続しない
- 持ち帰り（#741）とキーボードの近道（#743）は main に無いので、本文に「できる」と書かない

### 1.2 実行して確かめた事実（ISSUE 本文の主張の裏取り）

| 主張 | 確かめた結果 | 根拠（ファイル・定数） |
|---|---|---|
| Caddy の包括フォールバックで `/about/` などが玄関へ届く | **届く。追加の設定は要らない。** 拡張子の無い経路は `@spa` が `/index.html` へ書き換える（`/about` も `/about/` も） | `deploy/landing/caddy/90-landing.conf` の `@spa { not file; not path_regexp \.[^/]*$ }` |
| dev サーバーで届くか | 届く。玄関の Vite は `appType` の既定（SPA）で、知らない経路に `index.html` を返す。道具の転送（`/timer` ほか）とは重ならない | `apps/landing/vite.config.ts`（`proxy` は道具のパスと `/ws` だけ） |
| E2E の配信で届くか | 届く。E2E は本番と同じ Caddy 断片と実ビルドで配る | `e2e/README.md` の冒頭 |
| ルームコードつきの URL との区別 | 参加用 URL は `/?room=CODE`（pathname が `/`）。説明のページは pathname で分かれるので重ならない | `docs/adr/0018` 決定 2 |
| 玄関は開いた瞬間に WebSocket をつなぐ | **つなぐ**（ルームコードが無い作成の画面でも）。だから説明のページは `App`（`useHubSync`）を描く**前**に分ける | `apps/landing/src/hub/use-hub-sync.ts` の `useEffect` の `new SyncConnection(…)`・`conn.connect()` |
| 解析・Cookie が無い | **無い。** CSP が `default-src 'self'`・`connect-src 'self'`。`document.cookie` の使用は 0 件 | `deploy/caddy/tasuki.conf` の `Content-Security-Policy`・`git grep -n "document.cookie" -- 'apps/*/src/**' 'packages/*/src/**'` が 0 件 |
| アクセスログを出さない | 出さない（MUST NOT） | `docs/adr/0012` 決定 D3 |
| IP は HMAC にした値だけを処理の間だけ持つ | その通り。レート制限器のエントリと接続の長い方まで。ソルトは起動ごと | `docs/adr/0012` 決定 D3・`packages/rate-limit/src/client-key.ts` |
| 「アイドル 30 分でルームが消える」 | **既定 30 分。** 全員が offline になってからの経過で、60 秒おきに見回る。ほかに、名簿の最後の 1 人の退出で即時に消え、再起動でも消える。本番の env の値はリポジトリからは測れない（`env.example` は 30 分） | `apps/tasuki-sync/src/config.ts` の `roomIdleTtlMs: intEnv(env["ROOM_IDLE_TTL_MS"], 1_800_000)`・`apps/tasuki-sync/src/create-sync-server.ts` の `RECLAIM_SWEEP_MS = 60_000`・`apps/tasuki-sync/src/application/destroy-room.ts` の docstring・`deploy/timer/env.example` の `ROOM_IDLE_TTL_MS=1800000` |
| AI 生成で「入力した文言」を送る | **送らない。** プロンプトは許可リストの言語・難しさ・種類から作る決まったもので、利用者が書いたタイトル・本文は入らない（利用者に由来する情報は入らない）。ただし CLI が動かした記録をサーバーのディスクに残すことがあり、サーバーの OS・日付などと使われ方の情報も Anthropic へ出す（`claude-cli-topic-provider.ts` の引数に `--no-session-persistence` が無い。W2）。送るのは同期サーバー（`claude -p`・API キー）で、利用者のブラウザからではない。しかも **AI は合言葉（`AI_UNLOCK_KEY`）で解錠したルームでだけ**使える | `packages/topic-core/src/prompt.ts` の `buildTopicPrompt`（docstring「利用者が手で書いたタイトル・本文はここへ入らない」）・`docs/adr/0012` の追記（#459）・`apps/tasuki-sync/src/config.ts` の `aiUnlockKey` |
| 端末に残る記録は「押したときだけ残す（IndexedDB）」 | **一部だけ。** うちわけ（IndexedDB）は押したときだけ。timer の完成記録（IndexedDB）は**完成したとき自動で**残り、参加者の表示名と**ルームのコード**（`roomId`）を含む。agenda・roulette・checkin も自動で localStorage に残す（#671・#672） | `apps/timer-web/src/sync/use-timer-sync.ts` の `persistRecordIfComplete("complete", rec, saveRecord)`・`apps/tasuki-sync/src/application/apply-room-level-event.ts` の `buildCompletionRecord(…, room.code)`・`docs/adr/0011` の追記（2026-11-29） |
| Discussions は無効 | 無効（`has_discussions: false`）。Issues は有効 | `gh api repos/tomohiroJin/tasuki-tools --jq '{has_discussions, has_issues}'`（2026-12-07） |
| 脆弱性の窓口 | `security.txt` → `SECURITY.md`。**ただし非公開の報告窓口は「準備中」**（private vulnerability reporting が無効） | `apps/landing/public/.well-known/security.txt`・`SECURITY.md` |
| ルーレットの乱数はサーバー | その通り。`node:crypto` の `randomInt` | `apps/tasuki-sync/src/adapters/crypto-random-source.ts` |
| 自然な語の多くが書体の base 層に無い | **無い。** 最初の下書きで 57 字が base 層の外だった（扱・送・確・玄・関・文・検・査 ほか）。§2.4 で文言を base 層に収めた | `@tasuki/test-css/font-base` の `outsideBase`（作業ツリーの外の一時スクリプトで測った） |

### 1.3 端末に残るもの（`git grep` で数えた全部）

数え方: `apps/*/src`・`packages/*/src` の製品コード（テストを除く）から、引用符の中で `tasuki` に `.`・`:`・`-` が続く文字列と、`tdd-mob` で始まる文字列を `git grep -E` で引き、
保存の API（`localStorage`・`safeLocalStorage`・`openDatabase`）の使用と突き合わせた。`sessionStorage`・`document.cookie`・`caches`・`serviceWorker` は 0 件。

| # | 保存の名前 | 置き場 | 使う画面 | 中身 | いつ残すか | 根拠（ファイル・定数） |
|---|---|---|---|---|---|---|
| 1 | `tasuki:display-name` | localStorage | すべての道具 | 最後に入れた名前 | 名前を入れて入ったとき | `packages/sync-client/src/resume-identity.ts` の `DISPLAY_NAME_KEY` |
| 2 | `tasuki:resume:<ルームのコード>` | localStorage | すべての道具 | ルームのコード・参加者の ID・入り直すための値・名前 | ルームに入ったとき（退出したとき・ルームが無いと分かったときに消す） | 同 `RESUME_PREFIX`・`clearResumeIdentity` |
| 3 | `tasuki:recent-room-names` | localStorage | トップの画面（玄関） | 前に作ったルーム名（新しい順に 5 件まで） | ルームを作ったとき | `apps/landing/src/hub/recent-room-names-store.ts` の `RECENT_ROOM_NAMES_KEY`・`recent-room-names.ts` の `MAX_RECENT_ROOM_NAMES = 5` |
| 4 | `tdd-mob:notify:v1` | localStorage | TDD Mob Pro Timer | 交代の知らせの設定（音・通知など） | 設定を変えたとき | `apps/timer-web/src/prefs/local-prefs.ts` の `NOTIFY_KEY` |
| 5 | `tdd-mob:notify-hint-seen:v1` | localStorage | TDD Mob Pro Timer | 知らせについての説明を閉じたか | 説明を閉じたとき | 同 `NOTIFY_HINT_KEY`・`apps/timer-web/src/ui/Session.tsx` の `dismissHint` |
| 6 | `tdd-mob-pro-timer` | IndexedDB | TDD Mob Pro Timer | 完成したセッションの記録（お題の題・参加者の名前・かかった時間・交代の回数・ルームのコード） | セッションを完成したとき（自動）。件数の上限なし | `apps/timer-web/src/records/indexeddb.ts` の `DB_NAME`・`STORE_NAME = "completion-records"` |
| 7 | `tasuki.agenda.scenarios` | localStorage | Agenda Timer | 保存したシナリオ（会の名前・ステップの名前と長さ） | 保存を選んだとき | `apps/agenda-web/src/storage/saved-scenarios.ts` の `SAVED_SCENARIOS_KEY` |
| 8 | `tasuki.agenda.recent` | localStorage | Agenda Timer | 前に使ったシナリオ（5 件まで） | 進行が始まったとき（自動） | `apps/agenda-web/src/storage/recent.ts` の `RECENT_KEY`・`MAX_RECENT = 5` |
| 9 | `tasuki.agenda.records` | localStorage | Agenda Timer | 終わったときの一覧（Markdown。50 件まで） | 進行が終わったとき（自動） | `apps/agenda-web/src/storage/records.ts` の `RECORDS_KEY`・`MAX_RECORDS = 50` |
| 10 | `tasuki.agenda.sound` | localStorage | Agenda Timer | 音あり・音なし | 切り替えたとき | `apps/agenda-web/src/hooks/use-sound-setting.ts` の `SOUND_SETTING_KEY` |
| 11 | `tasuki.agenda.chime` | localStorage | Agenda Timer | 時間切れの音の選択 | 選んだとき | 同 `CHIME_SETTING_KEY` |
| 12 | `tasuki.roulette.regulars` | localStorage | Facilitator Roulette | いつものメンツ（組の名前・名前の並び。10 組まで） | 保存したとき | `apps/roulette-web/src/storage/regulars.ts` の `REGULARS_KEY`・`regulars-rules.ts` の `MAX_GROUPS = 10` |
| 13 | `tasuki.roulette.recent` | localStorage | Facilitator Roulette | 前に回したメンツ（ゲストの名前の並び・選ぶ人数・決め方。5 件まで） | 回したとき（自動） | `apps/roulette-web/src/storage/recent.ts` の `RECENT_KEY`・`MAX_RECENT = 5` |
| 14 | `tasuki.roulette.records` | localStorage | Facilitator Roulette | 結果（Markdown。50 件まで） | 結果が出たとき（自動） | `apps/roulette-web/src/storage/records.ts` の `RECORDS_KEY`・`MAX_RECORDS = 50` |
| 15 | `tasuki.checkin.records` | localStorage | Check-in Cards | 開いた回の札（Markdown。50 件まで） | 札を開いたとき（自動） | `apps/checkin-web/src/storage/records.ts` の `RECORDS_KEY`・`MAX_RECORDS = 50` |
| 16 | `tasuki:track:notify-long-running:v1` | localStorage | Uchiwake | 長く続いたら知らせる設定 | 切り替えたとき | `apps/track-web/src/platform/notify.ts` の `NOTIFY_PREFERENCE_KEY` |
| 17 | `tasuki-track` | IndexedDB | Uchiwake | 残した記録（作業の名前・始めと終わりの時刻。50 件まで） | 「この端末に残す」を押したとき | `apps/track-web/src/storage/saved-store.ts` の `DB_NAME`・`saved-record.ts` の `MAX_SAVED_RECORDS = 50` |
| 18 | `tasuki.dice.face-colors` | localStorage | Dice | 面ごとに最後に振った色の並び | 振ったとき | `apps/dice-web/src/storage/dice-colors.ts` の `DICE_COLORS_KEY` |
| 19 | `tasuki.dice.stage-quality` | localStorage | Dice | 見た目の設定 | 選んだとき | `apps/dice-web/src/storage/stage-quality.ts` の `STAGE_QUALITY_KEY` |
| 20 | `tasuki.poker.keyboard` | localStorage | Planning Poker | キーボード操作の入・切 | 切り替えたとき | `apps/poker-web/src/storage/keyboard-pref.ts` の `KEYBOARD_PREF_KEY`（#743。main の取り込みで加わった。ページでは「トップの画面」の次に並べる） |

保存ではない一致（ページに載せない。§4.3 の検査の除外の表に理由つきで置く）:

| 文字列 | 何か | 根拠 |
|---|---|---|
| `tdd-mob:preferences:v1` | 古い版の鍵。**読まず書かず、見つけたら消すだけ** | `packages/sync-client/src/resume-identity.ts` の `LEGACY_PREFERENCES_KEY`・`clearLegacyPreferences` |
| `tdd-mob:notify-changed` | 同じタブの中の知らせのイベント名 | `apps/timer-web/src/prefs/local-prefs.ts` の `NOTIFY_CHANGED_EVENT` |
| `tasuki-track-long-running` | OS の通知の `tag` | `apps/track-web/src/platform/notify.ts` |
| `tasuki-dev-hub-redirect` | dev サーバーのプラグイン名（本番に入らない） | `packages/dev-hub-redirect/src/index.ts` |

topic の画面は、表の 1・2 のほかに端末へ何も残さない（`git grep` で 0 件）。poker は 1・2 のほかに表の 20（キーボード操作の入・切）だけを残す。

### 1.4 サーバーが持つもの（揮発のメモリだけ）

- ルームのコードと名前・合言葉（付けたとき。平文は保管だけ・名簿へは「付いているか」だけ。`docs/adr/0011` の追記（#638））
- 名簿（表示名・在席の道具）・各道具の状態（お題・poker のアイテム名と見学・agenda のステップ名・checkin の札・track の作業名・dice の直近 50 件のログ）。分類はどれも「個人に紐づく」で、**揮発のみ・ログへ出さない・配信はする**（`docs/adr/0011` 決定 1 と各追記）
- IP の HMAC 値（`docs/adr/0012` 決定 D3）
- 消える時機: 全員 offline から `ROOM_IDLE_TTL_MS`（既定 30 分）・60 秒おきの見回り（最大で約 31 分）／名簿の最後の 1 人の退出で即時／再起動（原則 III）
- ログ: 制御されたロガ 1 本・語彙は固定・ルームは起動ごとのソルトから作る `roomRef` で指す（`docs/adr/0012` 決定 D1・D2）

---

## 2. 決め（細目）

### 2.1 URL と画面の切り替え

- **玄関の入口（`apps/landing/src/main.tsx`）で、`App` より前に分ける。** 新しい `Root`（`apps/landing/src/site/Root.tsx`）が
  `window.location.pathname` を `sitePageOf`（後述）で引き、説明のページなら `SitePage` を、そうでなければ今までどおり `App` を描く。
  `App`・`useHubSync` を描かないので、**説明のページは WebSocket を開かない**（ルームに接続しない・名簿に載らない）
- 受ける経路は 8 つ: `/about`・`/about/`・`/guide`・`/guide/`・`/privacy`・`/privacy/`・`/contact`・`/contact/`。大文字小文字は区別する（`/About/` は今までどおり玄関）。
  クエリ（`?room=` ほか）は見ない。それ以外の pathname は今までどおり玄関（`App`）
- **ページの間の移動は素の `<a href>`**（全体の読み込み）。ルーターを足さない（原則 II・X）
- Caddy の設定は変えない（§1.2）。ADR 0018 の決定 2（URL の体系）に「玄関の説明のページ」の行を足す追記を **Proposed** で書く（Task 2）
- 検索エンジン: `index.html` の `meta robots` と `X-Robots-Tag` はそのまま（`noindex, nofollow`）。`robots.txt` も変えない
- `document.title` はページごとに `<ページの題> | Tasuki`

### 2.2 本文の正本の置き場 —— Markdown ではなく TSX（理由）

`packages/markdown`（`parseMarkdown`）と `@tasuki/web-kit/reader` の `Markdown` を読んで、**使わない**と決めた。

1. **サイトの中へのリンクが描けない。** リンク先は `http(s)://` と `mailto:` だけを通し、`/privacy/` のような相対の経路は `href: null`（字だけ）になる（`packages/markdown/README.md`）。通すには XSS の守りの要（`safeHref`）を緩める
2. **リンクは必ず新しいタブで開く**（`target="_blank"`。`packages/web-kit/src/reader/markdown.tsx`）。ページの間の移動に合わない
3. **表が無く、見出しは h3 から**（`headingBase` は 3 か 4）。ページの h1・h2 の構造が作れない
4. **道具の一覧（`tools.ts`）を差し込めない。** 写しを作ることになる（ISSUE の「写しを作らない」に反する）
5. 上を足すと、利用者の書いた本文（お題）を描く解析器に、使い手が 1 つ（このページ）だけの機能を足すことになる（原則 X）

そこで、**本文は 1 ページ 1 つの TSX に置く。** 文言を変えるときはそのファイルの JSX の字を直す。
事実がコードとずれないよう、数えられる事実（端末の保存・ルームの寿命・道具の一覧・リンク）はデータのファイルに置き、テストでコードと突き合わせる（§4.3）。

### 2.3 ページごとの見出しの骨子

器はどのページも `.ui-page.ui-page--prose`（読む画面・40rem。`docs/adr/0025` 決定 2）。h1 はページの題、区画は h2、小見出しは h3。

| ページ | h1 | h2（順に） |
|---|---|---|
| `/about/` | Tasuki について | 3 つの性質 ／ 道具の一覧 ／ こんな場で使われています ／ 作っている人と作り方 ／ キーボードと読み上げ |
| `/guide/` | 使い方 | 3 つの手順 ／ 道具ごとの使い方 ／ よくある質問 |
| `/privacy/` | データの行方 | まとめ ／ どこに何が置かれ、いつ消えるか（図） ／ サーバーに置くもの ／ 消えるとき ／ IP アドレス ／ ログ ／ 端末に残るもの ／ AI でお題を作るとき ／ 使っていないもの |
| `/contact/` | お問い合わせ | ほしいもの・困りごと・質問 ／ セキュリティの問題に気づいたとき ／ 時間がかかることがあります |

各ページの上端に、題字のリンク（「Tasuki」・行き先 `/`）と「トップへ戻る」（`ui-button ui-button--quiet`・行き先 `/`）を置く。下端にフッター（今のページに `aria-current="page"`）。

### 2.4 文言は書体の base 層に収める（データの扱い → データの行方）

最初の下書きでは 57 字が base 層の外だった。base 層の外の字を出すと、その字が出た瞬間に ext 層（約 210KB）を取りに行き、
**700 の太さには ext 層が無い**ので見出しの字は代替の書体で出る（`packages/ui/README.md`「書体」）。そこで、**4 ページの文言もフッターも、全部 base 層に収めた**（§3 の下書きは測って 0 字）。

- **ページの題「データの扱い」は「データの行方」にした**（「扱」が base 層に無い。フッターは全道具の画面に出るので、ext 層を全道具で引くことになる）。「行方」は、何が・どこへ・いつ消えるかを書くページの中身にも合う
- ほかに避けた語: 玄関（→ トップの画面）・送る（→ 知らせる・出す）・確かめる（→ 見る）・文字（→ 字）・検査（→ テスト）・料金（→ ただで使えます）・脆弱性（→ セキュリティの問題）・要望（→ ほしいもの）・返事（→ 時間がかかる）
- **2026-12-08 の改定: 書体の base 層に「扱・送・確・玄・関・文・検・査・料・金・脆・弱・望・返・事」を足して（`packages/ui/README.md` の「足した字の記録」）、上の対で記録した語を本来の言葉へ戻した。** 上の記述（言い換えの理由）と §3 の文言の下書きは当時の記録で、消さない。戻した言葉は次のとおり（ページに出る字だけ。コード・設計の文中の語は変えていない）

  | 当時の言い換え | 戻した言葉 | 場所 | 区分 |
  |---|---|---|---|
  | データの行方（ページの題） | データの扱い | h1・フッターのリンク・`document.title`・「紹介」からのリンク・README のリンク | 対（「データの扱い」の語そのもの。§2.4 の決め） |
  | トップの画面 | 玄関 | 「使い方」の手順 1・「あとから結果を見られますか」・「端末に残るもの」の見出し | 対（「玄関」← トップの画面） |
  | 参加用 URL を知らせる／知らせれば | 参加用 URL を送る／送れば | 「使い方」の手順 2・「紹介」の冒頭 | 対（「送る」← 知らせる・出す）。文は言い換えの跡を直しただけ |
  | 〜へ出して／出します／出しません／出した先／道具に出す指示 | 〜へ送って／送ります／送りません／送った先／道具に送る指示 | 「データの扱い」の AI の節・まとめ・図の脇の文 | 対（「送る」← 知らせる・出す） |
  | コードと設定で見たこと | コードと設定で確かめたこと | 「データの扱い」の冒頭 | 対（「確かめる」← 見る） |
  | 自動のテストで見ています／テストで見ています | 自動の検査で確かめています／検査で確かめています | 「紹介」の「キーボードと読み上げ」・「使い方」の「スマートフォンでも」 | 対（「検査」← テスト・「確かめる」← 見る） |
  | 書いた字／字の読みやすさ（字と後ろの色） | 書いた文字／文字の読みやすさ（文字と後ろの色） | 「データの扱い」・「紹介」 | 対（「文字」← 字） |
  | ただで使えます | 料金はかかりません（「使い方」の質問は「料金はかかりますか」「いいえ。料金はかかりません。」） | 「紹介」・「使い方」 | **作文**（「料金」の語は対だが、「料金はかかりません」「料金はかかりますか」「いいえ。…」の文は今回作った。記録の元は「ただで使えます」） |
  | セキュリティの問題に気づいたとき | 脆弱性に気づいたとき | 「お問い合わせ」の見出し | 対（「脆弱性」← セキュリティの問題） |
  | ほしいもの・困りごと・質問／ほしいものと困りごと | 要望・困りごと・質問／要望と困りごと（ISSUE テンプレートの名前も「要望（使っている方から）」に揃えた） | 「お問い合わせ」 | 対（「要望」← ほしいもの）。ISSUE テンプレートの名前の揃えは今回の判断 |
  | 時間がかかることがあります | 返事に時間がかかることがあります | 「お問い合わせ」の見出しと本文 | 対（「返事」← 時間がかかる）。「返事に時間がかかることがあります」の文は今回作った |

  上の表にない、対の記録が無い言い換え（「もらう」・「後ろの色」・「最初の画面」ほか）は変えていない。
- 実装で文言を変えたら、`site-copy-fits-font-base` のテスト（Task 3）が測る。足りない字を base 層へ足すのは運用者の作業（`scripts/fonts/build-base-fonts.py`）で、この段ではしない（§10 の相談 1）

### 2.5 図 1 枚（データの行方）

**HTML と CSS の図**にする（SVG にしない。字が本物の字のまま読み上げ・拡大・320px の折り返しに乗るため）。

```html
<figure class="site-flow" aria-labelledby="site-flow-title">
  <figcaption id="site-flow-title">どこに何が置かれ、いつ消えるか</figcaption>
  <ol class="site-flow-nodes">
    <li class="site-flow-node ui-panel">
      <h3>あなたの端末</h3>
      <p>名前・前に作ったルーム名・設定・記録</p>
      <p class="site-flow-when">あなたが消すまで残る</p>
    </li>
    <li class="site-flow-node ui-panel">
      <h3>Tasuki のサーバー</h3>
      <p>ルームの名前・参加者の名前・道具の中身</p>
      <p class="site-flow-when">ルームの中身はメモリだけ。全員が離れて約 30 分で消える</p>
    </li>
    <li class="site-flow-node ui-panel">
      <h3>Anthropic の API</h3>
      <p>AI でお題を作るときだけ</p>
      <p>言語・むずかしさ・お題の種類から作る決まった指示。ほかに、サーバーの OS・日付などと、使われ方の情報</p>
    </li>
  </ol>
</figure>
```

- 40rem 以上は 3 つを横に並べ、間に矢印（`::after` の飾り・字を持たない）を置く。40rem 未満は縦に積み、矢印は下向き
- 「30 分」は `room-lifetime.ts` の `ROOM_IDLE_MINUTES` から差し込む（§4.3 でコードの定数と突き合わせる）
- 見出しの h3 は図の中の小見出し（ページの h2「どこに何が置かれ、いつ消えるか」の下）。`figcaption` と h2 が同じ字になるので、h2 は `figcaption` を兼ねず、`figcaption` を `ui-visually-hidden` にする

### 2.6 フッター —— 部品と置き場

- **React の部品 `SiteFooter` は `@tasuki/web-kit/room` に置く。** `packages/ui` は CSS と静的資産だけ（`docs/adr/0022`）で、React の部品は置けない。
  web-kit の入口のうち、画面から読めて玄関も道具も既に読んでいるのは `./room`（`docs/guides/architecture.md` の層の表）。新しい入口を作ると、層の向きの許可表（`scripts/lib/layer-direction.mjs`）と公開面の検査を増やすことになるので作らない
- **ページの一覧（ID・題・経路）も同じ所に 1 つだけ置く**: `packages/web-kit/src/room/site-pages.ts` の `SITE_PAGES`・`SitePageId`・`sitePageOf(pathname)`。
  玄関の `Root` もフッターも、ここから引く（正本 1 つ）
- **見た目は部品層の `.ui-site-footer`**（`packages/ui/src/components/site-footer.css`）。9 つの画面（玄関＋8 つの道具）が使うので部品層に置く条件（2 画面以上）を満たす
- 中身（**実装での決め**）: `<footer class="ui-site-footer"><nav aria-label="このサイトについて">` の中に、**素の `<a>` を 4 つ**（Tasuki について・使い方・データの行方・お問い合わせ）並べる。**`<ul>` は使わない**（当初案は `<ul>`）。
  理由: 画面の検査と読み上げが `listitem` を数える画面があり、フッターの 4 件が混ざると数が狂う。`.ui-site-footer ul` の規則を持たないことを `packages/ui/tests/site-footer.test.mjs` が見る（変異 4403）
- リンクの当たりは 44px 以上（`min-block-size`・`min-inline-size` とも `--tap-target`＝2.75rem・`inline-flex`。「使い方」は字が短く、幅が 39px になるので幅も持つ）。字は `--font-size-sm`・色は `--ivory-dim`（`tagline` と同じ。felt の地で AA を満たす組）。timer は要素層を読まないので、リンクの色・下線を当てる規則を部品が持つ。**フォーカスの輪は部品に書かない**（部品層は `outline` を書けない・`audit-ui-components`）。要素層の `:focus-visible`（timer は自前の `base.css` の同じ規則）が当たる
- **位置（W4・実装後の決め）**: フッターの上の余白は `margin-block-start: auto`（部品層）。根（`#root`）を縦の列・高さ `100dvh` 以上にする規則は、要素層の `reset.css` の `#root:has(> .ui-site-footer)`（部品層は `#root` を書けない・`audit-ui-components`）。
  フッターは列の最後で余りを取り、中身が短い画面でも画面の下端へ下がる。**中身は伸ばさない**（列の子の `flex-grow` は 0）ので、中身の位置・ページの高さ・`100dvh - 14rem` の式・固定の帯は動かない。余りが無いときの直前の中身との間は、フッターの `padding-block-start`（`--space-3`）が持つ。
  玄関は `.site-shell`（§2.7）、timer は自前の `base.css` の `#root`（§2.7）が同じことをするので、この規則は掛からない（根の直下にフッターが無い／要素層を読まない）。
  2 つの規則は両方が要る: 根の列と高さ（要素層）が無いと余りが生まれず、部品の `auto` の余白が無いと余りを取る者がいない。どちらが欠けてもフッターは中ほどに浮く（単体テストが字面で見る。変異 4411・4412。見え方は E2E と実画面の確認で測る）
- **プロップ**:
  - `newTab?: boolean` — 道具の画面では `true`。`target="_blank" rel="noopener"` を付け、リンクの中に `<span class="ui-visually-hidden">（新しいタブで開きます）</span>` を置く
  - `current?: SitePageId` — 説明のページでだけ渡す。そのリンクに `aria-current="page"`
- **道具の画面からは新しいタブで開く（決め）。** 同じタブで離れると、道具の接続が切れて在席が消える。timer はドライバーの不在の猶予（`DRIVER_ABSENCE_GRACE_MS = 30 * 1000`・`apps/tasuki-sync/src/application/presence.ts`）の後に順番を飛ばす。読むだけのために会を乱さない
- **玄関からは同じタブで開く。** 玄関の作成の画面はルームに居ない。選択の画面からでも、戻ればルームへ入り直せる（復帰の組）
- **全面を覆う画面ではフッターを隠す。** 覆いの裏のリンクに Tab が届くと、見えない所にフォーカスが行く（WCAG 2.4.11）。覆いの根の要素に `data-hides-site-footer` を付け、
  `:root:has([data-hides-site-footer]) .ui-site-footer { display: none; }` で隠す。**この規則の置き場は、部品ではなく 3 つのアプリの CSS**（実装での決め）。
  理由: `audit-ui-components` が `:root` と `:has` を部品層で拒む。当初案の「部品の CSS が隠す」は成り立たない。3 つ: agenda の `run.css`・timer の `break.css`・うちわけ（track）の `index.css`。付ける所も 3 つ: agenda の映す表示（`apps/agenda-web/src/components/ProjectionView.tsx` の `.projection`）・timer の休憩の覆い（`apps/timer-web/src/ui/components/BreakOverlay.tsx` の `.break-overlay`）・うちわけの映す画面（`apps/track-web/src/screens/TrackDisplay.tsx` の 2 つの `main.track-display`）。
  3 つのアプリが同じ規則を持つ重複は、部品層に書けないことの代価として受ける。
- **フッターを出さない画面の表（実装後）**:

  | 画面 | 隠し方 | 理由 |
  |---|---|---|
  | agenda の映す表示（`.projection`） | `data-hides-site-footer` ＋ `run.css` の `display: none` | 全面を覆う。裏のリンクへ Tab が届く |
  | agenda の進行中の 64rem 未満 | `run.css` の `@media (width < 64rem) { html:has(.run-controls) .ui-site-footer { display: none; } }` | 下端に固定の帯（`.run-controls`）があり、フッターのリンクの当たりが帯のボタンと重なる（320px の E2E で「+3 分」と「お問い合わせ」が重なった）。余白を足して持ち上げる当初案は、画面の幅・高さでページの長さが変わると外れる。64rem 以上は帯が流れの中なので出す |
  | timer の休憩の覆い（`.break-overlay`） | `data-hides-site-footer` ＋ `break.css` の `display: none` | 全面を覆う |
  | うちわけの映す画面 | **DOM に置かない**（`apps/track-web/src/router.ts` の `showsSiteFooter`・`main.tsx`）。念のため `data-hides-site-footer` ＋ `index.css` の `display: none` も持つ | 押せる部品を置かない画面。CSS で隠すだけだと、`a[href]` を数える画面の検査にリンクが残る |

### 2.7 各道具の画面への置き方（1 行）

各道具の `src/main.tsx` で、`<App />` の後ろに `<SiteFooter newTab />` を並べる（import 1 行＋配置 1 行）。`App.tsx` と画面のファイルは触らない（#741 が画面を触るため）。

```tsx
// apps/poker-web/src/main.tsx（topic・roulette・agenda・checkin・track・dice も同じ形）
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
    <SiteFooter newTab />
  </StrictMode>,
);
```

- timer は `StrictMode` を使っていないので `<><App /><SiteFooter newTab /></>`
- フッターは `#root` の中で `<main>` の後ろに来る（`contentinfo` の目印になる）。**画面の下端に置く**（W4）: 7 つの道具（poker・agenda・roulette・topic・checkin・dice・track）は要素層の `#root:has(> .ui-site-footer)`（§2.6）、玄関は `.site-shell`、timer は下の自前の規則が受け持つ
- **timer のフッターの位置（実装後の決め）**: timer は要素層を読まず、舞台（`.instrument-stage`）が当初 `min-height: 100dvh` を持っていた。そのままだと「舞台の 100dvh ＋ フッター」でページが画面より高くなり、中身が短い画面でもフッターの高さぶん縦に動けてしまう（まとめの画面の「新しいセッション」の位置が、スクロールの有無で食い違った）。
  そこで `apps/timer-web/src/styles/base.css` で、**高さの `100dvh` は根（`#root`）が持ち**（`display: flex; flex-direction: column; min-height: 100dvh`）、舞台は余りを埋める（`flex: 1 0 auto`・自分では `min-height` を持たない）。フッターは根の最後の子なので、最初から画面の下端に在る（`apps/timer-web/test/site-footer-fits-viewport.test.ts` が見る）。
  **事実（「ページが画面より高くならない」の限度）**: timer は `.stage-inner` が縦の余白を自前で持ち、器（`.ui-page`）の下の余白からフッターの高さを引く規則（§6.3）が効かない。**64rem 以上で中身が画面より高い長いページは、フッターの高さぶん伸びる。** 中身が短ければ伸びない
- **玄関だけは、画面の下端に見せる。** `Root` が `App` を `<div class="site-shell">` で包み、`apps/landing/src/site/site.css` に
  `.site-shell { display: grid; grid-template-rows: 1fr auto; min-block-size: 100dvh; } .site-shell > .landing { min-block-size: 0; }` を置く。
  `.landing`（`apps/landing/src/index.css`・#739 が触る）は書き換えない

### 2.8 お問い合わせのリンク先とテンプレート

- リンク先の正本は `apps/landing/src/site/site-links.ts`:
  - `REPO_URL = 'https://github.com/tomohiroJin/tasuki-tools'`
  - `NEW_ISSUE_URL = 'https://github.com/tomohiroJin/tasuki-tools/issues/new/choose'`
  - `SECURITY_URL = 'https://github.com/tomohiroJin/tasuki-tools/blob/main/SECURITY.md'`（`security.txt` の `Contact` と同じ値。テストで突き合わせる）
- **テンプレートを 2 つと設定を 1 つ足す**（既存の `feature.md`・`task.md` は開発の側の型なので触らない）:
  - `.github/ISSUE_TEMPLATE/request.md` — 名前「ほしいもの（使っている方から）」
  - `.github/ISSUE_TEMPLATE/trouble.md` — 名前「困りごと・不具合（使っている方から）」
  - `.github/ISSUE_TEMPLATE/config.yml` — `blank_issues_enabled: true`（開発の側の空の Issue を止めない）と、`contact_links` に「セキュリティの問題」→ `SECURITY.md`
- 本文の下書きは §3.5

---

## 3. 4 ページの本文の下書き（実装役がそのまま置く）

**字はすべて書体の base 層に収まることを測った**（§2.4。`outsideBase` で 0 字）。`{…}` は差し込み。
道具の名前と一行の説明は `tools.ts` から差し込む（ここには写さない）。

### 3.1 `/about/` Tasuki について

> Tasuki は、チームで集まって進める作業のための、ブラウザで使う道具の集まりです。ルームを作って参加用 URL を知らせれば、その場の全員が同じ画面を見ながら進められます。

**3 つの性質**（h2）。各項は h3 ＋ 段落

- **登録は要りません** — アカウントもログインもありません。名前を入れれば、すぐに使えます。
- **その場の全員が同時に見られます** — タイマーの残り時間・開いた見積もりの札・ルーレットの結果は、サーバーから全員の画面へ同時に出ます。
- **ルームの中身は消えます** — ルームの中身（名前・票・お題・記録）は、サーバーのデータベースにもファイルにも書かず、メモリにだけ置きます。全員が離れてしばらくすると消えます。サーバーのログにも、名前や書いた字は残しません。ただし、AI で作ったお題だけは別で、作るのに使う道具がサーバーのディスクに記録を残すことがあります。（「データの行方」へのリンク）

**道具の一覧**（h2）

- `TOOLS` の順に、`<dl>` で `name`（dt）と `summary`（dd）を並べる。続けて `OFF_HAND_TOOLS` を同じ形で並べ、その後に段落:
  > ダイスは札の一覧には並びません。ルームの画面から開きます。

**こんな場で使われています**（h2）。箇条書き（`docs/guides/product-positioning.md` の「使われている場」から）

- ペアやモブで書くときの交代の計時
- お題を決めて、みんなで取り組む会
- スクラムのリファインメントの見積もり
- 朝会などの進行役の順番決め
- 会の進行

> 書いて並べて残す作業（ふりかえりのボードなど）は、ホワイトボード型の道具に任せています。Tasuki は、その場で使って、終われば消える道具です。

**作っている人と作り方**（h2）

> Tasuki は個人が作り、動かしています。ただで使えます。
>
> 作ることそのものも、試しの場にしています。いくつもの AI エージェントと共に、テストを先に書く・決めたことを記録に残す・テストをわざと失敗させて効いているかを見る、という進め方で作っています。
>
> ソースコードと、決めたことの記録は GitHub で公開しています。（`REPO_URL` へのリンク。リンクの字は「GitHub のリポジトリ」）

**キーボードと読み上げ**（h2）

> キーボードだけで使え、読み上げでもボタンの名前が分かるように作っています。字の読みやすさ（字と後ろの色の明るさ）・押せる大きさ（44px 以上）・320px の画面ではみ出さないことを、自動のテストで見ています。足りないところがあれば、お問い合わせから知らせてください。（「お問い合わせ」へのリンク）

### 3.2 `/guide/` 使い方

**3 つの手順**（h2）。`<ol>`、各項は h3 ＋ 段落

1. **ルームを作る** — トップの画面でルームの名前とあなたの名前を入れ、「ルームを作る」を押します。
2. **参加用 URL を知らせる** — ルームの画面の「仲間を招く」から URL をコピーするか、QR コードを見せます。URL を開いた人は、名前を入れて入ります。
3. **札を選ぶ** — 使いたい道具の札を押すと、同じルームのまま道具が開きます。ほかの人を同じ道具へ呼ぶこともできます。

（実装役へ: 「ルームを作る」「仲間を招く」は玄関のボタン・見出しの今の字と合っていることを、書く前に `apps/landing/src/screens/CreateRoom.tsx`・`RoomChoice.tsx` で確かめる。#739 が字を変えたら合わせる）

**道具ごとの使い方**（h2）。`TOOLS` と `OFF_HAND_TOOLS` の順に、h3 に `name`、段落に下の文（`apps/landing/src/site/tool-guide.ts` の `TOOL_GUIDE`。ID で引く）

| ID | 文 |
|---|---|
| `timer` | ドライバーの交代を計ります。持ち時間が来ると、次の人への交代を知らせます。休憩も入れられます。 |
| `poker` | 全員が札を伏せて出し、同時に開きます。見積もりの記録もルームの中で付けられます。 |
| `roulette` | ルームにいる人と足した名前から、進行役を決めます。結果はサーバーが決め、全員の画面に同じ結果を出します。進行役の画面で決めているのではありません。 |
| `topic` | お題を作って、ルームの全員に見せます。用意した中から選ぶほか、AI で作ることもできます（合言葉でルームの AI を使えるようにしたときだけ）。 |
| `agenda` | 会の進行表（ステップの名前と長さ）を全員で同じ画面に出して、順に計ります。 |
| `checkin` | 会の始まりと終わりに、全員が札を伏せて出し、同時に開きます。名前を出さないやり方も選べます。 |
| `track` | ルームの全員で、いまやっていることを切り替えながら、何に何分使ったかを積み上げます。 |
| `dice` | ルームの全員が、同じ出目を同時に見られます。出目はサーバーが決めます。 |

**よくある質問**（h2）。各問は h3、答えは段落

- **ルームはいつ消えますか。** — 全員の接続が切れてから約 {ROOM_IDLE_MINUTES} 分で消えます。最後の 1 人が退出したときは、すぐに消えます。同期サーバーを止めたときや、新しくしたときも消えます。
- **あとから結果を見られますか。** — 道具によっては、その場の結果を Markdown でコピーできます。TDD Mob Pro Timer・Agenda Timer・Facilitator Roulette・Check-in Cards は、結果をその端末に残し、トップの画面の「記録を見る」から見られます。Uchiwake は「この端末に残す」を押したときに残します。どれもサーバーには残りません。
- **知らない人が入ってきませんか。** — 参加用 URL（ルームのコード）を知っている人なら、入れます。気になるときは、ルームの画面で合言葉を付けてください。合言葉を知らない人は入れません。
- **名前はどこまで見えますか。** — 同じルームにいる人に、あなたの名前と、いまどの道具を開いているかが見えます。
- **スマートフォンでも使えますか。** — 使えます。320px の画面でもはみ出さないことを、テストで見ています。
- **ただで使えますか。** — はい。ただで使えます。

（「記録を見る」の道具の並びは `tools.ts` の `recordsView` を持つ札。文に名前を直書きするので、§4.3 の `guide` のテストで `recordsView` を持つ札の名前がこの段落に全部あることを見る）

### 3.3 `/privacy/` データの行方

> Tasuki がどこに何を置き、いつ消えるかをまとめました。コードと設定で見たことだけを書いています。

**まとめ**（h2）。箇条書き

- サーバーは、ルームの中身（名前・票・お題・記録）をメモリにだけ置き、データベースにもファイルにも書きません。ただし、AI で作ったお題だけは別です。作るのに使う道具が、サーバーのディスクに記録を残すことがあります（下の「AI でお題を作るとき」）。
- ルームは、全員の接続が切れてから約 {ROOM_IDLE_MINUTES} 分で消えます。最後の 1 人が退出したとき、同期サーバーを止めたとき・新しくしたときも消えます。
- サーバーのログには、名前・ルームのコード・書いた字・IP アドレスを残しません。アクセスログも出していません。
- あなたの端末（ブラウザ）には、名前や設定、道具によっては結果の記録が残ります。あなたが消すまで残ります。
- AI でお題を作るときだけ、サーバーの中で Anthropic の道具（Claude の CLI）を動かします。その道具が、決まった指示を Anthropic の API へ出して、お題をもらいます。指示に、あなたが書いた字・名前・ルームのコードは入りません。その道具は、動かした記録をサーバーのディスクに残すことがあります（下の「AI でお題を作るとき」）。
- Cookie もアクセスを数える道具も使っていません。画面に出すものは、どれもこのサイトから出しています。

**どこに何が置かれ、いつ消えるか**（h2）— §2.5 の図

**サーバーに置くもの**（h2）。箇条書き＋段落

- ルームのコードと名前、合言葉（付けたとき）
- 参加者の名前と、どの道具を開いているか
- 道具の中身（お題・見積もりの題・ステップの名前・作業の名前・ダイスの出目の記録など）

> これらは同じルームの人の画面に出します。ログには残しません。

**消えるとき**（h2）。箇条書き＋段落

- 全員の接続が切れてから {ROOM_IDLE_MINUTES} 分。{RECLAIM_SWEEP_MINUTES} 分おきに見ているので、長くて約 {ROOM_IDLE_MINUTES + RECLAIM_SWEEP_MINUTES} 分です。
- 最後の 1 人が退出したとき。
- 同期サーバーを止めたとき・新しくしたとき。

> コピーは持ちません。消えたルームは戻せません。残したいものは、消える前に Markdown でコピーするか、端末に残してください。

**IP アドレス**（h2）

> IP アドレスそのものは残しません。同じ所から何度も失敗する入り方を止めるために、元に戻せない形にした値を、接続している間と数えている間だけメモリに持ちます。その形にするための値はサーバーを動かすたびに作り直し、止めると消えます。

**ログ**（h2）

> サーバーのログには、動き始め・止まり・失敗の種類など、決まった言葉だけを書きます。ルームを見分ける値は、サーバーを動かすたびに作り直す、ルームのコードから戻せない値です。

**端末に残るもの**（h2）

> 下に並べたのは、この端末の localStorage と IndexedDB に置くもの全部です。どれもサーバーへは出しません。

- `device-storage.ts` の `DEVICE_STORAGE` を**使う画面ごと**に h3 で分け、1 件ずつ `<dl>`（保存の名前・置き場・中身・いつ残すか）で並べる（表にしない。5 列の表は 320px で横にはみ出す）。中身の字は §1.3 の表の「中身」「いつ残すか」の列
- 続けて段落:
  > 記録は、それぞれの道具の記録の画面から 1 件ずつ・すべて消せます。どれも、ブラウザのサイトの設定からまとめて消せます。

**AI でお題を作るとき**（h2）

> Topic Board の「AI で作る」は、合言葉でルームの AI を使えるようにしたときだけ使えます。押すと、サーバーの中で Anthropic の道具（Claude の CLI）を動かします。その道具が、決まった指示を Anthropic の API へ出して、お題をもらいます。

- 道具に出す指示は、選んだ言語・むずかしさ・お題の種類から作る、決まったものです。あなたが書いた字・名前・ルームのコードは入りません。
- その道具は、動かした記録（指示と作ったお題）を、サーバーのディスクに残すことがあります。あなたが書いた字・名前・ルームのコードは、そこにも入りません。
- その道具は、サーバーの OS・日付などと、使われ方の情報も、Anthropic へ出します。

> 出した先でどう使われるかは、Anthropic の定めによります。

（W2 の事実: 生成は `apps/tasuki-sync/src/adapters/claude-cli-topic-provider.ts` が `claude -p` を子プロセスで動かす。引数に `--no-session-persistence` が無く、CLI は既定でセッションの記録を `HOME` の下に書く。同期サーバーの引数はこの枝で変えない〔本番の CLI の版で通るか確かめられない。通らないと生成が毎回失敗して定型に落ちる〕。字は §2.4 の base 層に収める。`ai-provider-facts.test.ts` が、引数にその指定が足されたらページを直す番だと止める。）

（実装役へ: 「AI で作る」は topic の画面のボタンの今の字に合わせる。`apps/topic-web/src/components/TopicMaker.tsx` で確かめる）

**使っていないもの**（h2）

> Cookie は使いません。アクセスを数える道具は入れていません。書体・スクリプトなど画面に出すものは、どれもこのサイトから出しています。

### 3.4 `/contact/` お問い合わせ

**ほしいもの・困りごと・質問**（h2）

> GitHub の Issues で聞いています。ほしいものと困りごとには、書く欄を用意しています。GitHub のアカウントが要ります。（`NEW_ISSUE_URL` へのリンク。字は「Issues を開く」）
>
> Issues はだれでも見られます。ルームのコード・合言葉・名前など、人に見られて困ることは書かないでください。

**セキュリティの問題に気づいたとき**（h2）

> Issues には書かないでください。SECURITY.md に、知らせ方を書いています。人に見られずに知らせる道は、いま用意しているところです。（`SECURITY_URL` へのリンク。字は「SECURITY.md を読む」）

**時間がかかることがあります**（h2）

> 個人が空いた時間で動かしているため、時間がかかることがあります。

### 3.5 Issue のテンプレート（GitHub の上の字なので、書体の制約は無い）

`request.md`:

```markdown
---
name: ほしいもの（使っている方から）
about: Tasuki にあったらうれしいこと・変えてほしいこと
---

<!-- この Issue はだれでも見られます。ルームのコード・合言葉・名前など、見られて困ることは書かないでください。 -->

## どの道具のことですか
<!-- 例: Planning Poker・トップの画面・このサイトのページ -->

## ほしいこと

## それがあると、どんな場面で助かりますか
<!-- 例: 朝会の進行で、〜のとき -->
```

`trouble.md`:

```markdown
---
name: 困りごと・不具合（使っている方から）
about: うまく動かない・分かりにくい・見づらいところ
---

<!-- この Issue はだれでも見られます。ルームのコード・合言葉・名前など、見られて困ることは書かないでください。 -->
<!-- セキュリティの問題は、ここに書かず SECURITY.md を読んでください。 -->

## どの道具のことですか

## 何をしたら、どうなりましたか

## 本当はどうなってほしかったですか

## 使っている端末とブラウザ
<!-- 例: iPhone 15・Safari／Windows・Chrome -->
```

`config.yml`:

```yaml
blank_issues_enabled: true
contact_links:
  - name: セキュリティの問題
    url: https://github.com/tomohiroJin/tasuki-tools/blob/main/SECURITY.md
    about: 公開の Issue には書かず、まずこちらを読んでください
```

---

## 4. 振る舞いと作り

### 4.1 振る舞い（EARS）

- **S1**（状態駆動）: 利用者が玄関または道具の画面を開いているとき、システムは画面の下端のフッターに「Tasuki について」「使い方」「データの行方」「お問い合わせ」へのリンクを出すこと
- **S2**（イベント駆動）: 利用者が道具の画面のフッターのリンクを押したとき、システムはそのページを新しいタブで開き、道具の画面とルームへの接続を保つこと
- **S3**（イベント駆動）: 利用者が `/about`・`/guide`・`/privacy`・`/contact`（末尾の `/` の有無を問わない）を開いたとき、システムはそのページを描き、WebSocket を開かないこと
- **S4**（イベント駆動）: 利用者がデータの行方のページを開いたとき、システムはサーバー・端末・外部の API のそれぞれについて、何を置き・何を出し・いつ消えるかを示すこと
- **S5**（普遍）: 端末に残るものの一覧は、コードが localStorage と IndexedDB に置く保存の名前の全部と一致すること
- **S6**（普遍）: ページに書くルームの消える時間は、同期サーバーの既定の定数と一致すること
- **S7**（状態駆動）: 全面を覆う表示（agenda の映す表示・timer の休憩・うちわけの映す画面）が出ている間、システムはフッターを出さず、Tab の行き先にもしないこと
- **S8**（普遍）: 説明のページとフッターの字は、書体の base 層に収まること
- **S9**（普遍）: 説明のページは 320〜1920px で横にはみ出さず、押せる操作は 44px 以上で、字は AA のコントラストを満たし、見出しは h1 が 1 つで h2・h3 が段を飛ばさないこと
- **S10**（普遍）: 説明のページは検索エンジンに出さないこと（`noindex, nofollow` のまま）

### 4.2 作り（ファイルと置くもの）

**新しいファイル**（衝突を避けるため、既存のファイルへの差し込みは数行に留める）

| ファイル | 層 | 置くもの |
|---|---|---|
| `packages/web-kit/src/room/site-pages.ts` | web-kit/room | `SITE_PAGES`（`{ id, title, href }` の 4 件）・`SitePageId`・`sitePageOf(pathname): SitePageId \| null` |
| `packages/web-kit/src/room/site-footer.tsx` | web-kit/room | `SiteFooter({ newTab?, current? })` |
| `packages/ui/src/components/site-footer.css` | 部品層 | `.ui-site-footer`・その中のリンク・`:root:has([data-hides-site-footer])` で隠す規則 |
| `apps/landing/src/site/Root.tsx` | 画面 | `sitePageOf(location.pathname)` で `SitePage` か `<div class="site-shell"><App /><SiteFooter /></div>` |
| `apps/landing/src/site/SitePage.tsx` | 画面 | 枠（題字・トップへ戻る・`main.ui-page.ui-page--prose`・h1・`document.title`・フッター） |
| `apps/landing/src/site/AboutPage.tsx`・`GuidePage.tsx`・`PrivacyPage.tsx`・`ContactPage.tsx` | 画面 | 本文（§3） |
| `apps/landing/src/site/DataFlowFigure.tsx` | 画面 | §2.5 の図 |
| `apps/landing/src/site/device-storage.ts` | 純粋判断（データ） | `DEVICE_STORAGE`（§1.3 の 20 件。`key`・`place`・`screen`・`what`・`when`） |
| `apps/landing/src/site/room-lifetime.ts` | 純粋判断（データ） | `ROOM_IDLE_MINUTES = 30`・`RECLAIM_SWEEP_MINUTES = 1` |
| `apps/landing/src/site/tool-guide.ts` | 純粋判断（データ） | `TOOL_GUIDE`（§3.2 の表。ID → 文） |
| `apps/landing/src/site/site-links.ts` | 純粋判断（データ） | `REPO_URL`・`NEW_ISSUE_URL`・`SECURITY_URL` |
| `apps/landing/src/site/site.css` | 画面の CSS | `.site-shell`・ページの枠・図（`.site-flow`）・`<dl>` の並び |
| `.github/ISSUE_TEMPLATE/request.md`・`trouble.md`・`config.yml` | — | §3.5 |

**既存のファイルへの差し込み**

| ファイル | 差し込み |
|---|---|
| `packages/web-kit/src/room/index.ts` | export 2 行（`SiteFooter`・`SITE_PAGES` ほか） |
| `packages/ui/src/components/index.css` | `@import './site-footer.css';` を**末尾に** 1 行（m1283・m1347 のパッチの文脈を崩さないため） |
| `packages/ui/gallery.html` | `.ui-site-footer` の見本（`audit-ui-components` が見本の網羅を見る） |
| `apps/landing/src/main.tsx` | `App` の代わりに `Root` を描く（import 1 行・描画 1 行） |
| 道具 8 つの `src/main.tsx` | `SiteFooter` の import 1 行・`<SiteFooter newTab />` 1 行 |
| `apps/agenda-web/src/components/ProjectionView.tsx` | `.projection` に `data-hides-site-footer` |
| `apps/timer-web/src/ui/components/BreakOverlay.tsx` | `.break-overlay` に `data-hides-site-footer` |
| `apps/track-web/src/screens/TrackDisplay.tsx` | 2 つの `main.track-display` に `data-hides-site-footer` |
| `apps/agenda-web/src/run.css` | §2.6 の帯の下の余白（`ui-exempt` つき。末尾に足す） |
| `turbo.json` | `@tasuki/landing#test` の `inputs` に `$TURBO_ROOT$/apps/*/src/**`・`$TURBO_ROOT$/packages/*/src/**` を足す（§4.3 のテストがパッケージの外を読むため。足さないとキャッシュが古い結果を返す） |
| `docs/adr/0018-single-entry-and-url-scheme.md`・`docs/adr/addenda.md` | 追記（Proposed）と索引 |
| `docs/guides/architecture.md`・`packages/web-kit/README.md`・`packages/ui/README.md` | `./room` の部品の一覧・部品層の一覧・`data-hides-site-footer` の約束 |
| `README.md`・`deploy/landing/NOTES.md` | ページの URL・配信は包括フォールバックで足りること |

依存の追加は無い（landing は既に `@tasuki/web-kit` を読む。道具 8 つも `@tasuki/web-kit` を読む —— Task 4 の最初に `package.json` で確かめ、読んでいない道具があれば止めてまとめ役へ報告する。`pnpm install` はしない）。

### 4.3 本文とコードの事実がずれないための検査（原則 X に当てた判断）

| 検査 | 作るか | 理由 |
|---|---|---|
| 端末の保存の名前の突き合わせ（`device-storage-facts.test.ts`） | **作る** | 道具を足すたびに保存の名前が増える（#671・#672・#725 で増えた）。ページを直し忘れると、「全部です」と書いたページが黙って嘘になる。抽象ではなくテストなので原則 X の対象外。読み方: `apps/*/src`・`packages/*/src` の `.ts`・`.tsx`（テストを除く）から §1.3 の数え方と同じ字面を引き、除外の表（§1.3 の 4 件。理由つき）を引いた集合が `DEVICE_STORAGE` の `key` の集合と等しい。`tasuki:resume:` は接頭辞のまま 1 件で数える。引いた件数が 20 以上であること（空振りで緑にしない） |
| ルームの寿命の突き合わせ（`room-lifetime-facts.test.ts`） | **作る** | 「30 分」はページのいちばん大事な数字。`apps/tasuki-sync/src/config.ts` の `ROOM_IDLE_TTL_MS` の既定（`1_800_000`）・`create-sync-server.ts` の `RECLAIM_SWEEP_MS`（`60_000`）・`deploy/timer/env.example` の `ROOM_IDLE_TTL_MS=` を字で読み、`room-lifetime.ts` と比べる。landing は tasuki-sync を import できない（層）ので字で読む（`caddy-fragment-order.test.ts` が `deploy/` を読むのと同じ形） |
| 道具の一覧が `tools.ts` から来る（`about.test.tsx`） | **作る** | 写しを作らない（ISSUE）。描いた名前と一行の説明が `TOOLS`＋`OFF_HAND_TOOLS` と一致 |
| 使い方の文が全道具ぶんある（`guide.test.tsx`） | **作る** | 道具を足して `TOOL_GUIDE` を足し忘れると、その道具の節が黙って消える。キーの集合が `TOOLS`＋`OFF_HAND_TOOLS` の ID と等しい。「記録を見る」の段落に `recordsView` を持つ札の名前が全部ある |
| リンクの突き合わせ（`site-links.test.ts`） | **作る** | `SECURITY_URL` と `security.txt` の `Contact` が同じ。`NEW_ISSUE_URL`・`REPO_URL` が `security.txt` の同じリポジトリを指す |
| AI に出す中身の突き合わせ | **作らない** | `buildTopicPrompt` の引数が 3 つの許可リストの型であることは topic-core の型とテスト（`docs/adr/0012` D10）が守る。ページの文を型と突き合わせる手段が字面の比較しかなく、言い換えに弱い（壊れやすい検査を足さない）。レビューで見る |
| ログに出さないものの突き合わせ | **作らない** | `scripts/audit-log-hygiene.mjs` が既に守る。ページはその決定を写すだけ |

### 4.4 層と依存の確認

- `site-pages.ts`・`site-footer.tsx` は web-kit の `./room`（`react` を peer で読むだけ）。`@tasuki/*` のドメインは読まない
- landing の `site/*.ts`（データ）は純粋判断。`tools.ts` の型だけを読む（`tool-guide.ts`）。`window`・`location` は読まない
- `Root.tsx` は画面で、`window.location.pathname` を読む（`App.tsx` が `window.location.href` を読むのと同じ層）
- `node scripts/audit-dependency-direction.mjs`・`node scripts/audit-web-sync-boundary.mjs`・`node scripts/audit-public-surface.mjs` で確かめる

---

## 5. 実装計画

## Constitution Check（規約チェック）

憲法（[`docs/constitution.md`](../../constitution.md) v2.1.4）のコンプライアンスゲート。

| 原則 | 判定 | 根拠 |
|---|---|---|
| I. テスト駆動開発 | 通過 | 各タスクで Red（テスト名と期待を §5 に書いた）→ Green |
| II. 技術選定は ADR を通す | 該当なし | 新しい依存を足さない。ルーターも Markdown の拡張も足さない |
| III. 揮発インメモリと単純運用 | 通過 | 同期サーバーに触れない。ページはその性質を書き出すだけ。説明のページはルームに接続しない（S3） |
| IV. 境界の型安全 | 該当なし | 外からの入力は `location.pathname` だけで、`sitePageOf` が 8 つの字面と等しいかだけを見る（それ以外は玄関に落ちる） |
| V. 実画面検証 | 通過 | E2E（§6）と、まとめ役が流す実画面の確認（§6.3）。4 つの幅・全道具のフッター・覆いの画面 |
| VI. 依存は内向き | 通過 | 部品は web-kit の `./room`、データは landing の純粋判断。ドメインに触れない（§4.4） |
| VII. 検査は壊して確かめる | 通過 | 新しいテストごとに変異（4380〜4393）。突き合わせのテストは「空振りで緑にしない」下限つき |
| VIII. 記録が正本 | 通過 | URL の追加は ADR 0018 の追記（Proposed）。ページの事実は §1.2・§1.3 の根拠の列。ページの一覧は `SITE_PAGES` 1 つ |
| IX. 小さく回す | 通過 | PR 1 本（ISSUE #738 の第 1 段）。配布は他の未配布とまとめて 1 回（§7） |
| X. 抽象は実需で | 通過 | 共有するのはフッター 1 つ（9 画面が使う）とページの一覧だけ。本文の描画の仕組み（Markdown の拡張・文書のモデル）は作らない（§2.2） |
| XI. 秘密と個人情報を持ち込まない | 通過 | 新しい入力・保持・出力は無い（ページは静的な字）。窓口にメールアドレスを載せない。Issue のテンプレートとページに「ルームのコード・合言葉・名前を書かない」と書く。端末の保存・サーバーの保持・AI に出すものを、コードから数えた事実で公開する（隠していた保持は無かったが、timer の記録にルームのコードが入ることを初めて利用者向けに書く） |

**逸脱なし。** Complexity Tracking での正当化を要する項目はない（ADR 0018 の追記は Proposed で、採択は利用者が行う）。

### 検証の実行時間の見積もり

| 検証 | 1 回 | 回数 | 根拠 |
|---|---|---|---|
| `pnpm -C apps/landing test` | 約 5 秒 | 15 回 | 2026-12-07 に作業ツリーで実測 4.8 秒（38 ファイル・519 件） |
| `pnpm -C packages/web-kit test` | 約 5 秒（見積もり） | 8 回 | 未測。landing と同じ vitest・jsdom の規模 |
| `pnpm -C packages/ui test` | 数秒（見積もり） | 4 回 | `node --test` |
| 道具ごとの `test`（timer・agenda・track） | 各 30 秒以内（見積もり） | 各 2 回 | 未測。最初の 1 回を測る |
| 各パッケージの `typecheck`・`lint` | 各 10〜30 秒（見積もり） | 各 2 回 | 未測 |
| 変異 1 件（`--id`） | 30〜90 秒（見積もり） | 14 件 | 未測。合わせて 7〜21 分 |
| 監査（ui-components・dependency-direction・public-surface・web-sync-boundary・adr-index・plan-gate・check-links） | 各数秒 | 各 2 回 | — |
| E2E の新しい spec（まとめ役） | 3〜5 分（見積もり） | 2 回 | 未測。道具 8 つのルームを開くため |
| E2E 全件・`check:full`（まとめ役） | 手元の直前の記録を参照 | 1 回 | 既存の spec の死を見るため（§6.4） |

想定の 2 倍を超えたら、まとめ役へ報告する。

### タスク

**共通**: Node は `PATH=/home/vscode/.local/node-v26.13.1-linux-x64/bin:$PATH` を前に付ける。パスは作業ツリー（`/home/vscode/wt/738`）。
テストの題は Given/When/Then の形で、番号を入れない。変異を足したら、全パッチの `git apply --check` と `node --test scripts/mutation-check.test.mjs` の「適用できる」を流す（`docs/guides/procedures/mutations.md`）。

---

#### Task 1: フッターの部品（web-kit と部品層）

**触るファイル**: `packages/web-kit/src/room/site-pages.ts`（新）・`site-footer.tsx`（新）・`index.ts`・`packages/web-kit/tests/site-pages.test.ts`（新）・`site-footer.test.tsx`（新）・`site-footer-copy-fits-font-base.test.ts`（新）・`packages/ui/src/components/site-footer.css`（新）・`components/index.css`・`packages/ui/tests/site-footer.test.mjs`（新）・`packages/ui/gallery.html`・`packages/web-kit/README.md`・`packages/ui/README.md`・`docs/guides/architecture.md`

**Red（先に書くテスト）**

- `site-pages.test.ts`
  - 「Given 4 つのページの経路 / When 末尾の / ありとなしで sitePageOf を引く / Then どちらも同じページの ID が返る」（8 件の表）
  - 「Given 玄関・道具・大文字違い・前後に字のある経路 / When sitePageOf を引く / Then null が返る」（`/`・`/timer/`・`/About/`・`/about/x`・`/xabout/`・`/about//`）
  - 「Given SITE_PAGES / When 並びを見る / Then about・guide・privacy・contact の順で、経路は /<id>/」
- `site-footer.test.tsx`
  - 「Given 既定のフッター / When 描く / Then contentinfo の中に『このサイトについて』の nav があり、4 つのリンクが SITE_PAGES の順と経路で並ぶ」
  - 「Given newTab / When 描く / Then 4 つのリンクが target=_blank・rel に noopener を持ち、名前に『（新しいタブで開きます）』を含む」
  - 「Given newTab なし / When 描く / Then target を持たない」
  - 「Given current=privacy / When 描く / Then データの行方のリンクだけが aria-current=page」
- `site-footer-copy-fits-font-base.test.ts`: 「Given SITE_PAGES の題と nav の名前と新しいタブの添え書き / When 常用の層に当てる / Then 外れる字は無い」（対照: `outsideBase(['𠮷'])` が空でない・件数の下限 6）
- `packages/ui/tests/site-footer.test.mjs`（`@tasuki/test-css/css-rules` か `css-text` で読む。既存の `tests/*.test.mjs` の書き方に合わせる）
  - 「Given site-footer.css / When リンクの規則を読む / Then min-block-size が 2.75rem 以上」
  - 「Given site-footer.css / When 隠す規則を読む / Then [data-hides-site-footer] を持つ根の下の .ui-site-footer が display: none」
  - 「Given components/index.css / When import を読む / Then site-footer.css を読む」

**実装**: §2.6 のとおり。題は `SITE_PAGES` の `title`（「Tasuki について」「使い方」「データの行方」「お問い合わせ」）。
`sitePageOf` は `SITE_PAGES` の `href` と、`href` から末尾の `/` を落とした字面の完全一致だけを見る。
`audit-ui-components` を先に流し、`:root:has(...)` を部品層で拒むなら §2.6 の代わり（アプリの CSS・`ui-exempt`）へ切り替え、その時は ui のテストの 2 件目を、Task 4 の 3 アプリの CSS のテストへ移す。

**検査**

```bash
pnpm -C /home/vscode/wt/738/packages/web-kit test
pnpm -C /home/vscode/wt/738/packages/web-kit typecheck
pnpm -C /home/vscode/wt/738/packages/web-kit lint
pnpm -C /home/vscode/wt/738/packages/ui test
pnpm -C /home/vscode/wt/738/packages/ui lint
cd /home/vscode/wt/738 && node scripts/audit-ui-components.mjs
cd /home/vscode/wt/738 && node scripts/audit-public-surface.mjs
cd /home/vscode/wt/738 && node scripts/audit-dependency-direction.mjs
```

**変異**（宣言は `scripts/lib/mutation-declarations/packages-web-kit.mjs`・`packages-ui.mjs` の末尾）

| ID | 壊し方 | 守るテスト |
|---|---|---|
| 4380 | `sitePageOf` が末尾の `/` の無い経路を受けない | `tests/site-pages.test.ts` |
| 4381 | `SiteFooter` が `newTab` を見ず `target` を付けない | `tests/site-footer.test.tsx` |
| 4382 | `SiteFooter` が `aria-current` を付けない | `tests/site-footer.test.tsx` |
| 4390 | `site-footer.css` の隠す規則を消す | `tests/site-footer.test.mjs` |

`components/index.css` を触ったので `git apply --check scripts/mutations/m1283-ui-stack-imported-before-visually-hidden.patch` と `m1347-…` を流す。

**コミットの題**: `feat(web-kit): add the shared site footer and the site page list (#738)`

---

#### Task 2: 説明のページの枠と切り替え（玄関）

**触るファイル**: `apps/landing/src/site/Root.tsx`（新）・`SitePage.tsx`（新）・`site.css`（新）・空の 4 ページ（新。h1 だけ）・`apps/landing/src/main.tsx`・`apps/landing/tests/site/root.test.tsx`（新）・`site-pages.test.tsx`（新）・`docs/adr/0018-single-entry-and-url-scheme.md`・`docs/adr/addenda.md`

**Red**

- `root.test.tsx`（`window.history.replaceState` で pathname を変え、`globalThis.WebSocket` を `vi.fn` で差し替える。既存の `tests/setup.ts` と `mock-isolation.test.ts` の作法に合わせる）
  - 「Given /privacy/ / When Root を描く / Then h1 がデータの行方で、WebSocket を 1 つも作らない」
  - 「Given /about（末尾の / なし）/ When Root を描く / Then h1 が Tasuki について」
  - 「Given / / When Root を描く / Then 玄関の作成の画面とフッターが出る（フッターのリンクは target を持たない）」
  - 「Given /?room=ABC / When Root を描く / Then 説明のページではなく玄関が出る」
- `site-pages.test.tsx`（4 ページそれぞれ。表で回す）
  - 「Given <ページ> / When 描く / Then h1 は 1 つでページの題・document.title は『<題> | Tasuki』・フッターの今のページに aria-current」
  - 「Given <ページ> / When 見出しを順に読む / Then h1 → h2 → h3 の段を飛ばさない」
  - 「Given <ページ> / When 上端を見る / Then トップ（/）へのリンクがある」

**実装**: §2.1・§2.3・§2.7。`main.tsx` は `import { Root } from './site/Root.js';` と `createRoot(root).render(<Root />);` に変える（`App` の import を外す）。
ADR 0018 に「追記（2026-12-07・#738） — 玄関の説明のページの経路を足す（Proposed）」を書く: 経路 4 つ（末尾の `/` の有無を問わない）・ルームに接続しない・名乗りの画面を持たない・Caddy は包括フォールバックで足りる・`?room=` は見ない。`docs/adr/addenda.md` に索引の 1 行。

**検査**

```bash
pnpm -C /home/vscode/wt/738/apps/landing test
pnpm -C /home/vscode/wt/738/apps/landing typecheck
pnpm -C /home/vscode/wt/738/apps/landing lint
cd /home/vscode/wt/738 && node scripts/audit-web-sync-boundary.mjs
cd /home/vscode/wt/738 && node scripts/audit-adr-index.mjs
cd /home/vscode/wt/738 && node scripts/audit-ui-components.mjs
```

**変異**（`scripts/lib/mutation-declarations/apps-landing.mjs` の末尾）

| ID | 壊し方 | 守るテスト |
|---|---|---|
| 4383 | `Root` が説明のページの分岐を飛ばし、いつも `App` を描く（接続する） | `tests/site/root.test.tsx` |
| 4388 | `SitePage` が `document.title` を設定しない | `tests/site/site-pages.test.tsx` |

**コミットの題**: `feat(landing): route the site pages before the hub connects (#738)`

---

#### Task 3: 4 ページの本文と図・事実の突き合わせ

**触るファイル**: `AboutPage.tsx`・`GuidePage.tsx`・`PrivacyPage.tsx`・`ContactPage.tsx`・`DataFlowFigure.tsx`（新）・`device-storage.ts`（新）・`room-lifetime.ts`（新）・`tool-guide.ts`（新）・`site-links.ts`（新）・`site.css`・`apps/landing/tests/site/` の下に `about.test.tsx`・`guide.test.tsx`・`privacy.test.tsx`・`contact.test.tsx`・`device-storage-facts.test.ts`・`room-lifetime-facts.test.ts`・`site-links.test.ts`・`site-copy-fits-font-base.test.tsx`（すべて新）・`turbo.json`

**Red**

- `device-storage-facts.test.ts`
  - 「Given apps と packages の製品コード / When 保存の名前の字面を引き、除外の表を引く / Then DEVICE_STORAGE の key の集合と等しい」
  - 「Given 引いた字面 / When 数える / Then 20 以上（走査が空振りしていない）」
  - 「Given 除外の表 / When 各行を見る / Then どれも理由を持ち、どれも製品コードに実在する」（死んだ除外を残さない）
- `room-lifetime-facts.test.ts`
  - 「Given 同期サーバーの config.ts / When ROOM_IDLE_TTL_MS の既定を字で読む / Then ROOM_IDLE_MINUTES × 60000 と等しい」
  - 「Given create-sync-server.ts / When RECLAIM_SWEEP_MS を字で読む / Then RECLAIM_SWEEP_MINUTES × 60000 と等しい」
  - 「Given deploy/timer/env.example / When ROOM_IDLE_TTL_MS= を読む / Then 同じ値」
- `about.test.tsx`: 「Given TOOLS と OFF_HAND_TOOLS / When 紹介のページを描く / Then 道具の一覧の名前と一行の説明が同じ順・同じ字で並ぶ」・「Then GitHub のリポジトリへのリンクが REPO_URL」
- `guide.test.tsx`: 「Given TOOL_GUIDE / When キーを見る / Then TOOLS と OFF_HAND_TOOLS の ID の集合と等しい」・「Given 使い方のページ / When よくある質問の記録の段落を読む / Then recordsView を持つ札の名前を全部含む」・「Then ルームが消える時間に ROOM_IDLE_MINUTES の値が出る」
- `privacy.test.tsx`: 「Given データの行方のページ / When 端末に残るものを読む / Then DEVICE_STORAGE の全部の key が字で出る」・「Then 図に 3 つの置き場（あなたの端末・Tasuki のサーバー・Anthropic の API）が並ぶ」・「Then 消えるときに 30・1・31 が出る（room-lifetime.ts から）」
- `contact.test.tsx`: 「Given お問い合わせのページ / When リンクを見る / Then NEW_ISSUE_URL と SECURITY_URL があり、mailto のリンクは無い」
- `site-links.test.ts`: 「Given public/.well-known/security.txt / When Contact を読む / Then SECURITY_URL と等しく、REPO_URL で始まる」
- `site-copy-fits-font-base.test.tsx`: 「Given 4 ページ（フッター込み）/ When 描いて textContent を常用の層に当てる / Then 外れる字は無い」（対照と件数の下限つき。字が少なすぎるときは赤にする）

**実装**: §3 の字をそのまま置く。図は §2.5。端末に残るものは §3.3 の形（使う画面ごとの h3 と `<dl>`）。
`turbo.json` に `@tasuki/landing#test`（`dependsOn: ["^build"]`・`outputs: []`・`inputs` は基底の 3 つ＋`$TURBO_ROOT$/apps/*/src/**`・`$TURBO_ROOT$/packages/*/src/**`）を足し、`node --test scripts/turbo-test-inputs.test.mjs` を流す。

**検査**

```bash
pnpm -C /home/vscode/wt/738/apps/landing test
pnpm -C /home/vscode/wt/738/apps/landing typecheck
pnpm -C /home/vscode/wt/738/apps/landing lint
cd /home/vscode/wt/738 && node --test scripts/turbo-test-inputs.test.mjs
cd /home/vscode/wt/738 && node scripts/audit-ui-components.mjs
cd /home/vscode/wt/738 && node scripts/audit-dependency-direction.mjs
```

**変異**（`apps-landing.mjs` の末尾）

| ID | 壊し方 | 守るテスト |
|---|---|---|
| 4384 | `DEVICE_STORAGE` から `tasuki.dice.stage-quality` の行を消す | `tests/site/device-storage-facts.test.ts` |
| 4385 | `ROOM_IDLE_MINUTES` を 60 にする | `tests/site/room-lifetime-facts.test.ts` |
| 4386 | 紹介のページの道具の一覧を `TOOLS.slice(1)` から作る | `tests/site/about.test.tsx` |
| 4387 | `TOOL_GUIDE` から `dice` を消す | `tests/site/guide.test.tsx` |
| 4389 | `SECURITY_URL` の綴りを 1 字変える | `tests/site/site-links.test.ts` |

**コミットの題**: `feat(landing): write the about, guide, data and contact pages (#738)`

---

#### Task 4: 玄関と各道具への配置（道具ごとに 1 コミット）

最初に、道具 8 つの `package.json` が `@tasuki/web-kit` を `dependencies` に持つことを確かめる（`grep -n '"@tasuki/web-kit"' apps/*/package.json`）。持たない道具があれば止めて報告する。

| 順 | 道具 | 触るファイル | Red（先に書くテスト） | 変異 |
|---|---|---|---|---|
| 4a | poker | `apps/poker-web/src/main.tsx` | 無し（入口のファイルは単体で描かない。E2E の §6.1 の 3 が守る） | — |
| 4b | topic | `apps/topic-web/src/main.tsx` | 同上 | — |
| 4c | roulette | `apps/roulette-web/src/main.tsx` | 同上 | — |
| 4d | checkin | `apps/checkin-web/src/main.tsx` | 同上 | — |
| 4e | dice | `apps/dice-web/src/main.tsx` | 同上 | — |
| 4f | agenda | `src/main.tsx`・`src/components/ProjectionView.tsx`・`src/run.css` | `tests/projection-view.test.tsx` に「Given 映す表示 / When 描く / Then 根の要素が data-hides-site-footer を持つ」 | 4391: 属性を外す |
| 4g | timer | `src/main.tsx`・`src/ui/components/BreakOverlay.tsx` | `test/` に `break-overlay-hides-site-footer.test.tsx`（新）「Given 休憩の覆い / When 描く / Then 覆いが data-hides-site-footer を持つ」 | 4392: 属性を外す |
| 4h | track | `src/main.tsx`・`src/screens/TrackDisplay.tsx` | `tests/track-display.test.tsx` に「Given 映す画面（読み込み中と中身ありの両方）/ When 描く / Then main が data-hides-site-footer を持つ」 | 4393: 中身ありの main の属性を外す |

- `TrackDisplay.tsx` を触ったので、`git apply --check scripts/mutations/m3199-track-display-join-link-to-top.patch` と `m3200-track-display-summary-missing.patch` を流す。当たらなければ作り直す（`docs/guides/procedures/mutations.md` の「作り直す」）
- agenda の `run.css` の規則は §2.6。`ui-exempt` の理由を書く
- 宣言は各 pkg のファイル（`apps-agenda-web.mjs`・`apps-timer-web.mjs`・`apps-track-web.mjs`）の末尾

**検査**（道具ごと）

```bash
pnpm -C /home/vscode/wt/738/apps/<道具の dir> test
pnpm -C /home/vscode/wt/738/apps/<道具の dir> typecheck
pnpm -C /home/vscode/wt/738/apps/<道具の dir> lint
```

最後に `cd /home/vscode/wt/738 && node scripts/audit-ui-components.mjs`・`node scripts/audit-dependency-direction.mjs`・`node scripts/audit-web-sync-boundary.mjs`。

**コミットの題**（例）: `feat(poker-web): place the site footer (#738)`・`feat(agenda-web): place the site footer and hide it while projecting (#738)`

---

#### Task 5: Issue のテンプレートと文書

**触るファイル**: `.github/ISSUE_TEMPLATE/request.md`・`trouble.md`・`config.yml`（新）・`README.md`（玄関の節とライブデモの表に 4 ページの URL）・`deploy/landing/NOTES.md`（説明のページは包括フォールバックで配られ、断片を足さない）

**Red**: 無し（文書と GitHub の設定。テストを書く対象のコードが無い）。`config.yml` は YAML として読めることを `node -e` で確かめない（フックで止まる形を避ける）。字面を目で確かめ、GitHub の上の表示はまとめ役が PR の後に見る（§6.3）

**検査**

```bash
cd /home/vscode/wt/738 && node scripts/check-links.mjs
```

**コミットの題**: `docs: add the issue templates for users and link the site pages (#738)`

---

#### Task 6: E2E（まとめ役が流す）

§6.1 の spec を `e2e/specs/site-pages.spec.ts`（新）に書く（書くのは実装役。流すのはまとめ役）。

**コミットの題**: `test(e2e): cover the site pages and the footer on every tool (#738)`

---

### 予備の変異 ID

4394〜4439 は予備（レビューで足す分）。

---

## 6. E2E と実画面

### 6.1 新しい spec `e2e/specs/site-pages.spec.ts`

タグは題の頭に書く（`e2e/README.md`・`tests/spec-tags.test.ts`）。

| # | タグ | シナリオ |
|---|---|---|
| 1 | `@smoke` | Given 稼働中のサイト / When `/about/`・`/about`・`/guide/`・`/privacy/`・`/contact/` を GET / Then 200 で玄関の `index.html` が返り、`X-Robots-Tag: noindex, nofollow` が付く |
| 2 | `@core` | Given 玄関の作成の画面 / When フッターの「データの行方」を押す / Then 同じタブで `/privacy/` が開き、h1 がデータの行方で、WebSocket を 1 本も開かない（`page.on('websocket')`） |
| 3 | なし | Given 1 つのルーム / When 8 つの道具（timer・poker・roulette・topic・agenda・checkin・track・dice）を開く / Then どの画面にも contentinfo の中に 4 つのリンクがあり、`target=_blank` で `SITE_PAGES` の経路を指す。押すと新しいタブで開き、元の画面は接続したまま（名簿に残る） |
| 4 | なし | Given 4 つのページ / When 320・768・1280・1920 の幅で開く / Then 横にはみ出さない（`expectNoHorizontalOverflow`）・押せる操作が 44px 以上で重ならない（`expectScreenAcrossWidths`）・字が AA（`scanContrast`・`expectReadable`）・Tab でフォーカスが見える（`expectFocusVisibleOnTab`）・h1 は 1 つ |
| 5 | なし | Given 4 つのページ / When 開いて書体の取得を見る / Then `*-ext.woff2` を取りに行かない |
| 6 | なし | Given agenda の進行中 / When 390×844 で見る / Then 64rem 未満ではフッターは出ない（固定の帯と当たりが重なるため。§2.6 の表）。64rem 以上では出る。映す表示に入ると、フッターは見えず Tab でも届かない |
| 7 | なし | Given timer の休憩中・うちわけの映す画面 / When Tab で一周する / Then フッターのリンクに届かない |

### 6.2 まとめ役が流す実画面の確認（`docs/guides/procedures/live-check.md`）

- 4 つのページを 320・768・1280・1920 で撮る（図の並びが 40rem で横⇄縦に替わる・`<dl>` の並び・題字とトップへ戻る）
- 玄関の作成の画面・選択の画面で、フッターが画面の下端にあり、#739 の卓の飾りと重ならない（#739 が先にマージされるなら、取り込んだ後に撮る）
- 8 つの道具の画面の下端（320 と 1280）。timer の計器の地の上でフッターの字が読める
- 読み上げ（アクセシビリティの木）で、フッターが contentinfo・nav「このサイトについて」・リンクの名前に「（新しいタブで開きます）」を持つ
- GitHub の上で、テンプレートの選択の画面に「ほしいもの」「困りごと・不具合」と「セキュリティの問題」の案内が出る（PR を立てた後。テンプレートは既定の枝に入ってから効くので、マージ後に確かめる）

### 6.3 死ぬ見込みの既存の検査

| 検査 | 見込み | 扱い |
|---|---|---|
| `e2e/specs/layout-poker.spec.ts` の `expectPageFitsScreen`（2 か所）・`topic.spec.ts` の `100dvh - 14rem` の札の式を持つ画面 | 当初の見込みは「赤になる」だった。**実装後の扱い: 検査は変えない。** 64rem 以上で `.ui-page` の下の余白（4rem）から、フッターの高さ（`--site-footer-block-size`＝3.75rem）を引く（`layout.css`・`packages/ui/tests/site-footer.test.mjs`）。器とフッターの合計は、フッターが無かった頃の器と同じなので、ページは画面より高くならない。64rem 未満はページが伸びてよい（引かない） | 変異 4400・4401 が、引き算とトークンを守る。W4 でフッターを下端へ下げる規則（§2.6）を足したが、列の子を伸ばさないので、この高さは変わらない |
| `e2e/specs/buttons.spec.ts`・`buttons-timer.spec.ts`・`buttons-checkin-roulette.spec.ts` の `expectScreenAcrossWidths`（scope `body`） | フッターのリンクも測る。44px を満たせば緑。数の下限は増える側なので影響しない | 部品が 44px を持つ |
| `timer-a11y.spec.ts`・`poker-a11y.spec.ts` ほかの `scanContrast` | フッターの字も測る。`--ivory-dim` が各道具の地で AA を満たせば緑 | timer の地（`--ink`）で割れたら、timer の CSS でつまみを当てる |
| `buttons-timer.spec.ts` の「Tab で辿った要素が帯に隠れる」 | 目的の操作に着いた時点で止まるので、フッターまで進まない見込み | 赤なら測り方を見る |
| `header-and-dock.spec.ts`（最下部で隠れない） | 部品の帯は `sticky` で枠の中に留まるので、フッターに重ならない見込み | — |
| `landing-design.spec.ts`・`landing-arrangement.spec.ts` | `.site-shell` で `.landing` の高さの計算が変わる。中央寄せの位置を測る検査があれば数 px ずれる | 赤なら #739 の取り込みと一緒に見る |
| `block-gaps.spec.ts`・`spacing.spec.ts` | `#root` の子の間を測っていれば、`main` とフッターの間が新しく測られる | 赤なら部品の上の余白を見る |
| `dice-stage.spec.ts`（低い広い画面で舞台が収まる） | 要素の位置を測るので、後ろのフッターは影響しない見込み | — |
| `agenda-projection-dock.spec.ts`・`notices-a11y.spec.ts`（映す表示） | フッターは隠れる（S7）ので影響しない | — |
| 既存の変異 m1283・m1347（`components/index.css`）・m3199・m3200（`TrackDisplay.tsx`） | 文脈がずれると当たらない | Task 1・Task 4 で `git apply --check` |
| `audit-ui-components`（見本の網羅・`:has` の規則） | 見本に載せ忘れると赤 | Task 1 |

---

## 7. 配布の注意

- **`deploy/` の設定の変更は要らない。** `/about/` などは `90-landing.conf` の包括フォールバックが玄関の `index.html` を返す（§1.2）。`X-Robots-Tag`・CSP もそのまま
- 配るもの: 玄関（ページとフッター）と、8 つの道具の web（フッター）。同期サーバーは変わらない。wire は変わらないので、配る順の制約は無い
- 配った後の確かめ: `/about/`・`/about`・`/guide/`・`/privacy/`・`/contact/` が 200 で玄関の HTML（`pnpm verify:prod` の公開パスの一覧に足すかは、配る回のまとめ役が決める。この PR では足さない）
- 配布はほかの未配布（#725 のダイスほか）とまとめて 1 回（原則 IX・利用者の方針）。この PR で配布を促さない
- **ADR 0018 の追記は Proposed。** 採択は利用者が行う。マージの前に採択してもらう

---

## 8. 第 1 段でやらないことと残り

- Discussions を有効にするか（リポジトリの設定。利用者の判断）。有効にしたら、お問い合わせのページに「質問は Discussions」を足す
- 非公開の脆弱性の報告（GitHub の private vulnerability reporting）を有効にするか（利用者の設定）。有効にしたら `SECURITY.md` とお問い合わせのページを直す
- 第 2 段（会の型・利用上の注意・更新履歴・クレジットと商標の注記）・第 3 段（開発記・検索エンジンへの公開・英語）
- 持ち帰り（#741）とキーボードの近道（#743）が main に入ったら、紹介・使い方・データの行方のページに書き足す（#741 は「消える。だから持ち帰る」を、データの行方の「消えるとき」の隣に置く）
- 書体の base 層に「扱」ほかを足して「データの扱い」に戻すか（§10 の相談 1）
- `pnpm verify:prod` の公開パスにページを足すか（§7）
- 既存の landing のテストが `deploy/` を読むのに、turbo の `inputs` に `deploy/` が無い（キャッシュが古い結果を返しうる）。この段では自分のテストが読む `apps/*/src`・`packages/*/src` だけを足す。`deploy/` は別の ISSUE にするかをまとめ役が決める
- 法令（個人情報保護法・電気通信事業法の外部送信の規律）の当てはまりの確認（ISSUE の「要確認」のまま。ページは透明性のために書き、法令には触れない）
- Anthropic の API のデータの扱いのページへのリンク（URL を確かめていないので載せない。「Anthropic の API の定めによります」と書くだけ）

---

## 9. ISSUE 本文との食い違い（まとめ）

1. **AI 生成で外へ出すもの**: ISSUE は「入力した文言」を送る前提で書くが、指示は許可リストの言語・難しさ・種類から作る決まったもので、利用者に由来する情報は入らない（`buildTopicPrompt`）。ただし CLI は動かした記録（指示と生成したお題）をサーバーのディスクに残すことがあり、サーバーの OS・日付などと使われ方の情報も Anthropic へ出す（W2・`--no-session-persistence` が無い）。送り手は同期サーバーで、合言葉で解錠したルームでだけ使える
2. **端末に残る記録**: ISSUE は「押したときだけ残す記録（IndexedDB）」と書くが、押したときだけなのはうちわけだけ。timer の完成記録（IndexedDB）は完成したとき自動で残り、参加者の名前と**ルームのコード**を含む。agenda・roulette・checkin も自動で localStorage に残す
3. **「アイドル 30 分」**: 既定の値。正確には「全員 offline から 30 分・60 秒おきの見回り（最大で約 31 分）」で、ほかに最後の 1 人の退出で即時・再起動で消える。本番の env の値はリポジトリから測れない
4. **脆弱性の窓口**: `security.txt` → `SECURITY.md` は正しいが、非公開の報告窓口は「準備中」。お問い合わせのページもそう書く
5. **「AI のお題づくりが無料」と書く案（コメント）**: AI は解錠の合言葉が要り、誰でも使えるわけではないので、無料を売りにしない。「ただで使えます」はサイト全体について書く
6. **ページの題**: 「データの扱い」の「扱」が書体の base 層に無いので「データの行方」にした（§2.4。**2026-12-08 に字を足して「データの扱い」へ戻した**）

---

## 10. まとめ役への相談

1. **【2026-12-08 に利用者が決め、字を足して戻した（§2.4 の改定）。以下は当時の相談。】書体の base 層とページの題。** 決めの「データの扱い」を「データの行方」に替え、4 ページの文言も base 層の字だけで書いた（57 字を避けた）。
   「データの扱い」に戻すなら、運用者が `scripts/fonts/build-base-fonts.py --add-chars` で字を足す（全ページの書体が少し重くなる。ネットワークと Python の道具が要る）。今の設計は足さない前提
2. **`layout-poker.spec.ts` の `expectPageFitsScreen` が赤になる見込み。** フッターは文書の末尾に来るので、ページの高さが画面を超える。案:
   (a) 測り方を「フッターより上の中身が画面に収まる」に変える（`e2e/support/layout.ts` の `expectPageFitsScreen` で、`.ui-site-footer` の上端までを測る）。性質（長い説明でページを伸ばさない）は守ったまま、フッターの分だけを外す。ただし検査の書き換えなので、弱める変更に当たるかを人に判断してほしい
   (b) poker だけフッターを置かない（決め「全部の道具の画面」に反する）
   推すのは (a)。実装役には、赤を確かめてから止めて報告するよう Task 6 の前に指示してほしい
3. **道具の画面のフッターは新しいタブで開く**（§2.6。timer のドライバーの不在で順番が飛ぶのを避ける）。玄関は同じタブ。決めに無い細目なので確かめてほしい
4. **`turbo.json` を触る**（`@tasuki/landing#test` の `inputs`）。並列の他の枝が `turbo.json` を触るなら衝突する
5. **コミットの末尾の行**: 共通の決まりは `Claude Fable 5.2`、この会話の指示（システム）は `Claude Opus 5.5` を求める。設計のコミットは後者にした。実装役へどちらを渡すかを決めてほしい
6. **実装計画を設計文書と同じファイルに置いた**（指示どおり）。`scripts/audit-plan-gate.mjs` の Constitution Check の検査は `docs/superpowers/plans/` だけを見るので、このファイルのゲートは検査の対象外（人が見る）。分けるなら `docs/superpowers/plans/2026-12-07-site-pages.md` へ §5 を移す
