# ダイスの外回り（#725・並列の PR「外回り」）実装計画

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
>
> マージ後の節は書き換えない。後から分かったことは末尾の補遺の節に書く（`docs/guides/design-doc-revision.md`）。

**Goal:** ダイスを、ルームの中でほかの道具と同じに扱う。玄関の札の脇に「卓の上に転がっているダイス」を小道具として置き（札の一覧 `TOOLS` には入れない）、在席の表示に「Dice にいます」と名前で出し、「みんなを呼ぶ」の行き先に入れる。新しいアプリを配る手順（`deploy/dice/NOTES.md`）と `README.md` の節を書き、配った後の確かめ（`pnpm verify:prod`）が遅延読み込みの塊も見るようにする。

**Architecture:** 玄関の「札」と「道具の一覧」を分ける（設計 §5）。札は `TOOLS` のまま、札に載せない道具（`OFF_HAND_TOOLS`）に名前と一行説明を持たせ、玄関の名前の引き方（在席の表示）は両方から引く。道具の行き先の表（`packages/web-kit/src/room/tool-destinations.ts` の `TOOL_DESTINATIONS`）にダイスを足し、呼びかけの欄と知らせが追従する。小道具は玄関の静止した絵（three を読まない）。同期サーバー・wire・`dice-core`・`apps/dice-web` は変えない。

**Tech Stack:** TypeScript・React 19・Vite・vitest・Testing Library・Playwright・node:test（scripts）。**新しい依存を足さない。**

**Spec:** [`docs/superpowers/specs/2026-12-04-dice-design.md`](../specs/2026-12-04-dice-design.md)（以下「設計」）の §5（玄関での置き方）・§10 の外回り（§12.8 が「並列 4 本」「5 本が揃ってから」に置き換え）・§6.5。決定は [`docs/adr/0039`](../../adr/0039-dice.md) 決定 1、[`docs/adr/0018`](../../adr/0018-single-entry-and-url-scheme.md) の追記（2026-12-05・#725）と（#725 の 2）、[`docs/adr/0011`](../../adr/0011-threat-model-and-data-classification.md)・[`docs/adr/0017`](../../adr/0017-bounded-contexts-and-packages.md) の追記（2026-12-05・#725）。並ぶ計画は [入力](2026-12-05-dice-input.md)（下ごしらえの PR = Task 0a・0b の正本）・[結果](2026-12-05-dice-result.md)・[3D](2026-12-05-dice-3d.md)。

**進め方（PR の順）:** 土台（#727）をマージ → 下ごしらえの PR（枝 `chore/725-dice-split`）をマージ → main から 3D・入力・結果・外回りの枝を切って並列に進める。この計画はそのうちの「外回り」（枝 `feature/725-dice-exterior`）。**外回りも下ごしらえのマージの後に枝を切る**（変異の帯の予約〈`reservations.mjs`〉と宣言のファイルの末尾が下ごしらえで動くので、先に切ると積み直しが要る）。

**ADR 0018 の一文の確かめ（着手の前）:** ADR 0018 の追記（#725 の 2）の「変えないこと」に「札の一覧・在席の表示・「記録を見る」には載せない」とあり、設計 §5 の「在席の表示に名前が出る」と字面が食い違う（下の「決めの確かめ」2）。**まとめ役が、Task 1 に入る前に利用者へ読み方を確かめる。** 確かめを待つ間に進められる Task（Task 1〜4）を先に並べ、在席の表示（Task 5）は確かめが取れてから行う。

## Constitution Check

憲法（[`docs/constitution.md`](../../constitution.md) v2.1.4）のコンプライアンスゲート。

| 原則 | 判定 | 根拠 |
|---|---|---|
| I. テスト駆動開発 | 通過 | 確かめの塊の判定・行き先の表・小道具・名前の引き方を Red → Green で書く |
| II. 技術選定は ADR を通す | 該当なし | 新しい依存・新しい技術を足さない。決めは ADR 0039・0018 の追記にある |
| III. 揮発インメモリと単純運用 | 該当なし | 同期サーバーの状態に触れない。呼びかけのサーバーの許可（`TOOL_IDS`）は土台でダイスを含んでいる |
| IV. 境界の型安全 | 通過 | 行き先は表から引き、URL の値を信じない（ADR 0018 #638・#725 の 2 の追記）。小道具のリンクはルームコードを `encodeURIComponent` で付ける |
| V. 実画面検証 | 通過 | Task 6 で E2E（Caddy 越し）と 320・768・1280・1920 の撮影。扇の並び（64.5rem 以上）で小道具が札に重ならないことを見る |
| VI. 依存は内向き | 通過 | `apps/landing/src/tools.ts` は純粋な層のまま（web-kit を読まない）。行き先の表との一致は試験が止める |
| VII. 検査は壊して確かめる | 通過 | Task 7 で変異を宣言し、`--id` で検出を見る |
| VIII. 記録が正本 | 通過 | 配る手順は `deploy/dice/NOTES.md`、公開の状態は `deploy/README.md` の「アプリ一覧」が正本（配った後の記録の PR で直す）。ADR 0018 の一文の読み方は、確かめた結果を ADR 0018 の追記（Proposed）に残す（Task 5） |
| IX. 小さく回す | 通過 | 並列の 1 本。配布は 5 本が揃って完成してから利用者が 1 回で行う（設計 §12.8・利用者の決め 2026-12-05）。配布はこの PR に含めない |
| X. 抽象は実需で | 通過 | 「道具の一覧」は既存の `TOOLS` と `OFF_HAND_TOOLS` を並べて引く関数 1 つ。新しい表を作らない |
| XI. 秘密と個人情報を持ち込まない | 通過 | 在席の表示・呼びかけは既存の表示名の扱いのまま。小道具は名前も出目も扱わない |

