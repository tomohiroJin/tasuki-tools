# ダイスの入力（#725・並列の PR「入力」）実装計画

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
>
> マージ後の節は書き換えない。後から分かったことは末尾の補遺の節に書く（`docs/guides/design-doc-revision.md`）。

**Goal:** ダイスの振る欄を、**ボタンが主役で、記法は近道**の入力に作り替える。面ごとの個数・修正値・選ぶだけの組み合わせ・色の選択と振る前の確かめを足し、上限に達したら押せなくして理由を出し、「振る」を目立たせて狭い幅では下端に留める。面ごとに最後に使った色の並び（色の組み合わせ）を端末に覚える。

**Architecture:** 入力の状態（いま組んでいる式と、面ごとの色の並び）は `apps/dice-web` の純粋判断（`src/input/`）に置き、式は `RollSpec`（`@tasuki/dice-core`）の形のまま持つ。記法の欄とボタンは同じ 1 つの式を指す。画面の部品は `src/components/input/` に置き、`RollForm` の外の署名（`RollFormProps`）は土台のまま保つので、`DiceRoom.tsx` には触らない。色の記憶は端末 I/O（`src/storage/dice-colors.ts`）に分ける。wire・同期サーバー・`dice-core` は変えない。

**Tech Stack:** TypeScript・React 19・Vite・vitest・Testing Library・Playwright。**新しい依存を足さない。**

**Spec:** [`docs/superpowers/specs/2026-12-04-dice-design.md`](../specs/2026-12-04-dice-design.md)（以下「設計」）の §12.2 と §4.9（色）。§12.8 が §4.2 を置き換えている。土台の計画は [`2026-12-05-dice-foundation.md`](2026-12-05-dice-foundation.md)。並ぶ「結果」の計画は [`2026-12-05-dice-result.md`](2026-12-05-dice-result.md)。

**進め方（PR の順）:** 土台（#727）をマージ → **下ごしらえの PR**（枝 `chore/725-dice-split`。この計画の Task 0a・0b が正本）をマージ → main から 3D・入力・結果の 3 本の枝を切って並列に進める（外回りも並列）。この計画の Task 1〜5 は、そのうちの「入力」。

## Constitution Check

憲法（[`docs/constitution.md`](../../constitution.md) v2.1.4）のコンプライアンスゲート。下ごしらえの PR（Task 0a・0b）も同じ判定で通る。

| 原則 | 判定 | 根拠 |
|---|---|---|
| I. テスト駆動開発 | 通過 | 各 Task を Red → Green で書く。式の組み立ては純粋関数にして先に試験を置く。0a・0b は既存の試験を緑のまま保ち、0b の型と判定の振る舞いは先に試験を置く |
| II. 技術選定は ADR を通す | 該当なし | 新しい依存・新しい技術を足さない。色のトークンを足す（0a）のは `packages/ui/README.md` の手順の内 |
| III. 揮発インメモリと単純運用 | 該当なし | 同期サーバーの状態に触れない。端末に覚えるのは面ごとの色の並びだけ（設計 §4.9） |
| IV. 境界の型安全 | 通過 | 記法の欄の文字は `parseNotation`（`dice-core`）で読む。端末から読んだ色は、知らない面・知らない色・壊れた値を捨てて既定に落とし、読めない保存は上書きしない。0b は舞台の契約を型で表す |
| V. 実画面検証 | 通過 | Task 4 で E2E（Caddy 越し）と 320・768・1280 の撮影を行う |
| VI. 依存は内向き | 通過 | 純粋判断（`src/input/`）は `dice-core` だけを読む。端末の保存は `src/storage/` に分け、`WEB_IO_FILES` に載せる |
| VII. 検査は壊して確かめる | 通過 | Task 5 で変異を宣言し、`--id` で検出を確かめる。0a・0b は当たらなくなった変異のパッチを作り直し、0b の判定に変異を足す |
| VIII. 記録が正本 | 通過 | 上限の値の正本は `dice-core` の `limits.ts` のまま。画面は読むだけで写さない |
| IX. 小さく回す | 通過 | 下ごしらえを 1 本の小さな PR に分け、並列の 4 本の衝突を先に減らす。配布は全部が揃ってから利用者が 1 回で行う（設計 §12.8） |
| X. 抽象は実需で | 通過 | 新しい共有の部品を作らない。端末の保存は `@tasuki/web-kit/device` の既存の関数を使う |
| XI. 秘密と個人情報を持ち込まない | 通過 | この PR は出目に触らない。端末に覚えるのは面ごとの色の並びだけで、出目・名前・伏せたか・個数・式を覚えない。0b は他人の伏せた出目を盤に出さない判定を、公開の後にも広げる |

**逸脱なし。** Complexity Tracking での正当化を要する項目はない。

## Global Constraints

- 上限の正本は `packages/dice-core/src/limits.ts`（`MAX_PHYSICAL_DICE`・`MAX_TERMS`・`MAX_MODIFIER_ABS`）。画面に数を写さない。D100 は 2 個と数える（`physicalCountOf`）
- 式を送る形は土台のまま（`DiceSync.roll(spec, secret)`）。**wire・同期サーバー・`dice-core` を変えない**
- `RollForm` の外の署名 `RollFormProps`（`canOperate`・`rolling`・`onRoll(spec, secret)`）を変えない。`DiceRoom.tsx` を触らない（下の「ファイルの境」）
- **端末に覚えるのは、面ごとに最後に振った色の並びだけ**（その面の項の順の色。最大 6。設計 §4.9「最後に使った色の組み合わせ」）。個数・修正値・式・出目・伏せたかは覚えない。設計 §12.5 の「端末への保存（`localStorage`）はしない」は**振りの結果とログ**の話で、色の好みを覚えることとは別
- 端末の保存が読めない（`unreadable`）ときは**書かない**（`packages/web-kit/src/device/versioned-list.ts` の契約。上書きすると別の版の画面が書いたものが消える）
- 画面に出す文言は `src/copy-input.ts` に置き、書体の base 層に収める。**下に書いた文言はすべて候補**で、`tests/copy-fits-font-base.test.ts` と `tests/input-rendered-text.test.tsx` で確かめ、外れたら言い換える（足りない字を書体に足すかは利用者に聞く。`packages/ui/README.md`）
- 文言の関数は文字列と数だけを引数にとる（`copy-fits-font-base` は関数を `('Ab', 2, 3)` で呼んで字を集める）
- 色・余白・字の大きさの生の値を CSS に書かない。ダイスの 6 色は下ごしらえ（0a）が足すトークン（`--dice-*`）を読む。**入力の色の CSS は `.dice-preview` の中にだけ当てる**（盤の札・ログの出目は結果の持ち物）
- 止まった後にダイスの見た目を変える演出を入れない（設計 U6。この PR は盤に触らない）
- 検査の前に `PATH=/home/vscode/.local/node-v26.13.1-linux-x64/bin:$PATH` を付ける（手元のシステムの Node は 22）
- Bash は 1 呼び出しに 1 操作（`AGENTS.md`「コマンドの書き方」）。別の作業ツリーでは `pnpm -C <作業ツリー> …`・`node <作業ツリー>/scripts/…` と書く
- 変異 ID: 下ごしらえの PR は **3876〜3889**、入力は **3900〜3929**（下の「ファイルの境」の「変異の帯」）
- 枝: 下ごしらえは `chore/725-dice-split`（#727 のマージ後に main から切る）。入力は `feature/725-dice-input`（下ごしらえのマージ後に main から切り、作業ツリーを分ける。`docs/guides/procedures/orchestration.md`）

