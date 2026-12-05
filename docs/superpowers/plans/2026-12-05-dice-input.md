# ダイスの入力（#725・並列の PR「入力」）実装計画

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
>
> マージ後の節は書き換えない。後から分かったことは末尾の補遺の節に書く（`docs/guides/design-doc-revision.md`）。

**Goal:** ダイスの振る欄を、**ボタンが主役で、記法は近道**の入力に作り替える。面ごとの個数・修正値・選ぶだけの組み合わせ・色の選択と振る前の確かめを足し、上限に達したら押せなくして理由を出し、「振る」を目立たせて狭い幅では下端に留める。面ごとに最後に使った色を端末に覚える。

**Architecture:** 入力の状態（いま組んでいる式と、面ごとの色）は `apps/dice-web` の純粋判断（`src/input/`）に置き、式は `RollSpec`（`@tasuki/dice-core`）の形のまま持つ。記法の欄とボタンは同じ 1 つの式を指す。画面の部品は `src/components/input/` に置き、`RollForm` の外の署名（`RollFormProps`）は土台のまま保つので、`DiceRoom.tsx` には触らない。面ごとの色の記憶は端末 I/O（`src/storage/dice-colors.ts`）に分ける。wire・同期サーバー・`dice-core` は変えない。

**Tech Stack:** TypeScript・React 19・Vite・vitest・Testing Library・Playwright。**新しい依存を足さない。**

**Spec:** [`docs/superpowers/specs/2026-12-04-dice-design.md`](../specs/2026-12-04-dice-design.md)（以下「設計」）の §12.2 と §4.9（色）。§12.8 が §4.2 を置き換えている。土台の計画は [`2026-12-05-dice-foundation.md`](2026-12-05-dice-foundation.md)。並ぶ「結果」の計画は [`2026-12-05-dice-result.md`](2026-12-05-dice-result.md)。

**進め方（PR の順）:** 土台（#727）をマージ → **下ごしらえの PR**（枝 `chore/725-dice-split`。この計画の Task 0a・0b が正本）をマージ → main から 3D・入力・結果の 3 本の枝を切って並列に進める（外回りも並列）。この計画の Task 1〜6 は、そのうちの「入力」。

## Constitution Check

憲法（[`docs/constitution.md`](../../constitution.md) v2.1.4）のコンプライアンスゲート。下ごしらえの PR（Task 0a・0b）も同じ判定で通る。

| 原則 | 判定 | 根拠 |
|---|---|---|
| I. テスト駆動開発 | 通過 | 各 Task を Red → Green で書く。式の組み立ては純粋関数にして先に試験を置く。0a・0b は既存の試験を緑のまま保ち、0b の型の振る舞いは先に試験を置く |
| II. 技術選定は ADR を通す | 該当なし | 新しい依存・新しい技術を足さない。色のトークンを足すのは `packages/ui/README.md` の手順の内 |
| III. 揮発インメモリと単純運用 | 該当なし | 同期サーバーの状態に触れない。端末に覚えるのは面ごとの色だけ（設計 §4.9） |
| IV. 境界の型安全 | 通過 | 記法の欄の文字は `parseNotation`（`dice-core`）で読む。端末から読んだ色は、知らない面・知らない色・壊れた値を捨てて既定に落とす。0b は舞台の契約を型で表す |
| V. 実画面検証 | 通過 | Task 5 で E2E（Caddy 越し）と 320・768・1280 の撮影を行う |
| VI. 依存は内向き | 通過 | 純粋判断（`src/input/`）は `dice-core` だけを読む。端末の保存は `src/storage/` に分け、`WEB_IO_FILES` に載せる |
| VII. 検査は壊して確かめる | 通過 | Task 6 で変異を宣言し、`--id` で検出を確かめる。0a・0b は当たらなくなった変異のパッチを作り直す |
| VIII. 記録が正本 | 通過 | 上限の値の正本は `dice-core` の `limits.ts` のまま。画面は読むだけで写さない |
| IX. 小さく回す | 通過 | 下ごしらえを 1 本の小さな PR に分け、並列の 3 本の衝突を先に減らす。配布は全部が揃ってから利用者が 1 回で行う（設計 §12.8） |
| X. 抽象は実需で | 通過 | 新しい共有の部品を作らない。端末の保存は `@tasuki/web-kit/device` の既存の関数を使う |
| XI. 秘密と個人情報を持ち込まない | 通過 | この PR は出目に触らない。端末に覚えるのは面ごとの色だけで、出目・名前・伏せたか・式を覚えない |

**逸脱なし。** Complexity Tracking での正当化を要する項目はない。

## Global Constraints

- 上限の正本は `packages/dice-core/src/limits.ts`（`MAX_PHYSICAL_DICE`・`MAX_TERMS`・`MAX_MODIFIER_ABS`）。画面に数を写さない。D100 は 2 個と数える（`physicalCountOf`）
- 式を送る形は土台のまま（`DiceSync.roll(spec, secret)`）。**wire・同期サーバー・`dice-core` を変えない**
- `RollForm` の外の署名 `RollFormProps`（`canOperate`・`rolling`・`onRoll(spec, secret)`）を変えない。`DiceRoom.tsx` を触らない（下の「ファイルの境」）
- **端末に覚えるのは、面ごとに最後に使った色だけ**（設計 §4.9）。個数・修正値・式・出目・伏せたかは覚えない。設計 §12.5 の「端末への保存（`localStorage`）はしない」は**振りの結果とログ**の話で、色の好みを覚えることとは別
- 画面に出す文言は `src/copy-input.ts` に置き、書体の base 層に収める。**下に書いた文言はすべて候補**で、`tests/copy-fits-font-base.test.ts` と `tests/input-rendered-text.test.tsx` で確かめ、外れたら言い換える（足りない字を書体に足すかは利用者に聞く。`packages/ui/README.md`）
- 文言の関数は文字列と数だけを引数にとる（`copy-fits-font-base` は関数を `('Ab', 2, 3)` で呼んで字を集める）
- 色・余白・字の大きさの生の値を CSS に書かない。足す色はトークン層に役割の名前で足す（Task 4）
- 止まった後にダイスの見た目を変える演出を入れない（設計 U6。この PR は盤に触らない）
- 検査の前に `PATH=/home/vscode/.local/node-v26.13.1-linux-x64/bin:$PATH` を付ける（手元のシステムの Node は 22）
- Bash は 1 呼び出しに 1 操作（`AGENTS.md`「コマンドの書き方」）。別の作業ツリーでは `pnpm -C <作業ツリー> …`・`node <作業ツリー>/scripts/…` と書く
- 変異 ID: 下ごしらえの PR は **3888**（結果の帯の先頭を借りる）、入力は **3876〜3887**（土台の帯 3830〜3899 の残り。土台が使った最大は 3874）。足りなければ着手時に新しい帯を予約する（`docs/guides/procedures/mutations.md`）
- 枝: 下ごしらえは `chore/725-dice-split`（#727 のマージ後に main から切る）。入力は `feature/725-dice-input`（下ごしらえのマージ後に main から切り、作業ツリーを分ける。`docs/guides/procedures/orchestration.md`）

