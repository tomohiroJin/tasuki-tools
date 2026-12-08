# poker のキーボード操作（#743）設計と実装計画

> マージ後の節は書き換えない。後から分かったことは末尾の補遺の節に書き、置き換えた古い節の末尾に改定の印を足す（`docs/guides/design-doc-revision.md`）。

- ISSUE: #743（Planning Poker と隠しモードのトランプのポーカーを、キーボードの近道で操作する）
- 日付: 2026-12-07
- 置き場: `apps/poker-web` だけ（wire・同期サーバー・`packages/*` に触れない）
- 変異 ID の帯: 4100〜4149
- 決めの出どころ: まとめ役の決め（利用者が「判断はまとめ役に任せる」と指示した。ISSUE の「実装時に決めること」1〜7）と、この文書でコードを読んで足した細目

## 1. 背景と決め

いまの poker は、札・公開・再投票・次へ・隠しモードの操作が、すべて Tab で辿って Enter・Space で押すボタンである。
キーボードの近道は 1 つも無い（`git grep -n "addEventListener('keydown'" -- apps/poker-web` は 0 件。2026-12-07 に実行）。
この ISSUE は、その上に 1 文字の近道を足す。

### 1.1 まとめ役の決め（写し）

1. WCAG 2.1.4 は **A**: 既定で入・設定で切れる・端末に覚える（localStorage。既存の端末設定の置き方に合わせる）
2. 割り当ては ISSUE の表のとおり。札は**位置**で選ぶ（`1`〜`9`・`0`）。`R` 公開・`V` 再投票・`N` 次へ（`Esc` 取り消しは割り当てない。D1）。
   隠しモードは `1`〜`5`・`Enter`・`K`・`A`（`Esc` は割り当てない。D12）。修飾キー（Ctrl・Meta・Alt）つき・IME の変換中（`isComposing`）・
   入力欄や contenteditable にフォーカスがあるとき・ダイアログが開いているときは働かせない。ボタンにフォーカスがあるときの `Enter` はボタンの既定の動きを優先する
3. 札の番号は、近道が入のときだけ小さく出す（`aria-hidden`。読み上げ名には `aria-keyshortcuts` を使う）。札の見た目を崩さない
4. 一覧は**ボタン**で開く（「キーボードの近道」）。開くキーは置かない（`?` は札）。一覧の中に入・切の切り替えを置く
5. 押せる人はボタンと同じ（見学者はボタンで押せる操作だけ）。押せない状態のときは何もせず、理由を読み上げる
6. 判定は純粋な関数（キー → 何をするか）・ブラウザのイベントは端末 I/O の層（`docs/adr/0015`）。隠しモードの分は遅延読み込みの塊に入れる（初回の読み込みを増やさないことをビルドの出力で確かめる）
7. ほかの道具へは広げない。共通部品にもしない（原則 X）

### 1.2 コードを読んで足した細目（設計役）

| # | 細目 | 根拠 |
|---|---|---|
| D1 | **見積もりの `Esc`（選んだ札の取り消し）は割り当てない**（相談 1。決めが成り立たない） | 票を取り消す操作が wire に無い。`packages/poker-core/src/protocol.ts` のクライアントの `type` は `vote`・`reveal`・`revote`・`next-item` ほかで、取り消しは無い（`git grep -n -i "unvote\|retract\|withdraw\|clearVote\|cancelVote" -- packages/poker-core apps/tasuki-sync/src apps/poker-web` は 0 件）。画面にも取り消しのボタンは無い（札を押すとその場で `vote` を送る。「出す前」という段が無い）。足すと wire と同期サーバーに及び、並列の境界（#743 は `apps/poker-web`）と配る順（同期サーバーが先）を変える |
| D2 | 一覧を開くボタンの字は **「キーボード操作」**（相談 2）。**【2026-12-08 の改定】書体の base 層に「近」を足して、決めどおり「キーボードの近道」へ戻した（`keyboard-copy.ts` の `KEYBOARD_OPEN`。一覧の見出しも同じ。設定の入・切の保存の説明〔サイトの「データの扱い」〕も「キーボードの近道の入・切」）。ほかの文言は変えていない** | 決めの「キーボードの近道」の「近」が書体の base 層に無い（`packages/test-css/src/font-base.mjs` の `outsideBase` で 2026-12-07 に実測）。ほかの文言も同じ道具で測った（§3.6） |
| D3 | 一覧は 2 か所に置く: 見積もりの間は操作の面（`.room-main`）の帯（dock）の直前、隠しモードの間はテーブルの操作の下 | 隠しモードの割り当ての文言を初回の塊に入れないため（決め 6）。1 か所にすると、テーブルの文言を初回の塊に持つか、遅延の塊から行を差し込む仕掛けが要る |
| D4 | 入・切は、一覧の中の `aria-pressed` のボタン「キーで操作する」 | `input type="checkbox"` にすると、フォーカスがそこにある間は「入力欄」として近道が止まる。poker の既存の切り替え（「記録する」）と同じ形 |
| D5 | `N` は「次のアイテムへ」のボタンと**同じ関数**を呼ぶ（添える点数ごと） | 点数は帯（`RevealedDock`）の手元の状態。キーで送ると点数が落ちるのを防ぐため、帯が押す関数を ref で RoomPage へ渡す（§3.4） |
| D6 | 隠しモードの `K` は、選びがあっても「このまま」（空のチェンジ）を送る | ISSUE の表の「このまま（チェンジしない）」。画面では「このまま」と「チェンジする（N）」は 1 つのボタンで、選びの数で字が替わる（`CardTable.tsx`）。`Enter` はそのボタンと同じ（選びが 0 なら「このまま」） |
| D7 | キーで札を選んだ・手のカードを選んだ／外したときは、結果を読み上げる（「「5」を選びました」「ハートのAを選びました」） | ボタンなら、フォーカスのあるボタンの `aria-pressed` の変化が読まれる。キーではフォーカスが動かないので、何も読まれない。公開・再投票・次へ・チェンジの結果は、既存の読み上げ（`Results.tsx` の `results-effect-live`・`CardTable.tsx` の `ct-prompt` の `role="status"`）がボタンと同じく出る |
| D8 | 押しっぱなし（`repeat`）・既に他の処理が扱ったキー（`defaultPrevented`）は拾わない | `R` を押し続けて公開を何度も送らない。招待の QR を閉じる `Esc`（`packages/invite-ui/src/RoomHeader.tsx`）は `preventDefault` と `stopPropagation` をするので、隠しモードの「見積もりに戻る」と重ならない |
| D9 | `Enter` を譲る相手は、ボタン・リンク（`a[href]`）・`summary`・`[role="button"]` | どれも Enter で既定の動きを持つ |
| D10 | 札の番号は、隠しモードの手（5 枚）にも出す（1〜5） | 見積もりと同じ規則。手の SVG の外（ボタンの下端）に置く |
| D12 | **隠しモードの `Esc`（見積もりに戻る）は割り当てない**（まとめ役の決め。相談 3 への答え） | 1 キーでルームの全員のゲームが閉じるのは、誤操作の害が大きい。閉じるのはボタンだけにする。一覧にも載せない。これに伴い `ShortcutKey` から `escape` を外し、K-13・`close` の操作・関係する試験と変異を計画から外した（変異の番号は詰めない） |
| D11 | ☕ の読み上げの文は「コーヒー」と書く | ☕（U+2615）は base 層に無い。読み上げ専用の要素でも、字を描けば拡張の層を取りに行く |

### 1.3 ISSUE 本文との食い違い（実行して確かめた）

