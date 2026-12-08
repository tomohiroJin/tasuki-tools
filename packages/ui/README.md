# @tasuki/ui

Tasuki の共通ビジュアル「**夜のカードテーブル**」。深緑のフェルト、象牙のカード、真鍮のアクセント。

**すべての web アプリ（`apps/timer-web` / `apps/poker-web` / `apps/landing` / `apps/topic-web` / `apps/roulette-web` / `apps/agenda-web` / `apps/checkin-web` / `apps/track-web` / `apps/dice-web` / `apps/vote-web` / `apps/amida-web`）が使う。**
ただし読む層が違う（下記）。判断の経緯は [ADR-0001](../../docs/adr/0001-design-system-scope.md)。

> かつては「`apps/timer-web` は使わない（Tailwind ベースの別系統のため）」としていた。
> #19 で 3 アプリが 1 つの玄関 LP の下に並び、timer だけ別世界に見えることが
> 問題になったため、#78 でこの判断を見直した。

## 3 層構造

```
src/
  tokens/     変数と @font-face だけ。**素の要素セレクタを置かない**
  elements/   html / body / h1〜h3 / label / .card を直接飾る（button は初期化だけで、見た目は部品の .ui-button）。
              部品の有無を条件に、ページ全体の振る舞いを変えてよい（例: 帯のある画面の Tab の余白 `html:has(.ui-actions--dock)`・`.ui-reader :focus-visible`）。部品の見た目は持たない
  components/ `.ui-` で始まるクラスだけを定義する部品（下記「部品層」）
  fonts/      自己ホストの woff2 と OFL
```

| 利用側 | 読むもの | 理由 |
|---|---|---|
| `apps/poker-web` / `apps/landing` / `apps/topic-web` / `apps/roulette-web` / `apps/agenda-web` / `apps/checkin-web` / `apps/track-web` / `apps/dice-web` / `apps/vote-web` / `apps/amida-web` | `@import '@tasuki/ui';`（3 層とも） | 素の CSS で組んでいるので要素層がそのまま効く |
| `apps/timer-web` | `src/index.css` から `@import '@tasuki/ui/tokens.css';` の次に `@import '@tasuki/ui/components.css';`（トークン層と部品層。要素層は読まない） | 要素層の見出し（h1〜h3）・リンク・ラベル・フォーカスの輪は timer の計器の意匠と別物で、読ませると一つひとつに打ち消す規則が要る（ADR 0023 決定 4）。#316 でも読ませないと決めた（ADR 0025 決定 6）。ボタンの見た目は部品層から来る。部品層はクラスを当てたときだけ効くので衝突しない |

**この境界は stylelint が機械的に守る。** `src/tokens/` では `selector-max-type` /
`-class` / `-id` を 0 にしてあるので、うっかり `h2 {}` を足すと lint が落ちる。

**試験の共有支援（CSS を字で読む解析器 `@tasuki/test-css`・書体の base 層の判定 `@tasuki/test-css/font-base`・台本つきの偽の WebSocket `@tasuki/test-css/scripted-web-socket`・画面の CSS の契約の補助 `@tasuki/test-css/css-rules`）は、私的なパッケージ `@tasuki/test-css`（`packages/test-css`）に置きます。** 部品の試験（`tests/`）と、アプリの試験（`apps/*/tests/`・`apps/*/test/`）が devDependency として読みます（`dependencies`・`peerDependencies`・`optionalDependencies` に書くと検査が赤くなります）。製品コードは読みません。置き場の決定は `docs/adr/0017` の追記（2026-11-14・#599）です。`scripts/audit-dependency-direction.mjs` が、パッケージの中の `tests/`・`test/` と e2e 以外のファイル（設定ファイルを含む）に取り込みが無いことを、許可の表と同じ仕組みで見ます。

### 部品層（`components/`・ADR 0022）

`.ui-` で始まるクラスだけを定義する層です。**クラスを当てたときだけ効く**ので、timer-web を含む全アプリが読めます。