**逸脱なし。** Complexity Tracking での正当化を要する項目はない。

## Global Constraints

- **玄関の札（`TOOLS`）と札の割り方（`apps/landing/src/hand-rows.ts`）は変えない**（設計 §5・ADR 0018 #725 の追記）。札の枚数（7）・扇の傾け方・配る演出をそのまま保つ。小道具は `.hand` の `li` にしない
- **玄関に three を入れない**（設計 §5「絵は静止画でよい」）。小道具の絵は SVG を JSX で描く（`ToolMark.tsx` と同じ作り）。画像ファイルを足さない
- 「記録を見る」（`HistoryLink.tsx`）にダイスを出さない（設計 §5。`TOOLS` の `recordsView` だけを読むのは今のまま）
- 公開パス `/dice/` は `apps/dice-web/vite.config.ts` の `base`・`deploy/dice/app.env`・`deploy/dice/caddy/85-dice.conf`・`OFF_HAND_TOOLS`・`TOOL_DESTINATIONS` で揃える（`apps/landing/tests/tool-public-paths.test.ts` と、Task 3 の一致の試験）
- 道具の名前は **`Dice`**（設計 §5 の図の字。ほかの道具の英語の名前に揃える。候補で、`tools-copy-fits-font-base` と `packages/web-kit/tests/room-call-copy-fits-font-base.test.ts` で確かめる）
- 色・余白・字の大きさの生の値を CSS に書かない（`packages/ui/README.md`「画面の CSS の約束」・`tests/typography-scale.test.mjs`）。小道具の色は `--ivory`・`--coal`・`--gold-*`・`--felt-*` のトークンを読む
- **配布しない。** 本番の `ssh`・`deploy.sh`・`systemctl`・Caddy の再読込はこの PR の作業に入れない（`AGENTS.md`「人の明示の指示か承認を待つ操作」）。`NOTES.md` に手順を書くだけ。配るのは 5 本が揃って完成してから（利用者の決め）
- 検査の前に `PATH=/home/vscode/.local/node-v26.13.1-linux-x64/bin:$PATH` を付ける（手元のシステムの Node は 22）
- Bash は 1 呼び出しに 1 操作（`AGENTS.md`「コマンドの書き方」）。別の作業ツリーでは `pnpm -C <作業ツリー> …`・`node <作業ツリー>/scripts/…` と書く
- 変異 ID は **4010〜4029**（下の「ファイルの境」の「変異の帯」）
- 枝は `feature/725-dice-exterior`。**下ごしらえのマージの後の** main から切り、作業ツリーを分ける（`docs/guides/procedures/orchestration.md`）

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

**3D・入力・結果の PR との境（外回りから見て）**:

- 外回りは `apps/dice-web` を触らない。ダイスの画面から玄関へ戻る道は、土台の共通の見出し（`RoomHeader` の戻るリンク・`hubPathFor(roomCode)`）がほかの道具と同じ形で既にある（下の「決めの確かめ」3）。戻る道を足すために `DiceRoom.tsx`（結果の持ち物）を触ることはしない
- 3D の遅延読み込みの塊は `index.html` に載らないので、今の `verify:prod` は配られたかを見ない（Task 1 で見るようにする。塊の名前を知らなくても `dist/assets/` から引くので、3D の PR と並行してよい）

## 表の外で触るファイル

上の表の外回りの行に無いが、この計画が触るファイル。**どれもほかの 3 本の持ち物と当たらない**（3D・入力・結果は `apps/landing`・`packages/web-kit`・`scripts/lib/prod-verify.mjs`・`deploy/dice/`・`README.md`・ADR 0018 を触らない。3D が触る ADR は 0039 だけ）。