| ISSUE の記述 | 確かめた結果 |
|---|---|
| 見積もりの `Esc` で「選んだ札を取り消す（出す前）」 | 取り消しの操作が wire にも画面にも無く、札は押した時点で出る（D1） |
| 隠しモードの「チェンジ」と「このまま」 | 別のボタンではなく 1 つのボタン。選びが 0 なら「このまま」、1 以上なら「チェンジする（N）」（D6） |
| 「`?` は札の 1 枚」 | 合っている（`FIBONACCI_DECK` の 9 枚目）。`1` で出るのは値 `0`、`4` で出るのは値 `3`（位置で選ぶため。番号の表示が要る） |
| `EstimateItemField.tsx` は Enter で確定・Escape で取り消し | 合っている（`onKeyDown` の 2 分岐） |
| 画面に隠しモードの入口の検出は無い | 合っている（`git grep -n coffee -- apps/poker-web/src` は `card-label.ts` の 1 件だけ） |
| 隠しモードは遅延読み込み | 合っている（`RoomPage.tsx` の `lazy(() => import('../components/CardTable'))`）。2026-12-07 のビルドで、初回の塊 `index-*.js` は 287.04 kB、`CardTable-*.js` は 13.98 kB。テーブルの文言「チェンジするカードを選んでください」は `CardTable-*.js` にだけある |

## 2. 振る舞い（EARS）

### 見積もり

- **K-1** 近道が入で、見積もりの投票中に、参加者が `1`〜`9` を押したとき、システムはデッキのその位置（1 始まり）の札を、札のボタンを押したのと同じく出し、「「<札>」を選びました」と読み上げること。`0` は 10 枚目（☕）
- **K-2** 近道が入で、投票中に `R` を押したとき、システムは「票を公開する」のボタンと同じ操作を行うこと
- **K-3** 近道が入で、開票後に `V` を押したとき、システムは「再投票」のボタンと同じ操作を行うこと
- **K-4** 近道が入で、開票後に `N` を押したとき、システムは「次のアイテムへ」のボタンと同じ操作を、帯で選んだ点数を添えて行うこと
- **K-5** 押したキーの操作が、いまの状態でボタンとして押せないとき、システムは何も送らず、理由を読み上げること（表は §3.2）
- **K-6** 見学中の人が数字を押したとき、システムは札を出さず「見学中は投票できません」と読み上げること。`R`・`V`・`N` はボタンと同じく働くこと
- **K-7** 接続が開いていない（ボタンが押せない）間に近道を押したとき、システムは何も送らず「いまは操作できません（接続していません）」と読み上げること

### 隠しモード

- **K-8** 隠しモードの間、システムは見積もりの近道を止め、隠しモードの近道だけを働かせること
- **K-9** チェンジできる人が `1`〜`5` を押したとき、システムは手のその位置のカードを、カードのボタンを押したのと同じく選ぶ・外し、結果を読み上げること
- **K-10** チェンジできる人が `Enter` を押したとき、システムは「チェンジする（N）」（選びが 0 なら「このまま」）のボタンと同じ操作を行うこと
- **K-11** チェンジできる人が `K` を押したとき、システムは選びに依らず空のチェンジ（このまま）を送ること
- **K-12** 全員の手が開いた後に `A` を押したとき、システムは「もう一度」のボタンと同じ操作を行うこと
- **K-13** （欠番。隠しモードの `Esc` は割り当てない。D12）
- **K-14** 送った操作の返事を待つ間（ボタンが押せない間）に近道を押したとき、システムは何も送らず理由を読み上げること

### 共通

- **K-15** 文字の入力欄（`input`・`select`・`textarea`・contenteditable）にフォーカスがある間、開いた `<dialog>` がある間、Ctrl・Meta・Alt を押している間、IME の変換中、押しっぱなしの間は、システムは近道を働かせないこと
- **K-16** ボタン・リンクにフォーカスがあるとき、システムは `Enter` を近道として扱わず、その要素の既定の動きに任せること
- **K-17** 利用者が一覧の「キーで操作する」を切ったとき、システムはすべての近道を止め、札の番号と `aria-keyshortcuts` を外し、その選びを端末に覚えること。次に開いたときも切のままであること
- **K-18** 近道が入のとき、システムは札（見積もり 10 枚・隠しモードの手 5 枚）に位置の番号を小さく出し（`aria-hidden`）、札と操作のボタンに `aria-keyshortcuts` を付けること
- **K-19** 画面の「キーボード操作」のボタンで、いまの画面の近道の一覧と入・切の切り替えを開けること
- **K-20** 隠しモードの判定・文言・一覧の行は、隠しモードの遅延読み込みの塊にだけ入り、初回の塊に入らないこと

## 3. 作り

### 3.1 ファイルと層

層は `docs/guides/architecture.md` の対応表と `scripts/lib/layer-direction.mjs` の判定（名前と名指しの宣言）による。先例は `apps/track-web/src/keys.ts`（純粋）と `apps/track-web/src/hooks/use-track-keys.ts`（聞き手）。

| ファイル（新規は★） | 層 | 塊 | 持つもの |
|---|---|---|---|
| ★`src/shortcut-keys.ts` | web の純粋判断 | 初回 | `KeyInput`・`KeyContext`・`ShortcutKey`・`shortcutKeyOf(input, context)`・`isEditableTarget(el)`・`activatesOnEnter(el)` |
| ★`src/estimate-keys.ts` | web の純粋判断 | 初回 | `EstimateKeyState`・`EstimateKeyAction`・`estimateKeyAction(key, state)`・`deckKeyHint(index)`・`ESTIMATE_KEY_ROWS` |
| ★`src/keyboard-copy.ts` | web の純粋判断（文言） | 初回 | 一覧・切り替え・見積もりの理由の文言と `votedSpeech(card)` |
| ★`src/storage/keyboard-pref.ts` | web の端末 I/O（`WEB_IO_FILES` に名指し） | 初回 | `loadKeyboardEnabled(storage?)`・`saveKeyboardEnabled(enabled, storage?)` |
| ★`src/hooks/use-shortcut-keys.ts` | web の同期フック（名前の規則 `use…`。`document` に聞き手を付ける） | 初回 | `useShortcutKeys({ enabled, onKey })` |
| ★`src/components/KeyboardPanel.tsx`・★`src/components/keyboard.css` | web の画面 | 初回 | 開くボタン・一覧・切り替え。番号の見た目（`.card-face[data-key]::after`。番号は属性で持ち、文字の子要素にしない） |
| ★`src/card-table-keys.ts` | web の純粋判断 | **遅延**（`CardTable.tsx` だけが読む） | `TableKeyState`・`TableKeyAction`・`tableKeyAction(key, state)`・`TABLE_KEY_ROWS` |
| ★`src/card-table-key-copy.ts` | web の純粋判断（文言） | **遅延** | 隠しモードの行・理由の文言と `pickSpeech(card, picked)` |
| `src/components/CardHand.tsx` | web の画面 | 初回 | 任意の `keyHints?: boolean` で番号と `aria-keyshortcuts` |
| `src/pages/RoomPage.tsx` | web の画面 | 初回 | 入・切の状態・聞き手・読み上げの要素・帯の `aria-keyshortcuts`・一覧・`CardTable` への `keyboard` |
| `src/components/CardTable.tsx`・`CardTable.css` | web の画面 | 遅延 | 任意の `keyboard?: TableKeyboard` で聞き手・番号・一覧 |
| `scripts/lib/layer-direction.mjs` | 検査 | — | `WEB_IO_FILES` の末尾に `apps/poker-web/src/storage/keyboard-pref.ts` を 1 行 |