## ファイルの境（入力と結果で同じ表）

`apps/dice-web` は、下ごしらえの PR のマージ後に 3D・入力・結果・外回りの 4 本が同時に触る。境は次のとおり（**下ごしらえの PR のマージ後**の持ち主。下ごしらえが触るファイルは入力の計画の Task 0a・0b）。`src/`・`tests/` は `apps/dice-web/` の下。**表に無いファイルを触る必要が出たら、触る前にまとめ役へ伝える。**

| ファイル・置き場 | 持ち主 | 決まり |
|---|---|---|
| `src/components/RollForm.tsx` | 入力 | 外の署名 `RollFormProps` は変えない。中身を `src/components/input/` の部品へ割る |
| `src/components/input/`・`src/input/`（純粋判断）・`src/storage/dice-colors.ts`・`src/input.css`・`src/copy-input.ts` | 入力 | `input.css`・`copy-input.ts` は下ごしらえ（0a）で作る。ほかは新規。色の印の CSS は `.dice-preview` の中にだけ当てる |
| `packages/ui/src/tokens/palette.css`・`packages/ui/gallery.html` | 3D | ダイスの 6 色のトークンは下ごしらえ（0a）で足す。入力と結果は読むだけ。値を直すのは 3D の PR で、直したらまとめ役へ伝える |
| `src/screens/DiceRoom.tsx` | 結果 | 下ごしらえ（0b）で舞台を `StageHost` 1 つに替えた後は、結果だけが触る。入力（`RollForm` の署名を保つ）と 3D（`StageHost` の中で済ませる）は触らない |
| `src/components/RollLog.tsx`・`src/stage/NumbersStage.tsx`・`src/dice-view.ts`・`src/hooks/use-dice-clock.ts`・`src/hooks/use-dice-sync.ts` | 結果 | |
| `src/stage/types.ts` | 凍結 | 下ごしらえ（0b）で区画を足した後は、どの PR も変えない（3D・結果と共有する契約） |
| `src/stage/**`（`types.ts`・`NumbersStage.tsx` を除き、`StageHost.tsx` を含む）・`src/copy-stage.ts`・`src/stage.css`・`src/storage/stage-quality.ts` | 3D | `StageHost.tsx` は下ごしらえ（0b）で、`copy-stage.ts`・`stage.css` は下ごしらえ（0a）で空のまま作る。舞台の遅延読み込み・動きを減らす設定と WebGL なしの退避・軽量版の切り替えは `src/stage/**` の中だけで行う |
| `apps/dice-web/package.json`・`pnpm-lock.yaml` | 3D | 3D の依存を足す。入力と結果は依存を足さない |
| `src/components/result/`・`src/result/`（純粋判断）・`src/hooks/use-roll-cut-in.ts`・`src/hooks/use-narrow-stage.ts`・`src/platform/download.ts`・`src/platform/timezone.ts`・`src/result.css`・`src/copy-result.ts` | 結果 | `result.css`・`copy-result.ts` は下ごしらえ（0a）で作る。ほかは新規 |
| `packages/dice-core` | 結果 | 入力と 3D は読むだけ。3D が実機で `rollDurationMs`・上限を直したいときは、結果の PR がマージされた後に直す（3D が先にマージされたら、結果の側が積み直す） |
| `src/copy.ts`・`src/index.css` | 凍結 | 0a の後は変えない（共通の `COLOR_NAMES`・`sidesLabel`・`dieLabel` を読むだけ） |
| `tests/copy-fits-font-base.test.ts`・`tests/spacing-css.test.ts`・`tests/support/dice-states.ts`・`tests/rendered-text-fits-font-base.test.tsx` | 凍結 | 0a で 4 つの文言・CSS のファイル（共通・入力・結果・舞台）を読む形にした後は変えない。足す fixture は `tests/support/input-states.ts`・`result-states.ts`・`stage-states.ts`、足す文字の試験は `tests/input-rendered-text.test.tsx`・`result-rendered-text.test.tsx`・`stage-rendered-text.test.tsx` |
| `tests/roll-form.test.tsx`・`tests/input-*.test.*`・`tests/dice-colors.test.ts` | 入力 | |
| `tests/{roll-log,numbers-stage,dice-view,dice-room}.test.*`・`tests/result-*.test.*` | 結果 | 入力の変更で `dice-room.test.tsx` が赤くなったら、入力はその `it` だけを直す（後からマージする側が積み直す） |
| `tests/stage-*.test.*` | 3D | |
| `scripts/lib/layer-direction.mjs` の `WEB_IO_FILES` | 入力・結果・3D（行ごと） | 別の塊に足して、git が自動で合わせられるようにする。**入力**は「#723」の組の `"apps/checkin-web/src/storage/records.ts",` の次の行へ `src/storage/dice-colors.ts` を 1 行、**結果**は先頭の組の `"apps/dice-web/src/router.ts",` の次の行へ `src/platform/download.ts`・`src/platform/timezone.ts` の 2 行、**3D**は配列の最後の `"apps/poker-web/src/platform/entry-time.ts",` の次の行へ `src/storage/stage-quality.ts` を 1 行 |
| `scripts/lib/mutation-declarations/reservations.mjs` | 凍結 | 下ごしらえの PR が 5 本ぶんの帯の予約をまとめて置く（下の「変異の帯」）。並列の 4 本は読むだけ |
| `scripts/lib/mutation-declarations/apps-dice-web.mjs` ほか宣言のファイル | 各 PR（配列の末尾） | 末尾に足すと必ず衝突する。直し方は表の下 |
| `scripts/lib/mutation-declarations/packages-dice-core.mjs` | 結果 | |
| `apps/landing/**`・`packages/web-kit/src/room/tool-destinations.ts`・`deploy/dice/NOTES.md`・`e2e/specs/` の玄関の spec・`e2e/support/dice-hub.ts` | 外回り | 入り方を変える補助が要るなら `e2e/support/dice-hub.ts` を新しく足す |
| `e2e/support/dice.ts` | 凍結 | どの PR も変えない（`logRegion` は名前がちょうど「ログ」の region を 1 つ指す。結果の Task 4 がこの形を保つ）。足す補助は `e2e/support/dice-input.ts`・`dice-result.ts`・`dice-stage.ts`・`dice-hub.ts` |
| `e2e/specs/dice.spec.ts` | 凍結 | 新しい場面は各 PR の新しい spec（`e2e/specs/dice-input.spec.ts`・`dice-result.spec.ts` など）。既存の場面が赤くなったら、補助ではなく製品の側を直して通す |

**変異の宣言のファイルの衝突の直し方**: 各 PR は自分の宣言を宣言のファイル（`apps-dice-web.mjs`・`packages-dice-core.mjs`・`apps-landing.mjs` ほか）の配列の末尾に足すので、2 本目からは必ず衝突する。後からマージする側が main を取り込み、自分の宣言を main の末尾の後ろへ置き直し（ID は帯のまま変えない）、全パッチの `git apply --check` と scripts の自己テストを流す。

**変異の帯**: 現物は 3875 まで使用済み（dice-web が 3861〜3872・3874、`apps-tasuki-sync.mjs` が 3873、`apps-landing.mjs` が 3875）。下ごしらえ **3876〜3889**・入力 **3900〜3929**・結果 **3930〜3979**・3D **3980〜4009**・外回り **4010〜4029**。予約は下ごしらえの PR が `reservations.mjs` に 5 本ぶんまとめて置く。着手時に main と開いた PR の宣言・予約を見て、ずれていたら帯ごとずらす（`docs/guides/procedures/mutations.md`）。