| ファイル | 理由 |
|---|---|
| `apps/landing/tests/**` | `apps/landing/**` の中。名前・行き先・小道具の試験（Task 3〜5） |
| `packages/web-kit/tests/room-call.test.tsx` | `tool-destinations.ts` の周辺。表の数 7 を固定しているので 8 に直す（Task 3） |
| `scripts/lib/prod-verify.mjs`・`scripts/verify-prod.mjs` と試験 | `verify:prod` が遅延読み込みの塊も見る（Task 1） |
| `README.md`（ルート） | 「収録ツール」にダイスの節（利用者の決め・2026-12-05。Task 2） |
| `docs/adr/0018-single-entry-and-url-scheme.md`・`docs/adr/addenda.md` | ADR 0018（#725 の 2）の一文の言い回しを補う追記（Proposed。Task 5） |
| `e2e/specs/dice-hub.spec.ts` | 玄関から入る場面（Task 6） |
| `scripts/lib/mutation-declarations/{apps-landing,packages-web-kit,scripts}.mjs` の末尾 | 変異の宣言（Task 7） |

## 決めの確かめ（設計と ADR が何と決めているか）

| 件 | 決め | この計画の扱い |
|---|---|---|
| 1. 「みんなを呼ぶ」の行き先にダイスを入れるか | **入れる。** 設計 §5「ルームの中での扱いは、ほかの道具と同じにする: …「全員を同じ道具へ呼ぶ」（#677）の行き先に入る」。ADR 0018 の追記（#725）「「全員を同じ道具へ呼ぶ」の行き先は、外回りの PR が足す」。サーバーの許可（`apps/tasuki-sync/src/application/tool-id.ts` の `TOOL_IDS`）は土台で `dice` を含み、`room.call` の綴りの確かめ（`isKnownToolId`）を通る | 決めのとおり `TOOL_DESTINATIONS` に足す（Task 3）。ADR 0018 の一文（下の 2）は行き先に触れていないので、確かめを待たない |
| 2. 在席の表示に名前を出すか | **出す。** 設計 §5「在席の表示に名前が出る」・「札に無い道具の名前を引ける形にする（引き方は作り手に任せる）」。ADR 0018 の追記（#725）も「在席の名前の引き方…は、外回りの PR が足す」。**ただし ADR 0018 の追記（#725 の 2）の「変えないこと」に「札の一覧・在席の表示・「記録を見る」には載せない」とあり、字面は食い違う** | この計画は「戻す先の許可の一覧を広げても、それを理由に在席の表示へ載せることにはならない」という範囲の注記と読む（勧め）。**まとめ役が着手の前に利用者へ確かめる**（まとめ役の決め）。確かめが取れたら、Task 5 で在席の表示を足し、ADR 0018 に言い回しを補う追記（Proposed。採択は利用者）を同じ PR に入れる。利用者が「在席の表示に出さない」と読んだら、Task 5 は名前を引かず、今の「dice にいます」のままにする試験に替え、設計 §5 との食い違いをまとめ役へ伝える |
| 3. ダイスの画面から玄関・ほかの道具へ戻る道 | 現物: `apps/dice-web/src/screens/DiceRoom.tsx` は、ほかの道具（agenda・checkin・roulette・topic・track）と同じく `RoomHeader` に `backHref={hubPathFor(roomCode)}` を渡し、参加の待ちの画面（`RoomJoiningView`）も同じ戻り先を持つ。道具どうしを直に行き来する共通の部品（`RoomNav` の類）はリポジトリに無い（ほかの道具も玄関を通る）。呼びかけの知らせ（`RoomCallNotice`）も dice の画面に置いてある | **足りている。** 足さない。E2E で「ダイスの戻るリンク → 同じルームの選択画面 → 札で別の道具」を確かめる（Task 6） |
| 4. `pnpm verify:prod` にダイスを足すか | 現物: 確かめる道具は `deploy/*/app.env` と `deploy/README.md` の「アプリ一覧」の表から導く（`scripts/lib/prod-verify.mjs` の `planTargets`）。`deploy/dice/app.env` と表の行（状態「未公開」）は土台にあり、今は「飛ばした」と出る。配った後の記録の PR で表を「公開中」にすると対象に入る（`deploy/README.md`「配る時の確認の一覧」） | 足す作業は無い。**穴が 1 つある**: 遅延読み込みの塊（3D）は `index.html` に載らないので、配られたかを見ない。Task 1 で見るようにする |
| 5. `pnpm e2e:prod` にダイスを足すか | 現物: `e2e:prod` は `@smoke|@core` を流す（`e2e/package.json`）。土台の `e2e/specs/dice.spec.ts` の 1 つ目と 2 つ目の describe は `@core` で、**既に入っている** | 新しい `dice-hub.spec.ts` の 1 つ目の describe（小道具からダイスに入れる）を `@core` にする。**ダイスを配る前の配布で本番に `e2e:prod` を当てると、土台の `@core` が落ちる**（`/dice/` がまだ無い）。配る順は「5 本が揃って完成してから 1 回」（利用者の決め）なので、`NOTES.md` にはこの注意を残すだけにする（Task 2） |
| 6. `README.md` にダイスの節を足すか | **足す**（利用者の決め・2026-12-05）。現物の `README.md` は「収録ツール」に道具ごとの節を持ち、うちわけは公開の状態と配布の記録への道を書いている | Task 2 で「### 9. ダイス（Dice）」を足し、配るまでは「未公開」と書く。公開したら、配った後の記録の PR で「本番公開中」に直す（うちわけと同じ形） |