**`index.css` は触らない**（31 本の変異パッチが壊す。§9）。番号の見た目は `keyboard.css`（`CardHand.tsx` と `KeyboardPanel.tsx` が import）と `CardTable.css` に置く。

### 3.2 純粋関数の形

```ts
// src/shortcut-keys.ts
export interface KeyInput {
  readonly key: string; readonly ctrlKey: boolean; readonly metaKey: boolean; readonly altKey: boolean;
  readonly isComposing: boolean; readonly keyCode: number; readonly repeat: boolean; readonly defaultPrevented: boolean;
}
export interface KeyContext {
  readonly editable: boolean;        // input・select・textarea・contenteditable
  readonly dialogOpen: boolean;      // 開いた <dialog> がある
  readonly onActivator: boolean;     // フォーカスが Enter で既定の動きを持つ要素（D9）
}
export type ShortcutKey = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | 'r' | 'v' | 'n' | 'k' | 'a' | 'enter';
export function shortcutKeyOf(input: KeyInput, context: KeyContext): ShortcutKey | null;
```

- 拾わない: `editable`・`dialogOpen`・修飾キー・`repeat`・`defaultPrevented`・`isComposing`・`keyCode === 229`。`Enter` は `onActivator` のとき拾わない
- 字は `key` で見る（`code` は見ない）。英字は小文字にそろえる（CapsLock・Shift の `R`）。`Escape` は割り当てないので拾わない（D12）。数字はテンキーも同じ `key` になる。Shift つきの数字は記号になるので拾わない

```ts
// src/estimate-keys.ts
export interface EstimateKeyState {
  readonly phase: 'absent' | 'voting' | 'revealed' | 'table'; // absent = 入室前・ルームなし
  readonly offline: boolean;
  readonly spectating: boolean;
}
export type EstimateKeyAction =
  | { readonly type: 'vote'; readonly card: Card }
  | { readonly type: 'reveal' } | { readonly type: 'revote' } | { readonly type: 'next' }
  | { readonly type: 'refuse'; readonly reason: string };
export function estimateKeyAction(key: ShortcutKey, state: EstimateKeyState): EstimateKeyAction | null;
export function deckKeyHint(index: number): string | null; // 0..8 → '1'..'9'、9 → '0'、それ以外 null
```

| キー | absent・table | offline（voting・revealed） | voting | revealed |
|---|---|---|---|---|
| `1`〜`9`・`0` | null | 拒む: 接続 | 見学中は拒む: 見学／それ以外は `vote`（`FIBONACCI_DECK[i]`。`0` は i = 9） | 拒む: 「公開のあとはカードを選べません」 |
| `r` | null | 拒む: 接続 | `reveal` | 拒む: 「もう公開しています」 |
| `v` | null | 拒む: 接続 | 拒む: 「まだ公開していません」 | `revote` |
| `n` | null | 拒む: 接続 | 拒む: 「まだ公開していません」 | `next` |
| `k`・`a`・`enter` | null | null | null | null |

```ts
// src/card-table-keys.ts（遅延の塊）
export interface TableKeyState {
  readonly shown: boolean;        // 全員の手が開いた
  readonly player: boolean;       // 自分の手がある（yourHand !== null）
  readonly canExchange: boolean;  // CardTable の canExchange と同じ式
  readonly offline: boolean;      // CardTable の disabled
  readonly waiting: boolean;      // 送った操作の返事を待つ（sentFor === stateKey）
  readonly picks: readonly number[];
}
export type TableKeyAction =
  | { readonly type: 'toggle'; readonly index: number } | { readonly type: 'exchange' } | { readonly type: 'keep' }
  | { readonly type: 'again' } | { readonly type: 'refuse'; readonly reason: string };
export function tableKeyAction(key: ShortcutKey, state: TableKeyState): TableKeyAction | null;
```

判定の順: 対象外のキー（`6`〜`9`・`0`・`r`・`v`・`n`）は null → `offline` は「いまは操作できません（接続していません）」→ `waiting` は「結果を待っています」→ キーごと:

| キー | 拒む条件と理由（上から） | 操作 |
|---|---|---|
| `1`〜`5`・`enter`・`k` | `shown`: 「全員の手が開きました」／`!player`: 「この手には加わっていません」／`!canExchange`: 「チェンジは済んでいます」 | `toggle`（i = 数字 − 1）・`exchange`（選んだ位置。0 個なら「このまま」と同じ）・`keep` |
| `a` | `!shown`: 「全員の手が開いてから押せます」 | `again` |

### 3.3 聞き手のフック

```ts
// src/hooks/use-shortcut-keys.ts
export function useShortcutKeys(options: { enabled: boolean; onKey: (key: ShortcutKey) => boolean }): void;
```

- `document` の `keydown`（泡立ちの段）に 1 つだけ付け、最新の `options` は ref から読む（描き直すたびに付け外ししない。track-web と同じ）
- `KeyContext` は `event.target`（Element でなければ body と同じ扱い）から作る: `editable = isEditableTarget(target)`・`onActivator = activatesOnEnter(target)`・`dialogOpen = document.querySelector('dialog[open]') !== null`
- `enabled` が偽なら何もしない。`onKey` が真を返したら（操作した・拒んで読み上げた）`event.preventDefault()` する（数字・英字の既定の動きは無いが、`Enter`・`Escape` をほかへ回さない）
- RoomPage と CardTable の 2 か所で使う。見積もりの判定は隠しモードの間 null を返すので、同じキーを 2 回扱わない

### 3.4 RoomPage の配線

- `const [keyboardOn, setKeyboardOn] = useState(() => loadKeyboardEnabled())`。切り替えで `saveKeyboardEnabled` を呼ぶ（書けなくても画面の状態は替える。知らせない）
- 読み上げ: `const [keyNotice, setKeyNoticeState] = useState({ text: '', seq: 0 })`（文と通し番号）。`<p className="ui-visually-hidden key-notice" role="status"><span key={keyNotice.seq}>{keyNotice.text}</span></p>` を `<ErrorNote>` の直後に置く。拒んだときは理由、札を出したときは `votedSpeech(card)`、そのほかの操作では空に戻す。CardTable へも同じ `setKeyNotice(text)`（`seq` を 1 足して文を替える）を `announce` として渡す
  - 同じ文が続くと、DOM が変わらないので読み上げ器はどれも読まない（前の回と同じ札を出す・`R` を 2 回、で再現した。2026-12-07 のレビュー）。押すたびに `seq` が進み、`<span>` が付け直される（見える文は同じ）。隠しモードの `announce` も同じ関数を通るので同じ
- `useShortcutKeys` は**早い return（ルームなし・入室待ち）より前**で呼ぶ（フックの順を保つ）。`phase` は `snapshot` が無い・ルームが違う・`room-not-found` なら `absent`、`snapshot.table` があれば `table`
- 操作の割り当ては、ボタンと同じ関数: `vote` → `sync.vote(card)`、`reveal` → `sync.reveal()`、`revote` → `sync.revote()`、`next` → `nextItemRef.current?.()`
- `nextItemRef`（`useRef<(() => void) | null>(null)`）: `RevealedDock` に渡し、帯は「次のアイテムへ」の `onClick` と同じ関数（点数を送って空へ戻す）を `useEffect` で入れ、外れるときに `null` へ戻す
- 帯のボタンへ `keyHints` のとき `aria-keyshortcuts`（公開 `R`・再投票 `V`・次へ `N`）。`CardHand` へ `keyHints={keyboardOn}`
- 一覧（`KeyboardPanel`）は、隠しモードでないとき、`EstimateLogFoot` の後・帯の前に置く（帯は `.room-main` の最後の子のまま）
- `CardTable` へ `keyboard={{ enabled: keyboardOn, onToggle, announce }}`

