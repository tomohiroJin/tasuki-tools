# お題の一覧・時間割への取り込み・持ち票の投票（リレーの段 1〜3b）実装計画

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
>
> マージ後の節は書き換えない。後から分かったことは末尾の補遺の節に書く（`docs/guides/design-doc-revision.md`）。

**Goal:** お題・進行タイマー・投票を、単独でも役立つ形で伸ばし、「出す → 選ぶ → 話す」を打ち直しなしで通せるようにする。

**Architecture:** お題の文脈に「一覧」を足し、今の `topic` フレームで全道具へ配る。進行タイマーは画面だけで一覧を下書きへ写す。投票は持ち票の型を足し、開票した順を同期サーバーの 1 つの関数がお題の一覧へ書き戻す。core どうしは依存しない。

**Tech Stack:** TypeScript・Valibot・neverthrow・React 19・Bun の同期サーバー・vitest・Playwright。新しい依存は足さない。

**Spec:** [`2026-12-31-lean-coffee-relay-design.md`](../specs/2026-12-31-lean-coffee-relay-design.md) §6・§7（以下「設計」）

## Constitution Check

| 原則 | 判定 | 根拠 |
|---|---|---|
| I. テスト駆動開発 | 通過 | 各タスクを Red → Green → Refactor で進める |
| II. 技術選定は ADR を通す | 通過 | 依存は足さない。文脈の決めの変更は ADR 0011・0021・0041 への追記で通す |
| III. 揮発インメモリと単純運用 | 通過 | 一覧も票もルームの状態だけ。端末・ディスクへ残さない |
| IV. 境界の型安全 | 通過 | 新しいコマンドは strict なスキーマ、フレームは非 strict で足す |
| V. 実画面検証 | 通過 | 各 PR で 2 人分のブラウザの E2E と、5 つの幅の実画面確認をする |
| VI. 依存は内向き | 通過 | core どうしは依存しない。合成はアプリ層の関数 1 つ |
| VII. 検査は壊して確かめる | 通過 | 新しい規則ごとに変異を足す |
| VIII. 記録が正本 | 通過 | 決めは設計と ADR。上限の数は各 core の `limits.ts` だけに置く |
| IX. 小さく回す | 通過 | 道具ごとに PR を分ける |
| X. 抽象は実需で | 通過 | つなぐ仕組みは作らず、一覧と順の書き戻しだけ |
| XI. 秘密と個人情報を持ち込まない | 通過 | 話題を出した人を持たない。話題をログへ書かない |

**逸脱なし。** Complexity Tracking での正当化を要する項目はない。

## PR の並び

| PR | タスク | 土台 | 並行 |
|---|---|---|---|
| 1 | 設計と計画（文書だけ） | main | — |
| 2 | Task 1〜3 お題の一覧 | main | PR 3 と並行できる |
| 3 | Task 4〜5 持ち票の投票 | main | PR 2 と並行できる |
| 4 | Task 6 時間割への取り込み | PR 2 | — |
| 5 | Task 7 一覧を候補にし、順を戻す | PR 2・PR 3 | PR 4 と並行できる |

PR は使える形で縦に切る。PR の中のタスクだけは、規則とサーバー（Task 1・2・4）を先に分ける。画面が使う署名と wire を先に固めると、画面の役へ渡せるため。画面の無い途中の形は main へ入れない。

配る順は、どれも同期サーバーが先・画面が後（`deploy/README.md` に「新しい画面 × 古いサーバーでは、足した操作だけが失敗する」と書き足す）。

## Global Constraints

- 話題は前後の空白を落として 1〜40 字、30 件まで、同じ題は 2 つ持てない、制御文字は拒む
- 持ち票は 1 人 1〜10 票（画面の既定 3）。持ち票の候補は 30 個まで。ほかの型は 10 個のまま
- 新しい画面の字は各アプリの `copy.ts` だけに置き、`copy-fits-font-base.test.ts` を通す。**「掲」は書体の基本の層に無いので「場に出す」と書く**
- 受けるフレームは項目が無くても読める（新しい画面 × 古いサーバー）。コマンドは `v.strictObject`
- 話題・問い・候補をログへ書かない。画面には文字としてだけ出す
- 変更のたびに、触ったパッケージの型・lint・単体と、`mutation-patch-check.mjs`・CI の監査・scripts の自己テスト・docs の検査を流す

