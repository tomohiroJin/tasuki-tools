# ダイスの結果（#725・並列の PR「結果」）実装計画

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
>
> マージ後の節は書き換えない。後から分かったことは末尾の補遺の節に書く（`docs/guides/design-doc-revision.md`）。

**Goal:** 振った後に見るものを仕上げる。盤を人ごとの区画に割り（同時に 4 つ・20 個まで・狭い幅は 1 つ）、ログを自分の領域でスクロールさせ、1 回の振りの中の集計（平均・中央値・最大・最小）と、ゾロ目・全部最大／全部 1 のカットインと印を出し、伏せた振りを本人が公開でき、ログを Markdown でコピー・CSV で保存できるようにする。ログの行に色の印を付ける。

**Architecture:** 集計とカットインの判定は `dice-core` の純粋関数（wire に載せない。全員が同じ出目から同じ値を計算する）。盤の区画の割り当て・カットインを出す振りの見張り・ログの錨・出力の文字列は `apps/dice-web` の純粋判断（`src/result/`）に置き、画面の部品は `src/components/result/` に置く。舞台の型（区画つきの `StageProps`）と舞台の差し込み口（`StageHost`）は下ごしらえの PR で済んでいて、この PR は型を変えない。wire・同期サーバーは変えない（`dice.reveal` は土台にある）。

**Tech Stack:** TypeScript・valibot・neverthrow・fast-check（`dice-core` の試験）・React 19・Vite・vitest・Testing Library・Playwright。**新しい依存を足さない。**

**Spec:** [`docs/superpowers/specs/2026-12-04-dice-design.md`](../specs/2026-12-04-dice-design.md)（以下「設計」）の §12.3〜§12.6、§4.4 の公開の操作、§4.5 の盤の区画、§4.9 のログの色の印、§6.3 の境。§12.8 が §2・§4.6・§10 の一部を置き換え、§12.7 が §4.5 の区画の決めを置いている。土台の計画は [`2026-12-05-dice-foundation.md`](2026-12-05-dice-foundation.md)。並ぶ「入力」の計画は [`2026-12-05-dice-input.md`](2026-12-05-dice-input.md)。

**進め方（PR の順）:** 土台（#727）をマージ → **下ごしらえの PR**（枝 `chore/725-dice-split`。正本は入力の計画の「Task 0」＝ 0a 文言・CSS・色のトークンを割る・0b 舞台の型に区画を足し、差し込み口を 1 つにする）をマージ → main から 3D・入力・結果の 3 本の枝を切って並列に進める（外回りも並列）。この計画の Task 1〜7 は、そのうちの「結果」。**舞台の型の変更（もとの Task 1）は下ごしらえの PR で済み**（入力の計画の Task 0b を参照）。

## Constitution Check

憲法（[`docs/constitution.md`](../../constitution.md) v2.1.4）のコンプライアンスゲート。

| 原則 | 判定 | 根拠 |
|---|---|---|
| I. テスト駆動開発 | 通過 | 各 Task を Red → Green で書く。`dice-core` の集計と判定は性質テストを先に置く |
| II. 技術選定は ADR を通す | 該当なし | 新しい依存・新しい技術を足さない。共有のカットインの部品は既存（`docs/adr/0017` の範囲） |
| III. 揮発インメモリと単純運用 | 通過 | 集計・判定・区画はサーバーの状態を増やさない。CSV はその場でファイルに落とすだけで、端末に覚えない（設計 §12.5） |
| IV. 境界の型安全 | 通過 | 集計と判定は値の欠けた入力で空を返し、例外を投げない。`dice.reveal` は土台の strict なスキーマを通る |
| V. 実画面検証 | 通過 | Task 6 で E2E（Caddy 越し）と 320・768・1280 の撮影を行う。カットインは動きを減らす設定でも見る |
| VI. 依存は内向き | 通過 | `dice-core` は `@tasuki/*` に依存しないまま。`csvField` は写す（下の「写すもの」）。端末 I/O は `src/platform/` に分け、`WEB_IO_FILES` に載せる |
| VII. 検査は壊して確かめる | 通過 | Task 7 で変異を宣言し、`--id` で検出を確かめる |
| VIII. 記録が正本 | 通過 | 盤のダイスの上限は `dice-core` の `limits.ts`、盤の数の上限は舞台の型（`slotCountOf('quad')`）を正本にする。区画の規則の出発点は Task 1 に書き、利用者の確認で変えたら設計の補遺へ |
| IX. 小さく回す | 通過 | 並列の 1 本。ファイルの境（下）で 3D・入力・外回りと分ける。配布は全部が揃ってから利用者が 1 回で行う（設計 §12.8） |
| X. 抽象は実需で | 通過 | カットインは既存の共有の部品を使う。20 行未満の写し（`csvField`・ファイルの保存・名前の逃がし）は共通化しない（`docs/adr/0007` 決定 2） |
| XI. 秘密と個人情報を持ち込まない | 通過 | 未公開の伏せた出目は、集計・カットイン・印・出力のどれにも、本人の端末でも出力には入れない。他人の伏せた振りの盤の札は公開の後も数字を出さない（Review Focus 1）。CSV の名前は数式として読まれないよう無害にする |

**逸脱なし。** Complexity Tracking での正当化を要する項目はない。

## Global Constraints

- 盤のダイスの上限の正本は `packages/dice-core/src/limits.ts` に足す `MAX_STAGE_DICE = 20`（設計 U7）。盤の数の上限は舞台の型の `slotCountOf('quad')`（4）を読み、別の定数を作らない。3D の PR が実機で直すときもこの 2 か所を直す（この PR のマージ後。「ファイルの境」の `packages/dice-core` の行）
- **wire・同期サーバーを変えない。舞台の型（`src/stage/types.ts`）を変えない**（下ごしらえの 0b の契約を守る）
- 集計とカットインは wire に載せず、画面が `dice-core` の関数で計算する（設計 §12.4・§12.6）
- **伏せた振りの扱い**: ログの行と集計・印・公開の操作の出し分けは、土台の `isHiddenRoll`（`src/dice-view.ts`）だけを使う。**盤の札は 0b の `isHiddenOnStage`**（他人の伏せた振りは公開の後も `null`。設計 §4.4「公開で変わるのはログの行だけ」）。カットインは `secret` が真の振りには出さない（本人・公開後も）。出力は `secret && !revealed` の振りの出目と合計を、**見る人によらず**入れない
- 舞台は合計・集計を出さない（設計 §6.3）。止まった後に盤とダイスの見た目を変えない（U6。カットインは盤の上に重なる層で、盤は変えない）
- 画面に出す文言は `src/copy-result.ts` に置き、書体の base 層に収める。**下に書いた文言はすべて候補**で、`tests/copy-fits-font-base.test.ts` と `tests/result-rendered-text.test.tsx` で確かめ、外れたら言い換える。文言の関数は文字列と数だけを引数にとる（試験が `('Ab', 2, 3)` で呼ぶ）
- 色・余白・字の大きさの生の値を CSS に書かない。CSS は `src/result.css` にだけ書く。ダイスの 6 色は下ごしらえ（0a）が足したトークン（`--dice-*`）を読む
- 検査の前に `PATH=/home/vscode/.local/node-v26.13.1-linux-x64/bin:$PATH` を付ける
- Bash は 1 呼び出しに 1 操作（`AGENTS.md`「コマンドの書き方」）。別の作業ツリーでは `pnpm -C <作業ツリー> …`・`node <作業ツリー>/scripts/…` と書く
- 変異 ID は **3930〜3979** を使う（下の「ファイルの境」の「変異の帯」）
- 枝は `feature/725-dice-result`。下ごしらえの PR（`chore/725-dice-split`）のマージ後に main から切り、作業ツリーを分ける（`docs/guides/procedures/orchestration.md`）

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