## 出発点として決めた値（設計が「作り手に任せる」とした所）

| 項目 | 出発点 | 根拠・確かめ方 |
|---|---|---|
| 名前の引き方 | `apps/landing/src/tools.ts` に `toolNameOf(id): string \| undefined`（`[...TOOLS, ...OFF_HAND_TOOLS]` から ID で引く）。`RoomChoice.tsx` の `whereLabel` がこれを読む。知らない綴りはそのまま出す（今の作り） | 戻す先（`return-to-tool.ts`）と同じ並べ方。`tools.ts` は純粋な層のまま web-kit を読まない（層の向き） |
| `OFF_HAND_TOOLS` の項目 | `{ id: 'dice', name: 'Dice', summary: 'みんなで同じ出目を見る', href: '/dice/' }` | 小道具の名前と説明の正本をここに置く（札の `TOOLS` と同じ置き方）。summary は候補 |
| 小道具の置き場 | 選択画面の「道具を選ぶ」の区画（`.hub-tools`）の中、札の並び（`.hand`）の直後に `<a class="hub-prop">`（`.hand` の `li` にしない）。**扇（`@container hub-tools (width >= 64.5rem)`）では、札の並びと同じ格子の区画に重ね、行の端（右下）に置く**（2 段目の札 3 枚は中央に寄るので、右の 2 列ぶん〈約 7rem〉が空く）。それより狭い幅は、札の並びの下に小さく、行の終わりに寄せる | 設計 §5 の図（2 段目の札の右）と「狭い幅では手札の下に小さく置く」 |
| 小道具の絵 | `DiceProp.tsx`（SVG）: ダイス 2 個（5 の目と 3 の目）を少し傾けて重ねる。面は `--ivory`、目と縁は `--coal`、影は `--felt-sink`。動かさない（配る演出も付けない） | 設計 §5「絵は静止画でよい」・図の ⚄ ⚂。押すと持ち上がる（札の `:hover` と同じ持ち上げ方。動きを減らす設定では持ち上げない） |
| 小道具の字 | 見える字は `Dice` と一行説明。リンクの名前は見える字のまま（`aria-label` で別の名前を付けない） | 読み上げと見た目を揃える |
| 押せる大きさ | 44px 以上（`expectScreenAcrossWidths`） | ほかの操作と同じ |

## Review Focus

試験が自然には踏まない、利用者が踏みやすい条件。各行の試験は、持ち主の Task に足す。

1. **札は変わらない** — 札は 7 枚のまま・札の割り方（`handPlacements(TOOLS.length)`）と扇の傾け方は今のまま・「記録を見る」にダイスが出ない・小道具は `.hand` の外。扇の幅（64.5rem 以上の箱）で、小道具が札に重ならず、札の持ち上げ（`:hover`）とも重ならない（Task 4・Task 6）
2. **名前と行き先が 3 か所でずれない** — 玄関の札（`TOOLS`）＋札に載せない道具（`OFF_HAND_TOOLS`）と、行き先の表（`TOOL_DESTINATIONS`）の ID・名前・公開パスが同じ。在席の表示・呼びかけの欄・呼びかけの知らせ・戻す先が、どれもダイスを名前で扱う（Task 3・Task 5）
3. **小道具の行き先** — ルームコードに記号が入っても壊れない（`encodeURIComponent`）。押すとそのルームのダイスへ入り、名乗りをやり直さない（Task 4・Task 6）
4. **配布の窓** — 古い玄関・古い道具の画面が新しい名簿や呼びかけを受けたとき（`dice` を知らない）。古い玄関は「dice にいます」と生の綴りを出し、古い道具の画面は知らない道具への呼びかけを出さない（`packages/web-kit/src/room/room-call-notice.tsx` の今の作り）。どちらも再読込で直る。`NOTES.md` に書く（Task 2）
5. **確かめの空振り** — 遅延読み込みの塊が配られていない・SPA のフォールバックに吸われて html が返る・手元の `dist` に塊が無い。「一致」と出さず、名指しして NG にする（Task 1）

## Tasks

各 Task は「試験を書く → 赤を見る → 実装 → 緑 → コミット」で進める。試験の名前は Given / When / Then の形で、番号を入れない（SC029・SC032）。**Task 1〜4 は ADR 0018 の一文の確かめを待たずに進める。Task 5 は確かめが取れてから。**

### Task 1: `verify:prod` が遅延読み込みの塊も見る