| 部品 | 当てる要素 | つまみ |
|---|---|---|
| `.ui-input` | `<input>`・`<textarea>`（1 行・複数行の欄） | `--ui-field-bg` |
| `.ui-select` | `<select>`（一覧は `base-select` でページの中に描く） | `--ui-field-bg`・`--ui-field-hover` |
| `.ui-banner` | 接続の告知の帯の `<p>`。繋がらないときは `.ui-banner--unreachable` を重ねる | なし |
| `.ui-call` | 呼びかけの知らせ（#677）の容器。一文の `<p class="ui-call-text">`（名前に `.ui-call-name`）と `.ui-actions`（「閉じる」「移る」）を入れる。置かれた親の上端に貼りつく（`.ui-banner` の 1 つ下。timer は上端の帯の中なのでスクロールで流れる）。部品は `@tasuki/web-kit/room` の `RoomCallNotice` | なし |
| `.ui-note` | 待ち・知らせ・エラーの一言の `<p>`。エラーは `.ui-note--error` を重ねる | なし |
| `.ui-panel` | 見出しを持つまとまりの面（`<section>`・`<form>`）。地・枠・角丸・内側の余白を持つ | なし |
| `.ui-page-header` | 画面の見出し（h1）と戻る導線を 1 行の両端に組む容器。戻る導線の `<a>` に `.ui-page-header-back` を当てる | なし |
| `.ui-invite` | 参加用 URL とコピーのボタンを 1 行に組む容器。URL の `<span>` に `.ui-invite-url` を当てる | なし |
| `.ui-room-header` | ルーム画面の見出し・戻るリンク・ルームコード・参加用 URL を、見出しの行・「仲間を招く」のボタン（40rem 未満だけ）・招待の欄の順に組む容器（`RoomHeader`・`@tasuki/invite-ui`）。招待の欄は、ルームコードと URL・QR・コピーを並べる招待の行（`.ui-room-header-invite`。固定の境目を置かず、中身の幅で折り返す: 全部が 1 行に収まれば 1 行、収まらなければ後ろの項目から次の行へ落ち、URL が自分の行にも収まらないときだけ URL の中で折り返す。30rem 未満はコードと URL を行いっぱい、QR とコピーを同じ幅の 2 列）と QR の欄（閉じている間は隠れる）を包む。見出しの行に `.ui-page-header`、招待の行の中の URL・QR・コピーに `.ui-invite` を使う。道具に固有のボタンは見出しの隣に置く。40rem 未満では招待の行を「仲間を招く」のボタンでたたむ（40rem 以上ではボタンを出さない）。詰めた見た目（`compact`）は広い幅でもボタンを出して全幅で招待の行をたたみ、40rem 未満では道具名を目に出さず読み上げに残す | なし |
| `.ui-button` | ボタンの形をする `<button>`・`<a>`。既定が主（金の地）。`--secondary`（金の枠）・`--quiet`（下線の字）で役割を、`--sm`・`--lg` で大きさを変える。選び方は下の「画面を組む」 | なし |
| `.ui-actions` | 操作の並び。40rem 以上は右寄せの横並び、未満は縦に積む。左へ離すものは `.ui-actions-start` に入れる。`--dock` は 40rem 未満で下端に留まる帯。縦積みでなく 2 列の格子に置く形は [ADR-0036](../../docs/adr/0036-dock-grid-layout.md) の形（主は奇数の最後で全幅。「帯の約束」を参照） | なし |
| `.ui-md` | Markdown の根。各要素に `.ui-md-h`・`.ui-md-p`・`.ui-md-ul`・`.ui-md-ol`・`.ui-md-quote`・`.ui-md-code`・`.ui-md-pre`・`.ui-md-link` を当てる。タスクリストの項目は `.ui-md-task`・`.ui-md-task-label`・`.ui-md-check`・`.ui-md-task-text`（#315）。暗い面ではつまみ `--ui-md-edge`（コード・引用の枠）・`--ui-md-link`（リンクの字）・`--ui-md-check`（チェックボックスの色）を面が宣言する | `--ui-md-edge`・`--ui-md-link`・`--ui-md-check` |
| `.ui-stack` | 縦に積む並び（`<section>`・`<div>`・`<ul>`・`<li>` など、子を縦に並べる要素）。直下の子の間を `--space-3` の `gap` で持ち、子の縦の外側の余白を 0 にする（余白の持ち主の約束・ADR 0035）。`--tight` で間を `--space-2`（ブロックの中の要素どうし）にする | なし |
| `.ui-section-head` | 区画の見出しと操作を 1 行に並べる行。flex・折り返し可・縦は中央・両端寄せ。横の間 `--space-3`・折り返した行の間 `--space-2`。折り返した操作は見出しの下に左端を揃えて置く。`--beside` で操作を行の反対の端へ離さず見出しの隣へ寄せる。直下の子の縦の余白は 0。狭い幅で操作が下の行へ落ちても見出しと左端が揃う。見出し自身の字の大きさ・色は画面が持つ | なし |
| `.ui-page` | 画面の器（`<main>`）。最大幅・中央寄せ・外の余白を持つ。`--prose`（`40rem`）・既定（`72rem`）・`--wide`（`96rem`）の 3 段 | なし |
| `.ui-workspace` | 操作の面と脇を並べる段組みの根。`.ui-workspace-main`（操作の面）・`.ui-workspace-side`（脇）を子に置く。`--side-end`・`--reader` で脇の側と幅を変える。使い方は下の「画面を組む」 | なし |
| `.ui-reader` | 読む面。象牙の札に見出し（固定）と本文 `.ui-reader-body`（64rem 以上だけ・札の中でスクロール）を載せる。64rem 未満は本文の代わりに 3 行の写し `.ui-reader-preview`（`inert`）を見せ、`.ui-reader-more`（続きを読む）で `.ui-drawer` を開く | なし |
| `.ui-drawer` | 下からせり上がるシート（`<dialog>`）。`.ui-drawer-head`（見出しと閉じる）・`.ui-drawer-body`（スクロールする本文）を持つ。地と字は `.ui-reader` と同じ | なし |
| `.ui-cutin` | 画面の全体に重なるカットインの層（格闘ゲームの必殺技の見せ方。斜めの帯・集中線・大きな字・火花）。描くのは `CutIn`（`@tasuki/web-kit/room`）。色は `data-tone`（`gold`・`rose`・`jade`・`ivory`）が `color` だけを決める。中の `.ui-cutin-*` は `CutIn` が組む | なし |
| `.ui-site-footer` | 玄関と全道具の画面の下端の、説明のページ 4 つへのリンク（1 行・小さな字・リンクの当たりは縦横とも 44px。`ul` に入れず素の `a` を並べる）。上の余白は `auto`（根の直下の最後なら、余りを取って画面の下端へ下がる。根を縦の列・高さ 100dvh 以上にする規則は要素層 `reset.css` の `#root:has(> .ui-site-footer)`。中身は伸ばさない）。高さは `--site-footer-block-size`（3.75rem）で、64rem 以上の `.ui-page` が下の余白（4rem）からこの高さを引く（画面の高さに収める約束のある画面〔poker・お題ツール〕でページが伸びない。timer は自前の縦の余白で引き算が効かず、64rem 以上の長いページはフッターの高さぶん伸びる）。描くのは `SiteFooter`（`@tasuki/web-kit/room`）。**フッターを出さない画面**: 全面を覆う画面（agenda の映す表示・timer の休憩・うちわけの映す画面）は根の要素に `data-hides-site-footer` を付け、フッターを隠す規則はその 3 アプリの CSS が持つ（`:root:has(...)` は部品層に書けない）。agenda の進行中は、64rem 未満で下端に固定の帯とリンクの当たりが重なるので `display: none`（64rem 以上は出す）。うちわけの映す画面は「押せる部品を置かない」ので、隠すだけでなく `main.tsx` が DOM にも置かない | なし |
| `.ui-visually-hidden` | 目に出さず、支援技術には残す文字（読み上げだけに渡す見出し・状態の言葉・ライブリージョン）。#371 で 3 つのアプリの写しを 1 つにした | なし |

**使い方**

- 読み込み: poker-web / landing / topic-web / roulette-web / agenda-web / checkin-web / track-web / dice-web / vote-web / amida-web は `@import '@tasuki/ui';` に含まれます。timer-web は `src/index.css` で
  `@tasuki/ui/tokens.css` の次・画面の CSS の前に `@import '@tasuki/ui/components.css';` を置きます
- 画面が持つのは配置（幅の割り付け・並び・外側の余白）と画面固有の上書きです。**縦に並ぶブロックの間と、見出しと操作の行の並びは部品（`.ui-stack`・`.ui-section-head`）が持ちます**（ADR-0035。下の「余白の持ち主」）。**配置もクラスで書きます**
  （画面の CSS で `select` / `input` / `textarea` / `option` の型を含むセレクタを書くと、検査が落とします）
- つまみは画面の `:root` か容器で宣言します。**欄の地を変える画面は、ホバーの地も変えます**（同じ色だと選択の目印が消えます）
- 部品の入力欄の字の大きさは上書きしません（16px の下限）。**部品（`.ui-input` / `.ui-select`）を名指しして字の大きさを書くと検査が落とします。
  画面のクラスで書いた上書きは検査に掛からず、計算後の値を E2E（`expectFieldsAtLeast16px`）が測ります** —— 入力欄を置く画面は E2E で
  `expectFieldsAtLeast16px` を呼んでください
- **帯は上端に貼りつく位置まで部品が持ちます**（配置は画面が持つ、の例外）。地を不透明にする理由が
  「貼りついた帯の下を内容が通る」ことなので、位置と地を分けると片方だけ直ったときに透けます。
  帯は `<p>` に当てます（`<div>` は E2E の文字の走査に入りません）
- **一言は色だけを持ちます。** 字の大きさ・余白・中央寄せなどは画面のクラスで書き、**画面のクラスに色を書きません**
  （画面の CSS は部品より後に読まれるので、同じ詳細度で部品の色に勝ちます）