**3D の PR との境**: 舞台の型は下ごしらえ（0b）で決まっていて、この PR も 3D の PR も変えない。この PR は区画の割り当て（どの盤をどの `slot` に置くか・`layout`）を決めて `StageHost` へ渡し、3D の PR は受けて描くだけにする（区画を自分で決めない）。**転がっている盤の `slot` を保つ保証はこの PR の `planTrays`（Task 1）が入れる**。0b の時点の `traysOf` は保証しないので、3D の枝は、この PR がマージされるまで「転がっている間に `slot` が変わりうる」前提で描く（変わったら盤の置き場を移して描き続ける）。

**写すもの（共通化しない）と理由**

| 写すもの | 元 | 写し先 | 理由 |
|---|---|---|---|
| `csvField`（数式として読まれる字で始まる値に `'` を付けて `"` で囲む） | `packages/track-core/src/csv.ts` | `apps/dice-web/src/result/log-csv.ts` | `dice-core` も `track-core` も、どの `@tasuki/*` にも依存しない（`scripts/audit-dependency-direction.mjs` の `ALLOWED`）。共有の置き場 `@tasuki/web-kit/pure` へ移しても、core の `track-core` はそこを読めず写しが残る（`packages/web-kit/src/pure/date-time.ts` の注記と同じ事情）。本体は 5 行ほどで、`docs/adr/0007` 決定 2（20 行未満は抽出しない）に当たる。写し先の docstring に元のパスを書く |
| `downloadTextFile` | `apps/track-web/src/platform/download.ts` | `apps/dice-web/src/platform/download.ts` | 12 行ほどで同じく決定 2。端末 I/O なので `WEB_IO_FILES` に載せる |
| `localTzOffsetMin` | `apps/track-web/src/platform/timezone.ts` | `apps/dice-web/src/platform/timezone.ts` | 1 行。`apps/roulette-web/src/platform/timezone.ts` と同じ写し方。`WEB_IO_FILES` に載せる |
| `escapeName`（Markdown の本文として名前を安全にする） | `apps/checkin-web/src/reveal-markdown.ts` | `apps/dice-web/src/result/log-markdown.ts` | 8 行ほどで決定 2。表の欄に入るので `|` を逃がすことを試験で固定する |

CSV と Markdown を組む関数は `dice-web` の純粋判断に置く（`dice-core` に置かない）。列の見出し・色の名前・「ふせて振った」などの文言は画面の文言表（`copy.ts`・`copy-result.ts`）が持ち、書体の試験がそこを見るため（checkin・roulette の Markdown も web の側にある）。日時は `@tasuki/web-kit/pure` の `formatDateTime` を使う。クリップボードは `@tasuki/invite-ui` の `useCopyText`（`{ keepFailure: true }`）で、失敗したら選べる欄を出す作りは `apps/track-web/src/components/TakeHome.tsx` に揃える。

## 利用者が決めたこと（2026-12-05）

**案 A で確定した**（区画の割り方だけは大きくなってよい。各盤の位置は保ち、舞台は転がりをやり直さず描き直す）。案 B は退けた案として下の表に残す。

**設計 §4.5 の穴**: 「転がっている盤は動かさない（新しい振りは空いている区画に入る）」と「1 つなら全面・2 つなら左右」は両立しない。全面の盤が転がっている間に 2 つ目の振りが来ると、空いている区画が無い。

| 案 | 中身 | 得 | 失 |
|---|---|---|---|
| **A（採用・2026-12-05 に利用者が決めた）** | 区画の割り方（`layout`）だけは転がっている間も大きくなってよい（single → pair → quad）。各盤の位置（`slot`）は保つ。舞台は盤の中の転がりをやり直さず、区画の大きさに合わせて描き直す | 1 人で振るときは盤が全面で大きく、設計 §4.5 の「1 つなら全面」をそのまま守る | 2 人目が来た瞬間に、転がっている盤が縮む（位置の順は保つが、大きさと画面の上の場所は変わる）。3D の舞台が縮めて描き直す手間を持つ |
| B（退けた案） | 盤はいつも 2×2 の 1 区画ぶんの大きさで出し、1 人のときは中央に置く。2 人目からは空いた区画へ入り、組み替えは全部が止まってから | 後から誰が来ても、どの盤も動かず大きさも変わらない。3D の舞台は区画の大きさを変えずに済む | 1 人で振るとき（いちばん多い場面）も盤が画面の 1/4 の大きさで、ダイスが小さく見える。設計 §4.5 の「1 つなら全面」を変えることになる |

- 案 A に決まったので、区画を割る関数（`src/result/tray-plan.ts` の `planTrays`）と舞台の型（`StageLayout`・`StageSlot`）は A のまま進める（B を採らないので型は足さない）
- 決めは設計の §12 の「盤の区画（§4.5 の食い違いの決め）」と U17 に書いた

## Review Focus

試験が自然には踏まない、利用者が踏みやすい条件。各行の試験は、持ち主の Task に足す。

1. **伏せた出目が漏れない** — 次のそれぞれで、他人の未公開の値に触れない（`value` が無い・または `isHiddenRoll` が真）
   - 集計: `summarizeBySides` は値が 1 つでも欠けた入力で `[]`。画面は `isHiddenRoll` の行に集計を描かない。**サーバーが誤って値を載せてきた他人の伏せた振り**でも描かない（Task 2）
   - カットイン: `secret` が真の振りは、本人の画面でも、公開した後も出さない（Task 3）
   - 印: `isHiddenRoll` の行には出さない。本人の未公開の行・公開後の行には出す（Task 2）
   - 出力: `secret && !revealed` の行は、**本人の端末でも**出目・合計・集計が空（CSV の出目と合計の欄は空・Markdown は「ふせて振った」）。公開後は入る（Task 5）
   - 公開の操作: 自分の未公開の**止まった**振りの行にだけ出る。他人の行・公開済み・転がっている間（動きを減らす設定で行が先に出ていても）は出ない（Task 4）
   - 盤: 他人の伏せた振りの札は、**公開の後も** `value: null`（`isHiddenOnStage`。盤とログで判定を分ける）。公開のフレームを受けると、ログの行は出目つきに変わり、盤の札は「？」のまま（Task 1）
