# ダイスの 3D の舞台を Worker の OffscreenCanvas で描く（#849 の根の直し）実装計画

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
>
> マージ後の節は書き換えない。後から分かったことは末尾の補遺の節に書く（`docs/guides/design-doc-revision.md`）。

**Goal:** GPU の無い環境で、3D の舞台の描画が主スレッドを数秒〜十数秒止めないようにする（#849・PR #850 の「真因」）。見た目・出目・読み上げ・時計を止めた E2E の意味は変えない。
止まりが消えたことを測り、#850 で 30 秒へ延ばした E2E の待ちを元の値へ戻す。

**Architecture:** 決めは [`docs/adr/0044`](../../adr/0044-dice-stage-offscreen-worker.md)（以下「ADR」）。描画（three の描画器・場面・テクスチャ）だけを、
同じ配信元の module の Worker の `OffscreenCanvas` へ移す。時計・転がりの選び方・物理・区画・DOM・読み上げは主スレッドに残す。
主スレッドは毎フレーム、盤ごとの姿と区画を Worker へ送り（送るのは 1 つまで）、Worker は描いて「描き終えた」を返す。
Worker が使えない端末は今の主スレッドの描画へ、それも使えなければ今の数字の盤へ倒す（3 段）。通信は Valibot の契約を正本にし、受ける側で検める。

**Tech Stack:** TypeScript・React 19・Vite 8（rolldown）・three 0.187.0・cannon-es 0.20.0・Valibot・vitest・Playwright 1.66（Chromium の headless-shell・WebKit の iPhone 15）。

**材料:** PR #850 の本文（真因・採らなかった案・残した揺れ）・ISSUE #849・ADR の背景の実測。`docs/adr/0039` 決定 4 と追記（#725 の 2・#785）。
前の計画 [`2026-12-05-dice-3d.md`](./2026-12-05-dice-3d.md)（舞台の作り・試験の置き方）。

## Constitution Check

| 原則 | 判定 | 根拠 |
|---|---|---|
| I. テスト駆動開発 | 通過 | 各 Task は振る舞いごとに赤を見てから書く。Worker の側は入口（`self.onmessage`）を薄くし、処理を注入できる関数に置いて vitest で回す |
| II. 技術選定は ADR を通す | 通過 | Worker を使うことは `docs/adr/0039` 決定 4 に反するので、ADR 0044 を Proposed で入れ、別の PR で Accepted にしてから実装する（PR 2 より後） |
| III. 揮発インメモリと単純運用 | 該当なし | 同期サーバー・wire に触れない |
| IV. 境界の型安全 | 通過 | 主スレッド ⇄ Worker の通信を Valibot のスキーマ（`worker-protocol.ts`）で受ける側が検める |
| V. 実画面検証 | 通過 | Caddy 越しの E2E（本番と同じ CSP）で Worker の描画と違反 0 を見る。WebKit は `@webkit` の spec を足して CI の `e2e-webkit` で見る |
| VI. 依存は内向き | 通過 | 倒し方の判断・送るフレームの絞り方は純粋関数。Worker・canvas・時計に触るのは同期フックと Worker の入口と、`WEB_IO_FILES` に名指しした描画器のファイルだけ |
| VII. 検査は壊して確かめる | 通過 | E2E の補助の差し替えは、壊した実装で赤を見る（Task 5）。新しい振る舞いに変異を足す。パッチの当たらなくなる変異を作り直す |
| VIII. 記録が正本 | 通過 | 通信の契約の正本は `worker-protocol.ts` の 1 か所。数字の格子の鍵は 1 つの関数を両側で使う |
| IX. 小さく回す | 通過 | 6 本の PR に割る（下の「PR の並び」）。配布は全部が入ってから利用者が 1 回で行う |
| X. 抽象は実需で | 通過 | 描き方の差し替え口は 2 つ（Worker・主スレッド）の実需がある。描画器と場面は両方で共有し、新しい抽象層を作らない |
| XI. 秘密と個人情報を持ち込まない | 通過 | Worker へ送るのは、今の描画器へ渡しているのと同じもの（伏せた札は数字の格子を作らない）。足す DOM の属性は 2 語の値だけ（`data-renderer`・`data-painted`） |

## Global Constraints

- **本番の CSP の行（`deploy/caddy/tasuki.conf:72`）は変えない。** `worker-src` も足さない
- Worker は `new Worker(new URL('./stage-worker.ts', import.meta.url), { type: 'module' })` の 1 か所だけで起こす（Vite が静的に見つけるのは、`new Worker` の中に `new URL` を直に書き、選択肢が文字列の定数のときだけ。Vite の文書「Web Workers」）
- Worker の束は時計を読まない（`requestAnimationFrame`・`setTimeout`・`setInterval`・`performance`・`Date`）。時刻は主スレッドの 1 つだけ
- 舞台の型（`src/stage/types.ts`）・`StageHost` の外の署名・`DiceRoom.tsx`・wire・`dice-core` は変えない
- 3D の塊を動きを減らす設定・WebGL2 の型の無い端末で読まないこと（`docs/adr/0039` 決定 4・追記 #785）は変えない
- 共通の指示（`docs/guides/procedures/orchestration.md` §3）に従う。E2E の全件と変異の全件はまとめ役が流す