**Files:** `scripts/lib/prod-verify.mjs`・`scripts/verify-prod.mjs`・`scripts/lib/prod-verify.test.mjs`・`scripts/verify-prod.test.mjs`

**Produces:**

```js
// scripts/lib/prod-verify.mjs（判定。I/O は引数で受ける今の形のまま）
/** 手元の dist/assets/ の js・css の名前（index.html に載らない塊も含む）。dist が無ければ null */
// verifyProd の deps に listLocalAssets: (webDist) => string[] | null を足す
```

- 道具ごとに、今の確かめ（`index.html` の資材の一致・各資材の 200 と種類）の後で、**手元の `dist/assets/` の js のうち `index.html` に載らないもの**も、配信の同じ公開パスの下で 200 と JavaScript の種類で返ることを見る（3D の塊。ほかの道具も、動的 import の塊があれば同じく見る）
- 手元の一覧が読めない・空のときは「一致」と出さず NG（`dist` が無い場合は今の判定が先に落とす）。塊を持たない道具は、今までどおりの結果になる
- 試験:
  - `Given 手元の dist/assets に index.html に載らない DiceStage3D-xxxx.js / When 配信がそれを 404 で返す / Then dice の行が NG で、名前を出す`
  - `Given 同じ塊が text/html で返る / Then NG（SPA のフォールバックに吸われている疑い）`
  - `Given 塊が 200 の JavaScript / Then OK で、本数に数える`
  - `Given 塊を持たない道具 / Then 今までと同じ OK の文`
  - 起動の試験（`verify-prod.test.mjs`）: 偽の配信と手元の木で、塊の欠けが exit 1 になる
- `deploy.sh` が転送のときに古い資材を消すかは、着手時に読んで `NOTES.md` に書く（消すなら、配った後に古い画面を開いたままの人は 3D の塊を取れず、3D の PR の退避で数字の盤になる）

### Task 2: `deploy/dice/NOTES.md` と `README.md` の節

**Files:** `deploy/dice/NOTES.md`（新規）・`README.md`（利用者の決めで確定）

`deploy/track/NOTES.md` を手本にし、共通の手順は `deploy/README.md` を指す（写さない）。節:

- **配る時機**: 入力・結果・3D・外回りの 4 本が揃ってダイスが完成してから、利用者が 1 回で配る（利用者の決め・2026-12-05）。それまでのほかの道具の配布では `/dice/` を配らない
- **配布の手順（#725）**: 順の表。1 同期サーバー（timer の配布。wire が増える。古い同期サーバーは `?tool=dice` を受けない。接続が 0 本の時間帯）→ 2 初回の用意（下）で web root を作り、`caddy/85-dice.conf` を設置して検証・再読込（`deploy/caddy/README.md` の「設置」。**置き忘れると `/dice/` は包括フォールバック〈玄関〉に吸われる**）→ 3 dice の配布（2 から間を空けない）→ 4 未配布の変更がある静的アプリの配布（**`packages/web-kit` の `TOOL_DESTINATIONS` が変わるので、呼びかけの知らせを持つ全部の道具の画面が対象**。`git log --oneline <最後のタグ>..HEAD -- 'apps/*-web' packages/ui packages/invite-ui packages/web-kit` で数える）→ 5 landing の配布（小道具と在席の名前。静的の最後）→ 6 動作確認（`deploy/README.md` の「アプリ一覧」の dice を手元で「公開中」に直してから `pnpm verify:prod --e2e`。直さないと dice を飛ばしたまま exit 0）
- **配布中の窓**: Review Focus 4 の 2 つ（古い玄関の「dice にいます」・古い道具の画面は dice への呼びかけを出さない）と、断片を置いてから dice を配るまでの空の web root。再読込と同期サーバーの再起動で閉じる
- **配った後の確認**: `curl -s "$HOST/dice/" | grep -o '/dice/assets/' | head -1`（断片の置き忘れは状態コードで見分けられない）
- ⚠ **ダイスを配る前の配布で `pnpm e2e:prod` を当てると落ちる**: 土台の `dice.spec.ts` の `@core` とこの PR の `dice-hub.spec.ts` の `@core` は `/dice/` を前提にする。ダイスを配るまでのほかの道具の配布では、dice の落ちを見分けて読む（注意として残すだけ。配る順は上の「配る時機」）
- **実機で見ること**: 2 台で同じルームを開き、出目と合計が同時に出る・ふせて振ると他方に出目が出ない・3D が描ける／軽量版の切り替え（3D の PR の「実機で確かめる項目」を指す）・玄関の小道具から入れる
- **静的サイト**: `STATIC_ONLY=1`（`app.env`）。`setup.sh` は不要。用意するのは web root（`/var/www/tasuki-dice`）と断片だけ
- **初回の用意（ホスト側・root）**: `sudo install -d -o <DEPLOY_USER> -g <DEPLOY_USER> -m 755 /var/www/tasuki-dice`。断片の設置・`caddy validate`・`reload` は `deploy/caddy/README.md` に従う。**root の作業と再読込は利用者が流す**
- **ログは揮発する**: ダイスのログ（直近 50 件）は同期サーバーのメモリにだけある。同期サーバーの再起動で消える
- **base パスに注意**: `/dice/` は `apps/dice-web/vite.config.ts` の `base`・`app.env` の `PUBLIC_PATH`・`caddy/85-dice.conf`・`apps/landing/src/tools.ts` の `OFF_HAND_TOOLS`・`packages/web-kit/src/room/tool-destinations.ts` で揃える
- **CSP を変えない**: 3D は本番の CSP のまま動く（ADR 0039 決定 4）。配った後に CSP の違反がコンソールに出たら、CSP を緩めずに 3D の PR の作りを疑う
- `README.md`: 「収録ツール」に「### 9. ダイス（Dice）」。1 段落（何をする道具か・玄関の札の脇の小道具から開く・**未公開**〈配るまで〉）と、パッケージ（`packages/dice-core`・`apps/dice-web`〈`base=/dice/`・dev は :5181〉・`apps/tasuki-sync`〈`?tool=dice`〉）と、ADR 0039・設計正本への道。公開の表（`README.md` の公開中の URL の表）には足さない（配った後の記録の PR で足す）
- `node scripts/check-links.mjs` は新しいファイルが追跡されてから流す

