# @tasuki/web-kit

web アプリが共有する React の部品（#360 の波 2・設計正本 §5.8）と、React を読まない共有の関数（`./pure`・`./device`。#723）。

「したいこと」から部品を引くときは、[`docs/guides/architecture.md`](../../docs/guides/architecture.md) の「画面側の共有の部品の早見」を先に見る。

| 入口 | 中身 | 読んでよい層 |
|---|---|---|
| `./sync` | 同期フックの部品（React） | 同期フック |
| `./reader` | 読む面の部品（React） | 同期フック・画面 |
| `./room` | ルーム画面の部品（React） | 同期フック・画面 |
| `./pure` | 純粋な関数（React・DOM・時計を読まない） | 純粋判断・端末 I/O・同期フック・画面 |
| `./device` | 端末 I/O（React を読まない） | 端末 I/O・同期フック・画面（純粋判断は読まない） |

向きは `scripts/lib/layer-direction.mjs` の許可表が見る（`docs/adr/0015` の追記（2026-11-14・#598）と（2026-11-30・#723））。
許可表が見るのは import の辺で、本文は見ない（`./pure`・`./device` で検査が見るもの・見ていないものは、下のそれぞれの節）。

## `@tasuki/web-kit/sync`（同期フックの部品）

各アプリの同期フックが共有する部品。**画面はここを直接読まない**（同期フックだけが読む。
各アプリの `screens-do-not-import-sync-client` のテストが固定する。`docs/adr/0015`）。

- `useJoinRetry(texts | null)` — 混雑で参加を拒まれたときの、待ってからの送り直し。待つ時間と回数の上限は
  `@tasuki/sync-client` の `joinRetryDelayMs` が決め、このフックは回数・タイマー・知らせの文言を持つ
- `useToolRoomSync(options)` — 1 つのルームへ入るツールの画面（timer・poker 以外の 8 道具）の同期の共通部分。
  接続と接続の状態・保存した組での参加と入り直し・参加の失敗の扱い（`planForJoinError`）・混雑のやり直しを持つ。
  ツール固有のフレームとコマンドは持たず、受けたフレームは `onFrame` でツールのフックへ渡す。
  呼びかけの知らせ（`room.call`・#677）は、ツールが渡す**必須の** `parseCall` で `parse` より先に見分け、最新の 1 つを `call`・`dismissCall()` に持つ
  （見分けは各アプリの純粋な層が `RoomCallFrameSchema` で行う。web-kit は room-core・protocol を読まない）
- `ToolRoomView` — `useToolRoomSync` の戻りのうち、道具の同期フックが画面へそのまま渡す項目の型（`send` を除く）。道具の側は
  `interface XxxSync extends ToolRoomView<RoomCall>` とし、`{ ...room, 道具の項目 }` を返す。共通の項目を足すのはここ 1 か所
- `TOOL_ROOM_SYNC_TEXT` — `useToolRoomSync` が出す文 3 つ（既定のエラー・混雑の待ち・使い切り）の正本。使う道具は同じ文を出すので、
  引数では受け取らない。書体の base 層に収まるかは `tests/tool-room-sync-copy.test.ts` が測る

使っているのは各アプリの同期フック。

- `useToolRoomSync`: agenda・amida・checkin・dice・roulette・topic・track・vote・memo の 9 道具
- `useJoinRetry`（上に加えて）: 玄関（`apps/landing`）・タイマー（`apps/timer-web`）。どちらも知らせの文言は渡さない
  （`null`）。玄関はサーバーの文を見せ、タイマーは `rateLimited` が返す「予約したか」でバナーを出し分ける
- ポーカー（`apps/poker-web`）は使っていない。入り直しの待ちがエラーの変化で畳まれる形で、寄せると振る舞いが変わるため
  （`apps/poker-web/src/hooks/useRoomEntry.ts` の注記）

## `@tasuki/web-kit/reader`（読む面の部品・#371）

画面から読んでよい（同期の入口 `./sync` とは別）。

- `Markdown` — お題の説明・共有メモの描画。解析は `@tasuki/markdown`。見出しの段（`headingBase`）は置く場所に合わせて渡す
  （お題の札はタイトルが h3 なので 4、timer の共有メモは 3）。見た目は部品層の `.ui-md-*`