### 3.5 CardTable の配線（遅延の塊）

- 新しい任意の prop `keyboard?: { enabled: boolean; onToggle: () => void; announce: (text: string) => void }`。無ければ聞き手も一覧も番号も無い（既存のテストは変えない）
- 聞き手は `useShortcutKeys({ enabled: keyboard?.enabled ?? false, onKey })`。`onKey` は `tableKeyAction` の結果を、ボタンと同じ道で行う: `toggle(i)`（読み上げ `pickSpeech`）・`once(() => onExchange(picks))`・`once(() => onExchange([]))`・`once(onDealAgain)`・`once(onClose)`。**`once` を通す**ので、返事を待つ間の 2 回目は送られない（既存の m547・m550 が守る封鎖をキーでも使う）
- 番号: 選べる手のボタンに `data-key={String(i + 1)}`（CSS の `.ct-pick[data-key]::after` が描く。文字の子要素にしない。札のボタンの `textContent` が変わると、`textContent` で札を見分ける既存の E2E〔`e2e/support/buttons.ts`〕が落ちるため。2026-12-07 のレビュー）と `aria-keyshortcuts={String(i + 1)}`。操作のボタンに `Enter`・`K`・`A`（「このまま／チェンジする」のボタンは `Enter K`）
- 一覧は `.ct-actions` の後に `<KeyboardPanel rows={TABLE_KEY_ROWS} … />`

### 3.6 文言（2026-12-07 に `outsideBase` で 31 件すべて base 層に収まると実測）

| 定数 | 字 | 置き場 |
|---|---|---|
| 開くボタン・一覧の見出し | キーボード操作 | `keyboard-copy.ts` |
| 切り替え（`aria-pressed`） | キーで操作する | 同上 |
| 一覧の注記 | 入力の欄にいる間と、ダイアログが開いている間は使えません。 | 同上 |
| 見積もりの行 | `1〜9・0` カードを選ぶ（前から順に）／`R` 票を公開する／`V` 再投票／`N` 次のアイテムへ | 同上（`ESTIMATE_KEY_ROWS`。操作の字は既存の定数 `NEXT_ITEM`・`REVOTE` を使う） |
| 理由 | いまは操作できません（接続していません）／見学中は投票できません／公開のあとはカードを選べません／もう公開しています／まだ公開していません | 同上 |
| 札を出した | 「<札>」を選びました（☕ は「コーヒー」） | 同上（`votedSpeech`） |
| 隠しモードの行 | `1〜5` チェンジするカードを選ぶ・外す／`Enter` 選んだカードでチェンジする（選ばなければこのまま）／`K` このまま／`A` もう一度 | `card-table-key-copy.ts` |
| 隠しモードの理由 | チェンジは済んでいます／この手には加わっていません／全員の手が開いてから押せます／全員の手が開きました／結果を待っています（接続は見積もりと同じ字を写しで持つ） | 同上 |
| 手のカード | <カードの読み上げ>を選びました／<カードの読み上げ>を外しました | 同上（`pickSpeech`。読み上げは `cardSpeech`） |

使わない字（base 層に無いと実測）: 近・左・文・確・認・働・飾・緒・応・答・返・事・送・☕・⌘（**2026-12-08 に「近・文・確・返・事・送」は base 層へ足した**。この一覧は当時の記録。poker の文言で戻したのは D2 の「近」だけ）。`card-table-copy.ts` の注記にある 札・枚・配・着・届・勝 も使わない。

### 3.7 端末の保存

- 鍵 `tasuki.poker.keyboard`・版つき（`@tasuki/web-kit/device` の `readVersionedList`・`writeVersionedList`）。形は `{ version: 1, items: ['off'] }`（項は `'on'` か `'off'` の 1 語。先頭だけを読む）
- 読めない（保存先なし・壊れている・先の版・知らない値）ときは既定の **入**。読めない保存は上書きしない（`apps/dice-web/src/storage/stage-quality.ts` と同じ契約）
- 個人情報を含まない（原則 XI）

## 4. 実装計画（実装役は上から順に進める）

共通の決まり: 作業ツリーは `/home/vscode/wt/743`。コマンドの前に `PATH=/home/vscode/.local/node-v26.13.1-linux-x64/bin:$PATH` を付ける。
テストは Red（先に書いて落ちるのを見る）→ Green → 整える。テスト名は利用者から見た結果を述べ、識別番号・関数名・「呼ばれる」を入れない。本体は `// Given` `// When` `// Then`（`docs/adr/0006`）。
変異は `docs/guides/procedures/mutations.md` の手順（壊す前に `git add`・パッチを作る・`git apply -R` で戻す・`--id` で「検出」を見る）。宣言は `scripts/lib/mutation-declarations/apps-poker-web.mjs` の末尾、帯の文言は同じファイルの冒頭に `RESERVED_4100_4149` を 1 つ足す（「**対応表より後に足した変異。** 4100〜4149 は #743（poker のキーボード操作）に割り当てた範囲。」）。`note` は「#743。<壊れると利用者に何が起きるか>」。

検査のコマンド（2026-12-07 に実在と所要時間を確かめた）:

- 単体: `pnpm -C /home/vscode/wt/743/apps/poker-web test`（40 ファイル 451 件・7.5 秒）
- 型: `pnpm -C /home/vscode/wt/743/apps/poker-web typecheck`（3.3 秒）
- lint: `pnpm -C /home/vscode/wt/743/apps/poker-web lint`（2.4 秒）
- ビルド: `pnpm -C /home/vscode/wt/743/apps/poker-web build`（1.2 秒）
- 変異 1 件: `cd /home/vscode/wt/743 && node scripts/mutation-check.mjs --id <ID>`（m547 で 5.8 秒。作業ツリーが clean で動く）

### Task 1: 押したキーを近道の語に直す

- 触る: ★`apps/poker-web/src/shortcut-keys.ts`・★`apps/poker-web/tests/shortcut-keys.test.ts`
- Red（`describe('押したキーを近道に直す')`）:
  - 「Given 何も押していない / When r・R・V・n を押す / Then 小文字の近道になる」→ `'r'`・`'r'`・`'v'`・`'n'`
  - 「Given 数字 / When 0〜9 を押す / Then 同じ数字の近道になる」
  - 「Given Escape / When 押す / Then 拾わない（割り当てがない）」
  - 「Given Ctrl・Meta・Alt のどれかを押している / When r を押す / Then 拾わない」→ `null`（3 通り）
  - 「Given 変換中（isComposing か keyCode 229） / When 1 を押す / Then 拾わない」
  - 「Given 押しっぱなし / When r が繰り返し届く / Then 拾わない」
  - 「Given ほかの処理が既定の動きを止めた / When r が届く / Then 拾わない」
  - 「Given 入力欄にいる / When r を押す / Then 拾わない」・「Given ダイアログが開いている / When r を押す / Then 拾わない」
  - 「Given ボタンにいる / When Enter を押す / Then 拾わず、r は拾う」
  - 「Given 本文にいる / When Enter を押す / Then 拾う」
  - 「Given Shift と 1 で ! が届く / When 押す / Then 拾わない」・「Given 割り当てのない字 / When x を押す / Then 拾わない」
  - 要素の判定（jsdom で要素を作る）: 「Given input・select・textarea・contenteditable の中・contenteditable="false" / When 字を入れる要素かを見る / Then 前の 4 つは真・最後は偽」、「Given button・a[href]・summary・role="button"・href の無い a・div / When Enter を譲るかを見る / Then 前の 4 つは真・後の 2 つは偽」