## 調べた事実（設計の前提。2026-12-24 に確かめた）

| 事実 | 出典・確かめ方 |
|---|---|
| three 0.187.0 の `WebGLRenderer` は `canvas` に `OffscreenCanvas` を受け、`setAttribute` の無い canvas を避けている | `three/src/renderers/WebGLRenderer.js` の 158・401・3720 行（依存の実物） |
| three の `WebGLTextures` は、Worker の中で `OffscreenCanvas` の 2D を使って画像を縮める | `three/src/renderers/webgl/WebGLTextures.js` の 22〜45 行 |
| Worker の中で three の舞台に近い場面（透過の材質 8 個・影の地図・PMREM・画素比 2）が描ける。主スレッドの停止は最長 7ms・300ms 超 0 回（主スレッドで描くと最長 3605ms） | 試し（下の「試しの記録」）。Chromium 160.0.8195.19 |
| 本番の CSP の文字列のまま、同じ配信元の module の Worker と、その Worker が読む module に違反が出ない | 同じ試し（`securitypolicyviolation` 0 件・コンソールのエラー 0 件） |
| `worker-src` が無いと `child-src` → `script-src` → `default-src` に倒れる | MDN「CSP: worker-src」の Fallback |
| `transferControlToOffscreen` の後、主スレッドの `canvas.getContext('webgl2')` は `InvalidStateError` を投げる | 試し |
| `page.clock` で止めても、Worker の `Date.now()`・`performance.now()`・`requestAnimationFrame` は進む | 試し（主スレッドは 0ms・Worker は 12 秒で 12.7 秒進んだ） |
| `page.addInitScript` は Worker で走らない。代わりに、Worker の束の応答を `context.route` で包むと、包んだ字句が Worker の入口の module より先に走る。`page.workers()[0].evaluate` で、Worker の中の文脈を数え・`WEBGL_lose_context` で落とせる。拒む字句（`getContext('webgl2')` に null）も効く | 試し（`instrument`・`deny`） |
| `page.on('response')` は Worker の束と、それが読む module の応答も拾う | 試し |
| `transferControlToOffscreen`: Chrome 69・Firefox 105・Safari 16.4。OffscreenCanvas の `webgl2`: Safari 17 から | MDN browser-compat-data の `api/HTMLCanvasElement.json`・`api/OffscreenCanvas.json`（2026-12-24 の main） |
| Vite の `worker.format` は `'es' \| 'iife'`、既定は `'iife'` | Vite の文書「Worker Options」 |

**試しの記録**: 一時のファイルは作業ツリーの外の `/home/vscode/wt-orch/notes/tmp-dice-offscreen/`（`run-probe.mjs`・`site/`。コミットしない）。
サーバーを立てず、`context.route` で `http://probe.test/` を配り、本番の CSP の文字列を付けた。流し方は `node run-probe.mjs <worker|main|clock|instrument|deny> [秒]`。
**確かめていないこと**: Vite が実際に束ねた Worker（ハッシュつきの名前・`worker.format`）・Caddy 越し・WebKit の Worker の描画と `route` の効き方・GPU のある実機。

## 境界（何をどちらに置くか）

| 置き場 | ファイル（新は ★） | 持つもの |
|---|---|---|
| 主スレッド（今のまま） | `use-tray-rolls.ts`・`choose-roll.ts`・`simulate.ts`・`playback.ts`・`frame-loop.ts`・`hooks/use-dice-clock.ts` | 時計・選び方と物理・再生の時刻・止まりの判定 |
| 主スレッド（今のまま） | `DiceStage3D.tsx`（直す）・`use-stage-tokens.ts`・`use-face-textures.ts`（直す）・`NumbersStage.tsx`・`camera-fit.ts` | 盤の大きさ・区画・盤の名前・読み上げ・トークン・書体・数字の格子の 2D 描画 |
| 主スレッド ★ | `use-offscreen-stage.ts` | Worker を起こし、canvas を移し、フレームを送る（送るのは 1 つまで）・返事を受けて `data-painted` を書く・失敗を親へ知らせる。`new Worker` を書く唯一のファイル |
| 純粋判断 ★ | `render-mode.ts` | 3 段の倒し方（`worker` → `main` → 数字の盤）。`pending-frame.ts` 相当の「送るのは 1 つまで」の状態遷移も純粋に置く（ファイルを分けるかは実装で決める。20 行未満なら同じファイル） |
| 契約 ★ | `worker-protocol.ts` | 主スレッド ⇄ Worker の Valibot のスキーマと型 |
| 両側で共有（切り出し） | `dice-renderer.ts` ★（`use-dice-renderer.ts` から `createDiceRenderer` を移す）・`stage-scene.ts`・`shapes.ts`・`face-uv.ts`・`resource-bag.ts` | 描画器と場面。`HTMLCanvasElement \| OffscreenCanvas` を受ける |
| Worker ★ | `stage-worker.ts`（入口。`self.onmessage` を `createWorkerRuntime` へつなぐだけ）・`worker-runtime.ts`（処理。送り口・描画器の作り方を注入） | 受けたフレームを描く・格子の画像からテクスチャを作る・文脈の喪失を返す |