- **パネルは面だけを持ちます。** 中の並び（grid / flex・間隔）は画面のクラスで書くか、縦に積むなら `.ui-stack` を当てて間を部品に持たせ（ADR-0035）、**画面のクラスに面の値
  （地・枠・角丸）を書きません**（後に読まれる画面の CSS が勝つので、部品を直しても片側だけ古く残ります）。
  内側の余白は画面のクラスで上書きしてかまいません。パネルの先頭の子（見出しなど）の上の余白は部品が 0 にします
- **見出しの行は、行の中の並びまで部品が持ちます**（配置は画面が持つ、の例外）。見出し自身の大きさ・余白は画面が持ちます
- **招待リンクは、行の並びと字の大きさまで部品が持ちます。** コピーのボタンには `.ui-button` の役割を当てます
- **Markdown の既定の色は象牙の札（読む面・シート・お題ツールの `.topic-sheet`）の上で読める値です。** 暗い面（timer の共有メモ）に置くときは、
  面がつまみ `--ui-md-edge`・`--ui-md-link`・`--ui-md-check` を宣言します（部品は宣言しません）。リンクは既定で字の色を継ぐので、画面のクラスで色を書きません。描画（React）は `@tasuki/web-kit/reader` の `Markdown` が持ちます（#371。見出しの段は置く場所に合わせて渡す）。
  クラス名は字面で書きます（組み立てた名前は検査が数えられず、死んだ部品として落ちます）。共有の入口に書いた字面は、
  その入口を取り込むアプリの使用として数えます（`scripts/audit-ui-components.mjs` の `SHARED_UI_ENTRIES`）

**カットイン（`.ui-cutin`）は操作を奪いません。** `position: fixed`・`pointer-events: none`・`overflow: hidden` の層で、`aria-hidden` を付け、中にフォーカスできる物を置きません（`tests/cut-in.test.mjs` が固定）。
時間の正本は TS の `CUTIN_DURATION_MS`（1800ms）で、CSS へは層の `--cutin-duration` で渡ります（CSS に秒数を写さない）。動かすのは transform・opacity・clip-path・filter だけです。
**動きを減らす設定では描きません**（`CutIn` が描かず、CSS も `display: none`）。読み上げと静かな 1 行は使う側が持ちます。見本（`gallery.html`）は `data-still` で止めた姿です。

**部品を足す条件**（ADR 0022 決定 2）: 同じ見た目の知識を持つこと・2 画面以上が使うこと。
20 行に満たない重複でも足します。どのアプリも使わない部品は検査が落とします。

**共有部品を使わないとき**（ADR 0022 決定 3）: その規則の直前に `/* ui-exempt: 理由 */` と書きます。
理由の中身は問いません。理由が空の申告と、何も免除していない申告は検査が落とします。
外している箇所の一覧は `git grep ui-exempt` で引けます。

**部品の CSS の約束**（`scripts/audit-ui-components.mjs` が見る）: セレクタは `.ui-` のクラスから始める・
入れ子と `@scope` / `@layer` を使わない・`::picker(select)` を一覧に同居させない・`outline` を書かない
（例外は選択肢の `outline: none`）・つまみを宣言しない（既定値は `var()` の第 2 引数）・生の色を書かない。
字の大きさは同じ行の `/* scale-exempt: 理由 */` つきで書きます。

**画面の CSS の約束**（同じ検査が見る）: アプリの CSS と要素層（`elements/`）にも生の色を書きません。色は
`tokens/` のトークンで書き、語彙（tint / veil / edge など）に近い値は語彙を使います。語彙に相当が無い色は、
役割の名前でトークン層に足します。外すときは規則の直前に `/* ui-exempt: 理由 */` を書きます。
余白（`padding` / `margin` / `gap` / `scroll-padding` / `scroll-margin` とその個別指定）・角丸（`border-*-radius`）・
押せる大きさ（幅・高さ・`inset`）も、**トークンと同じ単位・同じ値の直書き**（例: `0.5rem` の余白・`0.75rem` の角丸・
`2.75rem` の幅。`.5rem` のような書き方の違いも同じ値とみなす）を検査が落とします（#372）。部品の CSS も同じです
（部品は申告で外せない）。`var(--space-2)` のようにトークンで書きます。比べる値は `tokens/shape.css` から読みます。
刻みに無い値（`0.375rem` の余白など）・単位の違う値（`8px` の角丸・`44px` の幅など。`rem` のトークンにすると
利用者の文字の大きさの設定で見た目が変わる）・負の値は対象外です。`--card-radius` は札の形の役割の名前なので、
`10px` の角丸を寄せさせません。

**機械で止めていないもの**: クラス名で書いた写し（例: 入力欄に独自のクラスを当てて同じ見た目を書く）。
新しい画面を作るときは、まずこの表を見てください。

## 画面を組む（#316・ADR 0025）

**新しい画面や機能を足すときは、器の段と区画を選ぶ。** 幅の値と並び替えは書かない。

### 幅の段

| 段 | 幅 | 想定する端末 |
|---|---|---|
| compact | `< 40rem` | スマホの縦持ち |
| medium | `40rem ≤ w < 64rem` | タブレットの縦持ち・小さい窓 |
| wide | `64rem ≤ w < 90rem` | ノート PC |
| ultra | `≥ 90rem` | 大きなモニター |

画面の CSS に `@media` を書くときは、この 3 つの境目だけを範囲構文で書く（`@media (width >= 64rem)`）。
`min-width` / `max-width` / px / em は検査（`scripts/audit-ui-components.mjs`）が落とす。JS で幅を判定するときも
`matchMedia('(width >= 64rem)')` の形で同じ境目を使う。部品の内側の並び替えはコンテナクエリで書いてよい（段の約束の外）。

### 器（`.ui-page`）の選び方

| 画面の用途 | 器 | 最大幅 |
|---|---|---|
| 読む・入力する（名乗る・待つ・見つからない） | `.ui-page .ui-page--prose` | `40rem` |
| 選ぶ・一覧する（道具を選ぶ・履歴） | `.ui-page` | `72rem` |
| 道具の部屋（区画を横に並べる）と、その部屋の段階（始める前・進行中・終えた後のまとめ） | `.ui-page .ui-page--wide` | `96rem` |

**部屋の中で段階が移る画面は、段階が変わっても器を変えない。** 器を変えると、上の帯（ステータス）ごと画面の幅が跳ねる。中身が少ない段階は、中身の側で読みやすい幅に寄せて中央に置く（「段組み」の 1 列と同じ考え方）。

器は `<main>` に当てる。`<main>` を画面ごとに持たない構成では、ページ全体を包む要素に当てる。外の余白も器が持つので、画面の CSS で `<main>` に `padding` や `max-width` を書かない。

### 段組み（`.ui-workspace`）

区画は 2 つ。**操作の面（`.ui-workspace-main`）が画面の主役**で、**脇（`.ui-workspace-side`）が参照するもの**を載せる。
**DOM は狭い幅で見せたい順に書く**（狭い幅ではその順に縦へ積まれ、読み上げの順とも揃う）。64rem 以上で横に並ぶ。

