# ダイスの土台（#725・PR 1 本目）実装計画

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
>
> マージ後の節は書き換えない。後から分かったことは末尾の補遺の節に書く（`docs/guides/design-doc-revision.md`）。

**Goal:** ダイスの道具（`/dice/`・`?tool=dice`）を、**3D 抜きで道具として通る**ところまで 1 本の PR で足す。式を打って振ると、ルームの全員に同じ出目が数字で出て、伏せた出目は本人以外へ届かない。

**Architecture:** checkin と同じ型（受け手ごとに違う投影を、接続 1 本ずつへ送る）。規則は 9 つ目の文脈 `packages/dice-core`（直接遷移関数 ＋ `Result`・乱数と時計は引数）に置き、`apps/tasuki-sync` に接続の種類を足し、画面は `apps/dice-web` が持つ。3D の舞台は、この PR では**型と、数字だけを出す代わりの部品**だけを置く。

**Tech Stack:** TypeScript・valibot・neverthrow・fast-check・vitest・Bun（同期サーバーの試験）・React 19・Vite・Playwright。**この PR は新しい依存を足さない**（three・cannon-es は 3D の PR で、ADR の採択の後に足す）。

**Spec:** [`docs/superpowers/specs/2026-12-04-dice-design.md`](../specs/2026-12-04-dice-design.md)（以下「設計」）。この計画が受け持つのは設計 §10 の 1（土台 PR）。並列の 3 本（3D・画面・外回り）は、土台のマージ後に別の計画にする。

## Constitution Check

憲法（[`docs/constitution.md`](../../constitution.md) v2.1.4）のコンプライアンスゲート。

| 原則 | 判定 | 根拠 |
|---|---|---|
| I. テスト駆動開発 | 通過 | 各 Task を Red → Green で書く。core は性質テストを先に置く |
| II. 技術選定は ADR を通す | 通過 | 新しい文脈と three・cannon-es の採用を ADR（Proposed）に書く。採択は利用者が行う。この PR は依存を足さない |
| III. 揮発インメモリと単純運用 | 通過 | 状態は `InMemoryDiceStore` だけ。ルームの破棄で消す。サーバーは物理を計算しない |
| IV. 境界の型安全 | 通過 | コマンドは `v.strictObject`、遷移は `Result`、ドメインは例外を投げない |
| V. 実画面検証 | 通過 | Task 6 で E2E（Caddy 越し）と実画面の撮影を行う |
| VI. 依存は内向き | 通過 | `dice-core` は `@tasuki/*` に依存しない。乱数・時計は注入する |
| VII. 検査は壊して確かめる | 通過 | Task 7 で変異を宣言し、`--id` で検出を確かめる。監査の登録は外して赤を見る |
| VIII. 記録が正本 | 通過 | 決定は ADR、経緯は設計、上限の値は `limits.ts` を正本にする |
| IX. 小さく回す | 通過 | ISSUE 1 本・PR は土台＋並列 3 本（設計 U9。3D は依存と危険度が違い、単独で戻したい）。配布は 4 本が揃ってから利用者が 1 回で行う |
| X. 抽象は実需で | 通過 | 受け手ごとの投影は checkin の形を写す。共通の部品を新しく作らない |
| XI. 秘密と個人情報を持ち込まない | 通過 | 伏せた出目は他の接続へ送らない。表示名はログ（wire）に載るがサーバーのログに出さない。`docs/adr/0011` に追記する |

**逸脱なし。** Complexity Tracking での正当化を要する項目はない。

## Global Constraints