入力は無い（canvas は `pointer-events: none` のまま・フォーカスを受けない）。盤の名前の DOM と、読み上げの隠した数字の盤は主スレッドのまま。

## 通信の型（`worker-protocol.ts`）

**主スレッド → Worker**（`HostToWorker`。`v.variant('type', [...])`）

| `type` | 中身 | いつ |
|---|---|---|
| `init` | `canvas`（`OffscreenCanvas`。移す）・`settings`（`RenderSettings`）・`tokens`（`StageTokens`）・`size`（幅・高さ・画素比） | Worker を起こした直後・品質が変わって canvas を作り直したとき（前の描画器を解いてから作る） |
| `resize` | 幅・高さ・画素比 | 盤の大きさが変わったとき |
| `atlas` | 鍵（`atlasKeyOf(kind, texts, color)`。今の `createFaceTextureStore` の鍵の作り方を関数へ出し、両側で使う）・`bitmap`（`ImageBitmap`。移す） | その格子を使う盤の `draw` より前に 1 度だけ |
| `draw` | `seq`（数）・`frames`（盤ごとの `key`・`slot`・`board`・`build`（`physical`・`colors`・`labels`。`atlasFor` の関数は送らない）または null・`pose`（`Float32Array`。複製で送る）または null）・`rects` | 主スレッドの描くループがフレームを出したとき（送るのは 1 つまで） |
| `dispose` | なし | 部品が外れるとき（この後 `terminate`） |

**Worker → 主スレッド**（`WorkerToHost`）

| `type` | 中身 | 主スレッドの扱い |
|---|---|---|
| `ready` | なし | 描画器を作れた。最初の `draw` を送る |
| `unavailable` | なし | WebGL2 が取れない・描画器や環境の地図を作れない → 主スレッドの描画へ倒す（決定 2 の 2） |
| `drawn` | `seq` | 描き終えた。待っているフレームがあれば送る。無ければ `data-painted="true"` |
| `contextLost` | なし | 今の `onContextLost`（数字の盤・`contextLost` の理由） |
| `failed` | なし | 描画の例外・受けた通信が契約に合わない → 今の `onRenderFailed`（`importFailed` の理由） |

- 受ける側で `v.safeParse`。合わなければ `failed` と同じ。`build` は鍵ごとに 1 度だけ送る（Worker が鍵で覚える。外れた鍵は `draw` に無いことで解く。今の描画器と同じ）
- `ImageBitmap` は WebGL の `UNPACK_FLIP_Y` が効かない（three の `ImageBitmapLoader` の文書の注意）。主スレッドで `createImageBitmap(canvas, { imageOrientation: 'flipY' })` にして、Worker で `texture.flipY = false` にする。
  向きが今と同じことは、E2E の絵（数字が上の面に正しい向きで出る）と単体（`flipY` の値）で見る。**着手時に確かめる**: three 0.187.0 の `Texture` に `ImageBitmap` を渡したときの `flipY` の扱い

## 倒し方（`render-mode.ts`）

- `rendererModeOf({ offscreenSupported, workerFailed })` → `'worker' | 'main'`。`offscreenSupported` は `typeof Worker !== 'undefined' && 'transferControlToOffscreen' in HTMLCanvasElement.prototype`（**型の有無だけ。文脈は作らない**）
- `workerFailed` は、Worker の `error`（束が読めない）・`unavailable`・`ready` より前の契約違反のどれかで立つ。立ったら同じページの中では Worker に戻さない
- `main` へ倒したら canvas の `key` を替えて作り直し（移した canvas は使えない）、今の `useDiceRenderer` の道を通る。そこで作れなければ今の `onRendererUnavailable`（数字の盤・`webgl2` の理由）
- `contextLost`・`failed` は描き方を替えずに数字の盤へ（今と同じ理由・同じ一言）
- 見分け方: 舞台の根 `.dice-stage3d` に `data-renderer="worker" | "main"`
- jsdom（単体）には `transferControlToOffscreen` も `Worker` も無いので、今の `stage-3d.test.tsx` は自然に `main` の道の試験として意味を保つ。Worker の道は偽の Worker を注入して試す

## 時計（決定 3）

- 再生の時刻・選び方の予算（`COMPUTE.frameBudgetMs`）・止まりの判定（`use-dice-clock.ts` の `setInterval` と `performance.now()`）は主スレッドのまま
- Worker は時計を読まない（字句の試験で止める）。**時計を止めると、主スレッドの描くループが回らず、新しい `draw` は送られない。絵は最後に描いたフレームで止まる**
- `page.clock.runFor(n)` は主スレッドの偽の `requestAnimationFrame` を同期で回す。送るのは 1 つまでなので、`runFor` の間に出たフレームは最新の 1 つだけが残り、`runFor` の後に返事が届いて送られる
  （今は `runFor(2_500)` の間に全部のコマを主スレッドで描いて 37〜44 秒かかっていた。`dice-stage.spec.ts:180` のコメント。これが短くなると見込む。測る）