- 実装: §3.2
- 検査: 単体・型・lint
- 変異（守るテストはすべて `tests/shortcut-keys.test.ts`）:
  - 4100 `m4100-poker-keys-ctrl-passes.patch`「修飾キーの判定から Ctrl を外す」
  - 4101 `m4101-poker-keys-ime-229-passes.patch`「変換中の判定から keyCode 229 を外す」
  - 4102 `m4102-poker-keys-editable-passes.patch`「入力欄にいるときも近道を拾う」
  - 4103 `m4103-poker-keys-dialog-passes.patch`「ダイアログが開いているときも近道を拾う」
  - 4104 `m4104-poker-keys-enter-on-button.patch`「ボタンにいるときの Enter も近道として拾う」
  - 4105 `m4105-poker-keys-repeat-passes.patch`「押しっぱなしのキーも拾う」
- コミット: `feat(poker): turn key presses into shortcut keys (#743)`

### Task 2: 見積もりの文言

- 触る: ★`apps/poker-web/src/keyboard-copy.ts`・★`apps/poker-web/tests/keyboard-copy-fits-font-base.test.ts`
- Red:
  - 「Given 見積もりのキー操作の全文言・行・札を出した読み上げ / When 常用の層の範囲に当てる / Then 外れる字は無い」（定数を `Object.values` で集め、行の字と `votedSpeech` を全 10 枚ぶん足す。対照に「定数が 8 つ以上」）
  - 「Given 文言 / When 読む / Then 設計で決めた値である」（§3.6 の字。`votedSpeech` は `5`・`?`・☕ で「「5」を選びました」「「?」を選びました」「「コーヒー」を選びました」）
- 実装: §3.6 の見積もりの分（行は `{ keys: string; label: string }` の読み取り専用の配列）
- 検査: 単体・型・lint
- 変異: なし（文言の値の試験。字を変える変異は等価に近く、Task 3 以降の試験が字の取り違えを拾う）
- コミット: `feat(poker): add the keyboard copy for estimates (#743)`

### Task 3: 見積もりの判定

- 触る: ★`apps/poker-web/src/estimate-keys.ts`・★`apps/poker-web/tests/estimate-keys.test.ts`
- Red（§3.2 の表を 1 行ずつ）:
  - 「Given 投票中 / When 1〜9・0 を押す / Then デッキの前から順の札を出す（0 は 10 枚目の ☕）」（`1` → 値 0・`4` → 値 3・`9` → ?・`0` → ☕）
  - 「Given 投票中の見学者 / When 5 を押す / Then 札を出さず、見学中は投票できないと伝える」
  - 「Given 投票中の見学者 / When R を押す / Then 公開する」
  - 「Given 開票後 / When 3 を押す / Then 公開のあとは選べないと伝える」
  - 「Given 開票後 / When R を押す / Then もう公開していると伝える」・「Given 投票中 / When V・N を押す / Then まだ公開していないと伝える」
  - 「Given 開票後 / When V・N を押す / Then 再投票・次へになる」
  - 「Given 接続が切れている / When 5・R・V・N を押す / Then 送らず、接続していないと伝える」
  - 「Given 隠しモード・入室前 / When 5・R を押す / Then 何もしない」
  - 「Given 見積もり / When K・A・Enter を押す / Then 何もしない」
  - 「Given 札の位置 / When 番号を引く / Then 1〜9 と 0、範囲の外は無し」
- 実装: §3.2
- 検査: 単体・型・lint
- 変異（守るテスト `tests/estimate-keys.test.ts`）:
  - 4106 `m4106-poker-keys-zero-is-first.patch`「0 のキーを 10 枚目でなく 1 枚目にする」
  - 4107 `m4107-poker-keys-spectator-votes.patch`「見学中でも数字で札を出す」
  - 4108 `m4108-poker-keys-reveal-twice.patch`「開票後の R でも公開を送る」
  - 4109 `m4109-poker-keys-offline-sends.patch`「接続が切れていても送る」
  - 4110 `m4110-poker-keys-estimate-in-table.patch`「隠しモードの間も見積もりのキーが働く」
- コミット: `feat(poker): decide what estimate shortcut keys do (#743)`

### Task 4: 入・切を端末に覚える

- 触る: ★`apps/poker-web/src/storage/keyboard-pref.ts`・★`apps/poker-web/tests/keyboard-pref.test.ts`・`scripts/lib/layer-direction.mjs`（`WEB_IO_FILES` の末尾、dice の行の後に `// #743: poker のキーボード操作の入・切の端末への保存（`@tasuki/web-kit/device` の `localStorage`）` と 1 行）
- Red（保存先は試験の中で作る `Storage` の偽物を渡す。dice の `stage-quality` の試験と同じ形）:
  - 「Given 何も覚えていない / When 読む / Then 入」
  - 「Given 切を覚えた / When 読み直す / Then 切」・「Given 入に戻した / When 読み直す / Then 入」
  - 「Given 壊れた保存・先の版・知らない値 / When 読む / Then 入」
  - 「Given 読めない保存 / When 書く / Then 上書きせず失敗を返す」
  - 「Given 保存先が無い / When 読む・書く / Then 入・失敗」
- 実装: §3.7
- 検査: 単体・型・lint・`cd /home/vscode/wt/743 && node scripts/audit-dependency-direction.mjs`（3 秒。「層の向きの違反は 0 件」）。宣言を足さずに流すと違反が出ることを先に見る（壊して確かめる）
- 変異（守るテスト `tests/keyboard-pref.test.ts`）:
  - 4111 `m4111-poker-keyboard-pref-ignores-off.patch`「覚えた切を読まず入にする」
  - 4112 `m4112-poker-keyboard-pref-overwrites-unreadable.patch`「読めない保存を上書きする」
- コミット: `feat(poker): remember whether keyboard shortcuts are on (#743)`

### Task 5: 聞き手のフック

- 触る: ★`apps/poker-web/src/hooks/use-shortcut-keys.ts`・★`apps/poker-web/tests/use-shortcut-keys.test.tsx`
- Red（試験の中の小さな部品でフックを使い、`fireEvent.keyDown` を `document.body`・入力欄・ボタンへ）:
  - 「Given 入 / When 本文で r を押す / Then 近道が届き、既定の動きを止める」
  - 「Given 切 / When r を押す / Then 何も届かない」
  - 「Given 開いた dialog がある / When r を押す / Then 何も届かない」
  - 「Given 入力欄にいる / When r を押す / Then 何も届かない」
  - 「Given 扱わなかった近道 / When 押す / Then 既定の動きを止めない」
  - 「Given 描き直しで入から切へ / When r を押す / Then 何も届かない」（ref で最新を読むこと）
  - 「Given 部品を外した / When r を押す / Then 何も届かない」（聞き手を外すこと）
- 実装: §3.3
- 検査: 単体・型・lint
- 変異（守るテスト `tests/use-shortcut-keys.test.tsx`）:
  - 4113 `m4113-poker-keys-hook-ignores-enabled.patch`「切でも近道を届ける」
  - 4114 `m4114-poker-keys-hook-no-dialog-check.patch`「開いた dialog を見ずに近道を届ける」
- コミット: `feat(poker): listen for shortcut keys on the document (#743)`

### Task 6: 札の番号