### Task 3: 札に載せない道具に名前を持たせ、行き先にダイスを足す

**Files:** `apps/landing/src/tools.ts`・`packages/web-kit/src/room/tool-destinations.ts`・`apps/landing/tests/tools.test.ts`・`apps/landing/tests/tools-copy-fits-font-base.test.ts`・`apps/landing/tests/room-choice-call.test.tsx`・`apps/landing/tests/history-link.test.tsx`・`packages/web-kit/tests/room-call.test.tsx`

**Produces:**

```ts
// apps/landing/src/tools.ts
export const OFF_HAND_TOOLS: readonly { readonly id: 'dice'; readonly name: string; readonly summary: string; readonly href: '/dice/' }[];  // 項目を足すだけ（id・href は今のまま）
// packages/web-kit/src/room/tool-destinations.ts
TOOL_DESTINATIONS.dice = { name: 'Dice', href: '/dice/' }   // 表の最後に 1 行
```

- `tools.test.ts` の一致の試験を「`TOOL_DESTINATIONS` の鍵は、`TOOLS` の ID の後に `OFF_HAND_TOOLS` の ID を並べたものと同じ（順も）。名前と公開パスも同じ」に直す（今は `TOOLS` だけと比べている）
- 試験（現物の値）:
  - `Given 行き先の表 / When 札と札に載せない道具を並べて比べる / Then ID は timer…track・dice の順で同じ、名前と公開パスも同じ`
  - `Given 呼ぶ道具の欄 / When 選択肢を見る / Then 最後に「Dice」がある`（`room-choice-call.test.tsx`）・`Given Dice を選んで呼んで移る / Then onCall('dice')`
  - `Given TOOL_DESTINATIONS / When 数える / Then 8`（`packages/web-kit/tests/room-call.test.tsx` の 7 を直す）・`Given dice への呼びかけ / When 知らせを描く / Then 「Dice」へ移るリンクの先は /dice/?room=CODE`
  - `Given 札と札に載せない道具の name・summary / When 常用の層に当てる / Then 外れる字は無い`（`tools-copy-fits-font-base.test.ts`。数の下限の確かめは札の数のまま保ち、札に載せない道具は別の `expect` で数える）
  - `Given 「記録を見る」 / When 道を並べる / Then ダイスは無い`（`history-link.test.tsx` に 1 本）
- 変異のパッチ: `tool-destinations.ts` の `m3438`・`m3439` は、行がずれて当たらなくなる見込み。全件の `apply --check` で見て、当たらないものを作り直す（`docs/guides/procedures/mutations.md`）

### Task 4: 玄関の小道具（`DiceProp.tsx`）

**Files:** `apps/landing/src/DiceProp.tsx`・`apps/landing/src/screens/RoomChoice.tsx`・`apps/landing/src/index.css`・`apps/landing/tests/room-choice-hub-arrangement.test.tsx`（または新しい `tests/room-choice-prop.test.tsx`）

**Consumes:** Task 3 の `OFF_HAND_TOOLS`