- 返事（`message`）は `page.clock` の偽のタイマーではないので、時計を止めていても届く（着手時に、時計を止めた E2E の 1 本で確かめる）
- **`data-painted`**: 送ったフレームか待っているフレームがある間は `false`、最新のフレームを描き終えたら `true`。React の状態にせず、返事を受けた所で根の属性を直に書く（描き直しを起こさない）
- E2E の `shootBoard` は、撮る前に `data-painted="true"` を Node 側の `expect.poll`（`page.evaluate` を繰り返す）で待つ。ページの `requestAnimationFrame` を使う待ち（`locator` の安定待ち）は、時計を止めた画面で固まるので使わない
- 時計を止めた E2E（`dice-stage.spec.ts:117` の 8D6・`:176` の伏せた振り・`:473`・`:499`・`:556`・`:810`・`:941`）は、`shootBoard` が描き終えを待つ形になるだけで、主張（転がる間は動く・止まった後はバイトで同じ・DOM に出目が無い）は変えない

## E2E の差し替え（検査を弱めない）

| 所 | 今の見方 | 移した後 |
|---|---|---|
| `support/dice-stage.ts` の `trackWebglContexts`・`liveWebglContexts` | `addInitScript` で主スレッドの `HTMLCanvasElement.prototype.getContext` を包み、`window.__trackedGl` で数える | 主スレッドの包みは残し（`main` の道）、**Worker の束の応答を `context.route` で包み**、`OffscreenCanvas.prototype.getContext` を包む字句を前に足す。数えるのは `window` と全部の `page.workers()` の合計。**`route` を足す前に読んだ束は包まれない**ので、最初の `goto` より前に呼ぶ（今と同じ約束） |
| 「`getContext(webgl2)` が null を返す」（`dice-stage.spec.ts:337`・`:903`・`:1139`・`:1156` の 4 本。`:1156` は幅ごとに回る） | 主スレッドで拒む | 補助 `denyWebgl2(page)` を足し、**主スレッドと Worker の両方で拒む**。主張（数字の盤・理由の一言・箱が動かない）は変えない。片方だけ拒む形は使わない（Worker だけ拒むと `main` へ倒れて 3D が出る。それは下の新しい試験で別に固定する） |
| 「`WEBGL_lose_context` で文脈を落とす」（`:358`） | 主スレッドの canvas の `getContext('webgl2')` から落とす（移した後は `InvalidStateError`） | `trackWebglContexts` を通し、Worker の中の生きた文脈を `page.workers()` の `evaluate` で落とす。`main` の道の同じ試験も 1 本残す（`transferControlToOffscreen` を消して） |
| 「品質を 20 回切り替える」（`:435`） | 生きた文脈は 1 つ・総数は 21 | 同じ数で見る（Worker は 1 つのまま、canvas を移し替える。前の描画器は `forceContextLoss` してから作る）。加えて `page.workers()` が 1 つ |
| 「区画の割り方が替わっても作り直さない」（`:556`） | 文脈は 1 つのまま | 同じ |
| 3D の塊の数（`:77`・`:294`） | 印を含む js は 1 本（`STAGE_CHUNK`） | 印を含む js は**ちょうど 2 本で、`STAGE_CHUNK` と `STAGE_WORKER_CHUNK`**（`/\/assets\/stage-worker-[\w-]+\.js$/`。名前は Vite の束の現物から写す）。主スレッドで描くとき用の塊（`MAIN_RENDERER_CHUNK`）は**届かない**ことも見る |
| 「3D の塊が読めない」（`:380`） | `STAGE_CHUNK` を落とす → `importFailed` | 変えない。加えて **Worker の束だけを落とす → 3D のまま `data-renderer="main"`・理由の一言なし** を足す |
| 動きを減らす設定で塊を取りに行かない（`:272`） | 塊も印も届かない | Worker の束も届かないことを足す（`STAGE_WORKER_CHUNK`） |
| `expectStageDomHidesValues` の許可の一覧（`ALLOWED_ATTRIBUTES`） | `data-*` は名指しの 5 つ | `data-renderer`（`^(worker\|main)$`）・`data-painted`（`^(true\|false)$`）を、**値の形の検査つき**で足す。ほかは変えない |
| `shootBoard`・`expectStage3d` | 盤を撮る・canvas が見える | 撮る前に `data-painted="true"` を待つ（強める）。`expectStage3d` は `data-renderer` が在ることも見る |
| 足す | — | 「Chromium では `data-renderer="worker"`」・「`transferControlToOffscreen` を消すと `main` で 3D・CSP の違反なし」・`@webkit` の短い spec（下） |