2. **同時の振りと区画** — 2 人がほぼ同時に振る・5 人目が振る（盤は 4 つまで）・合わせて 20 個を超える（後の振りは盤なしでログだけ）・転がっている盤の位置が、別の振りが来ても変わらない・同じ人の次の振りがその人の盤を同じ位置で置き換える・盤に入れるかは届いた時点で 1 度だけ決まる（後から空いても途中から現れない）・止まって `TRAY_LINGER_MS` を過ぎていない盤は外さない・40rem 未満は最新の 1 つ（Task 1）
3. **カットインの出し直し** — 再接続・途中参加・止まった後に届いた振り・同じフレームの再受信・描き直し・近い時刻に 2 つが当たる（後から**止まる**方へ差し替え。ログの並びでなく止まる時刻で決める）・当たった振りの表示中に当たらない振りが止まる（層は消えない）。同じ振りに 2 度出ない（Task 3）
4. **ログのスクロール** — 50 件の満杯・読んでいる途中に新しい振りが足される・読んでいる行が公開されて高さが変わる（見えている先頭の行の位置が動かない）・いちばん上にいるときは新しい行が見える・キーボードで動かせる・名前「ログ」の region は 1 つ（Task 4）
5. **CSV の無害化** — `=1+1`・`+1`・`-1`・`@x`・タブで始まる名前。負の修正値・負の合計は数として読める（`'` を付けない）（Task 5）

## Tasks

各 Task は「試験を書く → 赤を見る → 実装 → 緑 → コミット」で進める。試験の名前は Given / When / Then の形で、番号を入れない（SC029・SC032）。

### Task 1: 盤の区画の割り当て（`src/result/tray-plan.ts`）

**Files:** `src/result/tray-plan.ts`・`src/dice-view.ts`（下ごしらえの `traysOf` を `planTrays` の呼び出しに置き換える）・`src/stage/NumbersStage.tsx`（区画の位置の CSS を当てるだけ）・`src/result.css`・`src/hooks/use-dice-clock.ts`・`src/hooks/use-narrow-stage.ts`・`src/screens/DiceRoom.tsx`・`packages/dice-core/src/limits.ts`・`packages/dice-core/src/index.ts`・`tests/tray-plan.test.ts`・`tests/dice-view.test.ts`・`tests/numbers-stage.test.tsx`

**Consumes（下ごしらえの PR の 0b が Produces したもの。変えない）:**

```ts
// apps/dice-web/src/stage/types.ts
export type StageLayout = 'single' | 'pair' | 'quad';
export type StageSlot = 0 | 1 | 2 | 3;
export function slotCountOf(layout: StageLayout): 1 | 2 | 4;
export interface StageTray {
  readonly key: string; readonly owner: string; readonly dice: readonly StageDie[];
  readonly durationMs: number; readonly elapsedMs: number;
  readonly slot: StageSlot;       // 重ならない・slotCountOf(layout) 未満
}
export interface StageProps { readonly trays: readonly StageTray[]; readonly quality: StageQuality; readonly layout: StageLayout }
// apps/dice-web/src/stage/StageHost.tsx: StageHost({ trays, layout })。DiceRoom はこれだけを描く
// apps/dice-web/src/dice-view.ts: isHiddenOnStage(roll, viewerId)（他人の伏せた振りは公開の後も真）
// NumbersStage は根に data-layout、盤に data-slot を付けている
```

**Produces:**

```ts
// packages/dice-core/src/limits.ts（足す）
export const MAX_STAGE_DICE = 20;   // 画面に同時に出すダイス。D100 は 2 個（physicalCountOf と同じ数え方）

// apps/dice-web/src/result/tray-plan.ts（純粋判断。時計は読まない）
export const TRAY_LINGER_MS = 4000;   // 止まってから盤を閉じられるようになるまで（出発点。実画面で決める）
export interface TrayPlan {
  readonly layout: StageLayout;
  readonly placed: readonly { readonly rollId: string; readonly slot: StageSlot }[];
  /** 盤に入れるかを決め終えた振りの id（入れた・入れなかったの両方）。いまのログに残る id だけを持つ */
  readonly judged: readonly string[];
}
export const EMPTY_PLAN: TrayPlan;    // { layout: 'single', placed: [], judged: [] }
export function planTrays(input: {
  rolls: readonly RollView[];          // 古い順（サーバーの並び）
  sinceReceivedMs: number;             // 実際の時計（動きを減らす設定でも本物の時間を渡す）
  previous: TrayPlan;
  narrow: boolean;                     // 40rem 未満
}): TrayPlan;
export function traysFromPlan(plan: TrayPlan, view: DiceView, sinceReceivedMs: number, settleAll: boolean): StageTray[];
```

規則の出発点（設計 §4.5・§12.7。`docs/adr/0025` の 40rem。**4 の「layout を大きくする」は「利用者が決めたこと」の案 A**）:

1. **盤に入れるかは、その振りが届いた時点で 1 度だけ決める**（`judged` に無い振りだけを決める。入れなかった振りは、後から区画や枠が空いても途中から盤に現れない）
2. **狭い幅**（`narrow`）: 最新の振り 1 件を `single`・`slot 0`。新しい振りが来たら差し替える（設計 §4.5 の狭い幅の決め）
3. 同じ人の新しい振りは、その人の盤を**同じ `slot` で**置き換える（その人の前の振りは盤から外れる）
4. 前の割り当てのうち、まだログにあり、転がっている・または止まってから `TRAY_LINGER_MS` 未満の盤は、**同じ `slot` に残す**（止まってからの時間は `roll.elapsedMs + sinceReceivedMs - durationMs`）
5. まだ決めていない振り（新しく届いた振り）を**古い順に**決める。入れる先は、いまの `layout` の空いた `slot` の小さい方。空きが無ければ `layout` を 1 段大きくする（`single` → `pair` → `quad`。既にある盤の `slot` 番号は保つ）。盤が `slotCountOf('quad')`、または入れるとダイスの和が `MAX_STAGE_DICE` を超えるなら、**止まって `TRAY_LINGER_MS` を過ぎた盤だけ**を、止まった時刻の古い順に外して試す（設計 §4.5「止まって数秒たった盤は閉じて、次の振りに場所を譲る」。転がっている盤と、止まって間もない盤は外さない）。それでも入らなければその振りは盤を持たない（ログにだけ出る）。**入る・入らないは古い順に決まるので、同じ振りの並びを見る全員の画面で同じ振りが盤に出る**
6. 何も転がっていないとき: 残った盤が無ければ、最新の振り 1 件を `single` で置く（盤を空にしない）。残った盤が全部止まっていれば、`slot` を古い順に 0 から詰め直し、`layout` を数に合わせる（数が減る向きの組み替えは全部が止まってから。設計 §12.7）