## ファイルの境（入力と結果で同じ表）

`apps/dice-web` は入力と結果の 2 本が同時に触る。境は次のとおり（**下ごしらえの PR のマージ後**の持ち主。下ごしらえが触るファイルは Task 0a・0b）。**表に無いファイルを触る必要が出たら、触る前にまとめ役へ伝える。**

| ファイル・置き場 | 持ち主 | 決まり |
|---|---|---|
| `src/components/RollForm.tsx` | 入力 | 外の署名 `RollFormProps` は変えない。中身を `src/components/input/` の部品へ割る |
| `src/components/input/`・`src/input/`（純粋判断）・`src/storage/dice-colors.ts`・`src/input.css`・`src/copy-input.ts` | 入力 | `input.css`・`copy-input.ts` は下ごしらえ（0a）で作る。ほかは新規 |
| `packages/ui/src/tokens/palette.css`・`packages/ui/gallery.html` | 入力 | ダイスの 6 色のトークンを足す（入力の Task 4） |
| `src/screens/DiceRoom.tsx` | 結果 | 入力は触らない（`RollForm` の署名を保つので差し込みが要らない） |
| `src/components/RollLog.tsx`・`src/stage/NumbersStage.tsx`・`src/dice-view.ts`・`src/hooks/use-dice-clock.ts`・`src/hooks/use-dice-sync.ts` | 結果 | |
| `src/stage/types.ts` | 凍結 | 下ごしらえ（0b）で区画を足した後は、入力も結果も変えない（3D の PR と共有する契約） |
| `src/components/result/`・`src/result/`（純粋判断）・`src/hooks/use-roll-cut-in.ts`・`src/hooks/use-narrow-stage.ts`・`src/platform/download.ts`・`src/platform/timezone.ts`・`src/result.css`・`src/copy-result.ts` | 結果 | `result.css`・`copy-result.ts` は下ごしらえ（0a）で作る。ほかは新規 |
| `packages/dice-core` | 結果 | 入力は読むだけ |
| `src/copy.ts`・`src/index.css` | 凍結 | 0a の後は、どちらも変えない（共通の `COLOR_NAMES`・`sidesLabel`・`dieLabel` を読むだけ） |
| `tests/copy-fits-font-base.test.ts`・`tests/spacing-css.test.ts`・`tests/support/dice-states.ts`・`tests/rendered-text-fits-font-base.test.tsx` | 凍結 | 0a で 3 つの文言・CSS のファイルを読む形にした後は変えない。足す fixture は `tests/support/input-states.ts`・`result-states.ts`、足す文字の試験は `tests/input-rendered-text.test.tsx`・`result-rendered-text.test.tsx` |
| `tests/roll-form.test.tsx` | 入力 | |
| `tests/{roll-log,numbers-stage,dice-view,dice-room}.test.*` | 結果 | 入力の変更で `dice-room.test.tsx` が赤くなったら、入力はその `it` だけを直す（後からマージする側が積み直す） |
| `scripts/lib/layer-direction.mjs` の `WEB_IO_FILES` | 両方 | **入力**は「#723」の組の `"apps/checkin-web/src/storage/records.ts",` の次の行へ、**結果**は先頭の組の `"apps/dice-web/src/router.ts",` の次の行へ足す（別の塊にして、git が自動で合わせられるようにする） |
| `scripts/lib/mutation-declarations/apps-dice-web.mjs` | 両方 | 配列の末尾に足す。後からマージする側が積み直す |
| `scripts/lib/mutation-declarations/packages-dice-core.mjs` | 結果 | |
| `e2e/support/dice.ts` | 両方（関数ごと） | 入力は `notationInput`・`rollButton`・`secretCheckbox`・`roll`、結果は `logRegion`・`logEntries`・`readEntry` だけを直してよい。足す補助は `e2e/support/dice-input.ts`・`e2e/support/dice-result.ts` |
| `e2e/specs/dice.spec.ts` | 凍結 | 新しい場面は `e2e/specs/dice-input.spec.ts`・`dice-result.spec.ts`。既存の場面が赤くなったら、持ち主の補助（上の行）を直して通す |

**3D の PR との境**: 入力は舞台（`src/stage/`）と `StageProps` に触らない。振る前の確かめは静止した札の並びで描き（設計 §4.9）、three を読まない。

## Task 0: 下ごしらえの PR（入力・結果・3D で共通）

**この節が下ごしらえの正本**（結果の計画はここを指す）。枝 `chore/725-dice-split` を #727 のマージ後に main から切り、1 本の小さな PR にする。まとめ役が 1 回だけ流す。マージしてから 3D・入力・結果の枝を切る。

### Task 0a: 文言と CSS を割る（振る舞いを変えない）