| クラス | 効くこと |
|---|---|
| `.ui-workspace-main` | 操作の面。残りの幅をすべて取る |
| `.ui-workspace-side` | 脇。既定は左・`22rem` |
| `.ui-workspace--side-end` | 脇を右へ置く |
| `.ui-workspace--reader` | 脇を読む面にする。幅を操作の面と釣り合う比（読む面が約 45%）にし、脇を画面に留める（`position: sticky`） |

脇は画面が描かなければ隠せる（脇が無いと部品が 1 列にする）。1 列のときの操作の面の幅は画面が決める（読みやすい幅で中央に寄せてよい）。

**選び方（性質で決める）**

- 画面の主役が「読む物（お題の説明など）」と「操作」の両方なら、`--reader` で脇を読む面（`.ui-reader`）にする。既定の `22rem` では 1 行が短すぎる（`--reader` の読む面は最も広い段で 1 行 35 字前後・64rem では約 22 字）
- 脇が参加者の一覧のような細いものなら、既定（`22rem`）のままにする
- 脇を左に置くか右に置くかは**読む順**で決める。読んでから操作するなら左（既定）、操作の合間に横目で見るなら右（`--side-end`）
- 脇が無ければ、操作の面だけが器いっぱいの 1 列になる（空の列は残らない）

**守ること**

- **区画は `.ui-workspace` の直下に置く**（区画を `<form>` などで包むと、並び替えも脇の有無の判定も効かない）
- 脇が既定の `22rem` なら、既定の器（`72rem`）でも 64rem 以上で主は `32rem` 以上残る（器と段の境目の計算で保たれる）
- `--reader` は `--wide` の器で使う。比で分けるので、主は 64rem の画面で約 `30rem` まで縮む（`32rem` は保たれない）
- どの画面がどの器・区画を使っているかは `git grep -n "ui-page\|ui-workspace" apps` で引ける

### 余白の持ち主（#553・ADR 0035）

> 決定は ADR 0035（Accepted・2026-11-09）。以下はその約束と、実装（`.ui-stack`・`.ui-section-head`）の使い方です。

**縦に並ぶブロックの間は、親が `gap` で持つ。子は外側の縦の余白（`margin-block`）を持たない。**
親が部品なら部品が、画面の容器なら画面のクラスが持つ。間を変えたいときは親の `gap` を変え、子に `margin` を足さない
（子が持つと、置き場所によって他の規則と詳細度で競り、間が消える。Markdown の段落が 0 になっていた原因）。

| 場面 | 間 |
|---|---|
| ブロックの中の要素どうし（段落どうし、見出しと件数） | `--space-2` |
| 区画の中のブロックどうし（見出しの行 → 一覧、一覧 → 操作） | `--space-3`（`.ui-stack` の既定） |
| 区画どうし | `--space-5`（`.ui-workspace` の区画の間は既存の `--space-6`） |

- **見出しの行 → 一覧**: 区画を `.ui-stack` にし、見出しと操作の行は `.ui-section-head` にする。
  見出しと操作を別々の flex で書かない（画面ごとに間と折り返しが違ってしまう）
- 操作を見出しの隣へ寄せるなら `.ui-section-head--beside`（いま使うのは poker の参加者の欄、timer の名簿とロビーの参加者の見出しの 3 か所）。それ以外の、部品の既定（折り返す・両端寄せ）と違う寄せ方が要る画面は、使う画面が 1 つのうちは**画面のクラスが上書きする**（修飾は足さない・ADR-0035 決定 3。例: poker の記録の束は名前の列が `flex: 1 1 auto` で縮み、収まらない名前のときだけポイントが下の行の右端へ落ちる）
- `.ui-stack`・`.ui-section-head` の直下の子の縦の margin は、部品が 0 にする（詳細度 (0,1,0)）。この 2 つの部品は**部品層の最後（`.ui-visually-hidden` の手前）に読む**ので、要素層（`h2` など）にも、先に読む同じ詳細度の部品（`.ui-reader-preview` など）の縦の margin にも勝つ。負けるのは、詳細度の高い部品の規則と、後に読む画面の CSS の (0,1,0) の規則なので、画面は `.ui-stack`・`.ui-section-head` の直下の子に縦の margin を付けない（ADR-0035 提案・決定 1。読み込み順を変えるときは `components/index.css` の末尾を保つ）
- **操作は、効く見出しの行の中に置く**（見出しの下の行や、離れた帯に単独で置かない）
- 例外: `-webkit-line-clamp` で行数を切る面（`.ui-reader-preview` の中）は中身を通常の流れに保つ必要があり、
  Markdown の根（`.ui-md`）だけが兄弟セレクタの `margin-top` で間を持つ
- 崩れは**要素の矩形を測る E2E**（`e2e/specs/spacing.spec.ts`）で捕まえる。スクリーンショットの比較は入れない（ADR 0035 決定 4）

### 読む面（`.ui-reader`）とシート（`.ui-drawer`）

長さの決まらない文章（お題の説明など）を、操作の面を押し出さずに見せる部品。

```html
<div class="ui-workspace ui-workspace--reader">
  <div class="ui-workspace-side">
    <section class="ui-reader" aria-labelledby="topic-heading">
      <!-- 見出しの容器は画面のクラス（例: poker の .topic-head）。余白・下の区切り線・h2 の margin: 0 と色（--coal-soft）を画面の CSS が持つ -->
      <div class="topic-head">
        <h2 id="topic-heading">お題</h2>
        <h3 id="topic-title">タイトル</h3>
      </div>
      <!-- 本文は名前つきの region にし、tabindex="0" でキーボードから届かせる（64rem 以上で本文が札の中でスクロールするため） -->
      <!-- 64rem 未満だけ見える 3 行の写し。inert を付けて置く（切った中のリンクやコードを Tab の行き先にしない）。role・aria-*・tabindex は付けない -->
      <div class="ui-reader-preview" inert>本文</div>
      <div class="ui-reader-body" role="region" aria-labelledby="topic-title" tabindex="0">本文</div>
      <!-- 札の上のボタンの色（--coal 系）は部品が持つ。画面は役割のクラスを当てるだけ -->
      <button type="button" class="ui-button ui-button--secondary ui-button--sm ui-reader-more">続きを読む</button>
    </section>
  </div>
  <div class="ui-workspace-main">操作の面</div>
</div>
```

（実際の作りは `apps/poker-web/src/components/CurrentTopic.tsx` が正。区画は `<aside>` ではなく `<div>` にする。読む面の `<section>` が名前つきの region になるので、区画で目印を重ねない）