### UI/UX の決まり（すべての画面のタスクにかかる）

1. 幅 320・390・768・1280・1920 と、段の境目の 1px 手前（639・1023）で、横のはみ出し 0・重なり 0。文字 200% でも操作できる
2. 押す所は 44px 四方以上、隣との間は 8px 以上。色だけで状態を伝えない
3. キーボードだけで全部の操作を終えられる。押したボタンが消える・動くときは、フォーカスの行き先を決め、body に落とさない
4. 二度押しで別の対象に当たらない。並びが詰まる操作の直後、同じ場所に来るものが「消す」などの戻せない操作にならない
5. ほかの人の操作が届いても、打ちかけの字・開いている欄・フォーカスを動かさない
6. 変化は `role="status"` で伝える。失敗は理由と次の一手を書く
7. 使わない人の画面を重くしない。空のときは 1 行の入力と短い説明だけにする
8. 既存の部品（`@tasuki/ui` の `.ui-*`・`InlineConfirm`）と余白の決まりを使う。新しい見た目の語彙を作らない
9. 置き場は、決める前に実画面で周りを測り、数値を PR 本文に書く。撮った画面を自分で開いて見る

## Review Focus

- 一覧を直している最中に、ほかの人がその話題を消す・並べ替える → 打った字は残り、消えたことが分かる（Task 3）
- Windows から貼った複数行（`\r\n`・タブ・先頭の「・」や「1.」）→ 行が正しく分かれ、制御文字のせいで黙って失敗しない（Task 1・3）
- 候補が 27 個以上 → 行の記号が A〜Z を越えても空や重複にならない（Task 5）
- 持ち票を入れている間に再接続する → 入れた票が個数どおり戻る（Task 5）
- 投票の間に一覧の話題が消える・直される・足される → 順を戻しても、別の話題に票数が付かない（Task 7）

## Task 1: お題の一覧の規則（topic-core）

**Files:** Create `packages/topic-core/src/topic-list.ts`・`tests/topic-list.test.ts` / Modify `topic.ts`・`limits.ts`・`schemas.ts`・`error-messages.ts`・`index.ts`

**Interfaces — Produces:**

```ts
export const MAX_LIST_ITEMS = 30;
export const MAX_LIST_TITLE = 40;
export const MAX_LIST_ADD_LINES = 30;
export const MAX_LIST_RAW_TITLE = 200; // 境界で受ける 1 行の長さ
export interface TopicListItem { readonly id: string; readonly title: string; readonly votes: number | null }
export interface TopicList { readonly items: readonly TopicListItem[]; readonly nextId: number }
export type ListRejectReason = "blank" | "too-long" | "control" | "duplicate" | "full";
export function checkListTitle(list: TopicList, raw: string, exceptId?: string): Result<string, ListRejectReason>;
export const MAX_LIST_ID_LENGTH = 32;
export function splitListLines(text: string): string[]; // 改行で分け、空行を捨て、タブを空白にし、前後の空白と箇条書きの印を落とす
export function addToList(s: TopicState, titles: readonly string[]): { state: TopicState; rejected: { title: string; reason: ListRejectReason }[] };
export function editInList(s: TopicState, id: string, title: string): Result<TopicState, ListRejectReason>;
export function removeFromList(s: TopicState, id: string): TopicState;
export function moveInList(s: TopicState, id: string, toIndex: number): TopicState;
export function clearList(s: TopicState): TopicState;
export function raiseFromList(s: TopicState, id: string): TopicState;
```

`TopicState` に `list: TopicList` を足す。`id` は `t-${nextId}`。