- `src/copy-input.ts`（新規）へ `copy.ts` の「振る」の節（`NOTATION_LABEL`・`NOTATION_PLACEHOLDER`・`NOTATION_HINT`・`SECRET_LABEL`・`ROLL_BUTTON`・`ROLLING_HINT`）を移す。`src/copy-result.ts`（新規）へ「盤」「ログ」の節（`STAGE_LABEL`・`STAGE_EMPTY`・`PENDING_VALUE`・`HIDDEN_VALUE`・`LOG_HEADING`・`LOG_EMPTY`・`SECRET_ROLL_TEXT`・`SECRET_MARK`・`TOTAL_LABEL`・`modifierLabel`・`rollLabel`）を移す。`copy.ts` には共通（見出し・失敗・混雑の文・`COLOR_NAMES`・`sidesLabel`・`dieLabel`）だけを残す。値は変えない
- `src/input.css`（新規）へ `index.css` の「振る欄」の節（`.dice-form`〜`.dice-notice-text`）を、`src/result.css`（新規）へ「盤」「ログ」の節を移す。`index.css` は `@import '@tasuki/ui';` の次に `@import './input.css';`・`@import './result.css';` を置き（`apps/agenda-web/src/index.css` と同じ形）、骨組み（`.ui-room-header`・`.dice-room`・`.dice-column`・`.dice-error`・`.dice-hint`）だけを持つ。移した規則と残した規則で、同じ要素に同じ性質を違う値で書いていないことを `git grep` で確かめる（読み込み順が変わるため）
- `tests/copy-fits-font-base.test.ts` の `allTexts()` を、`copy`・`copy-input`・`copy-result` の 3 つのモジュールを平たくする形にする。`tests/spacing-css.test.ts` の `css` を、3 つの CSS をつないだ文字列にする（`.dice-secret`・`.dice-notice` の契約を移した先でも見る）
- 移した定数を読むファイル（`RollForm.tsx`・`RollLog.tsx`・`NumbersStage.tsx`・試験）の import を直す

### Task 0b: 舞台の型に区画を足す（3D・結果と共有する契約）

**Produces（足すものはこれだけ。既存の欄は変えない）:**

```ts
// apps/dice-web/src/stage/types.ts
/** 盤の割り方（設計 §4.5）。1 つは全面・2 つは左右・3〜4 つは 2×2 */
export type StageLayout = 'single' | 'pair' | 'quad';
/** 割り方の中の位置。single は 0、pair は 0（左）・1（右）、quad は 0（左上）・1（右上）・2（左下）・3（右下） */
export type StageSlot = 0 | 1 | 2 | 3;
/** 割り方ごとの位置の数（single 1・pair 2・quad 4）。盤の数の上限は quad の 4 */
export function slotCountOf(layout: StageLayout): 1 | 2 | 4;
export interface StageTray { /* 既存の key・owner・dice・durationMs・elapsedMs */ readonly slot: StageSlot }
export interface StageProps { /* 既存の trays・quality */ readonly layout: StageLayout }
```

- 契約（docstring に書く）: `trays` の `slot` は重ならず、`slotCountOf(layout)` 未満。空いた位置は空のまま描く（詰めない）。**転がっている盤の `slot` は、その振りが止まるまで変わらない**。`layout` が転がっている間に大きくなるかどうかは、結果の計画の「利用者が決めたこと」で決まった（案 A で確定。大きくなりうる。舞台は盤の中の転がりを区画の大きさに合わせて描き直し、転がりをやり直さない）
- 土台の `traysOf`（`src/dice-view.ts`）を、今までの盤の集め方（転がっている振りと参加者ごとの最新）のまま、古い順に `slot` を 0 から振り、数で `layout` を決める形にする（1 → single・2 → pair・3〜4 → quad）。**振る舞いの変わる点は 1 つだけ**: 盤が 5 つ以上になる場面（5 人以上が振った後）では、新しい方の 4 つだけを出す（`slot` を重ねないため）
- `NumbersStage`: 根に `data-layout`、盤に `data-slot` を付けるだけ（位置を決める CSS は結果の PR）。数字・名前・「？」・待ちの表示は土台のまま
- 試験（現物の値）: `Given 転がっている 1 件 / When traysOf / Then slot 0・layout single`・`Given 3 人の最新 / When traysOf / Then slot は 0・1・2 で layout は quad`・`Given 5 人の最新 / When traysOf / Then 新しい方の 4 つで slot は重ならない`・`Given layout pair と slot 1 の盤 / When NumbersStage を描く / Then 根の data-layout は pair・盤の data-slot は 1`。型の変更に追従する既存の試験（`dice-view.test.ts`・`dice-room.test.tsx`・`numbers-stage.test.tsx`）を直す

### 下ごしらえの締め

- 0a・0b で import と本文が動くので、dice-web の変異のパッチ（土台の 3861〜3874）を全件の `apply --check` で見て、当たらなくなったものを作り直す（`docs/guides/procedures/mutations.md`）。0b の「盤は 4 つまで」に変異を 1 本足す（ID 3888）
- 流す: `pnpm --filter @tasuki/dice-web test`・型・lint・`node scripts/audit-ui-components.mjs`・`node scripts/audit-structure.mjs`・scripts の自己テスト・`pnpm test`（全件）・`pnpm check:fast`・E2E 全件（`dice.spec.ts` を含む）
- 別のエージェントの敵対的レビュー（差分とコードを渡す。「振る舞いが変わった所を挙げよ」を足す）→ 直し → 先行する作業の確認 → push はまとめ役 → PR（`Refs #725`・閉鎖キーワードを書かない）→ `/code-review <番号>` → 直し

## Review Focus

試験が自然には踏まない、利用者が踏みやすい条件。各行の試験は、持ち主の Task に足す。