- `useReaderDrawer` — 「続きを読む」の引き出し（`<dialog class="ui-drawer">`）の開閉と、閉じたときに開いたボタンへ
  フォーカスを戻す処理。マークアップは各画面が持つ


## `@tasuki/web-kit/room`（ルーム画面の部品・#471・#472）

画面から読んでよい。`@tasuki/sync-client` は型（`import type`）だけを読む。

- `connectionNotice(kind)` — 接続の告知の種類（`ConnectionNoticeKind`）を文にする。**文 3 つ（再接続中・最新でない・届かない）の正本はここ 1 か所**
- `ConnectionBanner` — 告知の帯（`ui-banner`）。届かないは `role="alert"`、それ以外は `role="status"`、無いときは描かない。
  checkin・roulette・topic・agenda・poker が同じ文・役割で出す。位置は、checkin の本画面は `<main>` の中・見出しの後、roulette・topic・poker・agenda の本画面は `<main>` の直前、agenda の映す表示の間は映す表示（`.projection`）の中の上端（全面を覆うので外では見えない）、参加前の画面（checkin・agenda）は `<main>` の中・見出しの後。アプリごとに違い、揃えてはいない。
  agenda は映す表示に出入りするたびに帯の親が変わる（main の直前 ↔ 映す表示の中）ので、帯は mount し直され、`role` の読み上げもやり直される。映す表示は fixed で全面を覆うため、同じ要素を保つ手段が無い（外に残すと覆われ、z-index を上げると隅の操作を覆う）。
- `RoomCallNotice`（#677）— 呼びかけの知らせ（`ui-call`）。「○○さんが ○○ に呼んでいます」「閉じる」「移る」（同じルームの道具のページへのリンク）。自動では移さない。知らない道具は描かない。
- `TakeawayPutButton`（#741）— 「持ち帰りに入れる」ボタン。結果は**ボタンの字そのもの**で見せ（全部の字を同じ grid のセルに重ねるので幅も高さも変わらず、周りが動かない。成功は数秒後に元へ戻り、失敗は次に押すか中身が変わるまで残る。送っている間は `aria-disabled`）、詳しい文は常に目に見えない `aria-live="polite"` の領域へ流す（役割 `status`・`alert` は名乗らない）。コピーのボタンの隣に置き、`slot` と、コピーへ渡している Markdown をそのまま渡す。口は `useToolRoomSync` の `takeaway`（option の `takeaway` に `encode`＝room-core の `takeawayPutCommand`・`parseReceipt` を渡す）。timer・poker は自前のフックで `useTakeawayPut` を直接使う。溜めずに送り（`sendIfOpen`）、返事が無いまま接続が閉じたら失敗にする。文言は常用の層に収める（「節」「各」は層に無い。「玄関」の字はいまは層にある。2026-12-08 に足した）。
  受け取る型は web-kit の `RoomCallView`（道具と名前だけ。room-core の `RoomCall` は構造で渡せる）。置き場所は各画面の接続の告知の帯の近く（timer は上端の帯の中なので、スクロールすると一緒に流れる）
- `TOOL_DESTINATIONS` / `toolDestination(id)`（#677）— 呼びかけの「移る」が引く、道具の名前と公開パスの表。知らない ID は `undefined`。
  **玄関の札（`apps/landing/src/tools.ts`）は純粋な層なので web-kit を読めず、同じ値を自分でも持つ**（正本は 2 か所）。ずれは玄関の `tests/tools.test.ts` の一致の検査が止める