- 上限と既定値の正本は `packages/dice-core/src/limits.ts`（値は Task 1）
- エラー値は判別子 `code` だけを持ち、文言は `error-messages.ts` に置く（`scripts/audit-domain-error-shape.mjs`）。wire のエラーフレームは `code` と `message`
- wire のフレームは非 strict で受け、コマンドは strict で受ける
- **伏せた振りを本人以外へ送るとき、`value` と `total` はキーごと載せない**（`null` や `0` で埋めない）
- wire に載せる経過（`elapsedMs`）は整数。サーバーの単調時計は小数の ms を返すので切り捨てる
- ドメインで `new Date(`・`Math.random`・`performance.now` を使わない（`audit-domain-side-effects`）
- ハンドラはログを書かない（表示名・式は利用者の入力）
- 画面に出す文言は書体の base 層に収める（足りない字は `scripts/fonts/build-base-fonts.py --add-chars`。`packages/ui/README.md`）
- 止まった後にダイス（この PR では数字の部品）の見た目を変える演出を入れない（設計 U6）
- 検査の前に `PATH=/home/vscode/.local/node-v26.13.1-linux-x64/bin:$PATH` を付ける（手元のシステムの Node は 22）
- Bash は 1 呼び出しに 1 操作（`AGENTS.md`「コマンドの書き方」）
- 変異 ID は **3830〜3899** をこの PR に予約する（2026-12-05 に引いた最大は 3815・予約は `RESERVED_3800_3829` まで・開いた PR は Renovate の #722 だけ）。着手の時点で引き直す（`docs/guides/procedures/mutations.md`）
- 枝は `feature/725-dice-foundation`。実装は 1 つの作業ツリーで Task の順に進める

## Review Focus

試験が自然には踏まない、利用者が踏みやすい条件。各行の試験は、持ち主の Task に足す。

1. **伏せた出目が、公開の前に本人以外へ届く経路** — 途中で入った人への最初の 1 通・再接続・名簿が変わったときの配り直し・本人の 2 本目の接続（こちらには届く）。届いたフレームの JSON に、他人の伏せた振りの `value`・`total` のキーが無い（Task 2 の性質テスト・Task 3 の実 WS）
2. **記法の崩れた入力** — 全角の数字と `Ｄ`・`0D6`・`2D7`・`D`・`2D6++3`・`2D6+3+4`・`1e3D6`・20 桁の数・空・空白だけ・`-2D6`。どれも振らずに `DICE_INVALID_NOTATION` か該当のコードで返り、例外を投げない（Task 1）
3. **同じ人の連打と、2 人の同時の振り** — 同じ人は自分の振りが `durationMs` に達するまで拒まれる。別の人は拒まれず、ログの順は届いた順（Task 2・Task 3 の実 WS）
4. **途中参加・再接続のときの経過** — `elapsedMs` が整数で、`durationMs` を超えない。過ぎた振りは `elapsedMs === durationMs` で届く（Task 2・Task 3）
5. **振った人が改名・退出した後** — ログの名前は振った時点のまま。退出した人の伏せた振りは伏せたまま残り、誰も公開できない（Task 2・Task 3）

## File Structure

| 置き場 | 新規／変更 | 責務 |
|---|---|---|
| `packages/dice-core/src/limits.ts`・`types.ts`・`errors.ts` | 新規 | 上限・面と色の一覧・型・エラーコード |
| `packages/dice-core/src/spec.ts` | 新規 | 振る内容の検証・ダイスの数え方・正規化した式・振りの長さ |
| `packages/dice-core/src/notation.ts` | 新規 | 記法の文字列 → 振る内容 |
| `packages/dice-core/src/dice.ts` | 新規 | 遷移（`roll`・`reveal`）とログの切り詰め |
| `packages/dice-core/src/projection.ts` | 新規 | `toView`（受け手ごとの投影・経過の計算） |
| `packages/dice-core/src/schemas.ts`・`error-messages.ts`・`index.ts` | 新規 | 境界のスキーマ・文言・公開面 |
| `apps/tasuki-sync/src/{ports,adapters,application,assembly}/dice-*` | 新規 | 保管・フレームの型・ハンドラ・配信・組み立て |
| `apps/tasuki-sync/src` の一覧（`tool-id.ts`・`raw-tools.ts`・`log/vocabulary.ts`・`destroy-room.ts`・`create-sync-server.ts`） | 変更 | 道具を足す手順 1〜5（`raw-tools.ts` の docstring） |
| `apps/dice-web` | 新規 | 最小の画面（式の入力・伏せ振り・数字の盤・ログ）・同期フック |
| `apps/dice-web/src/stage/types.ts`・`NumbersStage.tsx` | 新規 | 舞台の型（設計 §6.3）と、数字だけを出す部品 |
| `deploy/dice/`（`app.env`・`caddy/85-dice.conf`）・`e2e`（`harness/paths.ts`・`specs/dice.spec.ts`・`support/dice.ts` ほか一覧） | 新規／変更 | E2E の Caddy 越しに `/dice/` を出すのに要る分だけ |
| `scripts/audit-*.mjs`・`scripts/lib/layer-direction.mjs`・`scripts/lib/mutation-declarations/`・`scripts/mutations/`・`turbo.json` | 変更 | 監査の列挙・変異・タスクの定義 |
| `docs/adr/00NN-dice.md`・`docs/adr/0011`・`0017`・`0018`・`docs/adr/README.md`・`docs/adr/addenda.md`・`docs/guides/architecture.md`・`docs/guides/procedures/live-check.md` | 新規／変更 | 決定と文書 |