- [ ] **Red:** 次を `topic-list.test.ts` に書き、失敗を見る
  - 足すと末尾に並び、`id` は `t-1`・`t-2`。消した後に足しても番号を使い回さない。全部消しても `nextId` は戻らない
  - 40 字は通り、41 字は `too-long`。空白だけは `blank`。前後の空白だけ違う題は `duplicate`。制御文字は `control`
  - 29 件ある所へ 3 行足すと 1 件入り、残り 2 行が `full` で返る。同じ依頼の中の重複も 2 行目が `duplicate`
  - `editInList` は自分と同じ題を許し、ほかと同じ題を拒み、`votes` を残す
  - `moveInList` は範囲の外の `toIndex` を端に丸める。動かないとき・`id` が無いときは同じ参照を返す
  - `raiseFromList` は題を写して本文は空・`source: "manual"`。一覧は変わらない
  - `setManualTopic`・`clearTopic`・`settleWithAi` の後も `list` が同じ参照
  - `splitListLines("a\r\n\r\n  b \n")` は `["a", "b"]`。タブは空白 1 つ。空でない行が 2 行以上のときだけ、行頭の「・」「•」と、後ろに空白が続く「-」「*」「数字の並び.」「数字の並び)」を 1 つ落とす（1 行だけなら落とさない。「3.5 の話」は残る）
  - 制御文字の範囲は `agenda-core` と同じ C0 と DEL
- [ ] **Red（境界）:** `TopicFrameSchema` は `list` の無い `state` を空の一覧として読む。`TopicCommandSchema` は `topic.list.add { titles }`（1〜30 行・1 行 200 字まで）・`edit { id, title }`・`remove { id }`・`move { id, toIndex }`・`clear`・`raise { id }` を受け、余分な項目を拒む。`edit` の `title` は 200 字、`id` は 1〜32 字を超えたら拒む。`TopicListReceiptSchema`（`{ type: "topic.list.receipt", rejected: { title, reason }[] }`）を読む
- [ ] **Green:** 上の署名で書く。文言は `error-messages.ts` に足す
- [ ] **Refactor:** 題の規則が `checkListTitle` の 1 か所だけにあるか
- [ ] 変異を足す（上限の境目・重複・番号の使い回し）。コミット `feat(topic): keep a shared list of topics in a room`

## Task 2: 一覧のコマンドを受けて配る（同期サーバー）

**Files:** Modify `apps/tasuki-sync/src/application/topic-handlers.ts`・`ports/topic-server-msg.ts` / Test `test/topic-handlers.test.ts`・`test/live-ws.topic*.test.ts` / ADR `0021`・`0011` の追記

**Interfaces — Consumes:** Task 1。**Produces:** 一覧つきの `topic` フレーム、送り主だけへの `topic.list.receipt`

- [ ] **Red:** 足すとルームの全接続（ハブ・ほかの道具）に一覧つきの `topic` が届く。足せない行があると送り主にだけ受け取りが届き、入った行は全員に届く。全部入ったときも空の `rejected` で受け取りを返す（画面が控えた行を捨て、次の「足す」を効かせる合図）
- [ ] **Red:** 規則に合わない題への `edit` は、送り主にだけ `TOPIC_LIST_REJECTED` の失敗を理由の文つきで返し、一覧は変えない。同時に同じ題へ直した 2 人目が、重複の理由を受け取る
- [ ] **Red:** 消えた `id` への操作は全員へ配らず、送り主へ今の状態を返す。お題以外の接続からの `topic.list.add` は拒まれ、一覧は変わらない。`raise` は進行中の生成を止める。生成中に足した話題は、生成の確定の後も残る
- [ ] **Green:** `handleTopicCommand` の `switch` に足す。保管と配信は今の `commit` を通す
- [ ] **Refactor:** `raise` と `topic.set` で、生成を止める手順の写しが無いか
- [ ] ADR 0021（お題の文脈が一覧を持つ）・0011（話題は揮発のみ・ログへ出さない・配信はする。上限）の追記。コミット `feat(topic): accept topic list commands on the sync server`

## Task 3: お題の画面で一覧を作る（topic-web）

**Files:** Create `apps/topic-web/src/components/TopicListPanel.tsx`・`TopicListRow.tsx`・`src/topic-list-view.ts` / Modify `screens/TopicRoom.tsx`・`hooks/use-topic-sync.ts`・`server-message.ts`・`topic-markdown.ts`・`components/CurrentTopic.tsx`・`copy.ts`・`index.css` / Test 各単体・`e2e/specs/topic-list.spec.ts`・`e2e/screenshots/openers.ts`

**画面:**