- **64rem 以上**: 読む面は画面の高さに収まり、本文だけが札の中でスクロールする。**ページを伸ばさない**のは、説明が長いと操作が下へ押し出されるため。続きがあることはスクロールバーが知らせる。`.ui-reader-more` は出ない。上に見出しと招待の行（約 9.5rem）があり、下に器の余白（4rem）がある画面を前提にした高さ（`100dvh - 14rem`）。操作の面が札より短ければページは画面 1 枚に収まる。見出しの低い画面で使うと札が短くなる。
- **64rem 未満**: 本文は描かず、同じ内容の写し（`.ui-reader-preview`）を 3 行で切って見せる。写しは `inert`（Tab の行き先にも読み上げにもならない）。全文とその中のリンクは `<dialog class="ui-drawer">` が持ち、`.ui-reader-more` から `showModal()` で開く。閉じるボタンと Esc で閉じ、開いたボタンへフォーカスを戻す（React の画面は `@tasuki/web-kit/reader` の `useReaderDrawer` を使う。#371）
- 読む面の見出し行やタブは画面が `.ui-reader` の中に置く（部品は札・本文・続きを読むだけを持つ）
- 札の上の字とボタンは象牙の地で AA を満たす色にする（金は札の上で AA を割る）。フォーカスの輪の色は要素層が持つので、画面で `outline` を書かない
- 画面の文言は書体の base 層に収める（`apps/*/tests/*fits-font-base*` が測る）

### ボタン（`.ui-button`）の選び方

**見た目ではなく役割で選ぶ。** 形は丸のチップ 1 つ。

| 役割 | クラス | 使うところ |
|---|---|---|
| 主 | `.ui-button`（既定） | その場で最も進めたい操作。**1 つの並びに 1 つまで**（画面に 1 つが望ましい） |
| 副 | `.ui-button--secondary` | 主の隣の別の道・道具の操作（コピー・表示の切り替え） |
| 控え | `.ui-button--quiet` | 画面を離れる導線・記録への入口・地の無い場所の閉じる（戻る・履歴・一言を閉じる） |

| 大きさ | クラス | 見た目の高さ | 使うところ |
|---|---|---|---|
| 小 | `--sm` | 36px（当たりは擬似要素で 44px） | 見出しの行・札の上・招待の行 |
| 既定 | なし | 44px | ふつうの操作 |
| 大 | `--lg` | 52px | 画面の主の操作（場に出す・票を公開する） |

- **押せる大きさは 44px 以上**。`--sm` も当たりは 44px（部品が持つ）
- **主は並びの最後に置く**。`.ui-actions` は 40rem 以上で右端、未満で最下段にする。左へ離したいもの（主と役目の違う操作）は `.ui-actions-start` に入れる
- **取り消せない操作（危険）は、主のある並びでは主と離して左（`.ui-actions-start`）へ置き（お題ツールの行のように主が無い並びでは末尾）、地を持たない朱の字にする**。役割は `.ui-button--danger`（部品が持つ）。朱の字は felt-700 の上で AA を割るので、暗い面（felt-800 以下）か札の上に置く
- 札やシートの上の「閉じる」は、象牙の地の上で輪郭が見えるよう副（`--secondary --sm`）にする
- **札（`.ui-reader`・`.ui-drawer`）の上のボタンの色は部品が持つ**（金の字は象牙の上で AA を割る）。画面で色を書かない
- 主の操作が狭い幅で画面の外へ流れる画面だけ、並びに `.ui-actions--dock` を足す。並びは留めたい範囲の最後の子に置く（その範囲の中でだけ留まる）
- **帯の約束**（下端に留まる帯。#554。並べ方の正本は [ADR-0036](../../docs/adr/0036-dock-grid-layout.md)（ADR-0025 決定 5 の帯の部分を置き換える））。帯は画面の下端に留まって中身を覆うので、次を守る。**字の約束**（不透明・上の余白・2 段まで）はどの帯にも共通で、**並べ方**は部品の帯と倣う画面の帯で分かれる
  - 字の後ろの地は**不透明**にする（`--dock-ground`＝`--felt-950`。上の線は `--dock-edge`。部品の帯も倣う画面の帯も同じ 2 つのトークンから引く）。透明へ溶かすグラデーションや α < 1 の地にすると、後ろの中身の字が帯の字に重なって読める（agenda の「このステップに」・映す表示の帯が実例）。溶かしたいなら帯の**外側の上の縁だけ**に置き、字の行より上に収める
  - 帯の上端に内側の余白（`--space-2` 以上。部品は `--space-3`）を置く
  - 40rem 未満の操作は **2 段まで**
  - **部品の帯（`.ui-actions--dock`）の並べ方**: 2 列の格子で 4 つまで。目に見える操作（`hidden`・`.ui-visually-hidden`・選択欄・`.ui-actions-start` の包みを除く）の奇数の最後（主）が全幅の段になる（3 つは「副 副 / 主」）。4 つは 2×2 で、主は最後（右下）の半分の幅になる。選択欄（`<select>`）は**先頭に置き**、1 段を使う。**選択欄があれば、続く操作は 2 つまで**（3 つ以上は 3 段になる）。選択欄と `.ui-actions-start` の包みを**先頭以外に置くのは約束の外**: 前の行に空きのマスが残り、段が増える（例: [操作, 選択欄, 操作, 操作] は 4 段。`grid-auto-flow: dense` は読み上げ・フォーカスの順と見た目の順がずれるので使わない）。6 アプリの帯（poker・roulette・timer・topic・agenda・checkin）は、選択欄が先頭（poker の「ポイント」）で、帯の中に `.ui-actions-start` を置くものは無い。帯の子を隠すときは **`hidden` 属性か `.ui-visually-hidden` を使う**（部品が `[hidden]` を描かないようにしている。画面のクラスや @media の `display: none` は数え方が知らず、数えたまま段が空く）。5 つ以上は副の操作を帯の外へ出す。帯のボタンの字は 1 行に収める（320px の 1 列は約 138px。左右の余白は部品が詰める）
  - **倣う画面の帯（agenda の `.run-controls` と映す表示の `.projection-strip`）の並べ方**: 部品の格子を使わない画面は、群ごとに 1 段にして 2 段に収める。agenda の手元の帯は 5 つで、延長の群（+1 / +3 / +5 分の 3 つ・1 段）と主の群（一時停止と次への 2 つ・1 段）の 2 段。timer のセッションの帯は部品の帯（`ui-actions ui-actions--dock`）を使うので、上の部品の帯の側で、休憩つきでも 4 つ（2×2）
  - 帯が初期表示で中身を覆うこと自体は仕様（下端に留まるため）。ただし覆われた中身は、最下部までスクロールすると帯の上に出ること。部品の帯は `sticky` で流れの中にあるので、下の余白は要らない。**`fixed` の帯（agenda）は、画面側が帯の実際の高さを測って変数へ書く。測った高さ（border-box）には帯の下の余白の `env(safe-area-inset-bottom)` が入っているので、使う側では足さない**（足すと二重になる。JS が動く前の既定値の側にホームバーの高さを含める）
  - 検査は `e2e/specs/header-and-dock.spec.ts`（不透明・上の余白・段数・字の折れ・最下部で隠れない）と `agenda-projection-dock.spec.ts`（映す表示の地）。帯が下端に留まること自体は `buttons.spec.ts`・`buttons-timer.spec.ts`