1. **伏せた出目が漏れない** — この PR は出目に触らない。振る前の確かめは式（面・個数・色）だけから描き、ログ・盤・フレームを読まない。入力の部品が `DiceView`・`RollView` を import しないことを試験で固定する（Task 2）。端末に覚える JSON のキーは `version`・`items`・`sides`・`color` だけで、`value`・`total`・`secret`・`name`・`count`・`modifier` に当たるキーが無い（Task 3）
2. **上限ちょうどと 1 個超え** — `10D6` で D6 の「足す」が押せない・`4D100+1D6` で D100 は押せないが D6 は押せる（10 個ちょうど）・`1D6` を色ちがいで 10 項にした後は「色ちがいで足す」も面のボタンも押せず、項と個数の両方の上限に同時に当たっても出す理由は個数の 1 つ・修正値 `+999` で「+1」が押せない。押せない理由が、押す前に `aria-describedby` で読める（Task 1・Task 2）
3. **ボタンと記法の行き来** — ボタンで組む → 欄に記法が出る → 欄を書き換える → ボタンの個数と色が追従する。読めない式を打っている間にボタンを押すと、最後に読めた式に足して欄を書き直す（2 つの式を持たない）（Task 1・Task 2）
4. **色の決まり方** — ボタンで面を足すと、その面に覚えた色（無ければ既定の順）。色ちがいで足すと、その面で使っていない次の色（6 色を使い切ったら重複を許す）。同じ面に色が複数あれば、覚えるのは最初の項の色。記法の欄から入れた項は既定の順で、ただし前の式に同じ面の項があればその色を保つ（設計 §12.2 の最後の項）。振ったときだけ覚える（並びの上で色を変えただけでは覚えない）（Task 1・Task 3）
5. **転がっている間・切断中・送信中** — 選ぶだけの組み合わせ・ボタンで式は組めるが、「振る」は押せず、Enter でも送らない（土台の試験を保つ）（Task 2）
6. **壊れた端末の保存** — 版の違う値・別の型・知らない面（`7`）・知らない色（`'gold'`）・`localStorage` が投げる環境で、例外を出さず、その面は既定の色に落ちる（Task 3）

## Tasks

各 Task は「試験を書く → 赤を見る → 実装 → 緑 → コミット」で進める。試験の名前は Given / When / Then の形で、番号を入れない（SC029・SC032）。

### Task 1: 組んでいる式の純粋判断（`src/input/draft.ts`）

**Files:** `apps/dice-web/src/input/draft.ts`・`src/input/presets.ts`・`tests/input-draft.test.ts`・`tests/input-presets.test.ts`

**Produces:**

```ts
// draft.ts（React と端末を読まない。読むのは @tasuki/dice-core だけ）
/** 面ごとに覚えた色（無い面は既定の順の色を使う） */
export type FaceColors = Readonly<Partial<Record<DiceSides, DiceColor>>>;
export interface Draft {
  readonly spec: RollSpec;          // terms は空でよい（まだ何も選んでいない）
  readonly faceColors: FaceColors;  // 開いたときに端末から読んだ色（Task 3）。振るまで変えない
}
/** 開いたときと「やり直す」の後の式。式はいつも空（覚えた色は保つ） */
export function emptyDraft(faceColors: FaceColors): Draft;   // { spec: { terms: [], modifier: 0 }, faceColors }
export const EMPTY_DRAFT: Draft;                             // emptyDraft({})
/** 既定の順の色。項の位置 i に DICE_COLORS[i % 6]（parseNotation の割り当てと同じ） */
export function defaultColorAt(termIndex: number): DiceColor;
export type AddBlock = 'too-many-dice';
export type ModifierBlock = 'modifier-max' | 'modifier-min';
export function addBlockOf(draft: Draft, sides: DiceSides): AddBlock | null;
export function addDie(draft: Draft, sides: DiceSides): Draft;        // 押せないときは同じ参照を返す
/** 項 termIndex と同じ面で、個数 1・色ちがいの項をすぐ下（termIndex + 1）に足す。押せないときは同じ参照 */
export function addColorVariant(draft: Draft, termIndex: number): Draft;
export function variantBlockOf(draft: Draft, termIndex: number): AddBlock | null;
/** その面の項でまだ使っていない色を DICE_COLORS の順で最初の 1 つ。6 色とも使っていれば DICE_COLORS[0]（重複を許す） */
export function nextVariantColor(draft: Draft, sides: DiceSides): DiceColor;
export function removeDie(draft: Draft, sides: DiceSides): Draft;
export function countOf(draft: Draft, sides: DiceSides): number;      // その面の個数（項をまたいで足す）
export function modifierBlockOf(draft: Draft, delta: 1 | -1): ModifierBlock | null;
export function shiftModifier(draft: Draft, delta: 1 | -1): Draft;
export function setTermColor(draft: Draft, termIndex: number, color: DiceColor): Draft;
export function notationOf(draft: Draft): string;                     // 項が空なら ''。それ以外は formatExpr
export function fromNotation(prev: Draft, text: string): Result<Draft, DiceError>;
export function isRollable(draft: Draft): boolean;                    // validateSpec が通る
/** 振った式から、面ごとの色を覚えた色へ重ねる（同じ面が複数の項にあれば、その面の最初の項の色） */
export function rememberColors(prev: FaceColors, spec: RollSpec): FaceColors;
```

