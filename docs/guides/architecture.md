# アーキテクチャガイド

## このガイドの位置づけ

**層とディレクトリの対応・判断フロー・ユビキタス言語の正本はこのガイドです。**
「同期サーバーはポート/アダプタ構成を標準とする」という決定そのものは
[`docs/adr/0004`](../adr/0004-sync-server-ports-and-adapters.md) と
`docs/constitution.md` 原則 VI「依存は内向き」が定めており、層の
呼び方・対応表・判断フローの追加や更新は ADR の改版を経ずにこのガイドの更新のみで
行います（`docs/adr/0002` の三層構造・書き分け規則）。

## 層とディレクトリの対応表

現在の構成に基づく対応表です。`apps/tasuki-sync/src` は `ls` で `adapters/`
`application/` `ports/` の実在を確認済みです（確認は 2026-09-11・#95 S4b の平坦化後。
初出は 2026-08-17 で、当時は timer-sync と poker-sync の `src/` を、
S2〜S4a では poker 側の入れ子（src/poker 配下。**S4b で畳みました**）も併せて
見ていました）。2026-10-15（#360 の終わり）にも実在を確かめた。接続層は `adapters/ws-adapter.ts` と
`adapters/ws/` の部品に分けてある（#368）。

> **#95 S2 で同期サーバーは 1 パッケージになりました**（`apps/tasuki-sync`。ADR 0004 の追記）。
> `apps/*-sync/...` という書き方はそのままで、いま一致するのはこの 1 つだけです。
> **poker の実装も timer と同じ層のディレクトリに並びます**（#95 S4b で
> `src/poker/` の入れ子を畳みました）。区別は `poker-` 接頭辞だけで、
> `src/application/poker-handlers.ts` はアプリケーション層、
> `src/ports/poker-round-store.ts` はポート、
> `src/adapters/poker-ws-broadcaster.ts` はアダプタです。
> **畳むのは S4b（[#246](https://github.com/tomohiroJin/tasuki-tools/issues/246)）です**
> —— S4a（#245）で畳むと当初は書いていましたが、[#245](https://github.com/tomohiroJin/tasuki-tools/issues/245)
> の完了条件に入っておらず、多数の import を動かす機械的な移動なので分けました
> （2026-09-10 の判断）。

| 層 | 置き場 | 依存してよいもの |
|---|---|---|
| ドメイン（メンバーシップ文脈） | `packages/room-core` | なし（純粋関数と型のみ） |
| ドメイン（ツール） | `packages/timer-core` `packages/poker-core` `packages/topic-core` `packages/roulette-core` `packages/agenda-core` `packages/checkin-core` `packages/track-core` `packages/dice-core` `packages/vote-core` `packages/amida-core` `packages/memo-core` | なし（純粋関数と型のみ。例外として `packages/poker-core` だけが境界のパースのため `packages/protocol` に依存する）。**#95 S1 で生じた `packages/timer-core` → `packages/room-core` の期限つき一時依存は S4b（#246）で解消した** —— 表示名の規約は `room-core` に残し、境界で適用する場所を `apps/tasuki-sync/src/application/normalize-command-names.ts` へ移した（`docs/adr/0017` の追記 2026-09-11）。`scripts/audit-dependency-direction.mjs` の許可表からも行が消えている |
| プロトコル契約 | `packages/protocol`・各 core の `protocol.ts`（例: `packages/poker-core/src/protocol.ts`） | `packages/protocol` はなし（`@tasuki/*` に依存しない。境界のパースはコードも文言も決め打ちしない）。各 core の `protocol.ts` はその core の型 |
| 共有ユーティリティ（sync 専用） | `packages/rate-limit` | なし（node 標準ライブラリのみ。ドメインの型にも依存しない） |
| アプリケーション | `apps/*-sync/src/application` | ドメイン・プロトコル契約・ポート・`packages/rate-limit` |
| ポート | `apps/*-sync/src/ports` | ドメインの型 |
| アダプタ | `apps/*-sync/src/adapters`（web アプリの中は下の「web の…」の行で決める。#598 ※） | 上のすべて |
| web の共有の純粋判断（#723 ※※※） | `packages/web-kit` の入口 `@tasuki/web-kit/pure`（`formatDateTime`・`markdownText`）。web アプリをまたいで使う純粋な関数 | なし（React・DOM・時計・乱数・`@tasuki/*`・web-kit のほかの入口を読まない。**DOM に触らないことは検査が見ていない** ※※※） |
| web の共有の端末 I/O（#723 ※※※） | `packages/web-kit` の入口 `@tasuki/web-kit/device`（版つきの保存 `readVersionedList`・`writeVersionedList`・`safeLocalStorage`、音の土台 `createSharedAudioContext`・`createFirstGestureHook`・`scheduleTones`・`audioContextCtor`、IndexedDB の土台 `openDatabase`・`requestInStore`）。web アプリをまたいで使う端末 I/O | `@tasuki/web-kit/pure` のみ（React を読まない） |
| web の純粋判断 | web アプリ配下で React・I/O に依存しない `.ts`（例: `apps/timer-web/src/ui/screen.ts`・`apps/timer-web/src/ui/error-action.ts`・`apps/landing/src/hub/hub-state.ts`。`router.ts` の `parseRoute` は関数としては純粋だが、同じファイルに `redirectTo` があるのでファイルとしては下の「web の端末 I/O」に置く） | ドメインの型と値（関数・定数・スキーマ）・`packages/protocol`・`@tasuki/sync-client` の**型だけ**（`import type`。値は読まない。#592 ※※）・`@tasuki/web-kit/pure`（#723 ※※※）（React・I/O に依存しない。下の「web の端末 I/O」も `@tasuki/web-kit/device` も読まない。#598 ※） |
| web の端末 I/O（#598 ※） | web アプリの `src` の `.ts` で、同期フックでも画面でもなく、ブラウザの I/O（`localStorage`・IndexedDB・音・`location`・`document` など）・時計・乱数に触るもの（例: `apps/timer-web/src/platform/sound.ts`・`apps/roulette-web/src/storage/regulars.ts`・`apps/timer-web/src/prefs/local-prefs.ts`・各アプリの `router.ts`）。純粋な関数と I/O が同じファイルにあるとき（`router.ts` の `parseRoute` と `redirectTo`）は、ファイルとしてはこの行に置く | ドメインの型と値・純粋判断・`@tasuki/web-kit/pure`・`@tasuki/web-kit/device`（#723 ※※※）（React と WebSocket は持たない。WebSocket は同期フックの持ち物） |
| web の同期フック | web アプリの同期フック（例: `apps/poker-web/src/hooks/useSync.ts`・`apps/landing/src/hub/use-hub-sync.ts`）。大きくなったら同じ層のサブフックに分けてよい（例: `apps/timer-web/src/sync/use-timer-entry.ts`・`apps/poker-web/src/hooks/useRoomEntry.ts`。#369） | 上のすべて ＋ WebSocket |
| web の同期クライアント | `packages/sync-client` | なし（ツールの語彙を持たない。WS の保持と再接続・参加の失敗の判断・端末の同一性。同期フックだけが読む） |
| web の同期の共有部品 | `packages/web-kit` の入口 `@tasuki/web-kit/sync`（`useJoinRetry`・`useToolRoomSync`。#369） | `react`（peer）・`@tasuki/sync-client` のみ。ドメインの core には依存しない。**同期フックの側として扱い、画面は直接読まない**（お題・ルーレット・進行タイマーの `screens-do-not-import-sync-client` のテスト） |
| web の画面 | web アプリの `.tsx` | 同期フック・純粋判断・ドメインの型と値（関数・定数・スキーマ）・web の端末 I/O（#598 ※）・`@tasuki/web-kit/reader`・`@tasuki/web-kit/room`・`@tasuki/web-kit/pure`・`@tasuki/web-kit/device`（#723 ※※※）・`packages/invite-ui`・`packages/ui` のみ（同期クライアントと `@tasuki/web-kit/sync` を直接 import しない） |
| UI 資産 | `packages/ui` | なし（CSS のトークン・要素・部品と静的資産。ADR 0022） |
| 招待のブラウザ操作 | `packages/invite-ui` | React・ブラウザ API・既存の qrcode。ドメイン・同期クライアントには依存しない（[ADR-0020](../adr/0020-invite-browser-operations.md)） |
| Markdown の解析 | `packages/markdown` | なし（純粋関数のみ。React を知らない）。描画は `@tasuki/web-kit/reader` の `Markdown` が持つ（[ADR-0021](../adr/0021-topic-as-shared-context.md) 決定 7 と 2026-10-14 の追記・#371） |
| web のルーム画面の共有部品 | `packages/web-kit` の入口 `@tasuki/web-kit/room`（`ConnectionBanner`・`connectionNotice`（#471）、`LoadingView`・`RoomGoneView`・`RoomJoiningView`・`useRoomGate`・`usePrefersReducedMotion`・`ROOM_GATE_TEXT`（#472）、`useMediaQuery`（#856）） | `react`（peer）・`@tasuki/sync-client` は型（`import type`）だけ。**画面から読んでよい**。接続の告知（再接続中・最新でない・届かない）の文 3 つの正本と帯（届かないは `role="alert"`、それ以外は `role="status"`、無いときは描かない）。種類を決める規則は `@tasuki/sync-client` の `connectionNoticeKind` で、同期フックが引く。入室の門（読み込み中・ルームが無い・参加中）の画面と文言（`ROOM_GATE_TEXT`）の正本もここ 1 か所（timer 以外の道具が使う）。説明のページへのフッター（`SiteFooter`）とページの一覧（`SITE_PAGES`・`sitePageOf`）の正本もここ 1 か所（玄関と全道具の画面・#738）。参加中の画面の帯の位置（`<main>` の前か、見出しの後か）はアプリごとに違い、揃えていないので呼ぶ側が選ぶ。timer の `use-reduced-motion` は書き方が違うので寄せていない |
| web の読む面の共有部品 | `packages/web-kit` の入口 `@tasuki/web-kit/reader`（`Markdown`・`useReaderDrawer`。#371） | `react`（peer）・`@tasuki/markdown`。**画面から読んでよい**（同期の入口 `./sync` とは別） |
| 開発用の設定 | `packages/dev-hub-redirect` | なし（dev サーバー専用の Vite プラグインと玄関のポートの正本。各アプリの `vite.config.ts` だけが読む。層の外） |

> **※ #598（2026-11-14 採択）**: 「アダプタ」「web の純粋判断」「web の画面」の 3 行を書き換え、「web の端末 I/O」の行を足した。
> [`docs/adr/0015`](../adr/0015-web-layer-structure.md) の追記（2026-11-14・#598）の案 (a) に合わせたもの。
> 直す前は、アダプタ行の置き場が「`apps/*-sync/src/adapters`・web アプリ」、
> 純粋判断行が「ドメインの型のみ」、画面行にドメインが無く、端末 I/O の行は無かった（I/O に触る web の `.ts` はアダプタ行の「web アプリ」に入っていた）。
> アダプタ行から「web アプリ」が外れたので、「web の同期フック」行の「上のすべて」はもう画面に届かない（同期フック→画面の参照は違反と読む）。
> 表と実体の差（違反と数えていた辺の数）と、直した後の測り直しの結果は、その追記の「実測」にある。
>
> **※※ #592**: 「web の純粋判断」の行に、`@tasuki/sync-client` の型だけ（`import type`）を足した。
> [`docs/adr/0015`](../adr/0015-web-layer-structure.md) の追記（2026-11-16・#592・Accepted）による。
>
> **※※※ #723**: 「web の共有の純粋判断」「web の共有の端末 I/O」の 2 行を足し、「web の純粋判断」「web の端末 I/O」「web の画面」の行に読み先を足した
> （「web の同期フック」は「上のすべて」に入る）。[`docs/adr/0015`](../adr/0015-web-layer-structure.md) の追記（2026-11-30・#723・Accepted）による。
> それまでは、web の純粋判断と端末 I/O にアプリをまたぐ置き場が無く、日付の書式と版つきの保存の読み書きが、アプリごとの写しになっていた。
> 入れてよいのは、2 つ以上のアプリが使う 20 行以上の同じ知識で、ドメインの語彙を持たないものだけ（基準はその追記の決定 3）。
> `@tasuki/web-kit/device` を読むアプリのファイルは、端末 I/O の名指しの宣言（`scripts/lib/layer-direction.mjs` の `WEB_IO_FILES`）に載せる。
> **共有の 2 行のうち、検査が見るもの**: import の辺（`@tasuki/*`・web-kit のほかの入口・`react`・`react-dom`・`partysocket`。`scripts/lib/layer-direction.mjs`）と、
> `pure` の本文の時計・乱数・環境の値の語（`Date.now(`・`Math.random(` など。`scripts/audit-domain-side-effects.mjs` の `SHARED_PURE_DIRS`）。
> **見ていないもの**: `pure` が DOM（`window`・`document`・`localStorage` など）に触らないこと、ほかの外部パッケージ（`valibot`・`node:fs` など）を読まないこと、
> `device` の本文。書いても赤にならないので、レビューで守る（一覧はその追記の「影響」）。
> core は対象外で、`packages/track-core/src/markdown.ts` の日付の計算は写しのまま残る（`docs/adr/0017`）。

**#371 で寄せなかったもの（#470 で一部を寄せた・下記）**: 玄関への道（`hubPathFor` など）・`parseRoute`・招待の表示・タブ・timer の確認のダイアログは、
各アプリに写しのまま置く（理由は [`2026-10-14-refactor-r11-shared-display-parts.md`](../superpowers/plans/2026-10-14-refactor-r11-shared-display-parts.md) §9）。

**#470（#463-C1）で寄せた**: ルームの URL の解析 `parseRoomRoute(base, …)` と玄関への道 `roomHubPath` は `@tasuki/room-core`（`src/room-route.ts`）にある。
agenda・checkin・roulette・topic の `router.ts` は BASE を渡す薄い結線と `redirectTo`（`location` を触るのでアプリに残す）だけを持ち、
poker の `hubPathFor` と landing の `departureHubPath` も `roomHubPath` を使う。**poker の `parseRoute` と timer の `hubRoomPath`（`ui/entry.ts`）は寄せていない**（原則 X）:
poker の `parseRoute` は旧リンク `/poker/room/<id>` の救済（コードの復号を含む）を持ち、変異 37 がそこを守る。timer は形が違う。

web の画面は、招待のコピー・QR 生成については `packages/invite-ui` のフックを使う。
コピーに失敗したときに手で選ぶ欄は、同じパッケージの `useManualCopy`（欄の開閉）と `ManualCopyField`（全文を選ぶ読むだけの欄）を使う（寄せていない所の正本は [`docs/adr/0020`](../adr/0020-invite-browser-operations.md) の 2026-12-28 の追記）。
同期フックから受け取った URL を渡し、操作結果を描画する。URL の組み立てや
WebSocket の配線はこの共有先へ移さない。

> **「web アプリ」を名前の形（`apps/*-web`）で定めない**（`docs/adr/0019` 決定 1・**MUST NOT**）。
> 範囲は「WebSocket に接続する `apps/*`」であり、機械検査の走査対象は
> **`vite.config.ts` の実在**から導出する（同 決定 2・`scripts/audit-web-sync-boundary.mjs`）。
> #95 S5a で `apps/landing` がここへ加わった —— 名前の綴りで範囲を書いていた間、
> LP は規範の外で同期フックを持ちうる状態だった。

**web 層の 3 行について**: 責務の分離そのものを定めているのは
[`docs/adr/0015`](../adr/0015-web-layer-structure.md) です。本ガイドはその置き場を
示します。`apps/poker-web` は `hooks/useSync.ts` へ、`apps/timer-web` は `sync/use-timer-sync.ts` へ、
それぞれ WS の配線を集約しています（timer-web の再編は
[#167](https://github.com/tomohiroJin/tasuki-tools/issues/167) で完了）。お題・ルーレット・進行タイマーは `hooks/use-*-sync.ts`（`useToolRoomSync` の上）、
玄関は `hub/use-hub-sync.ts` です。参加とやり直しはサブフック（`useRoomEntry.ts`・`use-timer-entry.ts`・`use-join-deadline.ts`）に分けました（#369）。
各アプリが写しで持っていた接続・参加・混雑のやり直しは、#369 で `@tasuki/web-kit/sync` に寄せました
（WS の URL と接続状態の型は `@tasuki/sync-client` の `buildSyncUrl`・`ConnectionStatus` 1 つ）。
WS の置き場と、URL・接続状態の写しは `scripts/audit-web-sync-boundary.mjs` が機械で見ています。画面が `@tasuki/sync-client`・
`@tasuki/web-kit/sync` を読まないことを見ているのは、お題・ルーレット・進行タイマーの `screens-do-not-import-sync-client` のテストだけです
（timer・poker・玄関には機械の守りがありません）。

**`packages/rate-limit` について**: HMAC によるクライアント鍵導出とトークンバケツによる
レート制限（#103）を提供する node 専用パッケージ。`node:crypto` / `node:net` に依存するため
ブラウザバンドルへは載せられず、`packages/protocol` とは同居できない。ドメインの型も知らない
（IP 文字列とキー文字列のみを扱う）ため「ドメイン」でもなく、同期サーバー（`apps/tasuki-sync`）が使い、
置き場も `src/` 直下（設定・組み立て）・`application/`・`adapters/` にまたがる
横断的な共有ユーティリティとして独立の行に置く。**どの層から import するかは
アプリごとに一様ではありません**（例: poker のアダプタ
（`apps/tasuki-sync/src/adapters/poker-*.ts`）からの import は 0 件）。
現況は `grep -rn "@tasuki/rate-limit" apps/*-sync/src` で引けます。

## 判断フロー

新しいコードをどの層に置くか迷ったら、次の順で問いを立てます。

1. **I/O・時計・乱数に触るか？ → アダプタ。** WebSocket・ファイル・`Date.now()`・
   乱数生成などの副作用はすべてアダプタ（`apps/*-sync/src/adapters`）に置き、
   ポートの型で上位層へ注入します。
2. **複数アプリで使う純粋ロジックか？ → core。ただし ADR 0007 の抽出基準を
   先に確認。** `packages/timer-core` / `packages/poker-core` / `packages/topic-core` / `packages/roulette-core` / `packages/agenda-core` / `packages/checkin-core` / `packages/track-core` / `packages/dice-core` / `packages/vote-core` / `packages/amida-core` / `packages/memo-core` に
   置けるのは純粋関数・型のみです。抽出してよいかどうかは
   [`docs/adr/0007`](../adr/0007-abstraction-criteria.md)（抽象化の基準。
   憲法 原則 X「抽象は実需で」）を先に確認します。呼び出し箇所が 1 つしか
   無いものは抽出しません。
   
   **core に置くと決めたら、次に表現を選びます。** イベントの履歴・再生が要るなら
   Decider（`decide` / `evolve`）、状態遷移だけで足りるなら直接遷移関数 ＋ `Result`
   です。選択基準と、どちらを採っても揃える点（`Result`・`index.ts` の明示列挙・
   エラー型・`Date.now()` 禁止）の正本は
   [`docs/adr/0016`](../adr/0016-core-domain-representation.md) です。
   **どちらを採ったかは、その文脈を定めた ADR へ記録します（MUST）。** アプリ固有の置き場を持つ timer・poker は `docs/<app>/adr/`、
   文脈そのものを横断の ADR で定めたもの（メンバーシップと各道具）は、その横断の ADR の決定の 1 つとして書きます（同 追記（2026-11-30・#723））。
3. **メッセージの形か？ → protocol（契約の単一情報源）。** クライアント/サーバー間
   でやり取りするメッセージのスキーマ・型は `packages/protocol` または各 core の
   `protocol.ts` に置きます。契約の正本を 1 つに保ちます（憲法 原則 VIII
   「記録が正本」の「契約には単一の情報源を宣言する」）。

いずれにも当てはまらない純粋なユースケース（ドメインとポートのみに依存する
手続き）は `apps/*-sync/src/application` に置きます。

## 共有と抽象の区別

「寄せる」には 2 つあります。Refactor の段（憲法 原則 I・`docs/guides/definition-of-done.md` 1・6）では、この 2 つを分けて見ます。

- **共有**: 同じ知識を一か所に置く（DRY）。外れると、片方だけ直して他方に古いまま残る食い違いが出る
- **抽象**: 違うものを一つの型にまとめる。外れると、型に合わない例外が増え、かえって変更が難しくなる

**寄せてよいか・寄せなければならないかの条件は、ここに写しません。** 次の正本を読みます（言い換えて写すと、写すたびに条件がずれるため。#799 のレビューで 3 回ずれた）。

- 共有と抽象の両方の基準: [`docs/adr/0007`](../adr/0007-abstraction-criteria.md) の決定 1〜3 と「影響」（DRY は知識の重複に限る）・憲法 原則 X
- web アプリをまたぐ共有の置き場と条件: `docs/adr/0015` の #723 の追記（決定 3・4。上の層の表の ※※※）
- デザインシステムの部品の例外と、共有を既定にして外すときの申告: `docs/adr/0022` 決定 2・3

そのうえで、次の 2 つを守ります。

- **並列の作業のために、寄せる条件を満たす知識を写さない。** 並列を妨げるのは、通しの連番・皆が足す 1 つの表のような**調整点**で、知識の共有ではない。
  調整点を無くすことと、知識の共有を無くすことは別。並列に分ける前に共有する部品の置き場を先に作る（[`procedures/orchestration.md`](./procedures/orchestration.md) の「1. 分ける前に」）。
  実例: 11-30 の並列の 3 本が版つきの保存の処理（1 本 30 行）をそれぞれ書き、4 日後に #723 で `@tasuki/web-kit/device` へ寄せ直した
- **どちらと判断したかを、PR に一行書く**（例: 「共有: 版つきの保存の処理を `@tasuki/web-kit/device` へ寄せた（`docs/adr/0015` の #723 の追記の決定 3）」「寄せない: 20 行未満（`docs/adr/0007` 決定 2）」「抽象は作らない: 実例が 1 つ」）。寄せなかったときも、どの条件で寄せなかったかを書く

## 画面側の共有の部品の早見

道具の画面や同期フックを書く前に、ここを引きます。**道具をまたいで使うために置いた、写しを書きがちなもの**の索引で、公開の全部ではありません。
全部の輸出は各入口の `index.ts`、詳しい振る舞いと寄せていない所は [`packages/web-kit/README.md`](../../packages/web-kit/README.md)・
[`packages/invite-ui/README.md`](../../packages/invite-ui/README.md) にあります。

| こういうことをしたい | これを使う | 置き場 |
|---|---|---|
| 1 つのルームへ入る道具の同期（接続・参加・入り直し・混雑のやり直し）。timer・poker は自前のフック。既定のエラー・混雑の待ち・使い切りの文はこのフックが出すので、道具の側で書かない | `useToolRoomSync`（画面へ渡す型は `ToolRoomView`） | `@tasuki/web-kit/sync`（同期フックだけが読む） |
| 接続の告知（再接続中・最新でない・届かない）の帯 | `ConnectionBanner`（文だけなら `connectionNotice`） | `@tasuki/web-kit/room` |
| 本体へ進めない間の画面（ルームが無い・読み込み中・入室を待つ）と、抜けた・名乗りが要るときの玄関への送り返し | `useRoomGate`（画面で `if (gate !== null) return gate;`）。門を使わない画面（poker・track の映す画面）は、中の部品 `RoomGoneView`・`RoomJoiningView`・`LoadingView` から要るものを直に使う | `@tasuki/web-kit/room` |
| ルーム画面の見出し・戻る・ルームコード・招待のコピーと QR | `RoomHeader` | `@tasuki/invite-ui` |
| 文字列をコピーする | `useCopyText` | `@tasuki/invite-ui` |
| コピーに失敗したら、手で選ぶ欄を出す | `useManualCopy` と `ManualCopyField` | `@tasuki/invite-ui` |
| 押した所で「本当に？」と確かめる | `InlineConfirm`（形が違うなら開閉とフォーカスだけの `useInlineConfirm`） | `@tasuki/web-kit/room` |
| 画面の幅などのメディアクエリで分ける | `useMediaQuery`（問い合わせの字は名前つきのフックで包む） | `@tasuki/web-kit/room` |
| 動きを減らす設定を JS で見る | `usePrefersReducedMotion` | `@tasuki/web-kit/room` |
| 「持ち帰りに入れる」ボタン | `TakeawayPutButton`（口は `useToolRoomSync` の `takeaway`。timer・poker は `useTakeawayPut`） | `@tasuki/web-kit/room`・`@tasuki/web-kit/sync` |
| ほかの道具への呼びかけの知らせ | `RoomCallNotice` | `@tasuki/web-kit/room` |
| 説明のページへのフッター | `SiteFooter`（道具の画面は `newTab` を付ける） | `@tasuki/web-kit/room` |
| 画面の全体に重なるカットイン | `CutIn` | `@tasuki/web-kit/room` |
| 行数で省略した名前を、押して全文にする | `ClampedName`（省略の行数と、開いたときの見え方は、呼ぶ側の CSS が持つ） | `@tasuki/web-kit/room` |
| ミニ表示の窓（Picture-in-Picture）を出す | `useMiniWindow` | `@tasuki/web-kit/room` |
| 日時を「YYYY-MM-DD HH:MM」の字にする | `formatDateTime` | `@tasuki/web-kit/pure` |
| 利用者の字を、読める形のまま Markdown に置く | `markdownText` | `@tasuki/web-kit/pure` |
| Markdown を描く・「続きを読む」の引き出し | `Markdown`・`useReaderDrawer` | `@tasuki/web-kit/reader` |
| 端末に版つきの一覧を保存する | `safeLocalStorage`・`readVersionedList`・`writeVersionedList` | `@tasuki/web-kit/device` |
| 音を鳴らす土台（AudioContext・最初の操作での解錠） | `createSharedAudioContext`・`createFirstGestureHook`・`scheduleTones` | `@tasuki/web-kit/device` |
| IndexedDB を使う | `openDatabase`・`requestInStore` | `@tasuki/web-kit/device` |

## ユビキタス言語の用語集

初期は最小限とし、実装・文書の変更に合わせて育てます。用語を追加・変更する際は
このガイドの更新のみで行います（ADR の改版は不要）。

| 用語 | 意味 |
|---|---|
| ルーム | 参加者が集まる同期セッションの単位 |
| 参加者 | ルームに参加しているユーザー |
| ~~ホスト~~ | **[#95](https://github.com/tomohiroJin/tasuki-tools/issues/95) S3（[#244](https://github.com/tomohiroJin/tasuki-tools/issues/244)・2026-09-08）で廃止した用語。** かつては「ルームを開始した参加者。ルームの管理権限を持つ」を指したが、役割（`host` / `editor` / `viewer`）ごと撤去し、**ルームに居る人は全員同格**になった。管理権限という区別も存在しない。行を消さずに残すのは、旧い文書・コミット・Issue に出てくる語の意味を引けるようにするためである |
| ドライバー（timer） | timer において、現在タイマーを操作している運転者 |
| 交代 | ドライバーが別の参加者へ切り替わること |
| ローテーション（timer） | ドライバーが回ってくる輪そのもの。実体は `session.rotation`（参加者 ID の配列）で、**誰が輪に居るか**を表す。出入りは `member.add` / `member.remove` で行い、在室者なら誰でも自分を出し入れできる（画面では「ドライバーに加わる」「列から外れる」）。輪を出ると順番の枠ごと無くなる |
| 見送り（timer） | **輪に居たまま、自分に回ってきた順番を飛ばしてもらうこと**（`driver.skip` / `driver.resume`。状態は `Participant.driverEligible`）。画面では「一時離脱」「復帰」。ローテーションの枠は保持されるので、復帰すれば元の位置で順番が回ってくる。**輪から出ること（ローテーション）とは別の層であり、混同しないこと** |
| 見学（timer） | **ローテーションの外に居ること。** 実体は `session.rotation` に自分の参加者 ID が無いことで、状態としては「ローテーションに入っていない」以上の意味を持たない。画面ではロビーの状態表示「見学」（`Lobby`）、名簿の「見学」セクション（`RosterPanel`・`aria-label="見学一覧"`）。参加時に選ぶ「見学で参加」（`Join`）は [#95](https://github.com/tomohiroJin/tasuki-tools/issues/95) S5c（[#249](https://github.com/tomohiroJin/tasuki-tools/issues/249)）で旧入口ごと撤去したので、**入口で選ぶものではなくなった**。**役割ではない** —— 在室者としてできることは輪の中の人とまったく同じで、いつでも「ドライバーに加わる」で輪へ入れる。下の ~~見学者~~ とは別の層の概念である |
| ~~見学者~~ | **[#95](https://github.com/tomohiroJin/tasuki-tools/issues/95) S3（[#244](https://github.com/tomohiroJin/tasuki-tools/issues/244)・2026-09-08）で廃止した用語。** かつては役割 `viewer` を指し、閲覧はできるが操作を制限された参加者を意味した。役割ごと撤去したので、**制限という区別は存在しない**。生きている「見学」とは 1 文字違いだが、あちらは**ローテーションの層**、こちらは**廃止した役割の層**であり、まったくの別物である。実際に S3 の作業中、実画面の検証が両者を混同して偽の失敗を出した。旧い文書・コミット・Issue でどちらの意味かを取り違えないために、行を消さずに残す |
| ラウンド（poker） | poker において、1 テーマに対する 1 回の投票 |
| 公開（reveal） | poker において、伏せていた各参加者の見積り値を開示すること |
| 接続層のエラー | timer の系統（timer・玄関・お題・ルーレット・進行タイマー・チェックイン）が、ツールのコマンドに入る前の接続の段で返すエラー（`INVALID_JSON`・`INVALID_COMMAND`・`MESSAGE_TOO_LARGE`・`INTERNAL_ERROR`）。文言の正本は `apps/tasuki-sync/src/application/connection-errors.ts` で、各 core の写しはテストで一致を固定する（#362）。poker のエラーコード（ケバブ記法）は別の契約である |
| お題 | **ルームの持ち物としてのお題**（`packages/topic-core` の `Topic` 型。タイトル＋本文）。[#91](https://github.com/tomohiroJin/tasuki-tools/issues/91) で 4 つ目の文脈になった（[`docs/adr/0021`](../adr/0021-topic-as-shared-context.md)）。玄関の 3 枚目の札（お題ツール・`apps/topic-web`、公開パス `/topic/`）で作り（手入力・定型バンク・AI 生成）、`topic` フレームでルームの全接続へ配る。玄関はタイトルを 1 行、timer・poker はタイトルと本文を**読んで表示するだけ**で、お題を変えられるのはお題ツールの接続だけである（例外は 1 つで、締め切った投票の順を投票の接続から一覧へ戻せる。変わるのは一覧の順と票数だけ）。お題の文脈は、いまの 1 件とは別に**話題の一覧**（`TopicList`。[#448](https://github.com/tomohiroJin/tasuki-tools/issues/448)）を持ち、同じ `topic` フレームで配る。話題を掲げると題をいまのお題へ写して「出した」の印を付け、場に出ているかは状態に持たず題の一致で決める（`isOnStage`）。本文は Markdown として描き、解析は `packages/markdown`、描画は `@tasuki/web-kit/reader` の `Markdown` が持つ（#371）。timer の完成記録には、完了した時点のお題のタイトルだけを写す（`topicTitle`・お題なしなら `null`）。**かつての timer 独自の概念**（`packages/timer-core` の `Problem` 型。TDD の練習課題）は #91 PR 3 で撤去し、このお題へ統合した。旧い文書・コミットに出てくる `problem` はこちらを指す。**poker の提案**: 見積もり結果をお題へ反映する案は [#93](https://github.com/tomohiroJin/tasuki-tools/issues/93) で扱う（未実装） |
| 進行役ルーレット | **ルームの入る人から次の進行役を 1 人引くツール**（`packages/roulette-core`）。入る人（`poolOf`・在室者＋足したゲスト）・一周の規則（`drawWinner`・#427 で撤回。いまは入る人から一様に引く）・回転（`startSpin`）は純粋関数で、当たりと止まる位置はサーバーが引き、全画面に同じ値を配る。円盤の角度・指し針・札のめくりは `apps/roulette-web` が持つ（[ADR-0026](../adr/0026-facilitator-roulette.md)） |
| 進行タイマー | **会の進行表（名前と長さを持つステップの並び）を全員で同じ盤に映して順に計るツール**（`packages/agenda-core`・接続の種類 `?tool=agenda`・公開パス `/agenda/`）。定義（シナリオ・`ScenarioInput`）と展開済みの並び（`PlannedStep[]`・`expand`）を分け、進行の遷移（開始・次へ・一時停止・延長・飛ばす・最初から）は純粋関数で、操作はステップの ID で指す。**押し巻き**は実時間の経過と予定の差（一時停止中も増える）。「自動で次へ」の判断と期限の予約はサーバーが単調時計で持ち、画面へは送る時点で計った経過を配る。懐中時計の盤・映す表示・端末の保存は `apps/agenda-web` が持つ（[ADR-0027](../adr/0027-agenda-timer.md)）。お題の一覧は画面がステップの下書きへ写す（つながない。写すのはまだ足していない話題だけで、足してあるかはステップの名前で決める。参加した時に同期サーバーがお題を 1 通送る） |
| チェックイン・チェックアウト | **会の始まりと終わりに、全員が絞り込んだ札から 1 枚を伏せて出し、一斉に開くツール**（`packages/checkin-core`・接続の種類 `?tool=checkin`・公開パス `/checkin/`）。**匿名はサーバーが送らないことで守る**: 写し（`toView`）は受け手ごとに作り、開く前は他人の札の中身を、匿名で開いた後は誰がどの山かを載せない。操作は回の番号 `seq` で指し、違う回の操作は何もしない。「全員」はこの道具に在席し見学でない人で、名簿の変化は `hub.broadcastRoster` の口で受けて測り直す。見学者はこの道具が自前で持つ。やり方の札の絵・開く動きは `apps/checkin-web` が持つ（[ADR-0028](../adr/0028-checkin-cards.md)） |
| うちわけ | **ルームの全員で「いまやっていること」を切り替え、作業の内訳（何に何分使ったか）を積み上げるツール**（`packages/track-core`・接続の種類 `?tool=track`・公開パス `/track/`）。**区切り**（`Segment`。種類は作業か休憩）を開始の昇順で重ならない列として持ち、位置は**時刻軸**（状態を最初に置いた時点を 0 とする ms・サーバーの単調時計で測る）で表す。区切りの間の**隙間**は止めていた時間で、どの合計にも入らない。**誰が操作したかは持たない**（状態・写し・書き出し・ログのどれにも載せない）。取り消しは直前の 1 操作の写しで行い、番号 `rev` で指す。「全員の切断」は名簿の全員の不在で数え、猶予の後に最後の切断の時刻で区切りを閉じる。候補・集計・Markdown の組み立ては純粋関数で、画面・キーボード・タブタイトルは `apps/track-web` が持つ（[ADR-0038](../adr/0038-track-uchiwake.md)） |
| ダイス | **ルームの全員が同じ出目を同時に見られるダイスの道具**（`packages/dice-core`・接続の種類 `?tool=dice`・公開パス `/dice/`。玄関の札には載せない）。**出目はサーバーが決め**、サーバーが配るのは振り（誰が・式・各ダイスの出目・合計）と、送る時点で計った経過 `elapsedMs`・振りの長さ `durationMs` だけで、転がりの軌道は配らず端末ごとに計算する。**伏せた振り**は受け手ごとの投影（`toView`）で守り、本人以外へは `value`・`total` のキーを送らない。式は項（個数・面・色）の並び `RollSpec` で、記法の解釈と検証は純粋関数。ログは揮発で、画面が見せる直近 200 件（サーバーは転がっている分の余白を足して 220 件）。画面と 3D の舞台（three.js・cannon-es。`apps/dice-web/src/stage/` だけが読む）は `apps/dice-web` が持つ（[ADR-0039](../adr/0039-dice.md)） |
| 投票 | **その場で問いを立て、ルームの全員が票を入れ、締め切ったら全員に同じ結果を出す道具**（`packages/vote-core`・接続の種類 `?tool=vote`・公開パス `/vote/`。玄関の 8 枚目の札）。型は単一選択・複数選択・持ち票（1 人 1〜10 票を候補へ分ける。候補は 30 個まで・結果は票の多い順）。**締め切るまで、他人の票の中身は受け手ごとの投影（`toView`）で伏せ**、本人以外へは在席の人が入れ終えたかと人数だけを送る。記名か匿名かは始めるときに決め、**匿名の結果には名前のキーを作らない**。締め切った結果は凍結し、次の投票を始めるまで残る。状態は揮発で、端末にも残さない。お題の一覧を候補にした持ち票の投票は、開票した順を一覧へ戻せる（番号で、無ければ題で話題に結び、結べなかった候補は投票の写しで伝える。候補に不透明な鍵を付け、2 つの道具にまたがる書き込みは同期サーバーの `apply-vote-order.ts` の 1 か所。参加した時に同期サーバーがお題を 1 通送る）（[ADR-0041](../adr/0041-vote.md)） |
| あみだくじ | **「人の並び × 行き先の並び」を一度に割り振るあみだくじの道具**（`packages/amida-core`・接続の種類 `?tool=amida`・公開パス `/amida/`。玄関の札の「決める」に並べる）。参加者が縦線を選び、全部の縦線が埋まった時に、**サーバーが並べ替えを一様に引き**、それを実現する横線を組む（選んでいる間は対応がどこにも無い）。**伏せた行き先**は受け手ごとの投影（`toView`）で守り、開く前は `destinations` のキーごと送らない。配るのは横線・並べ替え・担当と、送る時点で計った経過 `elapsedMs`・演出の長さ `durationMs`。手直しは全員へ同期し、くじの結果と違う行に印を残す。状態は揮発で直近の 1 回だけ。画面（SVG の図・持ち出し・端末のテンプレート）は `apps/amida-web` が持つ（[ADR-0042](../adr/0042-amida.md)） |
| メモ | **ルームの全員で同時に取るメモの道具**（`packages/memo-core`・接続の種類 `?tool=memo`・公開パス `/memo/`。玄関の札の「記録する」に並べる）。固定の入力欄からキーワードと内容の 1 件を足すと、サーバーが時刻と書いた人の名前を付け、全員の画面の 1 つの一覧に同じ順で出る。返事は送った接続にだけ `memo.ack {seq, outcome}` で返し、足せた返事（`outcome: "added"`）は足した 1 件の `id` も持つ（自分の分を読み上げない見分けに使う）。1 件は `id` で指して直す・消す・戻す（後から保存した方を採り、消した 1 件は 60 秒まで戻せる）。直している間の印は、受け手ごとに自分の分を除いた `memo.editing` で配る。状態は揮発。画面は `apps/memo-web`（[ADR-0045](../adr/0045-memo.md)） |

### 語と識別子の対応（#597）

**識別子は変えない。** 同じ概念に複数の語が残っている所を、実装を読む人のために対応づけて記録します。
新しい名前を足すときは、まずここの既存の語に寄せられないかを確かめてください。

| 概念 | 識別子（置き場） | 備考 |
|---|---|---|
| 参加者（ルームに居る人） | `Participant`（`packages/room-core`・名簿の正本） | 用語集の「参加者」。DTO・画面・コマンドの語もこれ（`participant.remove` など） |
| 参加者（timer の画面の行） | `Occupant`（`apps/tasuki-sync/src/application/occupants.ts`） | 名簿の `Participant` と timer の状態を合わせた、配信用の 1 行。`occupants()` が作る |
| 参加者（checkin の席） | `seats` / `SeatView`（`packages/checkin-core`） | 札を出す側の見え方。`playersOf` は「在席かつ見学でない人」 |
| 参加者（timer の wire） | `Participant` / `Seat`（`packages/timer-core/src/wire.ts`） | 配信する DTO。`Participant` は名簿の 1 人かローテーション上の代理。`Seat` は交代の輪（`rotation`）の席 1 つで、`rotation` と同じ順・同じ長さ（離席した人の席も残る） |
| 参加者（ルーレットの入る人） | `Member`（`packages/roulette-core`） | 在室者に、足したゲストが加わる。`poolOf` が入る人を決める |
| 玄関（道具を選ぶ入口の画面） | `apps/landing`（`App.tsx`・`tools.ts`・`hub/`） | アプリの置き場は `landing`。選択画面の状態・配信は `hub`（`use-hub-sync`・`HubServerMsg`・`hub-handlers.ts`） |
| 玄関（道具へ入る手続き） | `entry`（`apps/tasuki-sync/src/application/room-entry.ts`・`join-tool-room.ts`） | 合言葉の関門・復帰の組の照合。「入ること」を指し、画面の名前ではない。web 側の `useRoomEntry.ts`・`ui/entry.ts`・`use-timer-entry.ts` は各アプリの入室の画面・接続の処理で、別物 |
| 回（poker の 1 回の投票） | `Round`（`packages/poker-core`） | 用語集の「ラウンド（poker）」 |
| 回（checkin の 1 回の札出し） | `Round` と `seq`（`packages/checkin-core`） | `seq` は新しい回ごとに +1 する番号 |
| 回（進行タイマーの繰り返し） | `round` / `rounds`（`packages/agenda-core`） | シナリオ全体を繰り返す回数と、各ステップが何回目か |
| 回（timer のセッション） | `session`（`SessionState`・`SessionAction`。`packages/timer-core`） | 開始から締めくくりまで。poker の `Round` とは別物 |
| 回（進行タイマーの進行） | `run`（`apps/agenda-web/src/hooks/use-run-signals.ts`） | 「進行」の意味。繰り返しの `round` とは別 |
| 回（ルーレットの順番回し） | `OrderRound`（`packages/roulette-core`） | 順番に回す 1 周 |
| 回（ルーレットの 1 回の抽選） | `Spin`（`packages/roulette-core`） | 1 回ぶんの結果・止め方を持つ。`seq` は回した通し番号 |

「玄関」と「回」は、道具ごとに意味が違うので 1 つの語へ統一しない。参加者の識別子は、
持っている情報の範囲が違う（名簿の 1 行・timer の状態・配信の形・画面の都合）ため別の型のまま保つ。

## 一般的な方法論との対応

この体系は、方法論の名前ではなく**このプロジェクト固有の判断**として原則を立てている
（#68 設計時の決定。SOLID のような一般論を名前ごとに原則化せず、固有の判断に織り込む）。
名前で探す読者のための対応表:

| 方法論 | この体系での置き場 |
|---|---|
| DDD（ドメイン駆動設計） | 憲法 VI（ドメインの純粋性・境界）+ 本ガイドの層対応表とユビキタス言語の用語集 + [`docs/adr/0016`](../adr/0016-core-domain-representation.md)（ドメイン表現の選択制） |
| クリーンアーキテクチャ / ヘキサゴナル | 憲法 VI「依存は内向き」+ [`docs/adr/0004`](../adr/0004-sync-server-ports-and-adapters.md)（同期サーバーのポート/アダプタ標準）+ [`docs/adr/0015`](../adr/0015-web-layer-structure.md)（web 層の責務分離） |
| DbC（契約による設計） | 憲法 IV「事前条件 = 境界検証・不変条件 = 型」+ [`docs/adr/0005`](../adr/0005-result-and-boundary-validation.md) |
| SOLID | 単独の原則としては立てない。S（単一責任）と D（依存性逆転）は憲法 VI に、O・I はポート設計（[`docs/adr/0004`](../adr/0004-sync-server-ports-and-adapters.md)）に織り込み済み |
| TDD / BDD | 憲法 I（テスト駆動開発）+ [`docs/adr/0006`](../adr/0006-test-conventions.md)（Given/When/Then は構造監査 SC032 が機械検査） |
| DRY / YAGNI / デザインパターン抑制 | 憲法 X「抽象は実需で」+ [`docs/adr/0007`](../adr/0007-abstraction-criteria.md)（DRY は知識の重複に限る）+ 本ガイドの「共有と抽象の区別」 |
| SOT（単一の情報源） | 憲法 VIII「記録が正本」（契約の単一情報源宣言を含む） |
| Tidy First（リファクタリング運用） | DoD 項目 6（[`docs/guides/definition-of-done.md`](definition-of-done.md)） |

## 型・境界・部品を書くときの罠

実装で踏んだものを項目だけ残す。決定は憲法 IV・VI・X と ADR にある。

- **同じ型（`string` など）の引数の意味を変えるときは、関数名も変える。** 全呼び出しがコンパイルエラーになるので、見落としが出ない（型が同じだと、意味だけ変わっても通る）
- **ドライバー適格の在席は `isPresentIn(参加者, ツール)`（`packages/room-core/src/room.ts`）で読む。** `presenceOf` は「オンラインか」で、在席ではない
- **境界で項目を除くコードは、スキーマから項目を落とせば要らない。** valibot の `v.object` は未知のキーを出力に残さない
- **valibot の検証の経路（path）は、人が読む診断にだけ使い、分類には使わない。** `strictObject` は未知のキーを最初の 1 つしか報告しないので、同じ壊れ方でも送り手のキーの順で経路が変わる。経路には送り手が選んだキー名が載るので、ログや画面へそのまま流さない（`docs/adr/0012`）
- **wire（クライアントとサーバーの間のメッセージ）に足す項目は、任意にする。** 配布の間は新旧の画面と同期サーバーが混ざる（順は同期サーバーが先・画面が後。`docs/adr/0026`。`deploy.sh timer` だけは内部で画面を先に配る。`deploy/topic/NOTES.md`）。必須にすると、混ざる窓の間に snapshot 全体が落ちる
- **同期の返事を、届いた中身が送ったものと一致するかで推論して当てない。** 穴が尽きない（#784 では 6 回続けて穴が出て、最後に作り替えた）。
  返事を待つ操作は、最初から通し番号などの相関 ID を wire に入れる（`amida.ack {seq, outcome}`）
- **サーバーの単調時計（`performance.now()`）は小数の ms を返す。** 整数の位置を wire で受ける道具は、組み立てで切り捨てる（単体の試験は整数しか使わないので見逃す。#683）。
  wire が時刻を持たない道具で日時を載せるときは、どの瞬間に時計を読むか（最初に出した時刻か、受け取った時刻か）を先に決め、文言をそれに合わせる
- **画面の一部を出し入れすると部品が作り直され、取った時刻や失敗の欄が捨てられる。** 兄弟の道具の 1 つで見つかったら、ほかの道具も同じ型を探す（#676 の agenda・checkin の 2 道具で出た）
- **端末に保存する形を、後方互換のまま広げるときは、保存の版を上げない。** 版を上げる必要があるのは、読み方が変わるときだけにする
- **共有パッケージへ寄せると、既定値が利用者の体感を書き換えることがある。** 実装の共有と、値の変更は別の判断にする
- **React の state を、接続の `useEffect` の依存に入れない。** URL 由来の不変な値に絞り、現在の値は ref で読む。`setTimeout` を持ち手へ上書きする前に、既存を取り消す。クロージャは送る時点の状態を掴む
- **`void` を返す関数の `switch` は、`default` が無くても型検査を通る**（網羅の検査にならない）
- **道具のメッセージ層の入口の流れは、1 つの骨組みを呼ぶ。** 生テキストを受ける道具（お題・ルーレット・進行タイマー・チェックイン・うちわけ）の `handleMessage` は、`apps/tasuki-sync/src/application/tool-message-handler.ts` の `makeToolMessageHandler` で作る。境界で検める・`room.join` を `join-tool-room.ts` へ渡す・ほかのハブの言葉を `INVALID_COMMAND` で拒む、の 3 つはそこにあり、道具のハンドラへ写さない（#723。写していた頃は、同じ拒否が 5 か所にあった）。道具が書くのは、コマンドのスキーマ・`fail`（文言は core の文言表）・コマンドの処理・参加の後の 1 通。ハブ・timer・poker は入口の流れが違うので通らない
- **道具の状態の配信も、共有の骨組みを呼ぶ。** `apps/tasuki-sync/src/application/tool-broadcast.ts` に 2 つある。受け手ごとに中身が違う・違いうるなら `makeViewerBroadcaster`、全員に同じものなら `makeSharedBroadcaster`。宛先の絞り込み・消えたルームに状態を置かない、などの決まりはそこにあり、道具の配信へ写さない（#856）。お題は宛先がルームの全接続なので通らない
- **新しい道具を足すときは、監査の手で書く表も確かめる。** 道具のパッケージ名は `tool-id.ts` の一覧から導くが（#856）、依存の許可・ドメインエラー型・ファイル単位の宣言は人が決めて書く。足す場所の表は [`checks.md`](./checks.md#新しい道具を足すとき)。確かめる先は、既存の道具の名前で引いて出す: `git grep -lw checkin -- scripts ':!scripts/mutations' ':!scripts/lib/mutation-declarations.mjs' ':!scripts/lib/mutation-declarations' ':!*.test.mjs'`。道具を足す手順の入口は `apps/tasuki-sync/src/application/tool-id.ts` の docstring（アプリの外の一覧を含む。生テキストを受ける道具の 7 手順は `adapters/ws/raw-tools.ts`）

## 関連

- 決定の根拠: [`docs/adr/0004`](../adr/0004-sync-server-ports-and-adapters.md)（同期サーバーはポート/アダプタ構成を標準とする）
- web 層の責務分離: [`docs/adr/0015`](../adr/0015-web-layer-structure.md)
- ドメイン表現の選択制: [`docs/adr/0016`](../adr/0016-core-domain-representation.md)
- 抽象化の基準: [`docs/adr/0007`](../adr/0007-abstraction-criteria.md)
- 書き分けの規則: [`docs/adr/0002`](../adr/0002-document-system-three-layers.md)（文書体系の三層構造）
- 憲法: `docs/constitution.md` 原則 VI「依存は内向き」・原則 VIII「記録が正本」・原則 X「抽象は実需で」