> 改定（2026-12-05・実装のレビューで見つかった不具合の直し。上の型と規則 4、下の「途中参加・再読み込み」「`use-dice-clock.ts`」を次のとおり読み替える。元の文は経緯として残す）:
>
> - **規則 4 の「止まってからの時間」は `roll.elapsedMs + sinceReceivedMs - durationMs` で測らない。** サーバーは `elapsedMs` を `durationMs` で頭打ちにして送る（`packages/dice-core/src/projection.ts`）ので、この式はフレームが届くたびに 0 へ戻り、止まった盤が閉じない・交互に振ると盤が割れる・再読み込みで古い盤が並ぶ、が起きた。**止まる時刻を端末の時計で覚える**: `TrayPlan` に `endsAt`（盤に入っている振りごとの、止まる時刻）を持たせ、`planTrays` の入力に `nowMs`（フレームを受けた時刻 + `sinceReceivedMs`）を足す。転がっている間は見込み直し、止まったら固定する。閉じるのは `nowMs - endsAt >= TRAY_LINGER_MS`。覚えた時刻がいまより先なら、いまへ寄せる（届くまでの遅れのばらつきで、盤が残り続けないため）
> - **届いた時点で既に止まっていた振りは、止まって間もなくても盤に入れない**（いつ止まったかを端末は知れない）。規則 6 の最新の 1 件は残す。途中参加・再読み込みの直後は、最新の 1 件だけが `single` で出る
> - `use-dice-clock.ts` は、転がっている振りがあるあいだに加え、**閉じる時刻を待つ盤があるあいだ**（`isTrayClosing`）だけ時計を進める
> - 帰結として知っておくこと: 盤を持てなかった振りがまだ転がっている間に、ほかの盤が全部閉じると、その振りが止まるまで舞台が空になる（規則 1 と規則 6 の「何も転がっていないとき」の帰結。直していない）

- `traysFromPlan`: 置いた振りを `StageTray` にする。札の `value` は 0b の `isHiddenOnStage` なら `null`（ログの `isHiddenRoll` は使わない）。`settleAll`（動きを減らす設定）は各盤の `elapsedMs` を `durationMs` にする（区画の決め方には使わない）
- `DiceRoom.tsx` は前の割り当てを `useRef` に持ち、描画ごとに `planTrays` へ渡す。`StageHost` へは `layout` と `traysFromPlan` の結果を渡す
- **途中参加・再読み込み**: 最初のフレームでは、ログの全部の振りが「まだ決めていない」ので、規則 5 で古い順に決まる（既に止まって `TRAY_LINGER_MS` を過ぎた振りは、規則 6 の最新の 1 件を除いて盤に出ない）
- `NumbersStage` の位置: `result.css` の格子で `data-layout`・`data-slot` から位置を決める（`grid-template-areas` か `data-slot` ごとの `grid-column`・`grid-row`）。DOM の順は `trays` の順のまま（読み上げの順を変えない）
- `use-dice-clock.ts`: 転がっている振りがあるあいだに加え、**止まってから `TRAY_LINGER_MS` 未満の振りがあるあいだも**時計を進める（盤を閉じる時刻に描き直すため）
- `use-narrow-stage.ts`: `matchMedia('(width < 40rem)')` を読む（`docs/adr/0025` 決定 1 の書き方）
- 試験（現物の値）:
  - `Given 転がっている 1 件 / When 割る / Then single で slot 0`
  - `Given あやの振りが転がっている / When ゆうの振りが来る / Then pair で、あやは slot 0 のまま・ゆうは slot 1`
  - `Given あやの盤が slot 0・ゆうの盤が slot 1 / When あやが振り直す / Then ゆうは slot 1 のまま・あやの新しい振りは slot 0`（0b の既知の振る舞い「ゆうの slot が変わる」を直したことの試験）
  - `Given 4 人の盤のうち最も古いあやの振りが転がっている / When 5 人目が振る / Then あやの盤は外れず、5 人目は盤を持たない`（0b の既知の振る舞い「転がっている盤が外れる」を直したことの試験）
  - `Given 3 人が転がっている / When 4 人目 / Then quad で 4 つ。5 人目は盤を持たない`
  - `Given 5 人目が盤を持たずに転がっている / When 先の 1 人が止まって TRAY_LINGER_MS を過ぎる / Then 5 人目は盤に現れない`（届いた時点で 1 度だけ決める）
  - `Given quad で 4 つのうち 1 つが止まって 1 秒（TRAY_LINGER_MS 未満） / When 5 人目が振る / Then 止まった盤は外れず、5 人目は盤を持たない`・`止まって TRAY_LINGER_MS を過ぎていれば、その盤を外して 5 人目が同じ slot に入る`
  - `Given 8 個と 8 個が転がっている / When 6 個の振りが来る / Then 盤を持たない（22 個になる）。4 個なら入る（20 個ちょうど）`
  - `Given D100 を 4 個（物理 8 個）と 10D6 / When 3 個の振りが来る / Then 盤を持たない（21 個）`
  - `Given pair で slot 0 が止まって TRAY_LINGER_MS を過ぎた・slot 1 が転がっている / When 新しい振り / Then 新しい振りは slot 0 に入り、slot 1 は動かない`
  - `Given 全部止まって TRAY_LINGER_MS も過ぎた / When 割る / Then 最新の 1 件が single`
  - `Given narrow / When 2 つ転がっている / Then 新しい方の 1 件が single`
  - `Given 他人の伏せた未公開の振り（値が載っている） / When traysFromPlan / Then value は null`
  - `Given 他人の伏せた振りが盤に残っている / When 公開のフレーム（revealed・値つき）を受ける / Then 盤の札は value null のまま・ログの行は出目つき`（画面で。`dice-room.test.tsx`）
  - `Given quad で slot 3 と slot 0 の順に渡す / When NumbersStage を描く / Then DOM は渡した順のまま、各盤の data-slot は 3・0`
  - 不変条件（`fast-check` は dice-web に無いので、操作列を固定の表で 20 本ほど並べた例示で代える）: どの段でも `slot` が重ならない・`slotCountOf(layout)` 未満・ダイスの和が 20 以下・転がっている盤の `slot` は止まるまで同じ・一度盤を持たないと決まった振りは後の段でも盤を持たない
- Review Focus 1（盤）・2 の試験をここに置く

### Task 2: 1 回の振りの中の集計と印・ログの行の色の印（`dice-core`・ログの行）

**Files:** `packages/dice-core/src/summary.ts`・`src/cut-in.ts`・`src/index.ts`・`tests/summary.test.ts`・`tests/cut-in.test.ts`・`apps/dice-web/src/components/RollLog.tsx`・`src/components/result/RollStats.tsx`・`src/copy-result.ts`・`src/result.css`・`tests/roll-log.test.tsx`

**Produces:**

```ts
// packages/dice-core/src/summary.ts
export interface SidesSummary {
  readonly sides: DiceSides; readonly count: number;
  readonly mean: number;     // 小数第 1 位で四捨五入した値
  readonly median: number;   // 偶数個は中の 2 つの平均（.5 になりうる）
  readonly max: number; readonly min: number;
}
/** 面ごとに数える（項ごとではない）。2 個以上の面だけ・式の初出の順。値が 1 つでも欠けたら []（他人の伏せた振り） */
export function summarizeBySides(dice: readonly DieView[]): readonly SidesSummary[];
/** 整数は小数を付けない（"3"）。それ以外は小数第 1 位（"3.5"） */
export function formatStat(value: number): string;

// packages/dice-core/src/cut-in.ts
export type DiceCutInKind = 'all-max' | 'all-min' | 'doubles';
/** 2 個以上で判定。全部が各面の最大 → all-max、全部 1 → all-min、全部同じ面で同じ出目 → doubles。両方に当たれば all-max・all-min を優先。値が欠けたら null */
export function cutInKindOf(dice: readonly DieView[]): DiceCutInKind | null;
```