- 触る: `apps/poker-web/src/components/CardHand.tsx`・★`apps/poker-web/src/components/keyboard.css`・★`apps/poker-web/tests/card-hand-keys.test.tsx`
- Red:
  - 「Given 近道が入 / When 手札を描く / Then 10 枚に 1〜9・0 の番号が出て、読み上げからは隠れ、札に近道のキーが付く」（`.card-face` の `data-key`・`aria-keyshortcuts`。札のボタンの `textContent` は値だけ）
  - 「Given 近道が入 / When 札の読み上げ名を見る / Then 札の値だけで番号を含まない」（`getByRole('button', { name: '5' })` が 1 つ）
  - 「Given 近道が切か指定なし / When 描く / Then 番号も近道のキーも無い」
- 実装: `keyHints?: boolean`（既定は偽）。番号は `deckKeyHint(i)`。CSS は札の右下（`position: absolute; bottom: 5px; right: 7px`）。字の大きさは隅のピップと同じ `0.6rem` で、同じ行に `/* scale-exempt: 札の隅の番号。左上のピップ（packages/ui の card.css）と同じ大きさ */`。色は `var(--coal-soft)`。`pointer-events: none`
- 検査: 単体・型・lint・`node --test /home/vscode/wt/743/packages/ui/tests/typography-scale.test.mjs`（CSS の字の大きさの検査。アプリの CSS も読む）
- 変異: 4115 `m4115-poker-card-key-shown-when-off.patch`「近道が切でも札に番号を出す」（守る `tests/card-hand-keys.test.tsx`）
- コミット: `feat(poker): show position numbers on cards when shortcuts are on (#743)`

### Task 7: 一覧と切り替え

- 触る: ★`apps/poker-web/src/components/KeyboardPanel.tsx`・★`apps/poker-web/tests/keyboard-panel.test.tsx`（`keyboard.css` に一覧の見た目を足す）
- 形: `KeyboardPanel({ rows, enabled, onToggle }: { rows: readonly { keys: string; label: string }[]; enabled: boolean; onToggle: () => void })`。開くボタン（`ui-button ui-button--quiet ui-button--sm`・`aria-expanded`・`aria-controls`）と、開いたときだけ描く区画（見出し・`<dl>` の行・注記・切り替えのボタン `aria-pressed`）
- Red:
  - 「Given 閉じている / When 開くボタンを押す / Then 一覧と切り替えが出て、ボタンが開いた状態を示す」
  - 「Given 開いている / When 行を読む / Then 渡した行のキーと操作が並ぶ」
  - 「Given 入 / When 切り替えを押す / Then 切り替えを知らせ、押された状態が入を示す」（`aria-pressed` は `enabled` を映す）
- 検査: 単体・型・lint
- 変異: 4116 `m4116-poker-keyboard-toggle-pressed-fixed.patch`「切り替えの押された状態をいつも真にする」（守る `tests/keyboard-panel.test.tsx`）
- コミット: `feat(poker): add the keyboard shortcuts panel (#743)`

### Task 8: 見積もりの画面への配線

- 触る: `apps/poker-web/src/pages/RoomPage.tsx`・★`apps/poker-web/tests/room-page-keyboard.test.tsx`
- Red（`room-page-estimate.test.tsx` の `snapshot`・`makeSync` の形を写す。`beforeEach` で `localStorage` の `tasuki.poker.keyboard` を消す）:
  - 「Given 投票中 / When 5 を押す / Then 5 番目の札（5）を出し、選んだと読み上げる」
  - 「Given 投票中 / When R を押す / Then 票を公開する」
  - 「Given 開票後に点数 5 を選んだ / When N を押す / Then 点数 5 を添えて次のアイテムへ進む」
  - 「Given 開票後 / When V を押す / Then 再投票する」
  - 「Given 開票後 / When R を押す / Then 何も送らず、もう公開していると読み上げる」
  - 「Given アイテム名の欄に入力中 / When r を押す / Then 公開しない」
  - 「Given 一覧で切った / When 5 を押す / Then 札を出さず、番号が消え、次に開いても切のまま」（描き直しで `localStorage` から読まれること）
  - 「Given 近道が入 / When 帯を見る / Then 公開・再投票・次へのボタンに近道のキーが付く」
  - 「Given 隠しモード / When 5・R を押す / Then 見積もりの操作を送らない」（`room-page-card-table.test.tsx` の `table` の形を写す）
- 実装: §3.4。`RevealedDock` に `nextItemRef` を足す差分は最小にする（帯の `onClick` を名前のある関数にし、同じ関数を ref に入れる）
- 検査: 単体・型・lint。**既存の変異パッチ 18 本（§9）の `git apply --check`** を流し、当たらないものを作り直す
- 変異（守るテスト `tests/room-page-keyboard.test.tsx`）:
  - 4117 `m4117-poker-keys-next-drops-points.patch`「N で次へ進むとき点数を添えない」（`nextItemRef` へ入れる関数を `sync.nextItem(null)` にする）
  - 4118 `m4118-poker-keys-refusal-silent.patch`「拒んだ理由を読み上げに出さない」
  - 4119 `m4119-poker-keys-enabled-ignored.patch`「RoomPage が切を聞き手へ渡さない」（`enabled: true` に固定）
  - 4120 `m4120-poker-keys-toggle-not-saved.patch`「切り替えを端末に覚えない」
- コミット: `feat(poker): wire keyboard shortcuts into the estimate screen (#743)`

### Task 9: 隠しモードの判定と文言（遅延の塊）

- 触る: ★`apps/poker-web/src/card-table-keys.ts`・★`apps/poker-web/src/card-table-key-copy.ts`・★`apps/poker-web/tests/card-table-keys.test.ts`・`apps/poker-web/tests/keyboard-copy-fits-font-base.test.ts`（隠しモードの文言の `it` を足す）
- Red（§3.2 の表を 1 行ずつ）:
  - 「Given チェンジできる / When 1〜5 を押す / Then その位置を選ぶ・外す」・「Given チェンジできる / When 6〜9・0 を押す / Then 何もしない」
  - 「Given チェンジできる / When Enter・K を押す / Then チェンジ・このまま」
  - 「Given チェンジ済み / When 1・Enter・K を押す / Then 済んでいると伝える」
  - 「Given 手に加わっていない / When 1 を押す / Then 加わっていないと伝える」
  - 「Given 開く前 / When A を押す / Then 開いてから押せると伝える」・「Given 開いた後 / When A・1 を押す / Then もう一度・開いたと伝える」
  - 「Given 返事を待っている / When A・1 を押す / Then 送らず、待っていると伝える」
  - 「Given 接続が切れている / When A を押す / Then 送らず、接続していないと伝える」
  - 「Given 隠しモード / When R・V・N を押す / Then 何もしない」
  - 文言: 「Given 隠しモードのキー操作の全文言・行・カードの読み上げ / When 常用の層の範囲に当てる / Then 外れる字は無い」
- 実装: §3.2・§3.6。**`card-table-keys.ts` と `card-table-key-copy.ts` を `CardTable.tsx` 以外から import しない**（初回の塊へ入る）
- 検査: 単体・型・lint
- 変異（守るテスト `tests/card-table-keys.test.ts`）:
  - 4121 `m4121-poker-table-keys-pick-after-exchange.patch`「チェンジ済みでも数字で選びを変える」
  - 4122 `m4122-poker-table-keys-again-before-shown.patch`「開く前の A で配り直しを送る」
  - 4123 `m4123-poker-table-keys-ignore-waiting.patch`「返事を待つ間も送る」
  - 4124 `m4124-poker-table-keys-six-picks.patch`「6 のキーで手の外（6 番目）を選ぶ」
- コミット: `feat(poker): decide what card table shortcut keys do (#743)`

### Task 10: 隠しモードの画面への配線