**この PR に入れないもの**（並列の 3 本が持つ）: three・cannon-es と 3D の舞台 / ボタンの入力・色の選択と振る前の確かめ・伏せ振りを公開する画面の操作・盤の区画・Markdown コピー・狭い幅 / 玄関の小道具・呼びかけの行き先・`deploy/dice/NOTES.md`・`verify:prod`。
ただし、道具の一覧に足した結果、**既存の試験や型が同じ PR での追加を求める場所**（例: `packages/web-kit/src/room/tool-destinations.ts` と玄関の一致の試験）は、求められた最小の分だけこの PR で足す。

道具の外で触る場所は、うちわけを足した PR（`git show --stat e4da7914`）と `git grep -lw track` の両方で引いて突き合わせる。

## Tasks

各 Task は「試験を書く → 赤を見る → 実装 → 緑 → コミット」で進める。コミットは Task ごとに 1 つ以上。手本は `packages/checkin-core`・`packages/roulette-core` と、同期サーバーの checkin の一式。

### Task 1: `dice-core` の振る内容（式・記法・上限）

**Files:** `packages/dice-core/{package.json,tsconfig.json,vitest.config.ts}`（`packages/checkin-core` を写す）・`src/{limits,types,errors,spec,notation}.ts`・`tests/{spec,notation}.test.ts`

**Produces:**

```ts
// limits.ts（値の正本）
export const MAX_PHYSICAL_DICE = 10;   // 1 回に振るダイス。D100 は 2 個と数える
export const MAX_TERMS = 10;
export const MAX_MODIFIER_ABS = 999;
export const LOG_LIMIT = 50;
export const MAX_NOTATION_LENGTH = 64;

// types.ts
export const DICE_SIDES = [4, 6, 8, 10, 12, 20, 100] as const;
export type DiceSides = (typeof DICE_SIDES)[number];
export const DICE_COLORS = ["ruby", "sapphire", "emerald", "amethyst", "amber", "clear"] as const;
export type DiceColor = (typeof DICE_COLORS)[number];
export interface Term { readonly count: number; readonly sides: DiceSides; readonly color: DiceColor }
export interface RollSpec { readonly terms: readonly Term[]; readonly modifier: number }

// spec.ts
export function validateSpec(spec: RollSpec): Result<RollSpec, DiceError>;
export function physicalCountOf(spec: RollSpec): number;          // D100 の 1 個は 2
export function formatExpr(spec: RollSpec): string;               // "2D6+1D4+2"・"1D20-1"・修正値 0 は書かない
export function rollDurationMs(physicalCount: number): number;    // 個数で単調に増える・整数

// notation.ts
export function parseNotation(text: string): Result<RollSpec, DiceError>;
```

- エラーコード（`errors.ts` の `DICE_DOMAIN_ERROR_CODES`）: `DICE_INVALID_NOTATION`・`DICE_EMPTY`（項が無い・個数 0）・`DICE_TOO_MANY`（`MAX_PHYSICAL_DICE` か `MAX_TERMS` 超え）・`DICE_INVALID_SIDES`・`DICE_INVALID_MODIFIER`。Task 2 で `DICE_STILL_ROLLING`・`ROLL_NOT_FOUND`・`ROLL_NOT_YOURS`・`DICE_INVALID_RANDOM` を足す
- 記法: `NdM` を `+` でつなぎ、末尾に `+K`／`-K` を 1 つまで。`D20` は `1D20`。大文字・小文字と空白は区別しない。**全角は受けない**（`DICE_INVALID_NOTATION`）。`MAX_NOTATION_LENGTH` を超える文字列は読まずに拒む
- `parseNotation` は色を、項の順に `DICE_COLORS` の先頭から割り当てる（6 項を超えたら先頭へ戻る）。色を変える画面の操作は画面の PR
- `rollDurationMs` の値は出発点として `1500 + 350 × 個数`（2 個で 2200・10 個で 5000。試作の長さに合わせた仮の値。3D の PR が実機で直す。設計 §11）
- 試験: 例示（設計 §4.2 の式の例・上限ちょうどの `5D100` と `10D6`・1 個超え）と性質（`parseNotation(formatExpr(spec))` が色を除いて `spec` に戻る・任意の文字列で例外を投げない）
- Review Focus 2 の試験をここに置く