- `InlineConfirm` / `useInlineConfirm`（#856）— 画面の中でその場で確かめる部品（元のボタン → 文・やめる・はい）。開いたら「やめる」へフォーカスし、やめたら元のボタンへ戻す（元のボタンが押せないときは戻すのをやめて待ち続けない）。文言・クラス・`disabled` は呼ぶ側が渡し、「はい」の後は `afterYes`（`keep`＝開いたまま・`close`＝閉じる・`return`＝閉じて戻す）で選ぶ。戻し方を自分で決める所（うちわけの「記録を消す」）はフックだけを使う。使わない所: 複数の確かめを互いに排他にする agenda の一覧、尋ねる行を呼ぶ側が持つ agenda の `BackConfirm`、「はい」の後に見出しへ移す roulette の `RecentSection`、timer の `ConfirmDialog`
- `LoadingView` — 読み込み中・送り返している間の画面（`main` の中の `role="status"` の一言。見た目の `.loading-note` は `packages/ui` が持つ）
- `RoomGoneView` — ルームが無いときの画面（h1・説明・トップ（`/`）へのリンク。消えたルームの選択画面へは送らない）
- `RoomJoiningView` — 最初の入室が成立するまでの画面（h1・戻るリンク・混雑の知らせ・失敗の一言）。戻るリンクの文（`backLabel`）は web-kit が invite-ui に依存しないので呼ぶ側が渡す。帯は `notice`（接続の告知の種類）を受け取って中で描き、位置は `bannerPlacement`（`before-main`: roulette・topic、`after-header`: ほかの道具。揃えてはいない）
- `useRoomGate(options)`（#856）— 入室の門。本体へ進めない間に出す画面を返し、進めるなら null を返す（画面は `if (gate !== null) return gate;` と書く）。
  順は「消えた → 玄関へ送る → 参加中 → 本体」。玄関への送り返し（`useHubRedirect`。理由つきの `departed` を先に、次に `needsHub`）もここが行う。
  `hubPathFor`・`redirectTo` は各アプリの `router.ts` のものを渡す。使うのは timer・poker 以外の 8 道具。
  track の映す画面（`TrackDisplay`）は、玄関へ自動で送らず案内を出すので使わない
- `useMediaQuery(query)`（#856）— 媒体の問い合わせに当てはまるか（変化を購読し、購読の直後に読み直す。`matchMedia` が無ければ false）。使う側は、問い合わせの字を持つ名前つきのフック（dice の `useWideRail`・`useNarrowStage`、下の `usePrefersReducedMotion`）で包む。寄せていない所: timer の `useIsWide`（`matchMedia` が無いとき `innerWidth` で答える）、vote の `OpenForm`（値でなく、幅の段をまたいだ時に開閉を既定へ戻す）
- `usePrefersReducedMotion` — 動きを減らす設定か（変化を購読）。timer-web の `use-reduced-motion` は書き方が違うので寄せていない
- `useMiniWindow({ rootClassName })`（#736）— ミニ表示の窓（`./device` の `mini-window.ts`）の寿命を持つフック。返すのは `{ supported, container, open, close }`。
  開くと元のページの見た目を窓へ写し、窓の `<body>` に描画先の `div`（クラス名は `rootClassName`。窓の中の見た目は道具の CSS がこれで決める）を置き、`container` で返す（画面は `createPortal` で描く）。
  利用者が窓を閉じたら（`pagehide`）描画先を手放し、画面を外したら窓も閉じる。開いていれば開き直さず前に出し、開く要求の最中は重ねて頼まない。
  うちわけ（track）と timer が使う。web-kit の中で `./device` を読むのはこのフックだけ（相対 import `../device/mini-window.js`）
- `CutIn` — 画面の全体に重なるカットイン（#670。`{ cue }` を渡す。`CutInCue` は `id`・`title`（9 字以下）・`kicker`・`sub`・`tone`（`gold`・`rose`・`jade`・`ivory`）・`delayMs`）。
  `id` が新しくなるたびに、`delayMs` 後に出し、`CUTIN_DURATION_MS`（1800ms）後に DOM から外す（同じ `id` の間は出し直さない。`cue` が null になる・`id` が替わると前の分はすぐ外し、新しい `id` は待ちからやり直す）。
  **操作を奪わない**: `document.body` への portal・`pointer-events: none`・`aria-hidden`・中にフォーカスできる物なし。**動きを減らす設定では何も描かない**ので、読み上げ（`role="status"` など）と静かな 1 行は使う側が持つ。見た目は `packages/ui` の `.ui-cutin`