**3D の PR との境**: 入力は舞台（`src/stage/`）と `StageProps` に触らない。振る前の確かめは静止した札の並びで描き（設計 §4.9）、three を読まない。

## Task 0: 下ごしらえの PR（入力・結果・3D で共通）

**この節が下ごしらえの正本**（結果の計画はここを指す）。枝 `chore/725-dice-split` を #727 のマージ後に main から切り、1 本の小さな PR にする。まとめ役が 1 回だけ流す。マージしてから 3D・入力・結果の枝を切る。

### Task 0a: 文言・CSS・色のトークンを割る（振る舞いを変えない）

- `src/copy-input.ts`（新規）へ `copy.ts` の「振る」の節（`NOTATION_LABEL`・`NOTATION_PLACEHOLDER`・`NOTATION_HINT`・`SECRET_LABEL`・`ROLL_BUTTON`・`ROLLING_HINT`）を移す。`src/copy-result.ts`（新規）へ「盤」「ログ」の節（`STAGE_LABEL`・`STAGE_EMPTY`・`PENDING_VALUE`・`HIDDEN_VALUE`・`LOG_HEADING`・`LOG_EMPTY`・`SECRET_ROLL_TEXT`・`SECRET_MARK`・`TOTAL_LABEL`・`modifierLabel`・`rollLabel`）を移す。`src/copy-stage.ts`（新規）は**空のモジュール**で作る（3D の PR が文言を足す）。`copy.ts` には共通（見出し・失敗・混雑の文・`COLOR_NAMES`・`sidesLabel`・`dieLabel`）だけを残す。値は変えない
- `src/input.css`（新規）へ `index.css` の「振る欄」の節（`.dice-form`〜`.dice-notice-text`）を、`src/result.css`（新規）へ「盤」「ログ」の節を移す。`src/stage.css`（新規）は空で作る。`index.css` は `@import '@tasuki/ui';` の次に `@import './input.css';`・`@import './result.css';`・`@import './stage.css';` を置き（`apps/agenda-web/src/index.css` と同じ形）、骨組み（`.ui-room-header`・`.dice-room`・`.dice-column`・`.dice-error`・`.dice-hint`）だけを持つ。移した規則と残した規則で、同じ要素に同じ性質を違う値で書いていないことを `git grep` で確かめる（読み込み順が変わるため）
- `tests/copy-fits-font-base.test.ts` の `allTexts()` を、`copy`・`copy-input`・`copy-result`・`copy-stage` の 4 つのモジュールを平たくする形にする。`tests/spacing-css.test.ts` の `css` を、4 つの CSS（`index.css`・`input.css`・`result.css`・`stage.css`）をつないだ文字列にする（`.dice-secret`・`.dice-notice` の契約を移した先でも見る）。これで並列の 4 本はこの 2 つの試験を触らずに済む
- 移した定数を読むファイル（`RollForm.tsx`・`RollLog.tsx`・`NumbersStage.tsx`・試験）の import を直す
- **ダイスの 6 色のトークン**: `packages/ui/src/tokens/palette.css` に役割の名前で 6 つ足す（`--dice-ruby`・`--dice-sapphire`・`--dice-emerald`・`--dice-amethyst`・`--dice-amber`・`--dice-clear`。`packages/ui/README.md`「語彙に相当が無い色は、役割の名前でトークン層に足します」）。値の出発点は、ルビー・サファイア・エメラルド・アメジスト・アンバーは felt-800 の上で印として見分けられる彩度の色、クリアは `--ivory-faint` 相当（字ではなく印の色なので AA の対象外。ただし印には必ず色の名前を添える）。`gallery.html` に 6 つを載せる（載せ忘れは `audit-ui-components` が落とす）。**この PR ではトークンを足すだけで、どこにも当てない**（入力は振る前の並び、結果はログの行で当てる）。3D の舞台の色の値とは別に持つ（設計 §4.9「実際の色の値は舞台が持つ」）ので、3D の PR が値を決めたら合わせる

### Task 0b: 舞台の型に区画を足し、舞台の差し込み口を 1 つにする（3D・結果と共有する契約）

**Produces（足すものはこれだけ。既存の欄は変えない）:**

```ts
// apps/dice-web/src/stage/types.ts
/** 盤の割り方（設計 §4.5・§12.7）。1 つは全面・2 つは左右・3〜4 つは 2×2 */
export type StageLayout = 'single' | 'pair' | 'quad';
/** 割り方の中の位置。single は 0、pair は 0（左）・1（右）、quad は 0（左上）・1（右上）・2（左下）・3（右下） */
export type StageSlot = 0 | 1 | 2 | 3;
/** 割り方ごとの位置の数（single 1・pair 2・quad 4）。盤の数の上限は quad の 4 */
export function slotCountOf(layout: StageLayout): 1 | 2 | 4;
export interface StageTray { /* 既存の key・owner・dice・durationMs・elapsedMs */ readonly slot: StageSlot }
export interface StageProps { /* 既存の trays・quality */ readonly layout: StageLayout }

// apps/dice-web/src/stage/StageHost.tsx（新規。3D の PR の差し込み口）
export interface StageHostProps { readonly trays: readonly StageTray[]; readonly layout: StageLayout }
/** いまは quality 'lite' で NumbersStage を描くだけ。3D の PR がこの中を差し替える */
export function StageHost(props: StageHostProps): ReactNode;

// apps/dice-web/src/dice-view.ts（足す）
/** 盤に数字を描いてはいけないか。値が無い・または他人の伏せた振り（**公開の後も**）。ログの isHiddenRoll とは別の判定 */
export function isHiddenOnStage(roll: RollView, viewerId: string): boolean;   // roll.total === undefined || (roll.secret && roll.by.id !== viewerId)
```

- 契約（`StageTray`・`StageProps` の docstring に書く）:
  - `trays` の `slot` は重ならず、`slotCountOf(layout)` 未満。空いた位置は空のまま描く（詰めない）
  - **`slot` は盤の置き場。転がっている盤の `slot` を保つ保証は、結果の PR の `planTrays` が入れる。0b の時点では保証しない**（0b の `traysOf` は古い順に詰めるだけなので、別の振りが来ると位置が変わりうる。下の試験に書く）
  - `layout` は転がっている間に大きくなりうる（設計 §12.7。結果の計画の「利用者が決めたこと」の案 A）。舞台は盤の中の転がりをやり直さず、区画の大きさに合わせて描き直す
  - **他人の伏せた振りの札の `value` は、公開（`revealed`）の後も `null`**（設計 §4.4・§12.4「伏せた振りを公開しても盤は変えない」）。本人の伏せた振りは本人の盤に値を出す（土台どおり）。3D の舞台もこの契約を守り、`value` が `null` の札に数字を出さない