- **共通の見出し（`.ui-room-header`）の狭い幅**（#554）。40rem 未満の通常の見た目は、題を 1 段、道具のボタン・戻る・「仲間を招く」を DOM の順のまま折り返して詰める（以前は 4 段。`order` で目の順だけを変えない: Tab と読み上げの順が見た目と食い違う）。戻るは下線の字の横の余白を打ち消し、行の先頭に落ちたときは字の左端が題に揃う。招待の URL は**省略しない**（クリップボードが使えない端末では目で読むしか確かめる方法が無い）。どこでも折り返して全部見せ、欄の幅で止める。**1 行に収まるかは URL の長さによる**（コード・URL・ボタンが 1 行に並ぶ広さが要る。E2E の 35 字の URL で 864px 前後、本番に近い 39 字で 934px 前後、ASCII 90 字で 1374px 前後、日本語 74 字は 1440px でも収まらない）。それより狭い幅は、見出しの段数を main 以下に保つため、URL が行の中で折り返す（#5 の「768px で 2 行」はこの扱い。URL の箱がボタンと同じ行なら縦の中心は揃える）。URL の枠は中身の幅まで（行の余りいっぱいの空の枠にしない）。基準の幅（15.5rem の定数）は、見出しの段数が main 以下で URL の 1 行が 16 字以上になる範囲（14.75〜16.5rem）の中ほどで、±0.25rem 動かしても段数は変わらない（E2E が測る。物差しは px でなく段数）。招待の行に固定の境目は置かない。`@container (width < 30rem)` は招待の行の段数を決める境目ではなく、狭い欄での積み方（コードと URL を行いっぱいに、QR とコピーを同じ幅の 2 列に）の切り替え。**コピーの結果（コピーしました・コピーできません）は、ボタンの字を変えず**、ボタンの下へ浮かべる知らせ（`.ui-room-header-copy-note`・流れに入れない）と読み上げの知らせ（`aria-live`）で出す（main ではボタンの字が変わり、幅が変わって折り返しで見出しが 44px 上下した。ボタンの名前はいつも「招待リンクをコピー」）`title`・`aria-label` は付けない（触る端末ではツールチップが出ず、読み上げで URL が二重になる）
- 選んだ状態を持つ切り替えは `aria-pressed` を付け、地と内側の線で示す（色だけに頼らない）
- 手札（`.card`）やタブのように、ボタンの形をしない `<button>` は画面のクラスで飾る

### 文字の段

5 段（`--font-size-xs`〜`--font-size-xl`）を、**役割で**当てる。h1〜h3 は要素層が持つので、画面で大きさを書かない。

| 役割 | 要素 | 段 | 色・太さ |
|---|---|---|---|
| 画面の見出し | h1 | xl | 象牙・600 |
| 区画の見出し | h2 | lg | 象牙・700・字間を詰めない・大文字にしない・罫を引かない |
| 小見出し | h3 | base | 700 |
| 本文・項目のラベル | p・label | sm〜base | — |
| 添え書き・小さな印 | 画面のクラス | xs | 金の字間の広い大文字はここにだけ使う |

- 象牙の見出しはどの面の上でも AA を満たすので、見出しの下に地を敷かない
- 象牙の札の上の見出しは札の字の色（`--coal-soft`）を画面の CSS で持つ
- 要素層を読まない画面（timer）は、この表を画面のクラスで当てる。ボタンの字は `.ui-button` が持つので、見出しと添え書きだけを寄せればよい

### 新しい画面や機能を足すときの手順

画面を足すときは、上から順に決める。**まず見本（[`gallery.html`](gallery.html)）を開いて、部品とトークンの見た目を見る**（ビルドも依存も要らない。`packages/ui/gallery.html` をブラウザで開く。`file://` で開ける）。どの画面がどの部品を使っているかは `git grep -n "ui-page\|ui-workspace\|ui-input" apps` で引ける。

1. **器を選ぶ。** 読む・入力するなら `--prose`、選ぶ・一覧するなら既定、区画を横に並べる道具の部屋とその段階（始める前・進行中・終えた後）なら `--wide`（「器の選び方」）
2. **区画に置く。** 操作の面を `.ui-workspace-main`、参照するものを `.ui-workspace-side` に置く。読む物（お題の説明など）があるなら `--reader` で脇を読む面にする。DOM は狭い幅で見せたい順に書く
3. **ボタンの役割を決める。** 主・副・控え・危険のどれか（「ボタンの選び方」）。**主は並びに 1 つで、並びの最後に置く**
4. **部品を当てる。** 写しを書かずに、先に部品を探す
   - 入力欄は `.ui-input` / `.ui-select`（字は 16px の下限を部品が持つ）
   - 参加用の URL は `.ui-invite` / `.ui-invite-url`
   - 長い文章は `.ui-reader`（3 行の写しと本文は別の要素。写しは `inert`）
   - Markdown は `.ui-md-*`。暗い面に置くときは面がつまみ `--ui-md-edge`・`--ui-md-link`・`--ui-md-check` を宣言する
   - （ADR 0035）縦に積む並びは `.ui-stack`、区画の見出しと操作の行は `.ui-section-head`（間は親が `gap` で持つ。「余白の持ち主」）
5. **文字は役割の段で書く。** 見出しは h1〜h3、添え書きは xs（「文字の段」）。直値は検査が落とす
6. **320px と 1280px で確かめる。** 横に溢れない・押せる操作が 44px 以上で重ならない・主の操作が見える
7. **検査を流す。** `node scripts/audit-ui-components.mjs`・`pnpm --filter @tasuki/ui test`・E2E の `buttons*.spec.ts`（道具で分けた合わせて 3 本。`e2e/support/a11y.ts` の `expectScreenAcrossWidths` が 320・768・1280・1920 で全ての操作の大きさと重なりを測る。新しい場面は呼び出しを足す）

**見本は列挙を手で保たない。** 部品層に `.ui-*`（修飾 `--x` を含む）を足すか、トークン層に `--*` を足したのに `gallery.html` に載せ忘れると、`scripts/audit-ui-components.mjs` が落とす（部品とトークンの名前は CSS から導く）。部品を足したら、通常・修飾・状態（`disabled`・`hidden` など、静的に見せられるもの）を見本へ足す。見本の枠は `g-` のクラス（`gallery.css`）だけで書き、`ui-` のクラスは部品の見本の中にだけ現れるようにする。

**要素層を読まない画面（timer）** は、要素層が持つ手当てを自分で持つ。フォーカスの輪（`:focus-visible`）・`scroll-padding`（貼りつく帯が Tab の行き先を隠さないため）・見出し（h1〜h3）の段を、画面の CSS に書く。部品層（`.ui-` のクラス）は読むので、1〜5 はどの画面でも同じに使える。

## 使い方

利用側の CSS の**先頭**で読み込む。固有のスタイルは後に書く（同じ詳細度なら後勝ち）。