- `ROOM_GATE_TEXT` — 入室の門の文 5 つの正本。書体の base 層に収まるかは `tests/room-gate-copy-fits-font-base.test.ts` が測る
- `SiteFooter`・`SITE_PAGES`・`sitePageOf` — 玄関と全道具の画面の下端に置く、説明のページ（`/about/`・`/guide/`・`/privacy/`・`/contact/`）へのリンク（#738）。`SITE_PAGES`（ID・題・経路）が正本で、玄関の `Root` もフッターもここから引く。道具の画面は `<SiteFooter newTab />`（新しいタブで開き、道具の接続を保つ）、玄関と説明のページは同じタブ。字は書体の base 層に収める（`tests/site-footer-copy-fits-font-base.test.ts`）

種類を決める規則（諦めるまでの回数を含む）は `@tasuki/sync-client` の `connectionNoticeKind` で、同期フックが引いて `notice` として返す。

## `@tasuki/web-kit/pure`（アプリをまたぐ純粋な関数・#723）

web アプリの純粋判断からも読める。**ここに置くものは何も読まない**（React・DOM・時計・乱数・`@tasuki/*`・web-kit のほかの入口）。

このうち検査が見るのは、import の辺（`@tasuki/*`・web-kit のほかの入口・`react`・`react-dom`・`partysocket`。`scripts/lib/layer-direction.mjs`）と、
時計・乱数・環境の値の語（`Date.now(`・`Math.random(`・`new Date(`・`performance.now(`・`crypto.`・`process.env`。
`scripts/audit-domain-side-effects.mjs` の `SHARED_PURE_DIRS`。コメントの中の語も拾う）。
**DOM に触らないこと（`window`・`document`・`localStorage` など）と、ほかの外部パッケージを読まないことは、検査が見ていない。** 書いても赤にならないので、レビューで守る。

- `markdownText(text)` — 利用者の字を、読める形のまま Markdown の行の中に置く。改行は空白に畳み、URL は `<…>` で囲んで中を変えず、記法になる字だけを逃がす（自動でリンクになる「www.」と、囲まずに残った「://」も逃がす）。
  行の先頭で記法になる字（見出し・箇条書き・番号）は呼ぶ側が扱う。timer のまとめ（#408）とメモの持ち出し（#956）が使う。
- `formatDateTime(wallMs, tzOffsetMin)` — 壁時計の ms と UTC からの進み（分）を「YYYY-MM-DD HH:MM」にする（分未満は切り捨て。`Date` を使わない）。
  agenda・checkin・roulette の「Markdown でコピー」の見出しと、記録の一覧の日時が使う。
  `packages/track-core/src/markdown.ts` にも同じ日付の計算があるが、core は `@tasuki/*` に依存しないので写しのまま残る（`docs/adr/0017`）

## `@tasuki/web-kit/device`（アプリをまたぐ端末 I/O・#723）

web アプリの端末 I/O・同期フック・画面から読める。**純粋判断からは読まない。** React を読まず、web-kit の中では `./pure` だけを読める。
これを読むアプリのファイルは、端末 I/O の名指しの宣言（`scripts/lib/layer-direction.mjs` の `WEB_IO_FILES`）に載せる。
検査が見るのは import の辺だけで（`./pure` 以外の `@tasuki/*`・web-kit のほかの入口・`react`・`react-dom`・`partysocket`）、
本文（時計・乱数・DOM の使い方）とほかの外部パッケージは見ていない。

- `safeLocalStorage()` — `window.localStorage`。取得そのものが投げる環境（保存禁止・プライベートモード）では `null`
- `readVersionedList(storage, key, version, migrations)` — `{ version, items: [...] }` の形の保存を、版 `version` の形で読む。
  古い版は `migrations`（移す元の版 → 次の版への関数）を順に当てる。**投げない。** 読めない保存（壊れた JSON・移せない版・`items` が配列でない・
  移行や `getItem` が投げた）は `{ kind: 'unreadable' }` で、呼ぶ側は上書きしない。項目は検証せず生のまま返す
- `writeVersionedList(storage, key, version, items)` — 版つきで書く。書けなければ（容量超過・保存禁止）`false`。投げない

鍵・版・移行・項目の検証は使う側が持つ。**並び・上限・ID の作り方は道具ごとに違うので、ここには寄せていない**
（roulette のいつものメンツと checkin の記録は元の位置に書き戻し、roulette の `list-store.ts` は合う項目を前・合わない項目を後ろに書く。
揃えると、端末に保存済みのデータの読み書きの結果が変わる）。