- **WebKit**: `dice-stage.spec.ts` は `@core`・`@webkit` に入っていない（冒頭のコメント）。`e2e/specs/dice-stage-webkit.spec.ts`（名前は実装で決める）に `@webkit` の 1〜2 本を足す:
  開いて 2D6 を振り、3D の舞台が出て `data-renderer="worker"`・出目がログと同じ・CSP の違反とコンソールのエラーが無い。
  Playwright の WebKit が `worker` にならなかったら、期待を緩めず、理由（版・WebGL2 の可否）を調べて PR 本文に書き、まとめ役へ返す
- 弱める箇所は無い見込み。実装中に弱める形が要ったら、(b) として PR 本文に「何を・なぜ」を書く

## 変異

`scripts/lib/mutation-declarations/apps-dice-web.mjs` のうち、移す・直すファイルに当たる 17 本を見た（`scripts/mutations/` の `+++ b/apps/dice-web/src/stage/<file>` で数えた）。

| 変異 | 当たるファイル | 移した後 |
|---|---|---|
| `m4056`（環境の地図の場面を逆にする） | `use-dice-renderer.ts` の `createEnvironmentMap` | **作り直す**（PR 3 で `dice-renderer.ts` へ移すのでパッチの行が当たらない）。意味は同じ。試験 `stage-3d.test.tsx` は `main` の道で見る。Worker の道でも同じ関数を通ることを `worker-runtime` の単体で固定する |
| `m3996`・`m5567`（WebGL2 の下調べ） | `use-stage-mode.ts` | 変えない（数字の盤へ倒すかの下調べは今のまま）。パッチが当たるかを `mutation-patch-check` で見る |
| `m3993`〜`m3995`（理由の優先） | `stage-mode.ts` | 変えない |
| `m3997`（静的 import） | `StageHost.tsx` | 変えない。Worker の束も動的 import の先に在ることは `stage-lazy-boundary.test.ts` が見る |
| `m5568`・`m5570` | `StageHost.tsx` | 触る行が近ければパッチが外れうる。外れたら作り直す（意味は同じ） |
| `m4031`・`m4032` | `use-tray-rolls.ts` | 変えない（描くループは主スレッド） |
| `m4046`〜`m4055` | `stage-scene.ts` | 変えない（場面は両側で共有） |

**足す変異**（名前から ID を導く。`docs/adr/0043`。宣言に `id` を書かない）:

- `render-mode`: Worker の型があっても `main` を返す／Worker が失敗しても `worker` を返す（倒れない）／`main` で作れないときに `main` に留まる
- 送るのは 1 つまで: 返事を待たずに送る／待っているフレームを最新でなく最古にする／返事の `seq` を見ずに `data-painted` を立てる
- `worker-runtime`: `init` で WebGL2 が取れないのに `unavailable` を返さない／品質の替え（2 度目の `init`）で前の描画器を解かない（文脈が溜まる）／文脈の喪失を返さない／契約に合わない通信を描く
- `worker-protocol`: `pose` の型の検査を外す（`v.unknown()`）
- 格子: `texture.flipY` を立てたままにする（数字が上下逆）
- `stage-lazy-boundary.test.ts` の新しい検査（字句の試験そのものは変異の対象でなく、壊して赤を見る。原則 VII）: 例外のファイル以外の `new Worker`・`blob:` の URL・Worker の束の `setTimeout`

E2E だけが見る壊れ方は、変異にせず PR 本文に「壊して E2E の赤を見た」記録を書く（`docs/adr/0029` の #832 の追記・#840）。

## 測り方

**道具**: 調査役の停止の記録（`/home/vscode/wt-orch/main-849/e2e/fixtures/test.ts` の差分。**コミットしない**）を、測る作業ツリーに当てて使う。
`page` と `openPeer` の文脈に `addInitScript` で 50ms の間隔のタイマーを置き、遅れが 500ms を超えた回を `exposeBinding` で JSONL へ書く（環境変数のファイル名）。
集計は `/home/vscode/wt-orch/notes/tmp-849/probe/summarize-lag.mjs` と同じ形（500ms 超・5 秒超の回数・最長）。

**比べ方**（同じ手元・同じコマンド。前は main、後は PR 5 の枝）:

1. `pnpm -C e2e e2e specs/dice --retries 0`（既定のワーカー数）を 3 回
2. CI に近い `--workers 2` で 1 回
3. #850 の再現（別の context のページで重い WebGL を回して GPU を詰まらせる）で、#850 が延ばした 3 つの待ちの所（`openLog`・振りの停止・`closeSheets`）を、**元の値**（`SETTLE_TIMEOUT_MS` 10 秒・`SHEET_CLOSE_TIMEOUT_MS` 5 秒・`LAYOUT_FOLLOW_TIMEOUT_MS` 5 秒・`settleLayout` 10 秒）にした手元の差分で `--repeat-each 5 --retries 0`

**待ちを元へ戻す基準**（PR 6。全部を満たしたら戻す。満たさなければ戻さず、数字を PR 本文と ISSUE に残す）:

- 1・2 の全部の回で、主スレッドの停止の最長が 1 秒未満、500ms 超の回数が main の 5% 以下
- 3 の全部が通る
- 戻した枝で CI の E2E の全シャードが 3 回続けて緑（流し直しで数える）

PR 5 の本文には 1・2 の前後の表を載せる（ADR の効き目の記録）。手元の Chromium の描画の状態（`gpu_compositing`）も CDP の `SystemInfo` で写す。

## PR の並び（原則 IX）

| # | 題（案） | 中身 | 単独で入れられるわけ |
|---|---|---|---|
| 1 | `docs(adr): propose drawing the dice stage in a worker (#849)` | ADR 0044（Proposed）・この計画・ADR の一覧の 1 行 | 文書だけ |
| 2 | `docs(adr): accept 0044` | ADR 0044 を Accepted に。`docs/adr/0039` に「決定 4 の Worker の禁止は 0044 が改める」の短い追記と `addenda.md` の 1 行。**(b) に当たる。マージをもって採択する** | 文書だけ。PR 1 のマージの後 |
| 3 | `refactor(dice): share the renderer between main thread and worker` | `createDiceRenderer` を `dice-renderer.ts` へ移し `OffscreenCanvas` も受ける型にする・格子の鍵を `atlasKeyOf` へ出す・`WEB_IO_FILES` に足す・`m4056` を作り直す | 振る舞いを変えない。今の単体と E2E のまま緑。PR 2 と並べてよい（Worker を使わない） |
| 4 | `feat(dice): add the stage worker runtime and its protocol` | `worker-protocol.ts`・`worker-runtime.ts`・`stage-worker.ts`・`render-mode.ts`・格子の `ImageBitmap` 化の関数。単体と変異。**`new Worker` はまだ書かない**（束に入らない） | 画面から読まれないので配信は変わらない。PR 2 の後 |
| 5 | `feat(dice): draw the 3D stage in a worker with OffscreenCanvas` | `use-offscreen-stage.ts`・`DiceStage3D.tsx` の切り替え・`data-renderer`・`data-painted`・Vite の `worker.format: 'es'`・`stage-lazy-boundary.test.ts` の例外（**(b)**）と足す検査・E2E の補助と spec の書き換え・`@webkit` の spec・変異・前後の測定 | ここで初めて利用者の画面が変わる。E2E の書き換えは描き方の切り替えと分けられない（分けると片方が赤） |
| 6 | `test(e2e): restore dice wait timeouts after moving the stage off the main thread` | 測り方の基準を満たしたら、#850 の 3 つの待ちを元の値へ。`dice-layout.spec.ts:1180`（15 秒）ほか #850 が残した長さの違う待ちは触らない | 強める変更。基準を満たさなければ出さない |

- 配布（本番デプロイ）は PR 5 の後、利用者が 1 回で行う（`AGENTS.md` (a)。エージェントは行わない）。PR 6 は E2E だけで配布に関係しない
- PR 5 が大きくなりすぎたら、`main` の道の canvas の作り直し（倒し方の 2 段目）を先に入れる形は採らない（Worker の道が無いと 2 段目へ倒れる経路が無く、試せない）。代わりに E2E の補助の書き換え（`trackWebglContexts` の Worker 対応・`denyWebgl2`）を、主スレッドの道のままでも意味の変わらない形で PR 4 の後ろに前倒しできるかを、着手時に見る

## Tasks

### Task 1（PR 3）: 描画器を両側で使える形に切り出す

**Files:** `apps/dice-web/src/stage/dice-renderer.ts`（新）・`use-dice-renderer.ts`・`use-face-textures.ts`・`scripts/lib/layer-direction.mjs`（`WEB_IO_FILES`）・`scripts/mutations/`（`m4056` の作り直し）

- [ ] `createDiceRenderer` と `createEnvironmentMap` を `dice-renderer.ts` へ移す（`use-dice-renderer.ts` は hook だけ）。`canvas` の型を `HTMLCanvasElement | OffscreenCanvas` にする（`webglcontextlost` の受け手はどちらも `addEventListener`）
- [ ] `createFaceTextureStore` の鍵の式を `atlasKeyOf(kind, texts, color)` へ出す（Worker の側も同じ関数で引く）
- [ ] 振る舞いを変えないので、試験は足さない。今の `stage-3d.test.tsx`・`stage-face-textures.test.tsx`・`stage-renderer-unavailable.test.ts` が緑のままを見る。`vi.mock('three')` の先が変わらないことを確かめる
- [ ] `m4056` のパッチを新しいファイルで作り直し、`node scripts/mutation-check.mjs --id 4056` で検出を見る。`node scripts/mutation-patch-check.mjs` で全部当たる
- [ ] `node scripts/audit-*.mjs`（層の向き）・`pnpm -C apps/dice-web typecheck`・`test`・`lint`

### Task 2（PR 4）: 通信の契約

**Files:** `apps/dice-web/src/stage/worker-protocol.ts`（新）・`tests/stage-worker-protocol.test.ts`（新）