### Task 2: `dice-core` の振り・公開・投影・スキーマ

**Files:** `src/{dice,projection,schemas,error-messages,index}.ts`・`tests/{dice,projection,projection-invariant,schemas,error-messages}.test.ts`・監査の列挙（下）

**Produces:**

```ts
// dice.ts
export interface RolledDie { readonly sides: DiceSides; readonly color: DiceColor; readonly value: number }
export interface Roll {
  readonly id: string;                       // `r${seq}`（状態の連番から作る）
  readonly by: { readonly id: string; readonly name: string };   // 名前は振った時点の写し
  readonly spec: RollSpec;
  readonly dice: readonly RolledDie[];       // 項の順に展開。D100 は { sides: 100, value: 1..100 } の 1 件
  readonly total: number;                    // 出目の和 ＋ 修正値
  readonly secret: boolean;
  readonly revealed: boolean;
  readonly startedAt: number;                // 単調時計。wire に載せない
}
export interface DiceState { readonly nextSeq: number; readonly rolls: readonly Roll[] }   // 古い順・LOG_LIMIT 件まで
export const INITIAL_DICE_STATE: DiceState;
export function roll(s: DiceState, input: {
  by: { id: string; name: string }; spec: RollSpec; secret: boolean; now: number;
  randomInt: (n: number) => number;          // 0 以上 n 未満の整数（`RandomSource.randomInt` と同じ契約。現物で確かめる）
}): Result<DiceState, DiceError>;
export function reveal(s: DiceState, input: { rollId: string; by: string; now: number }): Result<DiceState, DiceError>;

// projection.ts
export interface DieView { sides: DiceSides; color: DiceColor; value?: number }
export interface RollView {
  id: string; by: { id: string; name: string }; expr: string; dice: DieView[]; modifier: number;
  total?: number; secret: boolean; revealed: boolean; durationMs: number; elapsedMs: number;
}
export interface DiceView { you: string; rolls: RollView[] }
export function toView(s: DiceState, viewerId: string, now: number): DiceView;

// schemas.ts
export const DiceCommandSchema, DiceFrameSchema, DiceErrorFrameSchema, DICE_ERROR_CODES;
// error-messages.ts
export function diceErrorMessageFor(code: DiceErrorCode): string;
```

- `roll`: `validateSpec` を通す。ダイス 1 個につき `randomInt(sides)` を 1 回引き、`+1` して出目にする。範囲外・非整数が返ったら `DICE_INVALID_RANDOM`。
  **同じ `by.id` の直前の振りが `now - startedAt < rollDurationMs(…)` なら `DICE_STILL_ROLLING`**。`LOG_LIMIT` を超えたら古いものから落とす
- `reveal`: 無ければ `ROLL_NOT_FOUND`。`by` が振った人でなければ `ROLL_NOT_YOURS`。転がっている間は `DICE_STILL_ROLLING`。伏せていない・公開済みなら**同じ参照**を返す。公開は `revealed: true` にするだけ（行を足さない・`startedAt` を変えない）
- `toView`: `elapsedMs = min(durationMs, max(0, floor(now - startedAt)))`。**`secret && !revealed && by.id !== viewerId` の振りは、各ダイスの `value` と `total` のキーを作らない**
- コマンド: `dice.roll { terms: [{ count, sides, color }], modifier, secret }`・`dice.reveal { rollId }`（`v.strictObject`。`terms` は 1〜`MAX_TERMS` 件・`count` は 1〜`MAX_PHYSICAL_DICE` の整数・`sides`／`color` は picklist・`modifier` は整数で絶対値 `MAX_MODIFIER_ABS` まで。巨大な配列を検証の前に落とす）
- フレーム: `{ type: "dice", state: DiceView }`（非 strict）。エラーコードは接続層の共通のコード（`CheckinErrorCode` と同じ並び）＋ ドメインのコード
- 試験: 例示と性質
  - **投影の不変条件**（`projection-invariant.test.ts`。`packages/checkin-core/tests/projection-invariant.test.ts` の型を写す）: 任意の操作列と任意の受け手で、他人の伏せた未公開の振りを直列化した JSON に `"value"`・`"total"` が現れない。本人には全部が現れる
  - 任意の操作列の後で `rolls.length <= LOG_LIMIT`・`id` が重ならない・`total` が出目の和 ＋ 修正値
  - 出目が 1〜`sides` に収まる（`randomInt` に 0 と `sides - 1` を返させる）