```
お題の一覧  3 / 30
[ 話題を書く（まとめて貼れます）            ] [足す]
 1  リリース手順の見直し                         ›
 2  レビュー待ちが長い                           ⌄
    [場に出す] [直す] [いちばん上へ] [上へ] [下へ] [消す]
 3  新しい人の受け入れ                           ›
[持ち帰りに入れる]                       [全部消す]
```

- 置き場は主の列の「お題を書く」の次、「定型や AI で作る」の前（書くが主役、の決めを変えない）。実画面で測って外れたら、数値を添えて直す
- 話題の行全体がボタン（`aria-expanded`）。押すとその行の下に操作が出る。**同時に開くのは 1 行**。操作は `role="group"`、名前に話題の題を含める
- 足す: Enter でも足す（日本語の変換の確定では足さない）。欄は 1 行で始まり、複数行を貼ると広がる。画面が先に長さ・重複・上限・行の数を見て、入る行だけを送る（31 行・201 字の貼り付けでも、入る行は入る）。足せなかった行だけが理由つきで欄に残る。足した後もフォーカスは欄に残り、続けて書ける
- 足した返事を待つ間: 送った行は、送った時点で欄から出して手元に控える。待つ間も書けるが、次の「足す」は返事まで効かない（字は残る）。受け取りが届いたら、足せなかった行だけを欄の先頭へ戻す。失敗か入り直しのときは、控えた行を全部戻す。待つ間に書いた字は消さない。戻すとき、届いた一覧にすでにある題は除く。入る行が無ければ送らず、待ちにもしない
- 直す: 行の中が欄に替わる。Enter で保存・Esc でやめる。画面が先に題を確かめ、サーバーに拒まれたときも、欄と打った字を残して理由を出す（返事が来るまで欄を閉じない）。ほかの人が消したら、打った字を足す欄へ移し「この話題は消されました」と伝える
- 消す: 確かめない。閉じて、フォーカスは次の行（無ければ前の行、無ければ足す欄）。次の行は閉じているので、二度押ししても操作が開くだけ
- いちばん上へ・上へ・下へ: 開いたまま動き、フォーカスも付いていく。端では `aria-disabled` にする（フォーカスを失わせない）。続けて押したとき、指の下に「消す」が来ない
- 最後の 1 件を消した直後に、指の下へ「全部消す」が来ない（空なら出さない）
- 場に出す: 今のお題があれば置き換わる。「場に出しました」と伝える
- 全部消す: `InlineConfirm` で確かめる（「3 件を全員の画面から消します」）。空なら出さない
- 持ち帰り: 一覧があるとき、一覧だけでも `slot="topic"` へ入れられる。場のお題もあれば 1 つの節にまとめる（場の札の側の帯と同じ中身。帯が 2 つ並ばないよう、場のお題があるときは札の側だけに出す）

**Interfaces — Produces:** `topicMarkdown(input: { topic: Pick<Topic, "title" | "body"> | null; list: TopicList }): string`

- [ ] **Red（純粋な層）:** `topicMarkdown` は一覧だけでも `## お題` の節を作り、番号つきで並べ、記号を逃がす。`focusAfterRemove`・`planAdd(list, text)`（送る行と、欄に残す行と理由）・`restoreLines(current, lines)`（控えた行を欄の先頭へ戻した字）を `topic-list-view.ts` に置いて試す
- [ ] **Red（同期）:** ほかの人の操作で `topic` が届いても、自分の失敗の文が残る。次の自分の操作で消える
- [ ] **Red（画面）:** 上の「画面」の 1 行ごとに 1 つの試験。Review Focus の「直している最中に消される・並べ替わる」「`\r\n`・タブ・箇条書きの貼り付け」と、「返事を待つ間に Enter を 2 回」「返事の前に切れて入り直す」「重複する題へ直す」を含める
- [ ] **Green → Refactor**
- [ ] **E2E:** 2 人で開き、A が 3 行を貼る → B に並ぶ → B が並べ替える → A に届く → A が場に出す → ポーカーに題が出る。幅 320 と 1280 ではみ出し 0
- [ ] **UI/UX の決まり 1〜9 を実画面で確かめる。** コミット `feat(topic): build the topic list together`