```css
@import '@tasuki/ui';

/* ここから下にアプリ固有のスタイル */
```

必要な部分だけ読むこともできる。

```css
@import '@tasuki/ui/tokens.css';      /* 色・書体・角丸・影の変数と @font-face */
@import '@tasuki/ui/elements.css';    /* 素の要素の見た目だけ */
@import '@tasuki/ui/card.css';        /* カード表現だけ */
@import '@tasuki/ui/components.css';  /* `.ui-` の部品だけ */
```

## 書体

**自己ホストする。外部への取得は行わない。**

| ファイル | いつ落ちるか |
|---|---|
| `fraunces-latin-{normal,italic}.woff2` | 常時（数字と見出し） |
| `zkgn-{400,500,700}-base.woff2` | 常時（ASCII・かな・記号・各アプリが画面に出す漢字） |
| `zkgn-{400,500}-ext.woff2` | 利用者名に base 層外の漢字が出たときだけ |

- Fraunces / Zen Kaku Gothic New はいずれも **SIL Open Font License 1.1**。
  著作権行に Reserved Font Name の宣言が無いので、サブセット化と再配布ができる。
  OFL 全文は `src/fonts/LICENSE-*.txt` に同梱してある
- Fraunces は実使用が `font-weight: 600` のみなのでウェイトを固定した。
  `opsz 9–80` は残す（9.6px のコーナーピップと 80px のワードマークで字形を変えるため）
- **base 層に無い字を画面に出すと、黙って ext 層（+約 210 KB）を引く。** 文言は先に
  `outsideBase` で測る（正本は `@tasuki/test-css/font-base`。各パッケージの試験はこれを直接 import する）
- **base 層の作り直し**は `scripts/fonts/build-base-fonts.py`（運用者が手で流す・CI では流さない）。
  字の集合 = いまの base 層の cmap ∪ `--add-chars`。いまの字は 1 字も落とさず（最後に
  古い cmap ⊆ 新しい cmap を確かめて、崩れていたら失敗で終わる）、`fonts.css` の base 3 面の
  `unicode-range` も新しい cmap から生成する。ext 層は作り直さない。

  ```bash
  pip install fonttools brotli
  python3 scripts/fonts/build-base-fonts.py --add-chars '足したい文言' \
    --cache-dir .superpowers/sdd/<作業名>/tmp/ttf   # 元の ttf はここへ取得（リポジトリには入れない）
  ```

  元の書体は Google Fonts（`github.com/google/fonts` の `ofl/zenkakugothicnew/` の
  Regular / Medium / Bold）の**コミット `ba225958c40ae6268a256861d80355a84b26e535`**
  （スクリプトの `REV` が既定値）。サブセットは `pyftsubset` の既定に揃える
  （woff2・`layout_features='*'`・ヒント無し）。

  **足した字の記録**（一覧はここに 1 か所。足すたびに 1 行足す）:
  - 2026-12-06（#725 ダイス）: 「色・修・個・央・小・目・伏・軽・透・感・影・省」の 12 字（3 ウェイトとも 895 字から 907 字）。
    ダイスの文言（色ちがい・修正値・個・中央値・最小・出目・ゾロ目・伏せる・軽い表示にする・透明感と影を省く）を本来の言葉に戻すため。
    大きさは 400 が 82372 から 84016、500 が 82800 から 84340、700 が 82892 から 84512 バイト。
    **ext 面の `unicode-range` からも、足した字を手で外した**（スクリプトは ext を触らない）。ext 面は 1535 字から 1523 字。
    その後の実測（Chromium・同じ日）で、base と ext の範囲がもとから 63 字重なっていたと分かり、それも外した（ext 面は 1523 字から 1460 字。
    ext は 400・500 だけで、700 は base だけ）。**base と ext の両方に当たる字は、400・500 では後に書いた ext が選ばれて ext 層〈約 210 KB〉を引く**
    （実測: 重なる字を 400・500 で 1 字描いただけで ext の woff2 を要求した。700 は要求しなかった）。
    いまは `tests/font-ranges.test.mjs` が、同じ太さで base と ext が 1 字も重ならないことを見る。字を足すときは、同じ字を ext の範囲から外す（試験が落ちる）。
  - 2026-12-08（#742 timer・#743 poker・#738 サイトのページ）: 「延・禁・限・超・誰・近・扱・送・確・玄・関・文・検・査・料・金・脆・弱・望・返・事」の 21 字
    （3 ウェイトとも 907 字から 928 字）。#738・#742・#743 で base 層に無い字を避けて言い換えていた画面の言葉を、本来の言葉へ戻すため
    （延長・禁止・上限つき・超過・誰かが・キーボードの近道・データの扱い・送る・確かめる・玄関・文字・検査・料金・脆弱性・要望・返事。
    戻した一覧は各設計の「2026-12-08 の改定」）。元の書体と取得先は同じ（REV は変えていない）。
    大きさは 400 が 84016 から 86900、500 が 84340 から 87472、700 が 84512 から 87496 バイト（合計 +9000）。
    **ext 面の `unicode-range` からも、足した字を外した**（400・500 とも 1460 字から 1440 字。「脆」は ext に入っていなかった）。
    スクリプトの `--add-chars` を実行した後に、ext の範囲を手で直した（試験が重なりを見る）。
  - **ext の woff2 の中には、範囲から外した字（上の足した字と、重なっていた 63 字）の字形が残っている**が、`unicode-range` から外れているので使われない
    （ext は作り直さない）。

## トークン

| 変数 | 用途 |
|---|---|
| `--felt-950` 〜 `--felt-700` | 卓のフェルト（濃い順） |
| `--ivory` / `--ivory-dim` / `--ivory-faint` | 文字と札の地 |
| `--coal` / `--coal-soft` | 札や真鍮チップの上に載る濃い文字 |
| `--gold` / `--gold-bright` / `--gold-deep` | 真鍮のアクセント（ボタン・添え書き・強調） |
| `--rose` / `--rose-bright` | 警告・エラー（`--rose-bright` は暗い地の上で AA を満たす明色版） |
| `--jade` | 正常・成功 |
| `--pewter` | 目盛り・補助 |
| `--line` / `--line-strong` | 罫・枠 |
| `--font-display` / `--font-body` / `--font-mono` | 数字と見出し / 本文 / 等幅 |
| `--font-size-xs` 〜 `--font-size-xl` | 流動的タイポスケール（`clamp`） |
| `--space-1` 〜 `--space-6` | 8px ベースのスペーシング |
| `--radius-sm/md/lg/full` / `--card-radius` | 角丸 |
| `--tap-target` | 押せる大きさ（`2.75rem`・44px 相当・WCAG 2.5.5 の目安）。ボタンの幅・高さと、押せる範囲を広げる `inset: calc((100% - var(--tap-target)) / 2)` |
| `--shadow-card` / `--shadow-popover` / `--shadow-panel` / `--shadow-dialog` / `--shadow-crown` | 影（`--shadow-crown` は `filter` の値） |

### アクセントの派生