- 監査への登録（`audit-dependency-direction`・`audit-domain-error-shape`・`audit-domain-side-effects`・`audit-structure`・`scripts/lib/layer-direction.mjs`）と `turbo.json` の `@tasuki/dice-core#test` もこの Task で行い、登録を外して赤になることを見る
- Review Focus 1・3・4・5 のドメインの試験をここに置く

### Task 3: 同期サーバーの経路

**Files:** `apps/tasuki-sync/src/ports/{dice-store,dice-server-msg}.ts`・`adapters/in-memory-dice-store.ts`・`application/{dice-handlers,dice-broadcast}.ts`・`assembly/dice.ts`・一覧の変更・`test/{dice-handlers,in-memory-dice-store,live-ws.dice}.test.ts`・`test/support/live/dice-client.ts`

**Consumes:** Task 2 の `roll`・`reveal`・`toView`・`DiceCommandSchema`・`diceErrorMessageFor`・`INITIAL_DICE_STATE`

- `raw-tools.ts` の docstring の手順 1〜6 に従う。定数は `TOOL_DICE = "dice"`。**`RAW_BROADCAST.dice` は `false`**（全員へ同じものを送る口を作らない）
- `dice-broadcast.ts`: `makeCheckinBroadcaster` と同じ形（`publish(roomCode)`・`sendCurrent(connId, roomCode)`）。接続 1 本ずつへ、その接続の参加者に向けた `toView(state, p.id, monotonicClock の今)` を送る。宛先はダイスの接続だけ
- `dice-handlers.ts`: `makeToolMessageHandler` で作る。参加者は名簿から接続 ID で引く（wire から受けない）。`dice.roll` の `by.name` は名簿の表示名。成功したら保管して `publish`、変わらなければ送り主にだけ `sendCurrent`。`DICE_INVALID_RANDOM` は `INTERNAL_ERROR` で返す。乱数は `deps.random.randomInt`
- 名簿が変わっても配り直さない（投影は名簿に依らない。名前は振りに写してある）。`onRosterBroadcast` は持たない
- 連打の歯止め: ドメインの `DICE_STILL_ROLLING` に加えて、roulette の回すコマンドに掛かっている歯止めを現物で確かめ、同じ口を通す（道具の接続に共通の歯止めが既に掛かっているなら、足さない）
- 破棄: `destroy-room.ts` の必須の依存に `dices: Pick<DiceStore, "delete">`（名前は現物の並びに合わせる）を足し、`create-sync-server.ts` の破棄の束へ入れる。`scripts/audit-assembly-wiring.mjs` の `parts` に 1 行
- 試験
  - ハンドラの単体: ダイス以外の接続から `dice.*` が通らない・在席していない接続は `NOT_IN_ROOM`・他人の振りを `dice.reveal` すると `ROLL_NOT_YOURS`
  - 実 WS（`live-ws.checkin.test.ts` の型）: 参加 → 振る → 2 本目の接続に同じ出目が届く / 伏せて振る → 本人には出目・他人のフレームの生テキストに `"value"`・`"total"` が無い / その後に入った 3 人目にも無い / 本人の 2 本目の接続には有る / 公開すると全員に出目が届き、行の数は増えない
  - 一覧に追従する既存の試験（`tool-id.test.ts`・`raw-tools.test.ts`・`connection-gate.test.ts`・`connection-error-text*.test.ts`・`destroy-room.test.ts` ほか）を直す
- Review Focus 1・3・4・5 の実 WS の試験をここに置く

### Task 4: 最小の画面 `apps/dice-web` と舞台の型