- 平均は `Math.round(和 × 10 / 個数) / 10`。修正値は入れない（引数に修正値を持たない）。D100 は 1 個の値（1〜100）として数える
- 試験（例示）: `3D6 の 4・4・5 → 平均 4.3・中央値 4・最大 5・最小 4`・`2D6 の 3・4 → 平均 3.5・中央値 3.5`・`2D6+2D6 は 6 面 4 個の集計 1 つ`・`3D6+1D20 は 6 面だけ`・`1D100+1D10 は []`・`formatStat(3) は "3"・formatStat(3.5) は "3.5"`・`2D6 の 6・6 は all-max`・`2D6 の 1・1 は all-min`・`1D4+1D6 の 4・6 は all-max`・`1D6+1D8 の 3・3 は null（面が違うのでゾロ目でない）`・`2D6 の 3・3 は doubles`・`1D6 の 6 は null`・`2D100 の 100・100 は all-max`
- 性質（fast-check）: 値の欠けた要素が 1 つでもあれば `[]`・`null`／**`Math.round(mean * 10) / 10 === mean`**（小数第 1 位で丸まっている）／`min ≤ median ≤ max`・`min ≤ mean ≤ max`／`count` の和は 2 個以上の面のダイスの数に等しい／ダイスの並びを入れ替えても結果が同じ
- 画面（ログの 1 行。`RollLog` の `Entry`）: `isHiddenRoll` でない行に、面ごとの集計の 1 行（`RollStats`）と、判定が当たれば印（`.dice-entry-mark` と同じ形の小さな字）を出す。集計と印は行と同じく、止まってから出す（行そのものが止まってから出る土台の作りに乗る）
- **ログの行の色の印**（設計 §4.9「ログの行は、項ごとに色の印と色の名前を持つ」）: 土台の `.dice-entry-die` は既に `data-color` と色の名前を持つ。`result.css` で `.dice-entry-die[data-color='ruby']` などから小さな色の印（例: 名前の前の丸）を当て、下ごしらえ（0a）の `--dice-*` を読む。色の名前は残す（色だけに頼らない）。他人の伏せた未公開の行は、土台どおりダイスの並びを描かないので印も無い
- 文言の候補: `statsText(sides, count, mean, median, max, min)` → `` `D${sides} ${count} 個: 平均 ${mean}・中央値 ${median}・最大 ${max}・最小 ${min}` ``（`mean`・`median` は `formatStat` の文字列を渡す）・`CUTIN_DOUBLES = 'ゾロ目'`・`CUTIN_ALL_MAX = '全部最大'`・`CUTIN_ALL_MIN = '全部 1'`
- 試験（画面）: `Given 自分の 3D6 の 4・4・5 / When 止まる / Then 行に「D6 3 個: 平均 4.3・中央値 4・最大 5・最小 4」`・`Given 他人の伏せた未公開の振りに値が載っている / When 止まる / Then 集計も印も DOM に無い`・`Given 自分の伏せた未公開の 2D6 の 6・6 / When 止まる / Then 行に「全部最大」の印が出る`・`Given 公開された他人の 2D6 の 3・3 / When 見る / Then 「ゾロ目」の印が出る`・`Given result.css / When 色の印の規則を集める / Then 6 色とも .dice-entry-die[data-color=…] に var(--dice-…) が当たり、生の色の値が無い`
- `dice-core` の公開面（`index.ts`）に足し、`audit-public-surface`・`audit-domain-side-effects` を流す
- Review Focus 1（集計・印）の試験をここに置く

### Task 3: カットイン（`src/result/cut-in-view.ts`・`src/hooks/use-roll-cut-in.ts`）

**Files:** `src/result/cut-in-view.ts`・`src/hooks/use-roll-cut-in.ts`・`src/screens/DiceRoom.tsx`・`tests/cut-in-view.test.ts`・`tests/dice-room.test.tsx`

**Produces:**

```ts
// cut-in-view.ts（純粋判断。web-kit を読めないので、形は CutInCue の部分集合。apps/checkin-web/src/cut-in-view.ts と同じ）
export interface DiceCutIn { readonly title: string; readonly sub: string; readonly kicker: string; readonly tone: 'gold' }
/** secret の振り（本人・公開後も）と、判定に当たらない振りは null */
export function cutInFor(roll: RollView): DiceCutIn | null;
export interface CutInWatch { readonly rolling: ReadonlySet<string>; readonly fired: ReadonlySet<string> }
export const EMPTY_WATCH: CutInWatch;
/**
 * 接続中に「転がっている」と見た振りが止まったら、その id を返す。**返すのは cutInFor が null でない振りだけ**（当たらない振りが止まっても null）。
 * 当たる振りが同じ描画で複数止まったら、止まる時刻（durationMs - elapsedMs。同じフレームの中で比べる）が後の方。同じならログで新しい方。
 * 見ずに止まっていた振り・既に出した振りは返さない
 */
export function nextCutIn(watch: CutInWatch, input: { joined: boolean; rolls: readonly RollView[]; sinceReceivedMs: number }): { watch: CutInWatch; fire: string | null };
```

- `nextCutIn`: `joined` が偽になったら `rolling` を空にする（再接続の間に止まった振りには出さない）。止まった振りは当たる・当たらないによらず `rolling` から外す。`fired` はいまのログに残る id だけを持つ（`LOG_LIMIT` で頭打ち）。止まる時刻で選ぶのは、`durationMs` が個数で違うため（先に振った `10D6` が後から振った `2D6` より後に止まることがある。ログの並びで選ぶと、先に止まった方の層が後から出る）
- `use-roll-cut-in.ts`: 描画のたびに `nextCutIn` を進め（前の描画と比べて状態を調整する React の型。`apps/checkin-web/src/screens/CheckinRoom.tsx` の `useRevealCutIn` と同じ）、`fire` が null でないときだけ合図を `CutInCue`（`id` は振りの id）に替える。**`fire` が null の描画では合図を変えない**（表示中の層を消さない）。新しい `fire` は前の合図を置き換える（部品は合図を 1 つしか持たない。設計 §12.6）
- `DiceRoom.tsx` に `<CutIn cue={…} />`（`@tasuki/web-kit/room`）を 1 つ置く。動きを減らす設定では部品が描かない（ログの印で知らせる。Task 2）
- 文言の候補: `title` は Task 2 の 3 つ・`sub` は振った人の名前・`kicker = 'DICE'`・`tone` は 3 つとも `'gold'`（`packages/web-kit/src/room/cut-in.tsx` の「gold＝一致・そろった」。成功・失敗の色にしない）
- **画面の試験の偽の時計**: 現物の `dice-room.test.tsx` は `vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance'] })` で、`setTimeout` は本物のまま。`CutIn` は層を出す・消すのに `setTimeout`（`CUTIN_DURATION_MS`）を使うので、カットインの場面は別の `describe` に分け、その中だけ `toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'performance']` で偽にし、`vi.advanceTimersByTime` で止まる時刻と `CUTIN_DURATION_MS` を進める（`act` で包む）。既存の場面の時計の設定は変えない
- 試験:
  - `Given 接続中に転がっている 2D6 の 6・6 を見た / When 止まる / Then fire はその id`
  - `Given 最初のフレームで既に止まっている / When 進める / Then fire は null`
  - `Given 出した後 / When 同じフレームを受け直す / Then fire は null`
  - `Given 転がっている間に切れて入り直す / When 止まる / Then fire は null`
  - `Given 当たる 2 つが同じ描画で止まる / When 進める / Then 止まる時刻が後の方`
  - `Given 先に振った 10D6（durationMs が長い）と後から振った 2D6 がどちらも当たり、同じ描画で止まったとみなす / When 進める / Then 止まる時刻が後の 10D6`（ログで新しい 2D6 を選ばない）
  - `Given 当たる振りと当たらない振りが同じ描画で止まる / When 進める / Then fire は当たる振り`
  - `Given 当たらない振りだけが止まる / When 進める / Then fire は null`
  - `Given 自分の伏せた 2D6 の 6・6 / When 止まる / Then fire は null`
  - `Given 公開した伏せ振り / When 見る / Then cutInFor は null`
  - 画面で `Given 転がっている 2D6 の 6・6 を受けた / When 時計が止まる時刻まで進む / Then カットインの層に「全部最大」と名前が出て、転がっている間は出ない`
  - 画面で `Given 当たった振りの層が出ている / When 当たらない振りが止まる / Then 層は消えない（CUTIN_DURATION_MS が過ぎるまで残る）`