## Task 4: 持ち票の規則（vote-core・同期サーバー）

**Files:** Modify `packages/vote-core/src/{limits,types,vote,projection,schemas,markdown,errors,error-messages,index}.ts`・`apps/tasuki-sync/src/application/vote-handlers.ts` / ADR `0041`・`0011` の追記

**Interfaces — Produces:**

```ts
export const MAX_DOTS = 10;
export const MAX_DOT_OPTIONS = 30;
// Poll・PollView・vote.open に足す（省略できる）
readonly dots?: number;
// openPoll の input に dots?: number を足す
export function rankedIndexes(tallies: readonly { count: number }[]): number[]; // 票の多い順。同数は候補の順
// TallyView の names は、持ち票では { name, count } を持つ voters を別に足す
readonly voters?: readonly { name: string; count: number }[];
```

票は `choices` の添字の繰り返し（`[0, 0, 2]`）で持つ。持ち票のとき `multiple` は `false`。

- [ ] **Red:** 3 票の投票で `[0,0,2]` を受け、票数は `[2,0,1]`、入れた人数は 1。4 個・0 個は `VOTE_INVALID_CHOICES`。`[2,0,0]` は `[0,0,2]` に揃う。`[0,0,2]` の後の `[0,2,2]` は変化として配る。1 票だけでも入れられる
- [ ] **Red:** 持ち票なら候補 30 個を受け 31 個を拒む。持ち票でなければ 11 個を拒む。`dots` が 0・11・小数なら拒む。`dots` と `multiple: true` は拒む
- [ ] **Red:** 投票中の写しに他人の票が無い。匿名の結果に `names` も `voters` も無い。記名は `{ name, count }` を持つ。wire の `tallies` は候補の順のまま
- [ ] **Red:** Markdown は持ち票のとき票の多い順で、割合を書かない。`dots` の無いフレームは今までどおり読める
- [ ] **Green → Refactor:** 重複を許すかの判断が `normalizeChoices` の 1 か所か
- [ ] 変異（個数の境目・重複の数え方・同数の順）と ADR 0041 決定 5・0011（候補 30 個）の追記。コミット `feat(vote): let each voter spread several votes`

## Task 5: 持ち票の画面（vote-web）

**Files:** Create `apps/vote-web/src/components/DotRows.tsx`・`src/dots-view.ts` / Modify `OpenForm.tsx`・`BallotPanel.tsx`・`ResultPanel.tsx`・`board-parts.tsx`・`draft.ts`・`vote-view.ts`・`pending-reply.ts`・`hooks/use-vote-sync.ts`・`copy.ts`・`index.css` / Test 各単体・`e2e/specs/vote-dots.spec.ts`

**画面:**

- 選び方に 3 つ目「持ち票」を足す。選ぶと「1 人 [−] 3 [+] 票」が出る。説明は「同じ候補に何票でも入れられます」。要約の行にも「持ち票 3・匿名」と出す
- ひな形から始めても、選んだ持ち票の数で始まる（`templateInputOf` も `dots` を写す）
- 持ち票から戻して候補が 10 個を超えていたら、理由を出して始めさせない（候補は消さない）
- 投票中: 候補の行に `[−] ●● 2 [+]`。残りを「残り 1 票（3 票中）」と `role="status"` で出す。残りが 0 のとき `[+]` は `aria-disabled` にし、押すと「ほかの候補から戻すと、入れられます」と伝える（フォーカスを失わせない）
- 押す所の名前は「リリース手順の見直しに 1 票足す」「…から 1 票戻す」
- 「入れる」は 1 票から押せる。残っていても押せ、「あと 1 票残っています」と添える
- 開票: 票の多い順に並べ、順位の数字を出す（同数は同じ順位）。帯は最多を 100% とする。割合は出さない。自分の票は「あなた 2 票」。記名なら、候補ごとに入れた人の名前と票数（「あき 2・はる 1」）を出す。0 票の候補も出す
- 行の高さと操作の帯の位置は、ほかの型と段階の間で跳ねないようにそろえる（今の得票板の決め。候補 10 個まで）。候補が 10 個を超えたら、「残り」と「入れる」の帯を画面の下端に留め、行を隠さない余白を取る