- **初めの式は空**（`emptyDraft`）。理由: 土台の試験と E2E の「空の式で振ると文言を出して送らない」をそのまま保てる。選ぶだけの組み合わせを 1 回押せば振れる
- `addDie`: その面の項があれば**最後の項**の `count + 1`。無ければ末尾に `{ count: 1, sides, color: faceColors[sides] ?? defaultColorAt(項の位置) }` を足す。`addBlockOf` が null でなければ変えない
- `addBlockOf`・`variantBlockOf`: 足した後の `physicalCountOf` が `MAX_PHYSICAL_DICE` を超えるなら `'too-many-dice'`（D100 は 2 個ぶん）
- **項の数の上限（`MAX_TERMS`）は理由に持たない（見直した結果）**: 色ちがいで項が増えても、どの項も 1 個以上なので、項が `MAX_TERMS`（10）件なら物理の個数も 10 以上で、次の 1 項は必ず個数の上限にも当たる（`1D6` を色ちがいで 10 項にすると、項 10・個数 10 で両方に同時に当たる）。**両方に当たるときは個数の理由を出す**（利用者が数えているのはダイスの個数で、項は画面の行の数にすぎない）。2 つの上限の値の関係（`MAX_TERMS >= MAX_PHYSICAL_DICE`）が崩れたら見直す。この関係を試験で固定する
- **色ちがいで足す**（`addColorVariant`）: 項 `termIndex` と同じ面の項を `{ count: 1, sides, color: nextVariantColor(draft, sides) }` で、その項のすぐ下に差し込む。面のボタンは今までどおりその面の**最後の**項の個数を増やすので、色ちがいの項を足した後に面のボタンを押すと、下に足した方の項が増える
- `removeDie`: その面の**最後の項**から 1 個減らし、0 になったら項を消す。その面が無ければ同じ参照
- `shiftModifier`: 絶対値が `MAX_MODIFIER_ABS` を超える側へは動かない（`modifierBlockOf` が理由を返す）
- `setTermColor`: その項の色だけを変える（`faceColors` は変えない。覚えるのは振ったとき）
- `fromNotation`: `parseNotation` に渡す（色は既定の順で返る）。成功したら、各項について「`prev.spec.terms` に同じ面の項があれば、その面の最初の項の色を保つ」（ボタンや並びの上で選んだ色は、その面の項が式に残っているあいだ保つ。設計 §12.2）。それ以外は既定の順のまま（覚えた色は使わない）。空文字・空白だけは `emptyDraft(prev.faceColors)` で `ok`
- **同じ面で色の違う組**（赤の `2D6` と青の `2D6`。設計 U10 の「赤は攻撃、青は防御」）は、ボタンだけで作れる: D6 を 2 回 → `2D6` の行の「色ちがいで足す」→ D6 を 1 回（下の項が `2D6` になる）。色は項ごとの選択で後から変えられる
- `presets.ts`: `export const PRESETS: readonly { readonly count: number; readonly sides: DiceSides }[]`。**出発点の並びは `1D6`・`2D6`・`3D6`・`1D10`・`1D20`・`1D100`**（面の小さい順・同じ面は個数の順。設計 §12.2 の 6 つ）。`applyPreset(draft, preset): Draft` は式を `{ terms: [{ count, sides, color: faceColors[sides] ?? defaultColorAt(0) }], modifier: 0 }` に置き換える（足し込まない）
- 試験（現物の値）:
  - `Given EMPTY_DRAFT / When 見る / Then notationOf は "" で isRollable は偽`
  - `Given 空の式・覚えた色なし / When D6 を 2 回・D4 を 1 回足す / Then notationOf は "2D6+1D4" で、色は ruby・sapphire（既定の順）`
  - `Given D6 に amber を覚えている / When D6 を足す / Then 項の色は amber`
  - `Given D6 に amber を覚えている / When 記法 "2D6" を読む / Then 色は ruby（記法は既定の順）`
  - `Given 2D6（emerald に変えた）+1D4 / When 記法 "3D6+1D8" を読む / Then D6 の項は emerald のまま・D8 の項は既定の順の sapphire`
  - `Given 10D6 / When D6 の足す理由を見る / Then 'too-many-dice' で、addDie は同じ参照`
  - `Given 4D100+1D6（物理 9 個） / When 見る / Then D100 は 'too-many-dice'・D6 は null`
  - `Given 2D6（ruby） / When 項 0 に addColorVariant / Then 項は [2D6 ruby, 1D6 sapphire] の 2 項で、色が違う`
  - `Given 2D6（ruby）+1D6（sapphire） / When D6 を足す / Then 下の項が 2D6 sapphire になり、上の項は 2D6 ruby のまま`
  - `Given 1D6 を色ちがいで 6 項（ruby・sapphire・emerald・amethyst・amber・clear） / When 項 0 に addColorVariant / Then 足した 7 項目の色は ruby（重複を許す）`
  - `Given 1D6 を色ちがいで 10 項（項 10・個数 10） / When variantBlockOf と addBlockOf（D4） / Then どちらも 'too-many-dice' で、addColorVariant は同じ参照`
  - `Given MAX_TERMS と MAX_PHYSICAL_DICE / When 比べる / Then MAX_TERMS >= MAX_PHYSICAL_DICE`（項の上限を理由に持たない前提を固定する）
  - `Given 9D6 / When D6 の項に addColorVariant / Then 足せる（10 個ちょうど）`・`Given 4D100+1D6 / When D6 の項に色ちがい / Then 'too-many-dice'（11 個）`
  - `Given 修正値 999 / When +1 の理由を見る / Then 'modifier-max'`・`-999` の `-1` は `'modifier-min'`
  - `Given 記法 "2D7" / When 読む / Then err の code は 'DICE_INVALID_SIDES'`（`parseNotation` の返す値を写す。現物で確かめる）
  - `Given 1D20 の式 / When 2D6 を選ぶ / Then 式は 2D6 だけ（修正値 0）`
  - `Given 覚えた色 { 6: ruby } / When 2D6（sapphire）+1D4（amber）を振ったとして rememberColors / Then { 6: sapphire, 4: amber }`・`Given 2D6（ruby）+1D6（sapphire） / When rememberColors / Then D6 は ruby（その面の最初の項）`
- Review Focus 2・3・4 の純粋判断の試験をここに置く

### Task 2: 入力の部品と `RollForm` の作り替え

**Files:** `src/components/RollForm.tsx`（中身を差し替える）・`src/components/input/{FaceButtons,ModifierControl,PresetList,DicePreview,NotationField}.tsx`・`src/copy-input.ts`・`src/input.css`・`tests/roll-form.test.tsx`・`tests/input-*.test.tsx`・`tests/input-rendered-text.test.tsx`・`tests/support/input-states.ts`