- Review Focus 1（カットイン）・3 の試験をここに置く

### Task 4: ログのスクロールと伏せ振りの公開

**Files:** `src/components/RollLog.tsx`・`src/components/result/{LogHeader,RevealControl}.tsx`・`src/result/log-scroll.ts`・`src/hooks/use-dice-sync.ts`・`src/screens/DiceRoom.tsx`・`src/result.css`・`src/copy-result.ts`・`tests/roll-log.test.tsx`・`tests/log-scroll.test.ts`・`tests/dice-room.test.tsx`

**Produces:**

```ts
// log-scroll.ts（純粋。DOM を読まない。呼ぶ側が各行の位置を渡す）
export interface LogRowBox { readonly id: string; readonly top: number; readonly height: number }   // 領域の中身の上端からの位置（px）
/** 見えている先頭の行の id と、領域の上端からその行の上端までの距離。いちばん上（scrollTop 0）を見ているときは null */
export interface LogAnchor { readonly rowId: string; readonly offsetPx: number }
export function anchorOf(rows: readonly LogRowBox[], scrollTop: number): LogAnchor | null;
/** 行が足された・高さが変わった後のスクロール位置。null なら 0（新しい行が見える）。錨の行が消えていたら（50 件の頭打ちで落ちた）最後の行に合わせる */
export function restoreScrollTop(anchor: LogAnchor | null, rows: readonly LogRowBox[]): number;

// use-dice-sync.ts（足す）
reveal(rollId: string): void;   // { command: 'dice.reveal', rollId } を送る。送信中の扱いは roll と同じ
```

- **スクロール**（設計 §12.3）: 外側の `<section class="dice-log" aria-labelledby="dice-log-heading">`（土台のまま。名前は「ログ」）の中に、見出しの行（`.ui-section-head`。h2「ログ」と出力のボタン・Task 5）と、スクロールする領域 `<div class="dice-log-scroll" role="region" aria-label={LOG_SCROLL_LABEL} tabindex="0">` を置き、その中に行の一覧。**名前がちょうど「ログ」の region は外側の `section` の 1 つだけ**にする（内側は `LOG_SCROLL_LABEL = 'ログの一覧'`。凍結した `e2e/support/dice.ts` の `logRegion` は `getByRole('region', { name: 'ログ', exact: true })` で、外側の 1 つに当たり、その中の `.dice-entry` を読む形が保たれる）
- 錨: 行の一覧が変わる前（`useLayoutEffect` の前の描画の終わりに覚えた値）の `anchorOf` を持ち、変わった後に各行の `offsetTop`・`offsetHeight` を集めて `restoreScrollTop` を当てる（Safari はスクロールの錨を持たないので自分で持つ）。**高さの差で取らない**（公開で行の高さが変わる・頭打ちで下の行が落ちる場面で外れるため）。スクロールのたびに錨を取り直す（`scroll` の受け手で）
- **【改定 2026-12-06・設計 §12.9】下の「脇に並ぶ」の高さの決めは置き換わった。** ログは 64rem 以上でも入力と盤の下の全幅の段になり、`calc(100dvh - 14rem)` の上限は外した。領域の上限はどの幅でも `max-block-size: 70dvh`（以降の文は改定前の記録として残す）
- **高さの決め方（出発点）**: 64rem 以上（脇に並ぶ）は、脇の区画を `max-block-size: calc(100dvh - 14rem)`（`.ui-reader` と poker の記録の脇と同じ式）にし、領域が残りを取ってスクロールする（`flex: 1 1 auto; min-block-size: 0; overflow: auto; scrollbar-gutter: stable`。`apps/poker-web/src/index.css` の `.room-log--side > .estimate-log-body` と同じ作り）。64rem 未満（入力と盤の下に積む）は、領域を `max-block-size: 70dvh` にする。どちらも入力と盤を画面から押し出さない
- **公開**（設計 §4.4）: 自分の振り（`roll.by.id === you`）で `secret && !revealed`、**かつ `isSettled`（実際の時計）の行にだけ**、「みんなに見せる」（`.ui-button--secondary .ui-button--sm`）を出す（動きを減らす設定では止まる前から行が出るので、行が出ていることを条件にしない。サーバーも転がっている間の公開を拒む）。押すとその場で確かめる（「見せると、ふせた状態には戻せません」＋「見せる」「やめる」。`apps/track-web/src/components/TakeHome.tsx` の `ClearControl` と同じ作り。開いたら安全な側にフォーカス・閉じたら元のボタンへ戻す）。切断中・送信中は押せない。公開すると、元の行が出目つきに変わる（行は増えない。土台のサーバーの振る舞い）。盤は変えない（Task 1 の `isHiddenOnStage`）
- 文言の候補: `LOG_SCROLL_LABEL = 'ログの一覧'`・`REVEAL_BUTTON = 'みんなに見せる'`・`REVEAL_CONFIRM_TEXT = '見せると、ふせた状態には戻せません'`・`REVEAL_CONFIRM_YES = '見せる'`・`REVEAL_CONFIRM_NO = 'やめる'`
- 試験:
  - `anchorOf([{ id: 'a', top: 0, height: 40 }, { id: 'b', top: 40, height: 40 }], 0) は null`・`anchorOf(同じ, 50) は { rowId: 'b', offsetPx: -10 }`
  - `Given 錨 { rowId: 'b', offsetPx: -10 } / When 上に 60px の行が足されて b の top が 100 / Then restoreScrollTop は 110`
  - `Given 錨 b / When b より上の行が公開で 30px 高くなる / Then b の新しい top + 10`（高さの差でなく行で合わせる）
  - `Given 錨の行が消えた / When restoreScrollTop / Then 最後の行の top`・`Given 錨 null / When 行が足される / Then 0`
  - `Given ログ / When 見る / Then 名前がちょうど「ログ」の region は 1 つで、その中に名前「ログの一覧」・tabindex 0 の領域`
  - `Given 自分の伏せた未公開の止まった振り / When 見せる→見せる / Then dice.reveal { rollId: 'r1' } を送る`
  - `Given 他人の伏せた振り・自分の公開済み・伏せていない振り / When 見る / Then 「みんなに見せる」は無い`
  - `Given 動きを減らす設定で、自分の伏せた振りが転がっている（行は出ている） / When 見る / Then 「みんなに見せる」は無い。時計が止まる時刻を過ぎると出る`
  - `Given 確かめを開く / When やめる / Then 送らず、フォーカスは「みんなに見せる」へ戻る`