- 土台の `traysOf`（`src/dice-view.ts`）を、今までの盤の集め方（転がっている振りと参加者ごとの最新）のまま、古い順に `slot` を 0 から振り、数で `layout` を決める形にする（1 → single・2 → pair・3〜4 → quad）。札の `value` の判定を `isHiddenRoll` から `isHiddenOnStage` に替える（ログ `RollLog` は `isHiddenRoll` のまま）。**振る舞いの変わる点は 2 つ**: 盤が 5 つ以上になる場面（5 人以上が振った後）では新しい方の 4 つだけを出す（`slot` を重ねないため）／他人の伏せた振りが公開されても、盤の札は「？」のまま
- `StageHost`: `DiceRoom.tsx` は舞台として `<StageHost trays={…} layout={…} />` だけを描き、`NumbersStage` を直接読まない。3D の PR は、舞台の遅延読み込み・動きを減らす設定と WebGL なしの退避（`NumbersStage` に戻す）・軽量版の切り替えを `src/stage/**` の中だけで行い、`DiceRoom.tsx` を触らない（「ファイルの境」）。`quality` は `StageHost` が決める（`DiceRoom.tsx` からは渡さない）
- `NumbersStage`: 根に `data-layout`、盤に `data-slot` を付けるだけ（位置を決める CSS は結果の PR）。数字・名前・「？」・待ちの表示は土台のまま
- **`DiceRoom.tsx` は 0b の範囲**（`NumbersStage` を `StageHost` に替え、`traysOf` の `layout` を渡す）。0b の後の持ち主は結果
- 試験（現物の値）:
  - `Given 転がっている 1 件 / When traysOf / Then slot 0・layout single`
  - `Given 3 人の最新 / When traysOf / Then slot は 0・1・2 で layout は quad`
  - `Given 5 人の最新 / When traysOf / Then 新しい方の 4 つで slot は重ならない`
  - **試験にしないもの**（誤った振る舞いを試験で固定しない）: 0b では、あやが振り直すとゆうの `slot` が 1 から 0 に変わり、5 人目が振ると転がっている最も古い盤が外れうる。これは 0b の docstring と PR 本文に「まだ保証しない」と書くだけにし、結果の Task 1 が「変わらない」「外れない」の試験と一緒に直す
  - `Given 他人の伏せた未公開の振りが盤に残っている / When 公開のフレーム（revealed・値つき）を受ける / Then 盤の札は value null（「？」）のまま、ログの行は出目つきに変わる`
  - `Given 自分の伏せた未公開の振り / When traysOf / Then 自分の盤の札に値が出る`
  - `Given layout pair と slot 1 の盤 / When NumbersStage を描く / Then 根の data-layout は pair・盤の data-slot は 1`
  - `Given DiceRoom / When 描く / Then 盤は StageHost を通って NumbersStage として出る`（既存の `dice-room.test.tsx` の盤の場面が通る）
  - 型の変更に追従する既存の試験（`dice-view.test.ts`・`dice-room.test.tsx`・`numbers-stage.test.tsx`）を直す

### 下ごしらえの締め

- `scripts/lib/mutation-declarations/reservations.mjs` に 5 本ぶんの帯の予約を置く（`RESERVED_3876_3889`・`RESERVED_3900_3929`・`RESERVED_3930_3979`・`RESERVED_3980_4009`・`RESERVED_4010_4029`。文言は既存の `RESERVED_3830_3899` の形）。置く前に main と開いた PR の宣言・予約を見て、ずれていたら帯ごとずらし、両方の計画の「変異の帯」との差をまとめ役へ伝える
- 0a・0b で import と本文が動くので、dice-web の変異のパッチ（土台の 3861〜3872・3874）を全件の `apply --check` で見て、当たらなくなったものを作り直す（`docs/guides/procedures/mutations.md`）。足す変異（帯 3876〜3889）: 3876 盤は 4 つまで（`traysOf` の頭打ち）・3877 他人の伏せた振りは公開の後も盤で `null`（`isHiddenOnStage` の `revealed` を見ない）・3878 本人の伏せた振りは本人の盤に値を出す
- 流す: `pnpm --filter @tasuki/dice-web test`・`pnpm --filter @tasuki/ui test`・型・lint・`node scripts/audit-ui-components.mjs`・`node scripts/audit-structure.mjs`・scripts の自己テスト・`pnpm test`（全件）・`pnpm check:fast`・E2E 全件（`dice.spec.ts` を含む）
- 別のエージェントの敵対的レビュー（差分とコードを渡す。「振る舞いが変わった所を挙げよ」を足す）→ 直し → 先行する作業の確認 → push はまとめ役 → PR（`Refs #725`・閉鎖キーワードを書かない）→ `/code-review <番号>` → 直し

## Review Focus

試験が自然には踏まない、利用者が踏みやすい条件。各行の試験は、持ち主の Task に足す。

1. **伏せた出目が漏れない** — この PR は出目に触らない。振る前の確かめは式（面・個数・色）だけから描き、ログ・盤・フレームを読まない。入力の部品が `DiceView`・`RollView` を import しないことを試験で固定する（Task 2）。端末に覚える JSON のキーは `version`・`items`・`sides`・`colors` だけで、`value`・`total`・`secret`・`name`・`count`・`modifier` に当たるキーが無い（Task 3）
2. **上限ちょうどと 1 個超え** — `10D6` で D6 の「足す」が押せない・`4D100+1D6` で D100 は押せないが D6 は押せる（10 個ちょうど）・`1D6` を色ちがいで 10 項にした後は「色ちがいで足す」も面のボタンも押せず、項と個数の両方の上限に同時に当たっても出す理由は個数の 1 つ・修正値 `+999` で「+1」が押せない・**項が無いあいだは修正値のボタンが押せない**。押せない理由が、押す前に `aria-describedby` で読める（Task 1・Task 2）
3. **ボタンと記法の行き来** — ボタンで組む → 欄に記法が出る → 欄を書き換える → ボタンの個数と色が追従する（同じ面の k 番目の項は、前の式の k 番目の項の色を保つ）。読めない式を打っている間にボタンを押すと、最後に読めた式に足して欄を書き直す（2 つの式を持たない）（Task 1・Task 2）
4. **色の決まり方** — ボタンで面を足すと、その面に覚えた並びの 1 つ目（無ければ既定の順）。色ちがいで足すと、覚えた並びの次の色（無い・既に使っていれば、その面で使っていない既定の順の次。6 色を使い切ったら重複を許す）。記法の欄から入れた項は既定の順で、ただし前の式に同じ面の同じ番目の項があればその色を保つ（設計 §12.2 の最後の項）。振ったときだけ覚える（並びの上で色を変えただけでは覚えない）。赤と青の `2D6` を振った後に開き直すと、ボタンだけで赤と青の `2D6` に戻せる（Task 1・Task 3）
5. **転がっている間・切断中・送信中** — 選ぶだけの組み合わせ・ボタンで式は組めるが、「振る」は押せず、Enter でも送らない（土台の試験を保つ）（Task 2）
6. **壊れた端末の保存** — 版の違う値・別の型・知らない面（`7`）・知らない色（`'gold'`）・`localStorage` が投げる環境で、例外を出さず、その面は既定の色に落ちる。**読めない保存は、振っても上書きしない**（Task 3）

## Tasks

各 Task は「試験を書く → 赤を見る → 実装 → 緑 → コミット」で進める。試験の名前は Given / When / Then の形で、番号を入れない（SC029・SC032）。

### Task 1: 組んでいる式の純粋判断（`src/input/draft.ts`）

**Files:** `apps/dice-web/src/input/draft.ts`・`src/input/presets.ts`・`tests/input-draft.test.ts`・`tests/input-presets.test.ts`

**Produces:**