**Files:** `apps/dice-web/{package.json,index.html,tsconfig.json,vite.config.ts,vitest.config.ts}`（`apps/checkin-web` を写す。`base: '/dice/'`・ポート `5181`）・`src/{main.tsx,App.tsx,router.ts,server-message.ts,copy.ts,index.css,dice-view.ts}`・`src/hooks/use-dice-sync.ts`・`src/screens/DiceRoom.tsx`・`src/components/{RollForm,RollLog}.tsx`・`src/stage/{types.ts,NumbersStage.tsx}`・`tests/`

**Produces（並列の 3D・画面の PR が守る型）:**

```ts
// stage/types.ts
export interface StageDie { readonly sides: DiceSides; readonly color: DiceColor; readonly value: number | null }  // null は数字を描かない
export interface StageTray {
  readonly key: string;            // 振りの id
  readonly owner: string;          // 振った人の名前
  readonly dice: readonly StageDie[];
  readonly durationMs: number;
  readonly elapsedMs: number;      // 受け取った経過 ＋ 受け取ってからの時間
}
export type StageQuality = "crystal" | "lite";
export interface StageProps { readonly trays: readonly StageTray[]; readonly quality: StageQuality }

// dice-view.ts（純粋関数）
export function elapsedNow(roll: RollView, sinceReceivedMs: number): number;     // durationMs で頭打ち
export function isSettled(roll: RollView, sinceReceivedMs: number): boolean;
export function traysOf(view: DiceView, sinceReceivedMs: number): StageTray[];   // 転がっている振りを古い順に。区画の規則（設計 §4.5）は画面の PR が入れる
```

- `server-message.ts` は `TopicFrameSchema` を自分のスキーマより先に見分ける（`apps/track-web/src/server-message.ts` と同じ）
- 同期は `@tasuki/web-kit` の `useToolRoomSync`。画面は `sync-client` を直接読まない（`audit-web-sync-boundary`）
- `RollForm`: 式の入力欄（`parseNotation` で読み、読めなければ `diceErrorMessageFor` の文言を出して送らない）・「伏せて振る」のチェック・「振る」。自分の振りが転がっている間は「振る」を押せない
- `NumbersStage`（`StageProps` を受ける）: 盤ごとに、名前と、ダイス 1 個ずつの札（面の数・色の名前・`value`。`null` は「？」）を出す。**動きを減らす設定・WebGL なしのときの表示として、3D の PR の後も残る部品**
- `RollLog`: 新しい順。名前・式・各出目・修正値・合計。伏せた他人の振りは「伏せて振った」と式だけ。**合計と出目の行は、その振りが `isSettled` になってから出す**（動きを減らす設定では受け取った直後から出す。`usePrefersReducedMotion`）。色は名前でも出す
- 伏せ振りを公開する操作・ボタンの入力・色の選択・Markdown コピーは入れない（画面の PR）
- 余白・段組み・ボタンは `packages/ui/README.md`「画面を組む」に従う。新しい画面を足す手順（同 README）を踏む
- 試験: 純粋関数・各部品・境界のパース・`copy-fits-font-base`・`screens-do-not-import-sync-client`・余白の CSS の試験（`apps/checkin-web/tests` にある型を写す）。「転がっている間はログに合計が出ない・止まると出る」を偽の時計で見る
- 監査の列挙（`audit-ui-components`・`audit-web-sync-boundary`・`audit-log-hygiene`・`audit-structure`）に `dice-web` を足す

### Task 5: ADR・文書・dev と E2E の配線

- ADR を 1 本起こす（番号は起こす時点の次の空き。2026-12-05 の時点では 0039。`docs/adr/template.md`）。**ステータスは Proposed**。決めることは設計 §9 の D-ADR。cannon-es の保守の実測（設計 §7.1）と逃げ道を書く
- `docs/adr/0011` に追記（伏せた出目・表示名がログに載ること）・`docs/adr/0017` に 9 つ目の文脈・`docs/adr/0018` に `/dice/`。`docs/adr/README.md`・`docs/adr/addenda.md`・`docs/guides/architecture.md`（層の表・用語集）を合わせる。**追記もステータスは Proposed**
- `docs/guides/procedures/live-check.md` のポートの一覧と `ss` の式に `5181` を足す（式の `517[3-9]|5180` を現物で確かめて直す）
- `deploy/dice/app.env`・`deploy/dice/caddy/85-dice.conf`（`deploy/track/` を写す。番号は空き番号の 85）。`packages/dev-hub-redirect`・`apps/landing/vite.config.ts` の一覧に、dev で `/dice/` へ届くのに要る行を足す。**玄関の札・小道具・在席の名前は足さない**（外回りの PR）
- `node scripts/check-links.mjs`・`node scripts/audit-plan-gate.mjs`・`node scripts/audit-agent-entries.mjs` を流す