- Review Focus 1（公開の操作）・4 の試験をここに置く

### Task 5: Markdown でコピー・CSV で保存

**Files:** `src/result/log-markdown.ts`・`src/result/log-csv.ts`・`src/result/export-rows.ts`・`src/platform/download.ts`・`src/platform/timezone.ts`・`src/components/result/LogExport.tsx`・`scripts/lib/layer-direction.mjs`（`WEB_IO_FILES` の先頭の組の `"apps/dice-web/src/router.ts",` の次へ 2 行）・`tests/log-markdown.test.ts`・`tests/log-csv.test.ts`・`tests/log-export.test.tsx`

**Produces:**

```ts
// export-rows.ts（純粋。出力の行の正本。Markdown と CSV が同じ行を読む）
export interface ExportRow {
  readonly seq: number; readonly roller: string; readonly expr: string;
  readonly dice: readonly { sides: DiceSides; color: DiceColor; value?: number }[];   // 未公開の伏せた振りは value を持たない
  readonly modifier: number; readonly total?: number;
  readonly state: 'no' | 'revealed' | 'hidden';
  readonly summary: readonly SidesSummary[];
}
/** 見えている行（止まった行。動きを減らす設定では全部）を古い順に。secret && !revealed は見る人によらず value・total・summary を落とす */
export function exportRowsOf(rolls: readonly RollView[], shown: (roll: RollView) => boolean): ExportRow[];

// log-markdown.ts
export function logMarkdown(rows: readonly ExportRow[], at: { wallMs: number; tzOffsetMin: number }): string;
// log-csv.ts
export const CSV_COLUMNS = ['seq', 'roller', 'expr', 'values', 'colors', 'modifier', 'total', 'secret'] as const;
export function csvField(value: string): string;          // track-core からの写し
export function logCsv(rows: readonly ExportRow[]): string;
export function csvFileName(wallMs: number, tzOffsetMin: number): string;   // dice-YYYYMMDD-HHMM.csv（formatDateTime から作る）
```

- **Markdown**（設計 §12.5）: 見出し `## ダイスのログ（2026-12-05 14:05）`（`formatDateTime`）と表。列は `順 | 振った人 | 式 | 出目 | 修正値 | 合計 | 集計`。出目の欄は項ごとに色の名前と値（`ルビー 4 3・サファイア 6` の形）。未公開の伏せた行は出目を「ふせて振った」、合計と集計を空。集計の欄は Task 2 の `statsText` を「／」でつなぐ。名前は `escapeName`（`|` を逃がす）
- **CSV**: 列は `CSV_COLUMNS`（英小文字とアンダースコア・設計 §12.5 の表の順）。文字の列（`roller`・`expr`・`values`・`colors`・`secret`）は `csvField`。**数の列（`seq`・`modifier`・`total`）は `"` で囲むだけで `'` を付けない**（`-2` を数として読ませる）。`values` は空白区切りの出目（未公開の伏せた行は空）、`colors` は空白区切りの色の名前（伏せていても入れる）、`modifier` は無ければ `0`、`total` は未公開の伏せた行で空、`secret` は `no`・`revealed`・`hidden`。BOM（`U+FEFF`）と CRLF は `track-core` の `toCsv` に揃える
- **画面**（`LogExport`）: ログの見出しの行に「Markdown でコピー」「CSV で保存」（`.ui-button--secondary .ui-button--sm`）。出す行が無いときは押せない。知らせは `role="status"` の 1 か所（最後に押した方の結果）。コピーに失敗したら、選べる欄（`<textarea readonly class="ui-input">`）を出す。時刻と時間帯は押したときに読む（`Date.now()` と `localTzOffsetMin()`。`apps/roulette-web/src/components/ResultCopy.tsx` と同じ読み方）。端末に保存しない
- 文言の候補（うちわけに揃える）: `COPY_BUTTON = 'Markdown でコピー'`・`COPY_DONE = 'コピーしました'`・`COPY_FAILED = 'コピーできませんでした。下の欄から選んでコピーしてください。'`・`COPY_MANUAL_FIELD = 'ダイスのログの Markdown'`・`CSV_BUTTON = 'CSV で保存'`・`MD_HEADING = 'ダイスのログ'`・`MD_COLUMNS = ['順', '振った人', '式', '出目', '修正値', '合計', '集計']`
- 試験（現物の値）:
  - `Given 自分の伏せた未公開の 2D6 の 6・6（自分の端末・値が見えている） / When 書き出す / Then CSV の values と total は空・secret は hidden・colors は「ルビー ルビー」。Markdown の出目は「ふせて振った」`
  - `Given 公開済みの伏せ振り / When 書き出す / Then values は "6 6"・total は "12"・secret は revealed`
  - `Given 名前 "=1+1" / When CSV にする / Then roller の欄は "'=1+1"`（`+`・`-`・`@`・タブも）
  - `Given 修正値 -2・合計 -1 / When CSV にする / Then 欄は "-2"・"-1" で ' が付かない`
  - `Given 行 2 つ / When CSV にする / Then 先頭は BOM、行末は CRLF、1 行目は seq,roller,expr,values,colors,modifier,total,secret`
  - `Given 2026-12-05T05:05Z・540 分 / When csvFileName / Then "dice-20261205-1405.csv"`
  - `Given 名前 "a|b" / When Markdown にする / Then 表の欄は 1 つのまま（a\|b）`
  - `Given 転がっている振り / When 書き出す / Then 行に入らない`（`shown` が偽）
  - 画面: `Given クリップボードが拒む / When コピー / Then 失敗の一言と選べる欄が出る`・`Given CSV で保存 / When 押す / Then downloadTextFile が "dice-…csv" と BOM つきの文で呼ばれる`
- 監査: `node scripts/audit-dependency-direction.mjs`（層の向き）。`WEB_IO_FILES` から外して赤になることを見る
- Review Focus 1（出力）・5 の試験をここに置く

### Task 6: E2E と実画面

**Files:** `e2e/specs/dice-result.spec.ts`・`e2e/support/dice-result.ts`（`e2e/support/dice.ts` は凍結。足す補助はここ）