```ts
// draft.ts（React と端末を読まない。読むのは @tasuki/dice-core だけ）
/** 面ごとに覚えた色の並び（その面の項の順。1〜6 色）。無い面は既定の順の色を使う */
export type FaceColors = Readonly<Partial<Record<DiceSides, readonly DiceColor[]>>>;
export const MAX_REMEMBERED_COLORS = 6;   // DICE_COLORS の数。並びはこれより長く覚えない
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
export type ModifierBlock = 'no-dice' | 'modifier-max' | 'modifier-min';
export function addBlockOf(draft: Draft, sides: DiceSides): AddBlock | null;
export function addDie(draft: Draft, sides: DiceSides): Draft;        // 押せないときは同じ参照を返す
/** 項 termIndex と同じ面で、個数 1・色ちがいの項をすぐ下（termIndex + 1）に足す。押せないときは同じ参照 */
export function addColorVariant(draft: Draft, termIndex: number): Draft;
export function variantBlockOf(draft: Draft, termIndex: number): AddBlock | null;
/** 色ちがいで足す項の色（下の決まり） */
export function nextVariantColor(draft: Draft, sides: DiceSides): DiceColor;
export function removeDie(draft: Draft, sides: DiceSides): Draft;
export function countOf(draft: Draft, sides: DiceSides): number;      // その面の個数（項をまたいで足す）
export function modifierBlockOf(draft: Draft, delta: 1 | -1): ModifierBlock | null;
export function shiftModifier(draft: Draft, delta: 1 | -1): Draft;
export function setTermColor(draft: Draft, termIndex: number, color: DiceColor): Draft;
export function notationOf(draft: Draft): string;                     // 項が空なら ''。それ以外は formatExpr
export function fromNotation(prev: Draft, text: string): Result<Draft, DiceError>;
export function isRollable(draft: Draft): boolean;                    // validateSpec が通る
/** 振った式から、面ごとの色の並び（その面の項の順・最大 6）を覚えた色へ重ねる。式に無い面は前の並びのまま */
export function rememberColors(prev: FaceColors, spec: RollSpec): FaceColors;
```

- **初めの式は空**（`emptyDraft`）。理由: 土台の試験と E2E の「空の式で振ると文言を出して送らない」をそのまま保てる。選ぶだけの組み合わせを 1 回押せば振れる
- `addDie`: その面の項があれば**最後の項**の `count + 1`。無ければ末尾に `{ count: 1, sides, color: faceColors[sides]?.[0] ?? defaultColorAt(項の位置) }` を足す。`addBlockOf` が null でなければ変えない
- `addBlockOf`・`variantBlockOf`: 足した後の `physicalCountOf` が `MAX_PHYSICAL_DICE` を超えるなら `'too-many-dice'`（D100 は 2 個ぶん）
- **項の数の上限（`MAX_TERMS`）は理由に持たない（見直した結果）**: 色ちがいで項が増えても、どの項も 1 個以上なので、項が `MAX_TERMS`（10）件なら物理の個数も 10 以上で、次の 1 項は必ず個数の上限にも当たる（`1D6` を色ちがいで 10 項にすると、項 10・個数 10 で両方に同時に当たる）。**両方に当たるときは個数の理由を出す**（利用者が数えているのはダイスの個数で、項は画面の行の数にすぎない）。2 つの上限の値の関係（`MAX_TERMS >= MAX_PHYSICAL_DICE`）が崩れたら見直す。この関係を試験で固定する
- **色ちがいで足す**（`addColorVariant`）: 項 `termIndex` と同じ面の項を `{ count: 1, sides, color: nextVariantColor(draft, sides) }` で、その項のすぐ下に差し込む。面のボタンは今までどおりその面の**最後の**項の個数を増やすので、色ちがいの項を足した後に面のボタンを押すと、下に足した方の項が増える
- `nextVariantColor`: その面の項の数を k とする。覚えた並び `faceColors[sides]` の k 番目（0 始まり）があり、その面の項でまだ使っていない色ならそれ。そうでなければ、その面の項でまだ使っていない色を `DICE_COLORS` の順で最初の 1 つ。6 色とも使っていれば `DICE_COLORS[0]`（重複を許す）
- `removeDie`: その面の**最後の項**から 1 個減らし、0 になったら項を消す。その面が無ければ同じ参照
- `modifierBlockOf`・`shiftModifier`: **項が無いあいだは `'no-dice'`**（修正値だけの式は振れない。押せなくして理由を出す）。絶対値が `MAX_MODIFIER_ABS` を超える側へは動かない（`'modifier-max'`・`'modifier-min'`）。項を全部へらしたときは修正値を残す（「やり直す」で 0 に戻る）
- `setTermColor`: その項の色だけを変える（`faceColors` は変えない。覚えるのは振ったとき）
- `fromNotation`: `parseNotation` に渡す（色は既定の順で返る）。成功したら、各項について「その項が自分の面の中で k 番目（0 始まり）なら、`prev.spec.terms` の同じ面の k 番目の項の色を保つ。前に無ければ既定の順のまま」（ボタンや並びの上で選んだ色は、その面の項が式に残っているあいだ保つ。設計 §12.2）。覚えた色は使わない。空文字・空白だけは `emptyDraft(prev.faceColors)` で `ok`
- **同じ面で色の違う組**（赤の `2D6` と青の `2D6`。設計 U10 の「赤は攻撃、青は防御」）は、ボタンだけで作れる: D6 を 2 回 → `2D6` の行の「色ちがいで足す」→ D6 を 1 回（下の項が `2D6` になる）。色は項ごとの選択で後から変えられる。振った後は並び（ruby・sapphire）を覚えるので、次に開いたときも同じ押し方で同じ色の組に戻る
- `presets.ts`: `export const PRESETS: readonly { readonly count: number; readonly sides: DiceSides }[]`。**出発点の並びは `1D6`・`2D6`・`3D6`・`1D10`・`1D20`・`1D100`**（面の小さい順・同じ面は個数の順。設計 §12.2 の 6 つ）。`applyPreset(draft, preset): Draft` は式を `{ terms: [{ count, sides, color: faceColors[sides]?.[0] ?? defaultColorAt(0) }], modifier: 0 }` に置き換える（足し込まない）
- 試験（現物の値）:
  - `Given EMPTY_DRAFT / When 見る / Then notationOf は "" で isRollable は偽`
  - `Given 空の式・覚えた色なし / When D6 を 2 回・D4 を 1 回足す / Then notationOf は "2D6+1D4" で、色は ruby・sapphire（既定の順）`
  - `Given D6 に [amber] を覚えている / When D6 を足す / Then 項の色は amber`
  - `Given D6 に [amber] を覚えている / When 記法 "2D6" を読む / Then 色は ruby（記法は既定の順）`
  - `Given 2D6（emerald に変えた）+1D4 / When 記法 "3D6+1D8" を読む / Then D6 の項は emerald のまま・D8 の項は既定の順の sapphire`
  - `Given 2D6 ruby + 2D6 sapphire / When 欄を "2D6+2D6+1" にする / Then 色は ruby・sapphire のまま`（同じ面の k 番目どうしで対応させる）
  - `Given 2D6 amber + 2D6 emerald / When 欄を "2D6+2D6+2D6" にする / Then 色は amber・emerald・既定の順の emerald（項の位置 2）`（3 つ目は前に無いので既定の順。重なってよい）
  - `Given 10D6 / When D6 の足す理由を見る / Then 'too-many-dice' で、addDie は同じ参照`
  - `Given 4D100+1D6（物理 9 個） / When 見る / Then D100 は 'too-many-dice'・D6 は null`
  - `Given 2D6（ruby） / When 項 0 に addColorVariant / Then 項は [2D6 ruby, 1D6 sapphire] の 2 項で、色が違う`
  - `Given D6 に [amber, emerald] を覚えている・D6 を 2 回足した（2D6 amber） / When 項 0 に addColorVariant / Then 足した項は emerald`（並びの次の色）
  - `Given D6 に [amber, amber] を覚えている（壊れた並び）・2D6 amber / When 項 0 に addColorVariant / Then 足した項は ruby`（並びの次が既に使われているので、使っていない既定の順の最初）
  - `Given 2D6（ruby）+1D6（sapphire） / When D6 を足す / Then 下の項が 2D6 sapphire になり、上の項は 2D6 ruby のまま`
  - `Given 1D6 を色ちがいで 6 項（ruby・sapphire・emerald・amethyst・amber・clear） / When 項 0 に addColorVariant / Then 足した 7 項目の色は ruby（重複を許す）`
  - `Given 1D6 を色ちがいで 10 項（項 10・個数 10） / When variantBlockOf と addBlockOf（D4） / Then どちらも 'too-many-dice' で、addColorVariant は同じ参照`
  - `Given MAX_TERMS と MAX_PHYSICAL_DICE / When 比べる / Then MAX_TERMS >= MAX_PHYSICAL_DICE`（項の上限を理由に持たない前提を固定する）
  - `Given 9D6 / When D6 の項に addColorVariant / Then 足せる（10 個ちょうど）`・`Given 4D100+1D6 / When D6 の項に色ちがい / Then 'too-many-dice'（11 個）`
  - `Given 項が無い（修正値 0） / When +1・-1 の理由を見る / Then どちらも 'no-dice' で、shiftModifier は同じ参照`
  - `Given 1D6+2 / When D6 をへらす / Then 項は無く修正値は 2 のまま、+1 の理由は 'no-dice'`
  - `Given 修正値 999 / When +1 の理由を見る / Then 'modifier-max'`・`-999` の `-1` は `'modifier-min'`
  - `Given 記法 "2D7" / When 読む / Then err の code は 'DICE_INVALID_SIDES'`（`parseNotation` の返す値を写す。現物で確かめる）
  - `Given 1D20 の式 / When 2D6 を選ぶ / Then 式は 2D6 だけ（修正値 0）`・`Given D6 に [amber] / When 2D6 を選ぶ / Then 色は amber`
  - `Given 覚えた色 { 6: [ruby], 8: [clear] } / When 2D6（sapphire）+1D4（amber）を振ったとして rememberColors / Then { 6: [sapphire], 4: [amber], 8: [clear] }`
  - `Given 2D6（ruby）+2D6（sapphire）+1D4 / When rememberColors / Then D6 は [ruby, sapphire]（項の順）`
  - `Given 1D6 を色ちがいで 7 項 / When rememberColors / Then D6 の並びは先頭の 6 色`