**Interfaces — Produces:** `ranksOf(tallies): number[]`・`addDot(selected, index, dots): number[]`・`removeDot(selected, index): number[]`

- [ ] **Red（純粋な層）:** `ranksOf([3,5,3,0])` は `[2,1,2,4]`。`addDot` は上限で同じ並びを返す。`indexLetter` は 30 個すべてで空でなく、互いに違う。返事の見分けは `[0,0,2]` と `[0,2,2]` を区別する
- [ ] **Red（画面）:** 上の「画面」の 1 行ごとに 1 つ。再接続の後に `yourChoices: [0,0,2]` から個数どおり戻る。持ち票を選んでひな形を押すと `dots` が送られる。持ち票でないひな形・ほかの型の画面は今までの試験のまま緑
- [ ] **Green → Refactor**
- [ ] **E2E:** 2 人が 3 票ずつ入れ、開票すると両方の画面に同じ順と票数が出る。キーボードだけで入れ終えられる。候補 30 個・幅 320 ではみ出し 0
- [ ] **UI/UX の決まり 1〜9 を実画面で確かめる。** コミット `feat(vote): cast several votes per person on screen`

## Task 6: 一覧から時間割を作る（agenda-web）

**Files:** Create `apps/agenda-web/src/components/TopicListImport.tsx` / Modify `scenario-draft.ts`・`ScenarioBuilder.tsx`・`screens/AgendaRoom.tsx`・`copy.ts`・`index.css` / Test 各単体・`e2e/specs/agenda-topic-list.spec.ts`

**Interfaces — Consumes:** `sync.topic?.list`。**Produces:**

```ts
export type ImportBlock = "items" | "planned" | "total";
export function importBlock(d: Draft, count: number, minutes: number): ImportBlock | null;
export function addTopicSteps(d: Draft, titles: readonly string[], minutes: number): Draft; // 足せないなら同じ参照
```

**画面:** 「お題の一覧から足す（6 件）」を下書きの道具の行の先頭に置く。押すと、並び・`1 件 [−] 5 [+] 分`・「6 件（30 分）を足す」が出る。足すと閉じ、「6 件を足しました」と伝え、最初に足した行へフォーカスを移す。一覧が空なら何も出さない。足せないときは押せない理由を出す

- [ ] **Red:** 一覧の順に末尾へ足し、分は 5・時間切れは `wait`。元の行と会の名前は変わらない。くりかえし 1 回で 40 件と 41 件、2 回で 30 件と 31 件（展開後 60 が上限）、合計 720 分ちょうどと超えた所。サンプルのくりかえしの組は壊れない
- [ ] **Red（画面）:** 上の「画面」の 1 行ごとに 1 つ。開いている間に一覧が変わったら件数と並びが追う。空になったら閉じ、フォーカスは「ステップを追加」へ
- [ ] **Green → Refactor**
- [ ] **E2E:** お題で 3 件を足す → 進行タイマーで足す → ルームに読み込む → 開始 → 2 人目の画面に 1 件目の題が出る
- [ ] **UI/UX の決まり 1〜9 を実画面で確かめる。** コミット `feat(agenda): build the schedule from the topic list`

## Task 7: 一覧を候補にし、順を戻す（投票 ⇄ お題）

**Files:** Modify `packages/vote-core/src/{types,vote,projection,schemas}.ts`・`packages/topic-core/src/topic-list.ts`・`apps/tasuki-sync/src/application/vote-handlers.ts`・`assembly/vote.ts`・`create-sync-server.ts`・両 core の `index.ts`・`limits.ts`・`apps/vote-web/src/{draft,pending-reply,hooks/use-vote-sync,server-message,copy}.ts`・`screens/VoteRoom.tsx`・`OpenForm.tsx`・`ResultPanel.tsx`・`apps/topic-web/src/{copy.ts,components/TopicListRow.tsx}` / Create `apps/tasuki-sync/src/application/apply-vote-order.ts` / ADR `0021` 決定 3・`0041` 決定 5 の追記 / E2E `relay-topic-vote-agenda.spec.ts`

**Interfaces — Produces:**