**Consumes:** Task 1

画面の並び（DOM の順。狭い幅ではこの順に縦に積む）。区画は土台のまま `.ui-workspace-main` の中の `<form class="dice-form">`。

1. **選ぶだけの組み合わせ**（`PresetList`）: `.ui-button--secondary .ui-button--sm` を 6 つ。押すと式を置き換える
2. **面ごとの個数**（`FaceButtons`）: 面ごとに 1 行（`sidesLabel`・個数・「へらす」「足す」）。「足す」「へらす」は `.ui-button--secondary .ui-button--sm`（当たりは 44px。部品が持つ）。押せないときは `disabled` にし、行の下の理由の欄（文言が無くても 1 行の高さを持つ。土台の `.dice-notice` と同じ考え方）に理由を出し、ボタンの `aria-describedby` で指す
3. **修正値**（`ModifierControl`）: 「-1」「+1」と現在の値。押せない理由は 2 と同じ欄の形
4. **これから振るダイス**（`DicePreview`・設計 §4.9 の振る前の確かめ）: 項ごとに、色・面の札を個数ぶん静止して並べ（色の印と色の名前の両方。D100 は D10 の札 2 個を組で）、**項ごとの色を `<select class="ui-select">` で変える**（ラベルは「`2D6` の色」の形。設計 §4.9「項ごとに色を変える操作は、この並びの上で行う」）。各項の行に**「色ちがいで足す」**（`.ui-button--secondary .ui-button--sm`・`addColorVariant`）を置き、押せないときは `disabled` にして理由を 2 と同じ形で `aria-describedby` に結ぶ。足した後は新しい項の色の選択へフォーカスを移す。項が無いときは空のときの一言
5. **式**（`NotationField`）: 土台の欄を保つ（ラベル `NOTATION_LABEL`・`aria-describedby` に説明）。**説明を欄のそばに常に出す**。ボタンで式が変わると欄の文字を `notationOf` で書き直す。欄を打つと `fromNotation` で読み、読めれば式を差し替える。読めない間は式を差し替えず（最後に読めた式を保つ）、エラーの文言は送信か欄から離れたとき（`blur`）に出す（打っている途中で叱らない）
6. 「ふせて振る」のチェック（土台のまま）・知らせの置き場（土台の `.dice-notice` のまま）
7. **操作の並び**: `<div class="ui-actions ui-actions--dock">` を**フォームの最後の子**に置く（帯はその範囲の中で留まる。`packages/ui/README.md`「`.ui-actions--dock`」・ADR-0036）。中身は「やり直す」（副・`emptyDraft(faceColors)` に戻す）と「振る」（主・`.ui-button--lg`・最後）の 2 つ。40rem 未満では 2 列の格子で「副 主」の 1 段

- 「振る」は、土台のとおり `!canOperate || rolling` で押せない。**式が空でも押せる**（押すと土台と同じく `DICE_EMPTY` の文言を出して送らない。土台の試験「空の式」を保つ）
- 振った後も式は残す（同じ式をすぐ振り直せる）。振ったときに `rememberColors` で覚えた色を更新する（端末への書き込みは Task 3 で足す）
- 文言の候補（`copy-input.ts`。字は `copy-fits-font-base` で確かめ、外れたら言い換える）:
  - `NOTATION_HINT = '個数 D 面の数。例: 2D6+3 は 6 面を 2 個振って 3 を足す'`（設計 §12.2 の文。土台の値を置き換える）
  - `PRESETS_HEADING = 'よく使う式'`・`FACES_HEADING = 'ダイスを選ぶ'`・`MODIFIER_LABEL = '修正値'`・`PREVIEW_HEADING = 'これから振るダイス'`・`PREVIEW_EMPTY = 'ダイスを選ぶか、式を打ってください'`・`CLEAR_BUTTON_INPUT = 'やり直す'`
  - `addLabel(sides)` → `` `D${sides} を 1 個足す` ``・`removeLabel(sides)` → `` `D${sides} を 1 個へらす` ``・`termColorLabel(expr)` → `` `${expr} の色` ``・`VARIANT_BUTTON = '色ちがいで足す'`・`variantLabel(sides)` → `` `D${sides} を色ちがいで 1 個足す` ``（読み上げの名前）
  - `tooManyDiceText(max)` → `` `ダイスは 1 回に ${max} 個まで（D100 は 2 個と数えます）` ``・`modifierLimitText(max)` → `` `修正値は ±${max} まで` ``
- CSS は `input.css` にだけ書く。部品（`.ui-button`・`.ui-select`・`.ui-actions`・`.ui-stack`・`.ui-section-head`・`.ui-note`）を当て、配置と間だけを画面のクラスで書く。縦の間は親の `gap`（ブロックの中 `--space-2`・区画の中 `--space-3`）。色の印は Task 4 のトークン（Task 4 の前は名前だけで出す）
- 試験（`tests/roll-form.test.tsx` に足す。土台の 11 件は保つ）:
  - `Given 開いた直後 / When 見る / Then 式の欄は空で、これから振るダイスは空のときの一言`
  - `Given 空の式 / When D6 の足すを 2 回押す / Then 式の欄は "2D6" で、振ると terms [{ count: 2, sides: 6, color: 'ruby' }] を渡す`
  - `Given 10D6 / When 見る / Then D6 の足すは disabled で、aria-describedby の先に「ダイスは 1 回に 10 個まで」が出ている`
  - `Given 2D6 / When 欄を "2D6+1D4" に書き換える / Then D4 の個数は 1 になり、これから振るダイスに D4 の札が 1 枚増える`
  - `Given 欄が "2D" / When D6 の足すを押す / Then 欄は最後に読めた式に 1 個足した記法に書き直される`
  - `Given 2D6 の項の色の選択 / When サファイアを選んで振る / Then terms の color は 'sapphire'`
  - `Given D6 を 2 回 / When 2D6 の行の「色ちがいで足す」→ D6 を 1 回 → 振る / Then terms は [{ count: 2, sides: 6, color: 'ruby' }, { count: 2, sides: 6, color: 'sapphire' }] で、式の欄は "2D6+2D6"`
  - `Given 10D6 / When 見る / Then 「色ちがいで足す」は disabled で、aria-describedby の先に個数の上限の一言`
  - `Given 2D6+1 / When やり直す / Then 式の欄は空・修正値は 0`
  - `Given 自分の振りが転がっている / When よく使う式を押す / Then 式は変わるが「振る」は押せない`
  - `Given 帯 / When 見る / Then 「振る」は ui-actions--dock の最後の子で、フォームの最後の子が帯`
  - `Given 入力の部品のファイル / When import を読む / Then DiceView・RollView を読まない`（Review Focus 1）