- 触る: `apps/poker-web/src/components/CardTable.tsx`・`apps/poker-web/src/components/CardTable.css`・`apps/poker-web/src/pages/RoomPage.tsx`（`keyboard` を渡す 1 行）・★`apps/poker-web/tests/card-table-keyboard.test.tsx`
- Red（`card-table.test.tsx` の `renderTable`・`exchanging` の形を写し、`keyboard` を渡す）:
  - 「Given 配られた / When 1 と 4 を押して Enter / Then 選んだ 2 つの位置でチェンジを送り、選びを読み上げる」
  - 「Given 配られた / When 2 を押して K / Then 空のチェンジを送る」
  - 「Given 配られた / When Enter を 2 回押す / Then 返事が来るまで 2 回目は送らない」
  - 「Given 開いた / When A / Then もう一度を送る」
  - 「Given 近道が入 / When 手を描く / Then 5 枚に 1〜5 の番号と近道のキーが付く」
  - 「Given keyboard を渡さない / When 1 を押す / Then 何もしない」（既存の使い方を壊さない）
  - 「Given ボタンにいる / When Enter / Then 近道ではなくそのボタンが働く」（フォーカスした「見積もりに戻る」で Enter → `onExchange` は呼ばない側を見る。ボタンのクリックは jsdom では起きないので、近道として送られないことだけを見る）
- 実装: §3.5
- 検査: 単体・型・lint。既存の変異パッチ m547・m550 の `git apply --check`（当たらなければ作り直す）
- 変異（守るテスト `tests/card-table-keyboard.test.tsx`）:
  - 4125 `m4125-poker-table-enter-sends-empty.patch`「Enter で選んだ位置でなく空のチェンジを送る」
  - 4126 `m4126-poker-table-keys-bypass-lock.patch`「キーの送信で封鎖（once）を通さない」
- コミット: `feat(poker): wire keyboard shortcuts into the card table (#743)`

### Task 11: 初回の塊を増やさないことを確かめる

- 流す: `pnpm -C /home/vscode/wt/743/apps/poker-web build`
- 見る: 出力の `index-*.js` と `CardTable-*.js` の大きさ（基準は 2026-12-07 の 287.04 kB・13.98 kB）。`grep -l "チェンジするカードを選ぶ・外す" -r /home/vscode/wt/743/apps/poker-web/dist/assets` が `CardTable-*.js` の 1 件だけであること。`grep -l "キーで操作する"` は `index-*.js` にあること（対照）
- 書く: 結果をこの文書の §11 に足す（初回の塊の増分は見積もりの分の文言と判定。隠しモードの分の字が入っていないこと）
- コミット: `docs(poker): record the bundle split for keyboard shortcuts (#743)`

### Task 12: E2E（実装役が書き、まとめ役が流す）

- 触る: ★`e2e/specs/poker-keyboard.spec.ts`（§5）。`e2e/support/poker.ts` の `createRoom`・`chooseCard`・`turnRecordingOn` を使い、既存の spec は変えない
- 検査: `pnpm -C /home/vscode/wt/743/e2e typecheck`・`pnpm -C /home/vscode/wt/743/e2e lint`・`pnpm -C /home/vscode/wt/743/e2e exec vitest run tests/spec-tags.test.ts`（タグの書き方を見る単体。e2e の単体の全件はポートや子プロセスを扱うものを含むので、ここでは流さない）。spec の実行（`pnpm e2e`）はまとめ役
- コミット: `test(poker): add e2e for keyboard shortcuts (#743)`

### Task 13: 変異の棚卸し

- 全パッチの当たり: `cd /home/vscode/wt/743 && node --test scripts/mutation-check.test.mjs`（2026-12-07 に 39 件・約 2 分）の「宣言した変異が当たること」が通る
- 足した 34 件（4100〜4133。うち 4127〜4133 はレビューの直しで足した）を `--id 4100,4101,…,4133` でまとめて流し、すべて「検出」
- 作り直した既存の変異があれば、番号を §9 と PR 本文に書く
- コミット: 宣言とパッチは各 Task で入れる。ここで直したものだけ `test(poker): rebuild mutations broken by keyboard shortcuts (#743)`

## 5. E2E と実画面

### `e2e/specs/poker-keyboard.spec.ts`（タグ無し・`local` 専用）

2 つ目の文脈を使う確認ではないが、隠しモードを含み本番の枠を使うので、`poker-card-table.spec.ts` と同じくタグを付けない。

1. 「Given 2 人のルーム / When 数字・R・V・N をキーで押す / Then 札が出て、公開・再投票・次のアイテムへが進む」
   - `5` → 「5」の札が `aria-pressed="true"`。札に `1`〜`0` の番号が見える
   - `r` → 結果の区画。`v` → 投票中に戻る。もう一度 `5`・`r` の後 `n` → 投票中（次のアイテム）
2. 「Given 記録が入でアイテム名を入力中 / When r を打つ / Then 公開されず、欄に r が入る」
3. 「Given 一覧で切った / When 5 を押して、再読み込みしてもう一度押す / Then どちらも札は出ず、番号も無い」
4. 「Given ☕ で隠しモードに入る / When 1・4・Enter・A をキーで押す / Then チェンジ・もう一度が進む。Escape を押しても閉じない」（入口の手順は `0` と `r`・`v` のキーで行う）
5. 「Given ルームに入った直後 / When 隠しモードに入る前 / Then `CardTable-*.js` を取りに行っていない」（`page.on('request')` で記録。入った後に取りに行くことを対照に見る）

### 実画面で確かめる項目（まとめ役が `docs/guides/procedures/live-check.md` で）

- 320px・768px・1280px で、札の番号が札の値・左上のピップ・選んだ札の持ち上がりと重ならない。隠しモードの手でも同じ
- 「キーボード操作」の一覧を開いた状態で、帯（dock）が一覧の末尾を覆わない
- スクリーンリーダー（手元に無ければ Chromium のアクセシビリティツリー）で、札の名前が値だけで、`aria-keyshortcuts` が付く
- 招待の QR を開いて `Esc` で閉じたとき、隠しモードが閉じない（隠しモードは `Esc` を拾わない）
- 動きを減らす設定で、番号の表示に動きが無い

## 6. 検証の実行時間の見積もり

基準は 2026-12-07 にこの作業ツリーで測った値。想定の 2 倍を超えたら、まとめ役へ知らせる。

| 検証 | 1 回 | 回数 | 計 |
|---|---|---|---|
| poker-web の単体（`test`） | 7.5 秒（足して約 9 秒の見込み） | Red と Green で各 Task 2〜4 回 × 10 Task | 約 5 分 |
| 型・lint | 3.3 秒・2.4 秒 | 各 Task 2 回 | 約 2 分 |
| ビルド | 1.2 秒 | Task 11 で 1 回 | 数秒 |
| 依存の向きの監査 | 3.1 秒 | Task 4 で 2 回 | 数秒 |
| テストの構造の監査（`node scripts/audit-structure.mjs`） | 10.9 秒 | 最後に 1 回 | 11 秒 |
| 変異 1 件（`--id`） | 約 6 秒（m547 で 5.8 秒。新しい試験はもう少し重い見込み） | 27 件 × 1〜2 回 | 3〜6 分 |
| 既存のパッチの `git apply --check` | 1 本 1 秒未満 | RoomPage 18 本・CardTable 2 本・layer-direction 28 本 | 1 分 |
| 変異の自己テスト | 約 2 分（118 秒） | Task 13 で 1〜2 回 | 2〜4 分 |
| E2E の新しい spec（まとめ役） | 見込み 1〜2 分（隠しモードの spec と同じ程度。未測） | 1〜2 回 | 2〜4 分 |
| E2E の全件・`check:fast`（まとめ役） | 直前の実行の記録に依る | 1 回 | — |