- `RoomChoice` の `.hub-tools` の中、`<ul class="hand">` の直後に `<a className="hub-prop" href={`${dice.href}?room=${encodeURIComponent(code)}`}>` を 1 つ置く。中身は `DiceProp`（SVG・`aria-hidden`）・名前（`dice.name`）・一行説明（`dice.summary`）
- CSS は `apps/landing/src/index.css` の「札の扇」の節の前に「卓の小道具」の節を置き、扇の節の `@container hub-tools (width >= 64.5rem)` の中に重ね方を足す（札の規則と同じ幅の段にまとめる。`docs/adr/0025` 決定 1）。`.hand` の規則は変えない
- 試験:
  - `Given ルーム ABC-123 の選択画面 / When 小道具を見る / Then 名前「Dice」のリンクで、行き先は /dice/?room=ABC-123`・`Given コードに記号 / Then encodeURIComponent で付く`
  - `Given 選択画面 / When 札を数える / Then 名前「ツール」の一覧の項目は 7 で、小道具はその外`
  - `Given 小道具 / When 中の絵を見る / Then aria-hidden の svg で、img も外の資材も読まない`
  - `Given index.css / When 小道具の規則を見る / Then 色・余白はトークンだけ`（`audit-ui-components` が落とすことも流して見る）
- `apps/landing/src/hand-rows.ts` と `tests/hand-rows.test.ts` は変えない

### Task 5: 在席の表示に名前を出す・ADR 0018 の追記（確かめが取れてから）

**Files:** `apps/landing/src/tools.ts`（`toolNameOf`）・`apps/landing/src/screens/RoomChoice.tsx`（`whereLabel` だけ）・`apps/landing/tests/room-choice-layout.test.tsx`・`docs/adr/0018-single-entry-and-url-scheme.md`（追記）・`docs/adr/addenda.md`

**前提:** まとめ役が ADR 0018（#725 の 2）の一文の読み方を利用者に確かめ、「範囲の注記と読み、在席の表示に名前を出す」で合意している。違う読みなら、上の「決めの確かめ」2 のとおり作り替える。

**Produces:**

```ts
// apps/landing/src/tools.ts
/** 道具の名前（札と、札に載せない道具の両方から ID で引く）。知らない綴りは undefined */
export function toolNameOf(id: string): string | undefined;
```

- `whereLabel` は `toolNameOf(id) ?? id`（知らない綴りは生のまま。隠すと増えた道具が黙って消える。今の作り）
- 試験（現物の値）:
  - `Given ダイスに居る人 / When 選択画面を開く / Then 「Dice にいます」と出て、「dice にいます」は無い`（`room-choice-layout.test.tsx`。今の `roulette` の場面と同じ形）
  - `Given 知らない綴り "zzz" に居る人 / When 開く / Then 「zzz にいます」`（今の振る舞いを保つ）
  - `Given toolNameOf / When timer と dice と zzz / Then 札の名前・"Dice"・undefined`
- ADR 0018 の追記（Proposed。採択は利用者）: 「（#725 の 2）の『札の一覧・在席の表示・「記録を見る」には載せない』は、戻す先の許可の一覧を広げることの範囲を述べた注記で、在席の表示に名前を出すこと（#725 の追記・設計 §5）を禁じない。確かめた日と人」。文面はまとめ役が見る。`docs/adr/addenda.md` に所在を足す
- 変異のパッチ: `whereLabel` を名指しする既存の `m87-whereLabel-index-not-id`・`m169`・`m449`・`m518`（札の ID の食い違い）は、行がずれて当たらなくなる見込み。全件の `apply --check` で見て、当たらないものを作り直す

### Task 6: E2E と実画面

**Files:** `e2e/specs/dice-hub.spec.ts`・`e2e/support/dice-hub.ts`（`e2e/support/dice.ts` は凍結。入る補助が要ればここ）

- 題の頭にタグを書く（`@core` は 1 つ目の describe だけ。`spec-tags.test.ts`）
  - `@core Given ルームを作った / When 玄関の小道具「Dice」を押す / Then /dice/?room=CODE が開き、名乗り直さずに入り、振れる`
  - `Given ふたりが同じルームで、片方がダイスを開く / When もう片方が玄関の選択画面を見る / Then 参加者に「Dice にいます」`（Task 5 の読みに従う）
  - `Given ふたりが選択画面 / When 片方が「呼ぶ道具」で Dice を選んで呼んで移る / Then 呼んだ側は /dice/ に移り、もう片方に「Dice」への知らせが出て、移ると同じルームのダイスに入る`
  - `Given ダイスの画面 / When 共通の見出しの戻るリンクを押す / Then 同じルームの選択画面に戻り、札から別の道具（timer）へ移れる`
  - `Given 選択画面 / When 320・768・1280・1920 で測る / Then 小道具は札のどれとも重ならず、押せる操作は 44px 以上`（`expectScreenAcrossWidths`・`e2e/support/layout.ts` の `boxOf`）・`Given 1920（扇） / Then 札の傾き（data-row-edge）は今のまま・札は 7 枚`
  - `Given 札の 1 枚に手をかざす（扇） / When 持ち上がる / Then 小道具と重ならない`