音の土台（`audio-context.ts`。timer の交代のチャイムと agenda の時間切れの音が使う）:

- `audioContextCtor()` — その環境の AudioContext のコンストラクタ（古い Safari は `webkitAudioContext`）。無ければ `undefined`
- `createSharedAudioContext(onCreate?)` — AudioContext を 1 つだけ作って使い回す入れ物。`get()` は無ければ作り（作れなければ `null`。失敗は覚えない）、
  `peek()` は作らずに見る。**モジュールの状態は持たない**ので、使う側のモジュールが 1 つ作って持つ
- `createFirstGestureHook(onGesture)` — 最初の操作（pointerdown・keydown・touchstart）を聞き始める関数を作る（冪等）。
  `onGesture` が `true` を返した操作で聞くのをやめ、`false` なら聞き続ける
- `scheduleTones(ctx, freqs, volume, opts?)` — 音列を予約する。`suspended` なら resume を待つ。投げない。`opts.track` に作ったオシレーターを足す

鳴らす音・音量・解錠で何をするか・解錠の状態の知らせ方・ファイルの音の鳴らし方（timer は `new Audio().play()`、agenda は AudioContext でデコード）は
道具ごとに違うので、各アプリの `platform/sound.ts` が持つ。

IndexedDB の土台（`indexed-db.ts`。timer の完成記録と track の端末の保存が使う）:

- `openDatabase(name, version, upgrade)` — DB を開く。版が上がるとき（最初に開いたときを含む）は `upgrade(db)` を呼ぶ。開けなければ拒否する（投げない）
- `requestInStore(db, storeName, mode, ask, onSuccess)` — 取引を 1 つ開き、`ask(store)` が出した要求の**成功で**解決する（値は `onSuccess(request)`）。
  要求の失敗で拒否し、取引の確定で DB を閉じる。取引の失敗・中断は聞かない

**取引の確定を待って解決する書き込みは置いていない**（timer の全削除・track の書き込み）。失敗の伝え方が道具ごとに違い、揃えると拒否の値が変わる。
timer の保存は要求の成功で、track の保存は取引の確定で解決する違いも、各アプリに残してある。

ミニ表示の窓の土台（`mini-window.ts`。Document Picture-in-Picture。うちわけの #476 で作り、#736 で移した。うちわけ（track）と timer が使う）:

- `isMiniWindowSupported()` — ミニ表示の窓を出せるブラウザか（`window.documentPictureInPicture.requestWindow` があるか）。
  **偽なら画面は「ミニ表示で出す」を出さない。非対応のブラウザへ代わりの道（`window.open` ほか）は作らない**（`docs/adr/0038` 追記の決定 3）
- `requestMiniWindow()` — `MINI_WINDOW_SIZE`（320×200）で窓を開く。非対応・利用者が許さなかった・開けなかったときは `null`（投げない・ログも書かない）
- `copyStylesInto(source, target)` — 元のページの見た目を窓の文書へ写す（`<html>` の属性・開いたページを指す `<base>`・場所を持つシートは絶対 URL の `<link>`・場所を持たない `<style>` は規則を書き換えずに写す）。
  本番では CSP の `base-uri 'none'` で `<base>` は効かず、`<link>` で引き直すだけで足りる（詳しくは本文のコメント）
- `copyRootAttributes(source, target)`・`watchRootAttributes(source, target)` — 元の `<html>` の属性（`lang`・`data-theme` ほか）を窓へ写す・変わったら写し直す（返す関数で見張りを止める）

窓の寿命と React の描画先は `./room` の `useMiniWindow`。窓の中に何を出すか・押せる操作は道具ごとに決める。

`./pure`・`./device` に入れてよいのは、2 つ以上のアプリが使う 20 行以上の同じ知識で、ドメインの語彙を持たないものだけ
（`docs/adr/0015` の追記（2026-11-30・#723）の決定 3）。

依存してよいのは `react`（peer）・`@tasuki/sync-client`・`@tasuki/markdown` だけ（`scripts/audit-dependency-direction.mjs`）。
ドメインの core には依存しない。`@tasuki/invite-ui` は同期に依存しないと決めてある（`docs/adr/0020`）ので、
同期の部品はこちらに置く。