- `tests/input-rendered-text.test.tsx`: 入力の場面（上限に達した・項が 3 つ・色を変えた・読めない式）を描いて `outsideBase` が空
- Review Focus 1・2・3・5 の画面の試験をここに置く

### Task 3: 面ごとの色を端末に覚える（`src/storage/dice-colors.ts`）

**Files:** `src/storage/dice-colors.ts`・`src/components/RollForm.tsx`（読み書きをつなぐ）・`tests/dice-colors.test.ts`・`tests/roll-form.test.tsx`・`scripts/lib/layer-direction.mjs`（`WEB_IO_FILES` に 1 行。置く場所は「ファイルの境」）

**Consumes:** Task 1 の `FaceColors`・`rememberColors`

**Produces:**

```ts
export const DICE_COLORS_KEY = 'tasuki.dice.face-colors';
export const DICE_COLORS_VERSION = 1;
export function loadFaceColors(storage?: Storage | null): FaceColors;           // 既定は safeLocalStorage()。読めなければ {}
export function saveFaceColors(colors: FaceColors, storage?: Storage | null): boolean;
```

- 書き読みは `@tasuki/web-kit/device` の `readVersionedList`・`writeVersionedList`・`safeLocalStorage` を使う（版つきの保存。`apps/agenda-web/src/storage/` と同じ型）。保存の形は `{ version: 1, items: [{ sides: 6, color: 'ruby' }, …] }`（面ごとに 1 件）
- 読んだ値の検証: 各項目は `sides` が `DICE_SIDES`、`color` が `DICE_COLORS` に入るものだけを採る。知らない面・知らない色・型の違う項目はその項目だけ捨てる（その面は既定の色に落ちる）。読みが `unreadable`・版が違う・投げる環境は `{}`
- 同じ面に色が複数あるとき、覚えるのは**その面の最初の項**の色（`rememberColors` の決まり。赤の `2D6` と青の `2D6` を振った後は、D6 を足すと赤から始まり、「色ちがいで足す」で青ではなく使っていない次の色が出る。青に戻すのは項ごとの選択）
- `RollForm`: 開いたときに `loadFaceColors()` で `emptyDraft` を作る。`onRoll` を呼んだときだけ `rememberColors` → `saveFaceColors` で書く（組んでいる途中・並びで色を変えただけでは書かない）
- 試験: `Given { 6: 'amber', 100: 'clear' } を書く / When 読む / Then 同じ`・`Given 書いた JSON / When キーを集める / Then version・items・sides・color だけ（value・total・secret・name・count・modifier が無い）`・`Given 項目 { sides: 7, color: 'ruby' } と { sides: 6, color: 'gold' } と { sides: 4, color: 'emerald' } / When 読む / Then { 4: 'emerald' } だけ`・`Given 版 2 の値・壊れた JSON / When 読む / Then {}`・`Given getItem が投げる偽の Storage / When 読む / Then {} で例外を出さない`・画面で `Given D6 をサファイアにして振る / When 開き直す / Then D6 を足すとサファイア`・`Given 並びで色を変えただけ / When 開き直す / Then 覚えていない`
- 監査: `node scripts/audit-dependency-direction.mjs`（層の向き）。`WEB_IO_FILES` から外して赤になることを見る
- Review Focus 1（保存の JSON）・4・6 の試験をここに置く

### Task 4: ダイスの 6 色のトークン

**Files:** `packages/ui/src/tokens/palette.css`・`packages/ui/gallery.html`・`src/input.css`

- トークン層に役割の名前で 6 つ足す: `--dice-ruby`・`--dice-sapphire`・`--dice-emerald`・`--dice-amethyst`・`--dice-amber`・`--dice-clear`（`packages/ui/README.md`「語彙に相当が無い色は、役割の名前でトークン層に足します」）。値の出発点は、ルビー・サファイア・エメラルド・アメジスト・アンバーは felt-800 の上で印として見分けられる彩度の色、クリアは `--ivory-faint` 相当（字ではなく印の色なので AA の対象外。ただし印には必ず色の名前を添える）
- `gallery.html` に 6 つを載せる（載せ忘れは `audit-ui-components` が落とす）
- `input.css` で `[data-color='ruby']` などから色の印へ当てる（土台の札が既に `data-color` を持つ）
- **3D の舞台の色の値とは別に持つことになる**（設計 §4.9「実際の色の値は舞台が持つ」）。3D の PR が値を決めたら合わせる、を PR 本文の「確かめられなかったこと」に書き、まとめ役へ伝える
- 流す: `node scripts/audit-ui-components.mjs`・`pnpm --filter @tasuki/ui test`

### Task 5: E2E と実画面

**Files:** `e2e/specs/dice-input.spec.ts`・`e2e/support/dice-input.ts`（必要なら `e2e/support/dice.ts` の入力の補助）