- Review Focus 2・3・4 の純粋判断の試験をここに置く

### Task 2: 入力の部品と `RollForm` の作り替え

**Files:** `src/components/RollForm.tsx`（中身を差し替える）・`src/components/input/{FaceButtons,ModifierControl,PresetList,DicePreview,NotationField}.tsx`・`src/copy-input.ts`・`src/input.css`・`tests/roll-form.test.tsx`・`tests/input-*.test.tsx`・`tests/input-rendered-text.test.tsx`・`tests/support/input-states.ts`

**Consumes:** Task 1

画面の並び（DOM の順。狭い幅ではこの順に縦に積む）。区画は土台のまま `.ui-workspace-main` の中の `<form class="dice-form">`。

1. **選ぶだけの組み合わせ**（`PresetList`）: `.ui-button--secondary .ui-button--sm` を 6 つ。押すと式を置き換える
2. **面ごとの個数**（`FaceButtons`）: 面ごとに 1 行（`sidesLabel`・個数・「へらす」「足す」）。「足す」「へらす」は `.ui-button--secondary .ui-button--sm`（当たりは 44px。部品が持つ）。押せないときは `disabled` にし、行の下の理由の欄（文言が無くても 1 行の高さを持つ。土台の `.dice-notice` と同じ考え方）に理由を出し、ボタンの `aria-describedby` で指す
3. **修正値**（`ModifierControl`）: 「-1」「+1」と現在の値。押せない理由（項が無い・±999）は 2 と同じ欄の形
4. **これから振るダイス**（`DicePreview`・`<div class="dice-preview">`・設計 §4.9 の振る前の確かめ）: 項ごとに、色・面の札を個数ぶん静止して並べ（色の印と色の名前の両方。D100 は D10 の札 2 個を組で）、**項ごとの色を `<select class="ui-select">` で変える**（ラベルは「`2D6` の色」の形。設計 §4.9「項ごとに色を変える操作は、この並びの上で行う」）。各項の行に**「色ちがいで足す」**（`.ui-button--secondary .ui-button--sm`・`addColorVariant`）を置き、押せないときは `disabled` にして理由を 2 と同じ形で `aria-describedby` に結ぶ。足した後は新しい項の色の選択へフォーカスを移す。項が無いときは空のときの一言
5. **式**（`NotationField`）: 土台の欄を保つ（ラベル `NOTATION_LABEL`・`aria-describedby` に説明）。**説明を欄のそばに常に出す**。ボタンで式が変わると欄の文字を `notationOf` で書き直す。欄を打つと `fromNotation` で読み、読めれば式を差し替える。読めない間は式を差し替えず（最後に読めた式を保つ）、エラーの文言は送信か欄から離れたとき（`blur`）に出す（打っている途中で叱らない）
6. 「ふせて振る」のチェック（土台のまま）・知らせの置き場（土台の `.dice-notice` のまま）
   > **【改定 2026-12-06・設計 §12.9】64rem 以上の入力は、盤の右の列（34rem・盤と同じ高さ）に置く 2 段組みになり、面の理由は一覧の下の 1 つになった。以下は改定前の記録。**
7. **操作の並び**: `<div class="ui-actions ui-actions--dock">` を**フォームの最後の子**に置く（帯はその範囲の中で留まる。`packages/ui/README.md`「`.ui-actions--dock`」・ADR-0036）。中身は「やり直す」（副・`emptyDraft(faceColors)` に戻す）と「振る」（主・`.ui-button--lg`・最後）の 2 つ。40rem 未満では 2 列の格子で「副 主」の 1 段

- 「振る」は、土台のとおり `!canOperate || rolling` で押せない。**式が空でも押せる**（押すと土台と同じく `DICE_EMPTY` の文言を出して送らない。土台の試験「空の式」を保つ）
- 振った後も式は残す（同じ式をすぐ振り直せる）。振ったときに `rememberColors` で覚えた色を更新する（端末への書き込みは Task 3 で足す）
- 文言の候補（`copy-input.ts`。字は `copy-fits-font-base` で確かめ、外れたら言い換える）:
  - `NOTATION_HINT = '個数 D 面の数。例: 2D6+3 は 6 面を 2 個振って 3 を足す'`（設計 §12.2 の文。土台の値を置き換える）
  - `PRESETS_HEADING = 'よく使う式'`・`FACES_HEADING = 'ダイスを選ぶ'`・`MODIFIER_LABEL = '修正値'`・`PREVIEW_HEADING = 'これから振るダイス'`・`PREVIEW_EMPTY = 'ダイスを選ぶか、式を打ってください'`・`CLEAR_BUTTON_INPUT = 'やり直す'`
  - `addLabel(sides)` → `` `D${sides} を 1 個足す` ``・`removeLabel(sides)` → `` `D${sides} を 1 個へらす` ``・`termColorLabel(expr)` → `` `${expr} の色` ``・`VARIANT_BUTTON = '色ちがいで足す'`・`variantLabel(sides)` → `` `D${sides} を色ちがいで 1 個足す` ``（読み上げの名前）
  - `tooManyDiceText(max)` → `` `ダイスは 1 回に ${max} 個まで（D100 は 2 個と数えます）` ``・`modifierLimitText(max)` → `` `修正値は ±${max} まで` ``・`MODIFIER_NO_DICE = '先にダイスを選んでください'`