```ts
// vote-core: 鍵は 1〜32 字（limits.ts の MAX_OPTION_KEY_LENGTH）
// Poll・vote.open に optionKeys?: readonly (string | null)[]、VoteState に appliedSeq: number | null、PollView に canApply?: boolean・applied?: boolean
export function rankedKeys(poll: Poll): { key: string; count: number }[]; // 開票済みで鍵のある候補だけ。多い順
export function markApplied(s: VoteState, seq: number): VoteState;
// topic-core
export function applyListOrder(s: TopicState, ranked: readonly { id: string; votes: number }[]): TopicState;
// wire: { command: "vote.applyOrder", seq }
```

**画面:**

- 始める形の、「ひな形」と「自分で書く」の切り替えの上に「お題の一覧を候補にする（6 件）」。どちらを見ていても見つかる。一覧が 2 件以上のときだけ出す。押すと「自分で書く」へ移り、候補が一覧に入れ替わり、選び方は持ち票 3 になる。書きかけの候補があれば確かめる。後から直せる
- 開票に「この順をお題の一覧に戻す」。持ち票で、鍵のある候補があるときだけ出す（ほかの型は候補の順に並ぶので、見えている順と戻る順が食い違う）。戻すと「お題の一覧をこの順にしました」と、お題への行き方を出す。もう一度押せる（手で変えた後にやり直せる）
- お題の一覧の行に「5 票」を出す（票数があるときだけ。0 票も出す）

- [ ] **Red（core）:** 鍵の数が候補と違う・`null` 以外が重なるなら拒む。`applyListOrder` は順と票数を付け、後から足した話題を末尾に今の順で残して `votes: null`、消えた `id` を飛ばす。直した題は `id` で結ばれる
- [ ] **Red（サーバー）:** 戻すとルームの全接続に新しい順の `topic` が届き、投票の写しに `applied: true` が載る。2 回目も、送り主へ必ず `vote` を返す。古い `seq` は一覧を変えず今の `vote` を返す。投票中・持ち票でない・鍵の無い投票は、`VOTE_CANNOT_APPLY` の失敗を返す（`errors.ts`・`error-messages.ts` に足す）（黙って送信中のままにしない）
- [ ] **Red（画面）:** 取り込んだ後に文を変えた候補の鍵は `null`、消した候補の鍵は一緒に消える、並びはずれない。`isReplyTo` は、同じ `seq` で `applied` か、`seq` が替わったフレームを返事とみなす。2 回続けて押しても `sending` が下りる
- [ ] **Green → Refactor:** 道具をまたぐ書き込みが `apply-vote-order.ts` の 1 か所か
- [ ] **E2E（リレーの通し）:** 2 人で、お題に 3 件 → 投票で一覧を候補にして持ち票 → 開票 → 順を戻す → 進行タイマーで足す → 開始すると、最多の話題が 1 件目に出る
- [ ] **UI/UX の決まり 1〜9 を実画面で確かめる。** コミット `feat(vote): turn vote results into the topic order`

## 仕上げ（PR ごと。まとめ役）

1. 実装役の報告を裏取りし、検査の一式を流す
2. 別のエージェントの敵対的レビューを、直す 0 件になるまで回す
3. **使う人の役**のエージェントが、リモート会議の進行役と参加者として実画面で試し、つまずきを挙げる。UI/UX の決まりに反するものは直す
4. PR を立てる → `/code-review` → 直し → CI の全チェックが緑 → 利用者にマージを頼む
5. PR 5 の後に、通しの撮影を利用者に渡す。設計 §7.1 の判断は、利用者が配布を決め、実際の会議で試した後に利用者がする（この計画の外）

## 検証の時間の見積もり

| 検証 | 1 回 | 回数 | 根拠 |
|---|---|---|---|
| CI の全体 | 約 13〜20 分 | PR ごとに 2〜3 回 | PR #926 の実行でいちばん長いジョブが 12 分 27 秒 |
| scripts の自己テスト | 約 1 分 | タスクごとに 1 回 | 手元の道具の記録（2026-12-25） |
| 触った spec だけの E2E | 参考値。最初の実行で測る | タスクごとに 2 回 | — |
| 変異（`--id` で足した分だけ） | 参考値。最初の実行で測る | タスクごとに 1 回 | 全件は CI に任せる |