- 出目は乱数なので、カットインとスクロールの場面は `page.routeWebSocket` で実サーバーへ中継し、届いた `dice` フレームの値・件数だけを書き換える（`e2e/specs/notices-a11y.spec.ts`・`roulette-motions.spec.ts` と同じ形。**製品コードにテスト用の経路を作らない**）
- 題の頭にタグを書く（`@core` は 1 つ目の describe だけ。`spec-tags.test.ts`）
  - `Given 2 人 / When 片方がふせて振り、止まってから「みんなに見せる」→「見せる」 / Then もう片方のログの同じ行に出目と合計が出て、行の数は増えない。もう片方の盤の札は「？」のまま`
  - `Given 2 人 / When 2 人が続けて振る / Then 両方の画面で盤が 2 つ（data-layout は pair）・名前が出る。320px では盤は 1 つ`
  - `Given 中継で 2D6 の値を 6・6 に書き換える / When 止まる / Then カットインの層に「全部最大」が出て、ログの行に印が出る。再読み込みの後は層が出ない`
  - `Given 動きを減らす設定 / When 同じ振り / Then 層は描かれず、印は出る`
  - `Given 中継で 50 件のログを届ける / When 見る / Then 入力と盤は画面の中に残り、ログの領域だけがスクロールし、Tab で領域に入れる`
  - `Given 中継で 50 件の満杯のログを届け、ログの領域を下の方までスクロールして、見えている先頭の行の位置を測る / When もう 1 人が実際に振る（中継は届いたフレームの rolls を 50 件に保つ）・続けて中継で伏せた行の 1 つを公開に書き換える / Then 測った行の画面の上の位置が動かない（1px 以内）`
  - `Given ふせた振りを含むログ / When CSV で保存 / Then 落ちたファイルの名前は dice- で始まり、伏せた行の values と total は空`（`page.waitForEvent('download')`）
  - `Given ログ / When Markdown でコピー / Then クリップボードに表の見出しの行がある`（`e2e/specs/checkin-markdown.spec.ts` の読み方）
  - `Given 結果の区画 / When 320・768・1280・1920 で測る / Then 押せる操作は 44px 以上で重ならない`（`expectScreenAcrossWidths`）
- 既存の `e2e/specs/dice.spec.ts` の場面が通ること（`readEntry` は `.dice-entry-value`・`.dice-entry-total` を読むので、集計は別の要素に出して崩さない。崩れたら補助ではなく結果の部品の側を直す）
- `docs/guides/procedures/live-check.md` に従い、320・768・1280 で撮って、盤の区画・ログの高さ・カットインの字の収まり・ログの色の印を目で見る。動きを減らす設定でも見る。**E2E は全件を流す**

### Task 7: 変異・全件の検査・レビュー・PR

- `docs/guides/procedures/mutations.md` に従って変異を宣言する（帯 3930〜3979）。守る性質:
  1. 集計は 2 個以上の面にだけ出る（`count >= 2`）
  2. 集計は面ごとにまとめる（項ごとにしない）
  3. 平均の四捨五入（切り捨てにしない）
  4. 偶数個の中央値は中の 2 つの平均
  5. 値が欠けた入力で集計と判定が空になる
  6. 1 個の振りにカットインを出さない
  7. 全部最大・全部 1 がゾロ目より先
  8. ゾロ目は同じ面であることを見る
  9. `secret` の振りにカットインを出さない（本人・公開後も）
  10. 見ずに止まっていた振りにカットインを出さない
  11. 同じ振りに 2 度出さない
  12. 当たらない振りでは `fire` を返さない（表示中の層を消さない）
  13. 複数が止まったら止まる時刻が後の方（ログの並びで選ばない）
  14. 他人の伏せた未公開の行に集計と印を描かない（`isHiddenRoll` を通す）
  15. 盤の札は `isHiddenOnStage` を通す（`isHiddenRoll` に戻さない。公開の後も `null`）
  16. 出力は `secret && !revealed` の値を見る人によらず落とす
  17. CSV の数の列に `'` を付けない・文字の列に付ける
  18. 盤は古い順に入れ、`MAX_STAGE_DICE` と `slotCountOf('quad')` で止める
  19. 転がっている盤の `slot` を変えない
  20. 同じ人の新しい振りは同じ `slot` で置き換える
  21. 盤に入れるかは 1 度だけ決める（`judged` を見る）
  22. 外せるのは止まって `TRAY_LINGER_MS` を過ぎた盤だけ
  23. 狭い幅は盤 1 つ
  24. ログの錨は行の id で合わせる（高さの差に戻さない）
  25. いちばん上を見ているときだけ新しい行へ動く
  26. 「みんなに見せる」は自分の未公開の止まった行にだけ出る（`isSettled` を見る）
  27. ログの行の色の印が `data-color` ごとのトークンを読む
  `--id` で検出を見て、全件の `apply --check` と scripts の自己テストを流す。**`RollLog.tsx`・`dice-view.ts`・`NumbersStage.tsx`・`DiceRoom.tsx` を作り替えるので、土台の 3861〜3864・3867〜3872・3874 と下ごしらえの 3876〜3878 のパッチは当たらなくなる見込み**（下ごしらえで作り直した後の版から、さらに作り直す）。自己テスト「宣言した変異が当たること」が名指しした分を作り直す（守る性質が `traysFromPlan` などへ移ったものは、移った先へ作り直す）
- `pnpm test`（全件）と `pnpm check:fast`。変異が全件へ倒れたら止め、`--id` で絞る
- 別のエージェントの敵対的レビュー（`docs/guides/procedures/adversarial-review.md`。差分とコードを渡し、実装した側の結論は渡さない。「設計に無い判断を挙げよ」「他人の未公開の値が、集計・カットイン・印・出力・盤・公開の操作のどこかへ届く道を探せ」を足す）→ 直し
- 先行する作業の確認（`docs/guides/procedures/prior-work.md`。入力の枝 `feature/725-dice-input` と 3D の枝の状態も見る）→ push はまとめ役 → PR → `/code-review <番号>` → 直し → 直した差分のレビュー
- PR 本文は 3 区分。**閉鎖キーワードを書かない**（題と本文は `Refs #725`。squash の子の題に `fix: #725` を書かない）。「利用者が決めたこと」（案 A で確定・2026-12-05）を書く
- 入力・3D の PR が先にマージされたら、この枝を main に積み直し、「ファイルの境」の行ごとの持ち物（`WEB_IO_FILES`）と変異の宣言の末尾（表の下の直し方）を合わせ、全件の `apply --check` を流し直す。3D の PR が `layout`・`slot` を受けて描いていること、盤の札の `value: null` に数字を出していないことを確かめる

## 検証の時間の見積もり

土台の計画の見積もり（`2026-12-05-dice-foundation.md`）と、手元のメモ（`pnpm test` 全体が約 40 秒・E2E が数分）を根拠にした見込み。2 倍を超えたら利用者へ報告する。

| 検証 | 1 回 | 回数 | 計 |
|---|---|---|---|
| `dice-core` の単体（`pnpm --filter @tasuki/dice-core test`） | 約 10 秒 | 10 | 約 2 分 |
| `dice-web` の単体（`pnpm --filter @tasuki/dice-web test`） | 約 30 秒 | 24 | 約 12 分 |
| 型・lint（dice-core・dice-web） | 約 1 分 | 8 | 約 8 分 |
| 監査（`audit-ui-components`・`audit-dependency-direction`・`audit-public-surface`・`audit-domain-side-effects`） | 約 30 秒 | 4 | 約 2 分 |
| `pnpm test` 全件 | 約 1 分 | 3 | 約 3 分 |
| E2E（`dice-result` と `dice` の spec） | 約 3 分 | 5 | 約 15 分 |
| E2E 全件 | 約 5 分 | 2 | 約 10 分 |
| 変異（`--id` で足した分・作り直した分） | 約 20 分 | 2 | 約 40 分 |
| `pnpm check:fast`（変異を除く段） | 約 5 分 | 3 | 約 15 分 |