- 題の頭にタグを書く（`@core` は 1 つ目の describe だけ。`spec-tags.test.ts`）
  - `Given 2 人が同じルーム / When 片方がボタンだけで赤（ルビー）の 2D6 と、色ちがいで足して青（サファイア）にした 2D6 を組んで振る / Then 欄は "2D6+2D6" で、両方のログにルビーとサファイアの 2 つの色の名前が出る`
  - `Given 記法で 2D6+1D4 を打ち、並びで D4 の項の色をアメジストにする / When 振る / Then ログの D4 はアメジスト`
  - `Given よく使う式の 2D6 / When 押してそのまま振る / Then 両方のログに 2D6 の行が出る`
  - `Given D6 の項の色をアンバーにして振った / When 開き直して D6 を足す / Then 並びの D6 はアンバー`
  - `Given 10D6 を組む / When D6 の足すを見る / Then 押せず、理由の一言が見える`
  - `Given 320px / When 入力の区画を下へスクロールする / Then 帯が下端に留まり、最下部で中身を隠さない`（`e2e/support/buttons.ts` の `expectDockPinned`・`expectFocusNotHiddenByDock`）
  - `Given 入力の区画 / When 320・768・1280・1920 で測る / Then 押せる操作は 44px 以上で重ならない`（`expectScreenAcrossWidths`）・`expectFieldsAtLeast16px`
- 既存の `e2e/specs/dice.spec.ts` の場面が通ること（`roll()` の補助は欄に打って「振る」を押す形のまま通る見込み。外れたら入力の補助だけを直す）
- `docs/guides/procedures/live-check.md` に従い、320・768・1280 で撮って段組みと溢れを目で見る。**E2E は全件を流す**

### Task 6: 変異・全件の検査・レビュー・PR

- `docs/guides/procedures/mutations.md` に従って変異を宣言する（帯 3876〜3887）。守る性質:
  1. 足すの上限で D100 を 2 個と数える
  2. 上限ちょうど（10 個）は足せて、超える 1 個は足せない
  3. 色ちがいで足すと、その面で使っていない次の色の項がすぐ下に入る（同じ色・別の位置にしない）
  4. 面を足すと、覚えた色があればそれを使う（既定の順に落とさない）
  5. 記法から読んだ項は、前の式に同じ面があるときだけその色を保つ
  6. へらすはその面の最後の項から減らし、0 で項を消す
  7. 修正値は ±999 で止まる
  8. ボタンで変えた式が欄の文字に出る（欄と式が 1 つ）
  9. 押せないボタンの理由が `aria-describedby` で結ばれる
  10. 端末から読んだ色の、知らない面・知らない色を捨てる
  11. 色を覚えるのは振ったときだけ（並びで変えただけでは覚えない）
  12. 同じ面に色が複数あるとき、覚えるのはその面の最初の項の色
  （選ぶだけの組み合わせの置き換え・「振る」が帯の最後にあることは、単体の試験と E2E で守り、変異は帯が足りれば足す）
  `--id` で検出を見て、全件の `apply --check` と scripts の自己テストを流す。**`RollForm.tsx` を作り替えるので、土台の 3865・3866 のパッチは当たらなくなる見込み**（下ごしらえで作り直した後の版から、さらに作り直す）。自己テスト「宣言した変異が当たること」が名指しした分を作り直す
- `pnpm test`（全件）と `pnpm check:fast`。変異が全件へ倒れたら止め、`--id` で絞る
- 別のエージェントの敵対的レビュー（`docs/guides/procedures/adversarial-review.md`。差分とコードを渡し、実装した側の結論は渡さない。「設計に無い判断を挙げよ」「端末に覚える値に出目・名前・伏せたか・式が入る道を探せ」を足す）→ 直し
- 先行する作業の確認（`docs/guides/procedures/prior-work.md`。結果の枝 `feature/725-dice-result` の状態も見る）→ push はまとめ役 → PR → `/code-review <番号>` → 直し → 直した差分のレビュー
- PR 本文は 3 区分。**閉鎖キーワードを書かない**（題と本文は `Refs #725`。squash の子の題に `fix: #725` を書かない）
- 結果の PR が先にマージされたら、この枝を main に積み直し、「ファイルの境」の両方の行（`WEB_IO_FILES`・変異の宣言の末尾・`e2e/support/dice.ts`）を合わせ、全件の `apply --check` を流し直す

## 検証の時間の見積もり

土台の計画の見積もり（`2026-12-05-dice-foundation.md`）と、手元のメモ（`pnpm test` 全体が約 40 秒・E2E が数分）を根拠にした見込み。2 倍を超えたら利用者へ報告する。

**下ごしらえの PR（Task 0a・0b）**

| 検証 | 1 回 | 回数 | 計 |
|---|---|---|---|
| `dice-web` の単体と型・lint | 約 1 分 | 5 | 約 5 分 |
| 監査（`audit-ui-components`・`audit-structure`）と scripts の自己テスト | 約 1 分 | 3 | 約 3 分 |
| 変異（作り直した分と 3888） | 約 10 分 | 1 | 約 10 分 |
| `pnpm test` 全件・`pnpm check:fast` | 約 5 分 | 2 | 約 10 分 |
| E2E 全件 | 約 5 分 | 1 | 約 5 分 |

**入力の PR（Task 1〜6）**

| 検証 | 1 回 | 回数 | 計 |
|---|---|---|---|
| `dice-web` の単体（`pnpm --filter @tasuki/dice-web test`） | 約 30 秒 | 20 | 約 10 分 |
| `@tasuki/ui` の単体と `audit-ui-components` | 約 30 秒 | 4 | 約 2 分 |
| 型・lint（dice-web・ui） | 約 1 分 | 7 | 約 7 分 |
| `audit-dependency-direction`（`WEB_IO_FILES` の破壊検証を含む） | 約 30 秒 | 2 | 約 1 分 |
| `pnpm test` 全件 | 約 1 分 | 3 | 約 3 分 |
| E2E（`dice-input` と `dice` の spec） | 約 2 分 | 4 | 約 8 分 |
| E2E 全件 | 約 5 分 | 2 | 約 10 分 |
| 変異（`--id` で足した分・作り直した分） | 約 10 分 | 2 | 約 20 分 |
| `pnpm check:fast`（変異を除く段） | 約 5 分 | 3 | 約 15 分 |