- [ ] 赤: 正しい `draw`（盤 2 つ・姿つき）が通る／`pose` が `Float32Array` でない・`type` が知らない・`seq` が数でない・`slot` が 0〜3 の外 は落ちる
- [ ] スキーマを書く（`v.variant`・`v.instance(Float32Array)`・`OffscreenCanvas`・`ImageBitmap` は `v.custom` で型の有無を見る。jsdom に無い型は試験で偽の組み立てを渡す）
- [ ] 型はスキーマから導き（`v.InferOutput`）、`RenderSettings`・`StageTokens`・`TrayDraw` と食い違わないことを型の試験（`expectTypeOf` か代入の確かめ）で止める

### Task 3（PR 4）: Worker の処理

**Files:** `apps/dice-web/src/stage/worker-runtime.ts`・`stage-worker.ts`（新）・`tests/stage-worker-runtime.test.ts`（新）

- [ ] `createWorkerRuntime({ post, createRenderer })` が `handle(message)` を返す形。`stage-worker.ts` は `self.onmessage = (e) => runtime.handle(e.data)` だけ
- [ ] 赤 → 緑を 1 つずつ: `init` で描画器を作って `ready`／作れなければ `unavailable`／2 度目の `init` は前を `dispose` してから作る／`atlas` の画像からテクスチャを作り `flipY` を偽にする／`draw` で描いて `drawn`（同じ `seq`）／`build` は鍵ごとに 1 度だけ組む／描画で投げたら `failed` を 1 度だけ／契約に合わない通信は `failed`／文脈の喪失で `contextLost`／`dispose` で全部を解く
- [ ] Worker の束のファイル（`stage-worker.ts`・`worker-runtime.ts`・そこから辿れる `stage/` のファイル）が時計を読まない字句の試験を `stage-lazy-boundary.test.ts` に足す（壊して赤を見る: `worker-runtime.ts` に `performance.now()` を書く）
- [ ] 変異を足す（上の「足す変異」の `worker-runtime`・`worker-protocol`・格子）

### Task 4（PR 4）: 倒し方と「送るのは 1 つまで」

**Files:** `apps/dice-web/src/stage/render-mode.ts`（新）・`tests/stage-render-mode.test.ts`（新）

- [ ] `rendererModeOf` の全部の組（型あり・なし × 失敗あり・なし）
- [ ] 送る状態の遷移（`idle` → `inFlight(seq)` → 返事で `idle`／待ちありなら次を送る。待ちは最新の 1 つで上書き。`painted` は `idle` かつ待ちなしのときだけ真。古い `seq` の返事は無視）
- [ ] 変異を足す

### Task 5（PR 5）: Worker で描く

**Files:** `apps/dice-web/src/stage/use-offscreen-stage.ts`（新）・`DiceStage3D.tsx`・`StageHost.tsx`（要れば知らせの受け口だけ）・`apps/dice-web/vite.config.ts`・`tests/stage-lazy-boundary.test.ts`・`tests/stage-3d-worker.test.tsx`（新）

- [ ] Worker を作る関数を注入できる形にし（既定は `() => new Worker(new URL('./stage-worker.ts', import.meta.url), { type: 'module' })`）、単体は偽の Worker（`postMessage` を記録し、返事を手で送る）で回す
- [ ] 赤 → 緑: 型があれば `data-renderer="worker"` で canvas を移す／`unavailable`・`error` で canvas を作り直して `main`／`main` でも作れなければ `onRendererUnavailable`／`contextLost`・`failed` の知らせ／送るのは 1 つまで（偽の Worker が返事を返すまで 2 つ目を送らない）／`data-painted` の行き来／品質の替えで同じ Worker に新しい canvas を `init`／外れるときに `dispose` と `terminate`
- [ ] **StrictMode**: 同じ canvas の `transferControlToOffscreen` は 1 度しか呼べない。effect の片付けを 1 マイクロタスク遅らせ、同じ canvas で effect が走り直したら片付けを取り消す（`queueMicrotask` は `page.clock` の偽物の外）。今の StrictMode の試験（`stage-3d.test.tsx:305`）と同じ主張を Worker の道でも書く
- [ ] 置いた状態の姿は覚えの配列を使い回している（`poseOf` の `chosen.pose`）。`draw` は複製で送り、移さない（移すと覚えが空になる。単体で止める）
- [ ] 格子: 主スレッドの 2D の canvas に今のまま描き、`createImageBitmap(canvas, { imageOrientation: 'flipY' })` を `atlas` で移す。書体の待ち（`useDisplayFont`）は今のまま
- [ ] `vite.config.ts` に `worker: { format: 'es' }`。ビルドの現物で Worker の束の名前を確かめ、E2E の `STAGE_WORKER_CHUNK` に写す。three の描画器が、Worker の束と主スレッドで描くとき用の塊にだけ入り、3D の塊（`DiceStage3D-*.js`）に `THREE.WebGLRenderer` の印が残らないこと（主スレッドの描画器は `dice-renderer.ts` を動的 import の先に置く）
- [ ] `stage-lazy-boundary.test.ts`: `Worker` の禁止に `stage/use-offscreen-stage.ts` だけの例外を足し（**(b)**）、そのファイルの `new Worker` の引数が `new URL('<./ で始まる文字列>', import.meta.url)` と `{ type: 'module' }` だけであることを足す。壊して赤を見る（`blob:` の URL・別のファイルの `new Worker`）
- [ ] `layer-direction.mjs`: `use-offscreen-stage.ts` は名前で hook の層。`stage-worker.ts`・`worker-runtime.ts` の層の決め方を監査で確かめ、要れば `WEB_IO_FILES` に名指しする