- 一覧に追従する既存の spec（`landing.spec.ts`・`landing-design.spec.ts`・`card-rows.spec.ts`・`landing-arrangement.spec.ts`・`room-call.spec.ts`・`rows-alignment.spec.ts`）が通ること。外れたら補助ではなく玄関の側を直す（札の数・並びを見る spec を変えない）
- `docs/guides/procedures/live-check.md` に従い、320・768・1280・1920 で玄関の選択画面を撮って、小道具の置き場（扇の右下・狭い幅の札の下）と字の収まりを目で見る。**E2E は全件を流す**

### Task 7: 変異・全件の検査・レビュー・PR

- `docs/guides/procedures/mutations.md` に従って変異を宣言する（帯 4010〜4029。宣言は `apps-landing.mjs`・`packages-web-kit.mjs`・`scripts.mjs` の末尾）。守る性質:
  1. 在席の表示は札に載せない道具の名前も引く（`TOOLS` だけに戻さない）
  2. 知らない綴りは生のまま出す（隠さない）
  3. 行き先の表にダイスがある（呼ぶ道具の欄に出る）
  4. 一致の試験は札に載せない道具も比べる（`TOOLS` だけと比べる形に戻さない）
  5. 小道具の行き先にルームコードを付ける・`encodeURIComponent` を通す
  6. 小道具は札の一覧の外（`.hand` の項目にしない）
  7. 「記録を見る」にダイスを出さない
  8. `verify:prod` は `index.html` に載らない塊も取りに行く
  9. 塊が html で返ったら NG
  10. 手元の塊の一覧が空・読めないときに「一致」と出さない
  `--id` で検出を見て、全件の `apply --check` と scripts の自己テストを流す（Task 3・Task 5 で作り直したパッチも含める）
- `pnpm test`（全件）と `pnpm check:fast`。変異が全件へ倒れたら止め、`--id` で絞る
- 別のエージェントの敵対的レビュー（`docs/guides/procedures/adversarial-review.md`。差分とコードを渡し、実装した側の結論は渡さない。「設計に無い判断を挙げよ」「札の並び・扇・配る演出が変わる道を探せ」「ID・名前・公開パスが 3 か所でずれる道を探せ」「`verify:prod` が塊の欠けを見逃して exit 0 になる道を探せ」を足す）→ 直し
- 先行する作業の確認（`docs/guides/procedures/prior-work.md`。3D・入力・結果の枝の状態も見る）→ push はまとめ役 → PR → `/code-review <番号>` → 直し → 直した差分のレビュー
- PR 本文は 3 区分。**閉鎖キーワードを書かない**（題と本文は `Refs #725`。squash の子の題に `fix: #725` を書かない）。「決めの確かめ」の表と、ADR 0018（#725 の 2）の一文の読み方を利用者に確かめた結果と、ADR 0018 の追記が Proposed であることを書く。配布の注意（`NOTES.md` の配る時機・順・窓）を書く
- ほかの PR が先にマージされたら、この枝を main に積み直し、変異の宣言の末尾（表の下の直し方）を合わせ、全件の `apply --check` を流し直す

## 確かめられなかったことへ回す一覧

- 本番での確かめ（`verify:prod --e2e`・`curl` の資材の接頭辞・実機で小道具から入る）は配布の後で、配布は 5 本が揃ってから利用者の指示を待つ（この PR では流さない）
- 小道具の絵の見え方（卓の雰囲気・札との釣り合い）は実画面で利用者が見る。撮影は E2E のソフトウェア描画で、色の見え方は端末で違いうる
- ADR 0018 の追記の採択（Proposed → Accepted）は利用者が行う

## 検証の時間の見積もり

土台・入力・結果の計画の見積もりと、手元のメモ（`pnpm test` 全体が約 40 秒・E2E が数分）を根拠にした見込み。2 倍を超えたら利用者へ報告する。

| 検証 | 1 回 | 回数 | 計 |
|---|---|---|---|
| `landing` の単体（`pnpm --filter @tasuki/landing test`） | 約 30 秒 | 12 | 約 6 分 |
| `web-kit` の単体 | 約 30 秒 | 4 | 約 2 分 |
| scripts の自己テスト（`prod-verify`・`verify-prod`・変異の宣言） | 約 1 分 | 5 | 約 5 分 |
| 型・lint（landing・web-kit） | 約 1 分 | 6 | 約 6 分 |
| 監査（`audit-ui-components`・`audit-dependency-direction`）・`check-links` | 約 30 秒 | 4 | 約 2 分 |
| `pnpm test` 全件 | 約 1 分 | 3 | 約 3 分 |
| E2E（`dice-hub` と玄関・呼びかけの spec） | 約 3 分 | 4 | 約 12 分 |
| E2E 全件 | 約 5 分 | 2 | 約 10 分 |
| 変異（`--id` で足した分・作り直した分） | 約 10 分 | 2 | 約 20 分 |
| `pnpm check:fast`（変異を除く段） | 約 5 分 | 3 | 約 15 分 |