### Task 6: E2E と実画面

- `e2e/harness/paths.ts`・`e2e/support/dice.ts`・`e2e/specs/dice.spec.ts`（題の頭にタグを書く。`spec-tags.test.ts`）
  - 2 つの画面で同じルームに入り、片方が `2D6+1` を振る → 両方のログに同じ出目と合計が出る
  - 伏せて振る → 振った側には出目、もう片方には「伏せて振った」と式だけ
  - Caddy 越しで `/dice/` が CSP の違反なしに開く（コンソールに CSP のエラーが無い）
- 一覧に追従する spec（`routing`・`site-exterior` ほか）と `e2e/tests/{fragment-sources,workspace}.test.ts` を直す。玄関の札の枚数に依る spec は変えない（札は足していない）
- `docs/guides/procedures/live-check.md` に従って、幅 320・768・1280 で撮り、段組みと溢れを目で見る。動きを減らす設定でも見る。**E2E は全件を流す**（絞った spec だけで緑にしない）

### Task 7: 変異・全件の検査・レビュー・PR

- `docs/guides/procedures/mutations.md` に従って変異を宣言する（帯は Global Constraints）。守るもの: 伏せ振りの投影の条件（3 つの項それぞれ）・公開できるのは本人だけ・転がっている間の拒否・`MAX_PHYSICAL_DICE` と D100 の 2 個勘定・出目の `+1`・`LOG_LIMIT`・経過の頭打ちと切り捨て・`RAW_BROADCAST.dice`・ダイス以外の接続の拒否・ログの合計を止まるまで出さない。
  `--id` で検出を見て、全件の `apply --check` と scripts の自己テストを流す。**道具を足すと既存の変異のパッチが文脈のずれで当たらなくなる**（うちわけでは 9 本）。自己テスト「宣言した変異が当たること」が名指しした分を作り直す
- `pnpm test`（全件）と `pnpm check:fast`。宣言の表を触るので変異が全件へ倒れたら止め、`--id` で絞る
- 別のエージェントの敵対的レビュー（`docs/guides/procedures/adversarial-review.md`。差分とコードを渡し、実装した側の結論は渡さない。「設計に無い判断を挙げよ」を足す）→ 直し
- 先行する作業の確認（`docs/guides/procedures/prior-work.md`）→ push → PR → `/code-review <番号>` → 直し → 直した差分のレビュー
- PR 本文は 3 区分（変えたこと・確かめたこと・確かめられなかったこと）。**閉鎖キーワードを書かない**（#725 は並列の 3 本が残る。題と本文は `Refs #725`。squash の子のコミットの題に `fix: #725` を書かない）
- **ADR の採択を利用者に聞く**（マージの前後どちらでもよいが、3D の PR が依存を足す前）。#725 の本文に進み具合を書く

## 検証の時間の見積もり

うちわけの計画（`2026-11-23-track-uchiwake.md`）の見積もりと、手元のメモ（`pnpm test` 全体が約 40 秒・E2E が数分）を根拠にした見込み。2 倍を超えたら利用者へ報告する。

| 検証 | 1 回 | 回数 | 計 |
|---|---|---|---|
| `dice-core` の単体（`pnpm --filter @tasuki/dice-core test`） | 約 10 秒 | 20 | 約 4 分 |
| 同期サーバーの単体と実 WS（`@tasuki/sync`） | 約 1 分 | 8 | 約 8 分 |
| `dice-web` の単体 | 約 30 秒 | 10 | 約 5 分 |
| 型・lint（触ったパッケージ） | 約 1 分 | 8 | 約 8 分 |
| `pnpm test` 全件 | 約 1 分 | 3 | 約 3 分 |
| E2E（dice の spec だけ） | 約 2 分 | 4 | 約 8 分 |
| E2E 全件 | 約 5 分 | 2 | 約 10 分 |
| 変異（`--id` で足した分・作り直した分） | 約 10 分 | 2 | 約 20 分 |
| `pnpm check:fast`（変異を除く段） | 約 5 分 | 3 | 約 15 分 |