- CSS は `input.css` にだけ書く。部品（`.ui-button`・`.ui-select`・`.ui-actions`・`.ui-stack`・`.ui-section-head`・`.ui-note`）を当て、配置と間だけを画面のクラスで書く。縦の間は親の `gap`（ブロックの中 `--space-2`・区画の中 `--space-3`）。**色の印は `.dice-preview [data-color='ruby']` などの形で `.dice-preview` の中にだけ当て**、下ごしらえ（0a）が足した `--dice-*` を読む（盤の札・ログの出目には当てない。結果の持ち物）
- 試験（`tests/roll-form.test.tsx` に足す。土台の 11 件は保つ）:
  - `Given 開いた直後 / When 見る / Then 式の欄は空で、これから振るダイスは空のときの一言`
  - `Given 空の式 / When D6 の足すを 2 回押す / Then 式の欄は "2D6" で、振ると terms [{ count: 2, sides: 6, color: 'ruby' }] を渡す`
  - `Given 10D6 / When 見る / Then D6 の足すは disabled で、aria-describedby の先に「ダイスは 1 回に 10 個まで」が出ている`
  - `Given 2D6 / When 欄を "2D6+1D4" に書き換える / Then D4 の個数は 1 になり、これから振るダイスに D4 の札が 1 枚増える`
  - `Given 欄が "2D" / When D6 の足すを押す / Then 欄は最後に読めた式に 1 個足した記法に書き直される`
  - `Given 2D6 の項の色の選択 / When サファイアを選んで振る / Then terms の color は 'sapphire'`
  - `Given D6 を 2 回 / When 2D6 の行の「色ちがいで足す」→ D6 を 1 回 → 振る / Then terms は [{ count: 2, sides: 6, color: 'ruby' }, { count: 2, sides: 6, color: 'sapphire' }] で、式の欄は "2D6+2D6"`
  - `Given 10D6 / When 見る / Then 「色ちがいで足す」は disabled で、aria-describedby の先に個数の上限の一言`
  - `Given 開いた直後（項が無い） / When 見る / Then 修正値の +1・-1 は disabled で、aria-describedby の先に「先にダイスを選んでください」`
  - `Given 2D6+1 / When やり直す / Then 式の欄は空・修正値は 0`
  - `Given 自分の振りが転がっている / When よく使う式を押す / Then 式は変わるが「振る」は押せない`
  - `Given 帯 / When 見る / Then 「振る」は ui-actions--dock の最後の子で、フォームの最後の子が帯`
  - `Given 入力の部品のファイル / When import を読む / Then DiceView・RollView を読まない`（Review Focus 1）
  - `Given input.css / When 色の印の規則を集める / Then [data-color] を含む規則のセレクタはどれも .dice-preview で始まる`（盤とログに当てない）
- `tests/input-rendered-text.test.tsx`: 入力の場面（上限に達した・項が 3 つ・色を変えた・読めない式・項が無い）を描いて `outsideBase` が空
- Review Focus 1・2・3・5 の画面の試験をここに置く

### Task 3: 面ごとの色の並びを端末に覚える（`src/storage/dice-colors.ts`）

**Files:** `src/storage/dice-colors.ts`・`src/input/face-color-items.ts`（純粋）・`src/components/RollForm.tsx`（読み書きをつなぐ）・`tests/dice-colors.test.ts`・`tests/input-face-color-items.test.ts`・`tests/roll-form.test.tsx`・`scripts/lib/layer-direction.mjs`（`WEB_IO_FILES` に 1 行。置く場所は「ファイルの境」）

**Consumes:** Task 1 の `FaceColors`・`rememberColors`・`MAX_REMEMBERED_COLORS`

**Produces:**

```ts
// src/input/face-color-items.ts（純粋。端末を読まない）
/** 生の項目の列から、検証を通った色の並びを取り出す。知らない面・知らない色は捨て、並びが空になった面は無いものとし、7 色目からは捨てる */
export function faceColorsFromItems(rawItems: readonly unknown[]): FaceColors;
/** 振った式の面の項目だけを差し替え、ほかの生の項目はそのまま残した列（別の版の画面が書いた項目を壊さない） */
export function itemsAfterRoll(rawItems: readonly unknown[], spec: RollSpec): unknown[];

// src/storage/dice-colors.ts（端末 I/O）
export const DICE_COLORS_KEY = 'tasuki.dice.face-colors';
export const DICE_COLORS_VERSION = 1;
export function loadFaceColors(storage?: Storage | null): FaceColors;           // 既定は safeLocalStorage()。読めなければ {}
/** 読み直して ok のときだけ書く。unreadable・保存先が無い・書けないときは false（書かない） */
export function saveRolledColors(spec: RollSpec, storage?: Storage | null): boolean;
```

- 書き読みは `@tasuki/web-kit/device` の `readVersionedList`・`writeVersionedList`・`safeLocalStorage` を使う（版つきの保存。`apps/agenda-web/src/storage/` と同じ型。移行は `{}`）。保存の形は `{ version: 1, items: [{ sides: 6, colors: ['ruby', 'sapphire'] }, …] }`（面ごとに 1 件・並びは項の順・最大 6）
- 読んだ値の検証は `faceColorsFromItems`: 各項目は `sides` が `DICE_SIDES`、`colors` が配列で、各要素が `DICE_COLORS` に入るものだけを採る。知らない面・型の違う項目はその項目だけ捨て、知らない色はその色だけ捨てる（並びが空になった面は既定の色に落ちる）。読みが `unreadable`・版が違う・投げる環境は `{}`
- **書くのは振ったときだけで、読めない保存は上書きしない**: `saveRolledColors` は書く直前に `readVersionedList` で読み直し、`unreadable` なら書かずに `false`（`versioned-list.ts` の契約）。`ok` なら `itemsAfterRoll` で振った面の項目だけを差し替えて書く
- `RollForm`: 開いたときに `loadFaceColors()` で `emptyDraft` を作る。`onRoll` を呼んだときだけ、画面の `faceColors` を `rememberColors` で進め、`saveRolledColors(spec)` を呼ぶ（組んでいる途中・並びで色を変えただけでは書かない）。書けなかったときも画面の `faceColors` は進める（そのタブの中では覚える）。書けなかったことは知らせない（色の好みで、失っても困らない）
- 試験:
  - `Given { 6: ['amber', 'emerald'], 100: ['clear'] } を振って書く / When 読む / Then 同じ`
  - `Given 書いた JSON / When キーを集める / Then version・items・sides・colors だけ（value・total・secret・name・count・modifier が無い）`
  - `Given 項目 { sides: 7, colors: ['ruby'] } と { sides: 6, colors: ['gold', 'emerald'] } と { sides: 4, colors: 'ruby' } / When 読む / Then { 6: ['emerald'] } だけ`
  - `Given 版 2 の値・壊れた JSON / When 読む / Then {}`
  - `Given 壊れた JSON が入っている / When 2D6 を振って saveRolledColors / Then false で setItem は呼ばれず、保存は壊れた JSON のまま`
  - `Given 版 2 の値が入っている / When 振って saveRolledColors / Then false で、版 2 の値のまま`
  - `Given 項目 { sides: 6, … } と、知らない面の項目 { sides: 30, colors: ['ruby'] } / When 1D4 を振って書く / Then D6 と sides 30 の項目は生のまま残り、D4 の項目が足される`
  - `Given getItem が投げる偽の Storage / When 読む・振って書く / Then {}・false で例外を出さない`
  - 画面で `Given D6 をサファイアにして振る / When 開き直す / Then D6 を足すとサファイア`
  - 画面で `Given 2D6 amber + 2D6 emerald を振った / When 開き直して D6 を 2 回・色ちがいで足す・D6 を 1 回 / Then terms は amber の 2D6 と emerald の 2D6`
  - 画面で `Given 並びで色を変えただけ / When 開き直す / Then 覚えていない`