**α の数値をコンポーネントに直書きさせないための語彙。** 同じ「薄い敷き」を
`0.10` / `0.12` / `0.14` / `0.15` と書き分けても意味は無く、パレットを入れ替えたときに
一斉に追従できなくなるだけだった（#78 で実際に 62 箇所が旧パレットのまま取り残された）。

| 接尾辞 | 役割 | 例 |
|---|---|---|
| `-tint` | 下地の淡い敷き | `--gold-tint` / `--jade-tint` / `--rose-tint` |
| `-veil` | 中間の膜 | `--gold-veil` / `--jade-veil` / `--rose-veil` |
| `-edge` | 縁取り・リング | `--gold-edge` / `--jade-edge` / `--rose-edge` |
| `-lift` | ホバーで一段持ち上げる実色 | `--gold-lift` / `--jade-lift` / `--rose-lift` |
| `on-` | その実色の上に載せる文字 | `--on-gold` / `--on-jade` / `--on-rose` |
| `-pale` | tint の上に載せる、色味を保った明るい文字 | `--rose-pale` |
| `-glow` | 発光（`drop-shadow` 用） | `--rose-glow` |

面の派生は `--felt-lift`（ホバー面）/ `--felt-scrim`（全画面の暗幕）/
`--felt-shade`（背後を残す幕）/ `--ivory-inset`（最も淡い象牙）。
下端に留まる帯の約束の値は `--dock-ground`（帯の地。不透明な `--felt-950`）/ `--dock-edge`（帯の上の線。`--line-strong`）。部品の帯も倣う画面の帯も
ここから引く（「画面を組む」の帯の約束）。

**新しい α を足す前に、既存の 3 段（tint / veil / edge）で表せないかを疑うこと。**

> **`--ink` という名前は使わない。** timer-web が `--ink` を「地（最暗）」の意味で
> 260 箇所参照しており、意味が正反対で衝突する。札の上の文字色は `--coal`。
> 復活させると `tests/tokens.test.mjs` が落ちる。

## 約束事

- **`.card` の中の数字は `.card-face` に入れ、コーナーピップは `data-label` 属性で渡す。**
  `::after` が `attr(data-label)` を出す。**読み上げ名が二重になる**ので、
  利用側は `aria-label` を明示すること（実測で確認済み）
- 動きを抑える設定（`prefers-reduced-motion`）は `elements/reset.css` が一括で面倒を見る（長さに加えて**遅延も止める**。`tests/reduced-motion.test.mjs`）
- **フォーカス可視化は `elements/reset.css` のグローバル `:focus-visible` が担う。**
  要素層を読まない timer-web は自前で持つ（部品層もリングを持たない・ADR 0022 決定 4）

## 検査

```bash
pnpm --filter @tasuki/ui lint       # stylelint（層の境界と本物の誤り）
pnpm --filter @tasuki/ui test       # node:test（トークンの契約・書体の実在・層の純度）
node scripts/audit-ui-components.mjs  # 部品層の写しと規則・画面の CSS の生の色とトークンと同じ値の直書き（リポジトリのルートから実行）
```

`build` と `typecheck` は持たない（TS を足すまで不要）。

## 書くときの罠

- **コントラストの検査（`e2e/support/a11y.ts` の `scanContrast`）が測る要素は限られる**（`button`・`a`・`h1`〜`h3`・`label`・`p`・`span`）。
  `h4`〜`h6`・`li`・`code`・`div` の字は測らない。そこに字を置いたら、自分で色を測る
- **コントラストの E2E は、測ったこと自体を固定する。** `expectReadable` の第 3 引数（最も薄い組）を空で呼ぶと、要素が走査の外へ変わっても緑のままになる
- **玄関の入力欄は `font: inherit` で `label`（要素層の規則）から継承する。** `label` を動かすと入力欄の実寸も動く。16px を下回らせない（iOS Safari が自動拡大する）
- **生の色の禁止・α の語彙・stylelint の `overrides`（トークン層に要素セレクタを置かせない）・`accent-color` による卓の色は、維持するもの。**
  生の色は `apps/timer-web/test/ui/design-tokens.test.ts` と `scripts/audit-ui-components.mjs` が禁じる。例外は「色がパレットに属さない」ものだけで、いまは無い（足すときは、`design-tokens.test.ts` では `ALLOW` に、`audit-ui-components.mjs` では直前の `/* ui-exempt: 理由 */` に、理由つきで書く）。「直すのが面倒」は理由にしない。語彙は上の「トークン」の表
- **部品へ移した値は、移した先の持ち主の名前でも `grep` する。** 元の名前だけで引くと、移した後の残りを見落とす
- **属性選択子は属性を見る。** `type` を省いた `<input>` に `input[type=text]` は当たらない。`:not()` は引数の詳細度を取る
- **ARIA の `role` は、暗黙の役割を上書きする。** `<h2 role="status">` は見出しではなくなる。区画に常設した `role="status"` は、既存の E2E の `getByRole('status')` を二重に一致させる
- **`overflow: hidden` の親は、`position: sticky` を閉じ込める**（`overflow: clip` を使う）。同じ詳細度の部品どうしは `@import` の順で勝ち負けが決まる（読み込み順の記述を見る）
- **ショートハンド（`background:`）は、後から書くと `background-image` を初期値へ戻す。** 壊し方や上書きの規則を書くときは、ショートハンドが長い形を巻き込まないかを見る
- **Markdown から出すクラス名は字面で書く。** `md-${kind}` のような組み立ては、死んだ部品の検査が数えない

## ここに**入れていない**もの

- **伏せ札の裏模様とめくり**（`.seat-card`）: 現時点で poker の座席の札でしか
  使っておらず、利用者が 1 つしかないため poker 側に残している

## 書体の大きさ

**`font-size` は 5 段のトークン（`--font-size-xs` 〜 `-xl`）を使う。**
直値を書くと `tests/typography-scale.test.mjs` が落ちる。**検査は部品層（`packages/ui/src`）だけでなく、アプリの CSS（`apps/*/src`）も読む。**

5 段のどれにも当てはまらない大きさが要るときは、**同じ行に理由を書いて例外にする**。

```css
  font-size: 0.6rem; /* scale-exempt: 札のコーナーピップ。ADR-0001 が 9.6px を名指ししている */
```

- **印だけでは通らない。** `scale-exempt:` の後ろに理由が要る
- **理由は宣言と同じ行に置く。** 離すと片方だけが動く
- **1 行に複数の宣言を書く場合、免除のコメントは免除したい宣言の直後・次の宣言の
  手前に置く。** 判定は宣言ごとに行うため、置き場所を誤ると別の宣言への免除と
  誤認される
- 「直すのが面倒」を例外の理由にしない
- 現在の例外は `grep -rn 'scale-exempt' packages/ui/src apps/*/src` で数える（件数をここに書かない。
  例外が増減してもこの文書が黙って古くなる）

判断の経緯は
[設計正本](../../docs/superpowers/specs/2026-09-20-ui-typography-scale-design.md)。