### Task 6（PR 5）: E2E の書き換え

**Files:** `e2e/support/dice-stage.ts`・`e2e/specs/dice-stage.spec.ts`・`e2e/specs/dice-stage-webkit.spec.ts`（新・名前は仮）

- [ ] 上の「E2E の差し替え」の表を 1 行ずつ。補助を書き換えたら、**壊した実装で赤を見る**: `trackWebglContexts` は Worker の描画器の `forceContextLoss` を外して 20 回の試験が赤／`denyWebgl2` は Worker 側の拒みを外して「数字の盤」の試験が赤（3D が出る）／`shootBoard` の描き終えの待ちは `data-painted` を常に真にして時計を止めた試験が赤（か揺れる）になるかを見る。赤にならなければ、その待ちが何を守るかを書き直す
- [ ] 時計を止めた E2E の 1 本（`:117`）で、返事が時計を止めたまま届くこと・`runFor` の時間が縮むことを測る（PR 本文に前後の秒）
- [ ] `@webkit` の spec を足し、CI の `e2e-webkit` で見る（手元は sudo が要るので任せる。`AGENTS.md` の基本コマンド）
- [ ] 触った範囲: `pnpm -C e2e e2e specs/dice-stage.spec.ts --retries 0`・`--repeat-each 3`、`pnpm -C e2e test`・`typecheck`

### Task 7（PR 5）: 測る

- [ ] 「測り方」の 1・2 を main と枝で流し、前後の表を PR 本文に載せる。停止の記録の差分はコミットしない

### Task 8（PR 6）: 待ちを戻す

- [ ] 「測り方」の 3 と基準を満たすことを確かめ、`e2e/support/dice.ts`・`dice-result.ts`・`dice-layout.spec.ts` の 4 つの上限を元の値へ。#850 の本文の「(b) の表」を逆にたどる（戻すのは強める変更なので (b) ではない）
- [ ] 戻した値で `specs/dice` を 3 回・CI を 3 回

## 着手時に確かめること

- Vite 8（rolldown）で `new Worker(new URL(...), { type: 'module' })` が束になり、`/dice/assets/` の下にハッシュつきで出るか。`base: '/dice/'` の下で Worker の URL が正しいか（dev と preview と Caddy 越し）
- three の描画器を、Worker の束と主スレッドで描くとき用の塊に分けたとき、3D の塊（`DiceStage3D-*.js`）が物理（cannon-es と three の数学の部品）だけになるか。`stage-dependency-scope.test.ts`・`stage-lazy-boundary.test.ts` の「three・cannon-es を読むのは `stage/` だけ」は変わらない
- `ImageBitmap` の格子の向き（上の「通信の型」）
- 時計を止めた画面で、Worker の返事（`message`）が届くこと
- `page.route` で Worker の束を包む補助が、Caddy 越し（ハッシュつきの名前）でも効くこと。Playwright の WebKit で Worker の要求に `route` が効くかは分からない（WebKit の spec は包みを使わない）
- `OffscreenCanvas` の `webglcontextlost` が Chromium の Worker で届くこと（試しでは `isContextLost()` が真になるのは見たが、事件の受け取りは見ていない）

## Review Focus

1. 時計: Worker の束が時計を読まず、時計を止めた E2E が今と同じ主張のままか。`data-painted` の待ちが恒真になっていないか
2. 倒し方: 3 段の全部の経路が単体と E2E で固定されているか。移した canvas を主スレッドで使おうとする経路が無いか（`InvalidStateError`）
3. CSP: 本番の行が変わっていない。`new Worker` の形が 1 つに閉じている。`blob:`・`eval` が増えていない
4. 文脈の後片付け: 品質の替え・外れるとき・StrictMode で、文脈が溜まらず、捨てた canvas に作り直さないか
5. E2E の書き換えが弱めていないか（片方だけ拒む・数える対象が空で恒真、など）
6. 伏せた振り: Worker へ送る `build` に、伏せた札の数字が入らないか（`labels` が `none` の盤は格子を作らない。今と同じ）

## 実機で確かめる項目（「確かめられなかったこと」へ回す一覧）

- GPU のある PC・スマホでの描画の滑らかさ（Worker の側の fps）と、主スレッドの停止の差
- Safari 16.4〜16.x（OffscreenCanvas はあるが WebGL2 が無い）で `main` へ倒れること
- iPhone の実機の Safari 17 以降で `worker` で描けること