- 監査: `node scripts/audit-dependency-direction.mjs`（層の向き）。`WEB_IO_FILES` から外して赤になることを見る
- Review Focus 1（保存の JSON）・4・6 の試験をここに置く

### Task 4: E2E と実画面

**Files:** `e2e/specs/dice-input.spec.ts`・`e2e/support/dice-input.ts`（`e2e/support/dice.ts` は凍結。足す補助はここ）

- 題の頭にタグを書く（`@core` は 1 つ目の describe だけ。`spec-tags.test.ts`）
  - `Given 2 人が同じルーム / When 片方がボタンだけで赤（ルビー）の 2D6 と、色ちがいで足して青（サファイア）にした 2D6 を組んで振る / Then 欄は "2D6+2D6" で、両方のログにルビーとサファイアの 2 つの色の名前が出る`
  - `Given 記法で 2D6+1D4 を打ち、並びで D4 の項の色をアメジストにする / When 振る / Then ログの D4 はアメジスト`
  - `Given よく使う式の 2D6 / When 押してそのまま振る / Then 両方のログに 2D6 の行が出る`
  - `Given ボタンで 2D6 と色ちがいの 2D6 を組み、並びで色をアンバーとエメラルドにして振った / When 開き直して、ボタンだけで同じ押し方をする / Then 並びはアンバーの 2D6 とエメラルドの 2D6`（既定の順と違う色で、色の組み合わせが戻ることを見る）
  - `Given 10D6 を組む / When D6 の足すを見る / Then 押せず、理由の一言が見える`
  - `Given 開いた直後 / When 修正値の +1 を見る / Then 押せず、理由の一言が見える`
  - `Given 320px / When 入力の区画を下へスクロールする / Then 帯が下端に留まり、最下部で中身を隠さない`（`e2e/support/buttons.ts` の `expectDockPinned`・`expectFocusNotHiddenByDock`）
  - `Given 入力の区画 / When 320・768・1280・1920 で測る / Then 押せる操作は 44px 以上で重ならない`（`expectScreenAcrossWidths`）・`expectFieldsAtLeast16px`
- 既存の `e2e/specs/dice.spec.ts` の場面が通ること（`roll()` の補助は欄に打って「振る」を押す形で、ラベル「式」「振る」「ふせて振る」を保てば通る見込み。外れたら補助ではなく入力の部品の側を直す）
- `docs/guides/procedures/live-check.md` に従い、320・768・1280 で撮って段組みと溢れを目で見る。**E2E は全件を流す**

### Task 5: 変異・全件の検査・レビュー・PR

- `docs/guides/procedures/mutations.md` に従って変異を宣言する（帯 3900〜3929）。守る性質:
  1. 足すの上限で D100 を 2 個と数える
  2. 上限ちょうど（10 個）は足せて、超える 1 個は足せない
  3. 色ちがいで足すと、その面で使っていない色の項がすぐ下に入る（同じ色・別の位置にしない）
  4. 色ちがいで足す色は、覚えた並びの次の色を先に使う
  5. 面を足すと、覚えた並びの 1 つ目があればそれを使う（既定の順に落とさない）
  6. 記法から読んだ項は、前の式の同じ面の同じ番目の項の色を保つ（番目をずらさない・面を見る）
  7. へらすはその面の最後の項から減らし、0 で項を消す
  8. 修正値は ±999 で止まる
  9. 項が無いあいだは修正値を動かせない
  10. ボタンで変えた式が欄の文字に出る（欄と式が 1 つ）
  11. 押せないボタンの理由が `aria-describedby` で結ばれる
  12. 選ぶだけの組み合わせは式を置き換える（足し込まない）
  13. 「振る」は帯の最後の子
  14. 端末から読んだ色の、知らない面・知らない色を捨てる
  15. 色を覚えるのは振ったときだけ（並びで変えただけでは覚えない）
  16. 覚えるのは面ごとの項の順の並び（最初の項だけにしない・6 色で止める）
  17. 読めない保存（`unreadable`）には書かない
  18. 書くときに、振っていない面の生の項目を残す
  `--id` で検出を見て、全件の `apply --check` と scripts の自己テストを流す。**`RollForm.tsx` を作り替えるので、土台の 3865・3866 のパッチは当たらなくなる見込み**（下ごしらえで作り直した後の版から、さらに作り直す）。自己テスト「宣言した変異が当たること」が名指しした分を作り直す
- `pnpm test`（全件）と `pnpm check:fast`。変異が全件へ倒れたら止め、`--id` で絞る
- 別のエージェントの敵対的レビュー（`docs/guides/procedures/adversarial-review.md`。差分とコードを渡し、実装した側の結論は渡さない。「設計に無い判断を挙げよ」「端末に覚える値に出目・名前・伏せたか・式が入る道を探せ」「読めない保存を上書きする道を探せ」を足す）→ 直し
- 先行する作業の確認（`docs/guides/procedures/prior-work.md`。結果の枝 `feature/725-dice-result` と 3D の枝の状態も見る）→ push はまとめ役 → PR → `/code-review <番号>` → 直し → 直した差分のレビュー
- PR 本文は 3 区分。**閉鎖キーワードを書かない**（題と本文は `Refs #725`。squash の子の題に `fix: #725` を書かない）
- 結果・3D の PR が先にマージされたら、この枝を main に積み直し、「ファイルの境」の行ごとの持ち物（`WEB_IO_FILES`）と変異の宣言の末尾（表の下の直し方）を合わせ、全件の `apply --check` を流し直す

## 検証の時間の見積もり

土台の計画の見積もり（`2026-12-05-dice-foundation.md`）と、手元のメモ（`pnpm test` 全体が約 40 秒・E2E が数分）を根拠にした見込み。2 倍を超えたら利用者へ報告する。

**下ごしらえの PR（Task 0a・0b）**

| 検証 | 1 回 | 回数 | 計 |
|---|---|---|---|
| `dice-web` の単体と型・lint | 約 1 分 | 6 | 約 6 分 |
| `@tasuki/ui` の単体と `audit-ui-components`（トークン） | 約 30 秒 | 3 | 約 2 分 |
| 監査（`audit-structure`）と scripts の自己テスト（予約を含む） | 約 1 分 | 3 | 約 3 分 |
| 変異（作り直した分と 3876〜3878） | 約 10 分 | 1 | 約 10 分 |
| `pnpm test` 全件・`pnpm check:fast` | 約 5 分 | 2 | 約 10 分 |
| E2E 全件 | 約 5 分 | 1 | 約 5 分 |

**入力の PR（Task 1〜5）**

| 検証 | 1 回 | 回数 | 計 |
|---|---|---|---|
| `dice-web` の単体（`pnpm --filter @tasuki/dice-web test`） | 約 30 秒 | 22 | 約 11 分 |
| 型・lint（dice-web） | 約 1 分 | 6 | 約 6 分 |
| `audit-dependency-direction`（`WEB_IO_FILES` の破壊検証を含む） | 約 30 秒 | 2 | 約 1 分 |
| `pnpm test` 全件 | 約 1 分 | 3 | 約 3 分 |
| E2E（`dice-input` と `dice` の spec） | 約 2 分 | 4 | 約 8 分 |
| E2E 全件 | 約 5 分 | 2 | 約 10 分 |
| 変異（`--id` で足した分・作り直した分） | 約 12 分 | 2 | 約 24 分 |
| `pnpm check:fast`（変異を除く段） | 約 5 分 | 3 | 約 15 分 |