実装役の合計は 15〜20 分の検証時間の見込み（考える時間を除く）。

## 7. Constitution Check

憲法（[`docs/constitution.md`](../../constitution.md) v2.1.4）のコンプライアンスゲート。

| 原則 | 判定 | 根拠 |
|---|---|---|
| I. テスト駆動開発 | 通過 | 判定はすべて純粋関数にし、各 Task で Red を先に書く。画面の配線も先に試験を書く |
| II. 技術選定は ADR を通す | 該当なし | 新しい依存を足さない（`@tasuki/web-kit/device` は既存） |
| III. 揮発インメモリと単純運用 | 該当なし | 同期サーバー・ルームの状態に触れない。端末に残すのは入・切の 1 語だけ |
| IV. 境界の型安全 | 該当なし | wire に触れない（D1 で取り消しの項目を足さない）。端末の保存は版つきで読み、知らない値は既定へ倒す |
| V. 実画面検証 | 通過 | §5 の E2E と実画面の項目をまとめ役が流す |
| VI. 依存は内向き | 通過 | 判定は web の純粋判断、聞き手は同期フックの層（名前の規則）、保存は端末 I/O（`WEB_IO_FILES` に名指し）。`audit-dependency-direction` で確かめる |
| VII. 検査は壊して確かめる | 通過 | 新しい試験ごとに変異を足す（4100〜4133）。`WEB_IO_FILES` の宣言は、足さずに監査が赤くなるのを見てから足す |
| VIII. 記録が正本 | 通過 | 決めと細目はこの文書。ISSUE への決めの転記はまとめ役（完了条件の 1 つ目） |
| IX. 小さく回す | 通過 | PR 1 本・Task ごとにコミット。配布を伴わない（wire 不変なので、配るときも順の制約は無い） |
| X. 抽象は実需で | 通過 | ほかの道具へ広げず、共通部品にしない（決め 7）。track-web の `keys.ts` と形は似るが、使い手が 2 つになっても、割り当ても状態も違うので寄せない |
| XI. 秘密と個人情報を持ち込まない | 該当なし | 保存は入・切の 1 語。名前や票を残さない |

**逸脱なし。** Complexity Tracking での正当化を要する項目はない。

## 8. 決めた範囲の外

- 見積もりの `Esc`（D1・相談 1）・隠しモードの `Esc`（D12・相談 3）
- 割り当てを利用者が変える機能・ほかの道具への近道（ISSUE のスコープ外）
- 一覧を開くキー（決め 4）

## 9. 既存の変異パッチへの影響

2026-12-07 に `git grep -l -F "+++ b/<ファイル>" -- scripts/mutations` で数えた。

| 触るファイル | 壊すパッチの数 | 見込み |
|---|---|---|
| `apps/poker-web/src/pages/RoomPage.tsx` | 18（m143・m144・m274・m414・m545・m1204・m1205・m1259・m1970・m2056・m2062・m2063・m2065・m2067・m2997・m2998・m2999・m3003） | 聞き手の呼び出しを `useRoomEntry` の直後に、読み上げの要素を `ErrorNote` の直後に、一覧を帯の前に足すので、その周りを文脈に持つもの（m414・m545 は帯、m2056〜m2067 は帯の状態の決め方の直後）が外れうる。数本の作り直しを見込む |
| `apps/poker-web/src/components/CardTable.tsx` | 2（m547・m550） | `once` と封鎖の行の周りに触れるので、1〜2 本の作り直しを見込む |
| `apps/poker-web/src/components/CardHand.tsx` | 0 | — |
| `apps/poker-web/src/index.css` | 31 | **触らない**（番号の見た目は新しい `keyboard.css` へ） |
| `scripts/lib/layer-direction.mjs` | 28 | 足すのは `WEB_IO_FILES` の末尾の 1 行。dice の行を文脈に持つ layer-direction のパッチは無い（`stage-quality.ts` を含むパッチ 4 本はどれも dice-web のファイルを壊すもの）。作り直しは 0 本の見込み |

作り直すときは `label` を変えず、文脈だけを合わせる（`docs/guides/procedures/mutations.md` の「作り直す」）。

## 10. まとめ役への相談

**答え（まとめ役）**: 1 は案 A。2 は「キーボード操作」でよい。3 は**割り当てない**（D12。1 キーで全員のゲームが閉じる害が大きいので、閉じるのはボタンだけ）。4 は置き場のままでよい。

1. **見積もりの `Esc`（取り消し）が成り立たない。** 票を取り消す操作が wire にも画面にも無い（D1）。代案:
   - **A（推す）**: 見積もりの `Esc` は割り当てない。一覧にも載せない。ボタンに無い操作をキーだけに足さない（決め 5「押せる人・押せるものはボタンと同じ」とも合う）
   - B: wire に任意の `unvote` を足し、同期サーバー・poker-core・画面に取り消しを作る。#743 の境界（`apps/poker-web`）を越え、配る順（同期サーバーが先）が生じる。別の ISSUE にするのが筋
   - この計画は A で書いた。B を選ぶなら Task 3 の表に 1 行と、wire・サーバーの Task が要る
2. **開くボタンの字「キーボードの近道」の「近」が書体の base 層に無い。** 「キーボード操作」にした（D2。**2026-12-08 に書体へ「近」を足して「キーボードの近道」へ戻した**）。ほかの案（「キー操作」「ショートカットキー」）も base 層に収まる。字を決め直すなら `keyboard-copy.ts` の 1 か所
3. 確認（決めは変えない）: 隠しモードの `Esc` は、1 キーでルームの全員のゲームを閉じる（ボタンと同じ）。誤って押しやすいキーだが、決めのとおりにした
4. 確認: 指示どおり、計画はこの設計文書の中に置いた（`docs/superpowers/plans/` ではない）。`node scripts/audit-plan-gate.mjs` は plans だけを見るので、この §7 は検査の対象外（ゲートの形は様式に合わせて書いた）

## 11. 実測（実装役が足す）

- 塊の大きさ（Task 11。2026-12-07 に `pnpm -C apps/poker-web build` で実測。基準は着手前の値）:

  | 塊 | 着手前 | 実装後 | 増分 |
  |---|---|---|---|
  | `index-*.js`（初回） | 287.04 kB | 292.36 kB | +5.32 kB（見積もりの文言・判定・聞き手・一覧・保存） |
  | `CardTable-*.js`（遅延） | 13.98 kB | 15.56 kB | +1.58 kB（隠しモードの判定・文言・聞き手の配線） |

  - 「チェンジするカードを選ぶ・外す」「全員の手が開いてから押せます」「結果を待っています」（隠しモードの文言）は `CardTable-*.js` の 1 件だけ。初回の塊には入っていない
  - 対照: 「キーで操作する」（見積もりの切り替え）は `index-*.js` にある
  - 隠しモードの一覧の行と理由の文言は遅延の塊だけに入る（K-20）。初回の塊の増分は見積もりの分だけ

## 12. レビューで挙がったが今回やらないもの（2026-12-07）

- 点数の select にフォーカスがあるまま `N` を押しても何も起きない（K-15 で select を入力欄に含めると決めた。select は文字キーで選択肢を選ぶので、近道と両立しない）
- `contenteditable="true"` の中の `contenteditable="false"` の扱い（poker に該当する要素が無い）
- 隠しモードで `6`〜`9`・`0` を押しても理由は読まれない（§3.2 の表のとおり）
