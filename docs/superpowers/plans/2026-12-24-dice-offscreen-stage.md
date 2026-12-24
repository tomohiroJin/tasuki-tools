# ダイスの 3D の舞台を Worker の OffscreenCanvas で描く（#849 の根の直し）実装計画

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
>
> マージ後の節は書き換えない。後から分かったことは末尾の補遺の節に書く（`docs/guides/design-doc-revision.md`）。

**Goal:** GPU の無い環境で、3D の舞台の描画が主スレッドを数秒〜十数秒止めないようにする（#849・PR #850 の「真因」）。見た目・出目・読み上げ・時計を止めた E2E の意味は変えない。
止まりが消えたことを測り、#850 で 30 秒へ延ばした E2E の待ちを元の値へ戻す。

**Architecture:** 決めは [`docs/adr/0044`](../../adr/0044-dice-stage-offscreen-worker.md)（以下「ADR」）。描画（three の描画器・場面・テクスチャ）だけを、
同じ配信元の module の Worker の `OffscreenCanvas` へ移す。時計・転がりの選び方・物理・区画・DOM・読み上げは主スレッドに残す。
主スレッドは、Worker が「描いた」（`drawn`）を返すまで次を送らず、返事が来たらその時点の時刻で姿を組み直して送る。Worker は描いたらすぐ `drawn` を返し、自分の `requestAnimationFrame` を 1 回（追記で 2 回に改めた）待ってから「画面に届いた」（`presented`）を返す（時刻は読まない）。`presented` は描き終えの印にだけ使う。
Worker が使えない端末は今の主スレッドの描画へ、それも使えなければ今の数字の盤へ倒す（3 段）。通信は Valibot の契約を正本にし、受ける側で検める。

**Tech Stack:** TypeScript・React 19・Vite 8（rolldown）・three 0.187.0・cannon-es 0.20.0・Valibot・vitest・Playwright 1.66（Chromium の headless-shell・WebKit の iPhone 15）。

**材料:** PR #850 の本文（真因・採らなかった案・残した揺れ）・ISSUE #849・ADR の背景の実測。`docs/adr/0039` 決定 4 と追記（#725 の 2・#725 の 3・#785）。
前の計画 [`2026-12-05-dice-3d.md`](./2026-12-05-dice-3d.md)（舞台の作り・試験の置き方）。

## Constitution Check

| 原則 | 判定 | 根拠 |
|---|---|---|
| I. テスト駆動開発 | 通過 | 振る舞いごとに赤を見てから書く。Worker の側は入口（`self.onmessage`）を薄くし、処理を注入できる関数に置いて vitest で回す |
| II. 技術選定は ADR を通す | 通過 | Worker を使うことは `docs/adr/0039` 決定 4 と追記（#725 の 3）に反するので、ADR 0044 を Proposed で入れ、別の PR で Accepted にしてから実装する |
| III. 揮発インメモリと単純運用 | 該当なし | 同期サーバー・wire に触れない |
| IV. 境界の型安全 | 通過 | 主スレッド ⇄ Worker の通信を Valibot のスキーマ（`worker-protocol.ts`）で受ける側が検める |
| V. 実画面検証 | 通過 | Caddy 越しの E2E（本番と同じ CSP）で Worker の描画と違反 0 を見る。WebKit は `@webkit` の spec を足して CI の `e2e-webkit` で見る |
| VI. 依存は内向き | 通過 | 倒し方の判断・送り方の状態遷移は純粋関数。Worker・canvas・時計に触るのは同期フックと、`WEB_IO_FILES` に名指しした 3 本（描画器・Worker の処理・Worker の入口）だけ |
| VII. 検査は壊して確かめる | 通過 | E2E の補助と字句の試験の書き換えは、壊した実装で赤を見る（Task 3・4）。新しい振る舞いに変異を足す。パッチの当たらなくなる変異を作り直す |
| VIII. 記録が正本 | 通過 | 通信の契約の正本は `worker-protocol.ts` の 1 か所。数字の格子の鍵は 1 つの関数を両側で使う |
| IX. 小さく回す | 通過 | 振る舞い「Worker で描く」は 1 本の PR（PR 3）。その前の ADR の 2 本と、後の待ちを戻す 1 本だけを分ける（下の「PR の並び」） |
| X. 抽象は実需で | 通過 | 描画器の切り出し・通信・倒し方は、同じ PR の中で Worker と主スレッドの 2 つの呼び出し箇所を持つ。呼び出し箇所の無い途中の層だけの PR を作らない |
| XI. 秘密と個人情報を持ち込まない | 通過 | Worker へ送るのは、今の描画器へ渡しているのと同じもの（伏せた札は数字の格子を作らない）。足す DOM の属性は 2 語の値だけ（`data-renderer`・`data-painted`） |

**逸脱なし。** Complexity Tracking での正当化を要する項目はない（ADR 0039 の Worker の禁止を外すことは、原則 II のとおり ADR 0044 で決める）。

## Global Constraints

- **本番の CSP の行（`deploy/caddy/tasuki.conf:72`）は変えない。** `worker-src` も足さない
- Worker は `new Worker(new URL('./stage-worker.ts', import.meta.url), { type: 'module' })` の 1 か所だけで起こす（Vite が静的に見つけるのは、`new Worker` の中に `new URL` を直に書き、選択肢が文字列の定数のときだけ。Vite の文書「Web Workers」）
- Worker の束は時刻を読まない（`performance`・`Date`・`setTimeout`・`setInterval`）。`requestAnimationFrame` は入口の `stage-worker.ts` だけが、描き終えの合図のためにだけ使い、時刻の引数を読まない
- 舞台の型（`src/stage/types.ts`）・`StageHost` の外の署名・`DiceRoom.tsx`・wire・`dice-core` は変えない
- 3D の塊を動きを減らす設定・WebGL2 の型の無い端末で読まないこと（`docs/adr/0039` 決定 4・追記 #785）は変えない
- 共通の指示（`docs/guides/procedures/orchestration.md` §3）に従う。E2E の全件と変異の全件はまとめ役が流す

## 調べた事実（設計の前提。2026-12-24 に確かめた）

| 事実 | 出典・確かめ方 |
|---|---|
| three 0.187.0 の `WebGLRenderer` は `canvas` に `OffscreenCanvas` を受け、`setAttribute` の無い canvas を避けている | `three/src/renderers/WebGLRenderer.js` の 158・401・3720 行（依存の実物） |
| three の `WebGLTextures` は、Worker の中で `OffscreenCanvas` の 2D を使って画像を縮める | `three/src/renderers/webgl/WebGLTextures.js` の 22〜45 行 |
| three は `ImageBitmap` の画像に `UNPACK_FLIP_Y`・`UNPACK_PREMULTIPLY_ALPHA` を当てない（`texture.flipY`・`premultiplyAlpha` が効かない） | 同じファイルの 980〜989 行 |
| Worker の中で three の舞台に近い場面（透過の材質 8 個・影の地図・PMREM・画素比 2）が描ける。主スレッドの停止は最長 7ms・300ms 超 0 回（主スレッドで描くと最長 3605ms） | 試し `run-probe.mjs worker|main`。Chromium 160.0.8195.19 |
| 本番の CSP の文字列のまま、同じ配信元の module の Worker と、その Worker が読む module に違反が出ない | 同じ試し（`securitypolicyviolation` 0 件・コンソールのエラー 0 件） |
| `worker-src` が無いと `child-src` → `script-src` → `default-src` に倒れる | MDN「CSP: worker-src」の Fallback |
| `transferControlToOffscreen` の後、主スレッドの `canvas.getContext('webgl2')` は `InvalidStateError` を投げる | 試し |
| `page.clock` で止めても、Worker の `Date.now()`・`performance.now()`・`requestAnimationFrame` は進む | 試し `clock`（主スレッドは 0ms・Worker は 12 秒で 12.7 秒進んだ） |
| **描き終えをすぐ返すと、直後に撮った絵が前のフレームのことがある。Worker の `requestAnimationFrame` を 1 回待ってから返すと、古い絵は撮らない** | 試し `present-race2.mjs`（レビュー役の `present-race.mjs` の形。下の表） |
| `page.addInitScript` は Worker で走らない。代わりに、Worker の束の応答を `context.route` で包むと、包んだ字句が Worker の入口の module より先に走る。`page.workers()[0].evaluate` で、Worker の中の文脈を数え・`WEBGL_lose_context` で落とせる。拒む字句（`getContext('webgl2')` に null）も効く | 試し `instrument`・`deny` |
| `page.on('response')` は Worker の束と、それが読む module の応答も拾う | 試し |
| 主スレッドの時計を止めたままでも、Worker の rAF の後の返事は届く。canvas が画面の外・`visibility: hidden`・大きさ 0 でも届く（止めたまま 4 秒で 46 回） | レビュー役の試し `raf-throughput.mjs` |
| 停止の記録の道具（`addInitScript` で `setInterval`・`performance.now` を先に握る）は、後から `page.clock.install()` したページで偽の時計に乗らない（止めた 3 秒の間に実時間で 61 回刻んだ） | 試し `lag-clock-probe.mjs` |
| `transferControlToOffscreen`: Chrome 69・Firefox 105・Safari 16.4。OffscreenCanvas の `webgl2`: Safari 17。module の Worker: Chrome 80・Firefox 114・Safari 15 | MDN browser-compat-data の `api/HTMLCanvasElement.json`・`api/OffscreenCanvas.json`・`api/Worker.json`（2026-12-24 の main） |
| Vite の `worker.format` は `'es' \| 'iife'`、既定は `'iife'` | Vite の文書「Worker Options」 |

**描き終えの合図の測り方**（`node present-race2.mjs <手> <回数> <重さ> [noclock]`。描き終えの知らせを Node 側から待ち、直後の 1 枚と 1.5 秒後の 1 枚がバイトで違えば「古い絵」）:

| 手 | 時計 | 回数・重さ | 古い絵を撮った回 | 知らせまでの最長 | 主スレッドの停止の最長 |
|---|---|---|---|---|---|
| 描いてすぐ返す（対照） | 止める | 20・200 | 12 | 24ms | — |
| 同 | 止める | 40・2000 | 40 | 34ms | — |
| **Worker の rAF を 1 回待って返す（採用）** | 止める | 20・200 | **0** | 1069ms | — |
| 同 | 止める | 40・2000 | **0** | 1337ms | — |
| 同 | 止めない | 40・2000 | **0** | 1292ms | 6ms |
| Worker の rAF を 2 回待つ | 止める | 20・200 | 0 | 218ms | — |
| 絵を `transferToImageBitmap` で主スレッドへ送り、`bitmaprenderer` に置いてから知らせる | 止める | 20・200 | 0 | 162ms | — |
| 同 | 止めない | 40・2000 | 0 | 701ms | 6ms |
| すぐ返し、撮る側が連続 2 枚が同じになるまで撮り直す（レビューの案 (a)） | 止める | 20・200 | 0（撮り直し 17 回） | 3ms | — |

「知らせまでの最長」の欄は 1 回の外れ値で大きく揺れる（同じ手でも回ごとに数百 ms 違う）。手どうしの速さの比べには使わない。比べるのは下の 1 秒あたりのコマ数で行う。

**返事を 2 つに分ける**（2 回目のレビュー。`node present-race3.mjs <split|raf1|none> <回数> <重さ> [noclock]`。前半で送るのは 1 つまでの形で 5 秒続けて回してコマ数を数え、後半で上と同じ古い絵の比べをする）:

| 手 | 次を送る合図 | 描き終えの印 | 重さ 200 の fps | 重さ 2000 の fps | 古い絵を撮った回 |
|---|---|---|---|---|---|
| すぐ返す（対照） | `drawn`（すぐ） | `drawn` | 29.6 | 6.8 | 11/20（200）・5/5（2000） |
| rAF を 1 回待って返す（1 回目のレビューの後の形） | `drawn`（rAF の後） | `drawn` | 21.6 | 3.2 | 0/20（200）・0/5（2000） |
| **2 つに分ける（採用）** | `drawn`（すぐ） | `presented`（rAF の後） | **27.4** | **4.2** | **0/20（200・時計あり）・0/40（2000・時計あり）・0/40（2000・時計なし）** |

- レビュー役の `raf-throughput.mjs` では、待たない形が 23.6〜32.6fps、rAF を待つ形が 13.6〜21fps だった（重さ 200）。分けると、待たない形に近いコマ数に戻る（重さ 2000 では差が残る。推測では、`presented` の rAF と次の描画が同じ Worker の上で並ぶため）
- 採るのは「2 つに分ける」（レビューの案 (b) を、レビューの提案どおり分けた形）。仕組みは小さく（Worker の入口の 1 か所）、絵の正しさを撮る側の推測（2 枚が同じなら新しい）に頼らない。
  案 (a) は、合成が 2 枚ぶん遅れると古い絵どうしが同じになって通ってしまう（今回は起きなかったが、防げない）。`bitmaprenderer` へ送る形は通信と主スレッドの canvas が増える
- 弱める案 (c) は採らない（主張は変えない）
- 実測で決めた順序で、仕様の保証ではない（ADR の影響）。PR 3 の変異の代わりの記録として、「`presented` を rAF を待たずに返す」に壊して E2E の絵の比べが赤になることを見る（Task 4）

**試しの記録**: 一時のファイルは作業ツリーの外の `/home/vscode/wt-orch/notes/tmp-dice-offscreen/`（`run-probe.mjs`・`site/`・`present-race2.mjs`・`present-race3.mjs`・`lag-clock-probe.mjs`。コミットしない）と、
レビュー役の `/home/vscode/wt-orch/notes/tmp-review-dice-offscreen/`（`present-race.mjs`・`raf-throughput.mjs`・`gpu-info.mjs`・`vite-probe/`）。
サーバーを立てず、`context.route` で配り、本番の CSP の文字列を付けた。
**確かめていないこと**: Vite が実際に束ねた舞台の Worker（ハッシュつきの名前・`base: '/dice/'` の下の URL）・Caddy 越し・WebKit の Worker の描画と `route` の効き方・GPU のある実機・Firefox。

## 境界（何をどちらに置くか）

| 置き場 | ファイル（新は ★） | 持つもの |
|---|---|---|
| 主スレッド（今のまま） | `use-tray-rolls.ts`（直す）・`choose-roll.ts`・`simulate.ts`・`playback.ts`・`frame-loop.ts`・`hooks/use-dice-clock.ts` | 時計・選び方と物理・再生の時刻・止まりの判定。`use-tray-rolls.ts` には「今の時刻で全部の盤の姿を組む」関数（`composeNow`）を出す |
| 主スレッド（今のまま） | `DiceStage3D.tsx`（直す）・`use-stage-tokens.ts`・`use-face-textures.ts`（直す）・`NumbersStage.tsx`・`camera-fit.ts` | 盤の大きさ・区画・盤の名前・読み上げ・トークン・書体・数字の格子の 2D 描画 |
| 主スレッド ★ | `use-offscreen-stage.ts` | Worker を起こし、canvas を移し、姿を送る・返事を受けて `data-painted` を書く・倒す・失敗を親へ知らせる。`new Worker` を書く唯一のファイル |
| 純粋判断 ★ | `render-mode.ts` | 3 段の倒し方と、送り方の状態遷移（下の「送り方」） |
| 契約 ★ | `worker-protocol.ts` | 主スレッド ⇄ Worker の Valibot のスキーマと型 |
| 両側で共有（切り出し） | `dice-renderer.ts` ★（`use-dice-renderer.ts` から `createDiceRenderer` を移す）・`stage-scene.ts`・`shapes.ts`・`face-uv.ts`・`resource-bag.ts` | 描画器と場面。`HTMLCanvasElement \| OffscreenCanvas` を受ける |
| Worker ★ | `stage-worker.ts`（入口。`self.onmessage` を処理へつなぎ、「次の表示まで待つ」を `requestAnimationFrame` で渡すだけ）・`worker-runtime.ts`（処理。送り口・描画器の作り方・次の表示まで待つ関数を注入） | 受けた姿を描く・格子の画像からテクスチャを作る・文脈の喪失を返す |

入力は無い（canvas は `pointer-events: none` のまま・フォーカスを受けない）。盤の名前の DOM と、読み上げの隠した数字の盤は主スレッドのまま。

主スレッドで描くとき用の描画器（`dice-renderer.ts`）は、`use-dice-renderer.ts` から**動的 import** で読む（Worker で描ける端末に、three の描画器を 2 本届けないため。ADR 決定 5）。

## 通信の型（`worker-protocol.ts`）

**主スレッド → Worker**（`HostToWorker`。`v.variant('type', [...])`）

| `type` | 中身 | いつ |
|---|---|---|
| `init` | `gen`（世代の番号）・`canvas`（`OffscreenCanvas`。移す）・`settings`（`RenderSettings`）・`tokens`（`StageTokens`）・`size`（幅・高さ・画素比） | Worker を起こした直後・品質が変わって canvas を作り直したとき（Worker は前の描画器を解いてから作る） |
| `resize` | `gen`・幅・高さ・画素比 | 盤の大きさが変わったとき |
| `draw` | `gen`・`seq`・`frames`（盤ごとの `key`・`slot`・`board`・`pose`（`Float32Array`。複製で送る）または null）・`rects`・`builds`（この送りで初めて載せる盤の組み立て。`key`・`physical`・`colors`・`labels`）・`atlases`（この送りで初めて載せる格子。`key`・`bitmap`（`ImageBitmap`。移す）） | 送り方の決まり（下）で送ってよいとき |
| `dispose` | なし | 部品が外れるとき（この後 `terminate`） |

**Worker → 主スレッド**（`WorkerToHost`。全部に `gen` を付ける）

| `type` | 中身 | 主スレッドの扱い |
|---|---|---|
| `ready` | `gen` | 描画器を作れた。最初の `draw` を送る |
| `unavailable` | `gen` | WebGL2 が取れない・描画器や環境の地図を作れない → 決定 2 の 2 段目 |
| `drawn` | `gen`・`seq` | 描いた（すぐ返す）。**次を送ってよい合図にだけ使う。** 描き直しの要りがあれば今の時刻で組んで送る |
| `presented` | `gen`・`seq` | `drawn` の後、Worker の `requestAnimationFrame` を 1 回（追記で 2 回に改めた）待ってから返す。**描き終えの印（`data-painted`）にだけ使う** |
| `contextLost` | `gen` | 今の `onContextLost`（数字の盤・`contextLost` の理由） |
| `failed` | `gen` | 描画の例外・受けた通信が契約に合わない → `ready` の前なら 2 段目、後なら今の `onRenderFailed`（`importFailed` の理由） |

- 受ける側で `v.safeParse`。合わなければ `failed` と同じ。今の世代でない返事は捨てる
- 格子の鍵は `atlasKeyOf({ kind, texts, color, cellPx, plate })`。今の `createFaceTextureStore` の鍵（形・色・字）に、マスの大きさと札かどうかを足して関数へ出し、両側で使う
- 格子の画像は `createImageBitmap(canvas, { imageOrientation: 'flipY', premultiplyAlpha: 'none' })` で作る。three は `ImageBitmap` に `flipY`・`premultiplyAlpha` を当てないので（上の「調べた事実」）、
  今の `CanvasTexture`（`flipY` 真・`premultiplyAlpha` 偽）と同じ向きとアルファになるのはこの 2 つの選択肢の組。単体で 2 つを並べて固定し、E2E の絵（数字が正しい向きで、縁が黒ずまない）で見る。
  **着手時に確かめる**: 札（クリスタル。地が透明）の縁が、今の主スレッドの描画と同じ絵になること（`premultiplyAlpha: 'none'` で縁の色が変わらないか）
- 格子の 2D の canvas は、主スレッドで鍵ごとに 1 枚だけ描いて覚える（今の `createFaceTextureStore` と同じ）。`ImageBitmap` は移すと主スレッドから消えるので、世代ごとに、送る前にその canvas から作り直す。
  `createImageBitmap` は**非同期**なので、画像は「待っている（Promise）」か「揃った（送れる）」かのどちらかで持つ（下の「送り方」の不変条件 5）

## 送り方（`render-mode.ts` の状態遷移と、`use-offscreen-stage.ts`）

**不変条件**

1. **送るのは 1 つまで。** `drawn` が来るまで次の `draw` を送らない（`presented` は待たない）
2. **姿と載せ物は送る瞬間に決める。** 描くループが回っても、送れない間は「描き直しの要り」（と大きさが変わったか）だけを覚え、フレームの中身は覚えない。
   `drawn` が来たら、要りがあれば `composeNow()`（今の時刻で全部の盤の姿を組む）を呼び、その場で送る。
   `builds`・`atlases` は、その送りの中で「今の世代の Worker がまだ受けていない鍵」を載せ、送ったら受けた鍵の集合に足す
3. **世代が替わったら、受けた鍵の集合を空にする。** 品質の替えで 2 度目の `init` を送ったら、次の `draw` で、使う全部の組み立てと格子を載せ直す
4. `data-painted` は、`presented` の `seq` が最後に送った `seq` と同じで、かつ描き直しの要りが無く、かつ待っている格子の画像が無いときだけ `true`。
   送った・要りが立った・画像を待ち始めた時点で `false`。
   **初めの値は `false`**。`ready` の前と、`ready` の後に 1 度も送っていない間は `true` にしない（どちらの `seq` も 0 で等しいことから立てない。固まった Worker が `expectStage3d` を通らない）。
   **主スレッドで描く道（`data-renderer="main"`）**では `presented` が無いので、描くループがその `tick` で描き、描き直しの要りも待っている格子の画像も無いときに `true`、要りが立てば `false`
   （主スレッドの canvas は同じタスクで描いた絵が撮る絵に出る、という前提。PR 3 で `present-race` の形で 0 回を確かめる。崩れたら主スレッドの道にも rAF を 1 回待つ合図を足す）
5. **格子の画像が揃っていない組み立ては載せない。** ある盤の組み立てに要る格子のうち、Worker がまだ受けておらず、画像も揃っていない（`createImageBitmap` を待っている）ものが 1 つでもあれば、
   その盤は**組み立てを載せず、空の盤（`build` も `pose` も null）で送る**（今の「書体が決まるまで空の盤のまま待つ」と同じ見え方）。画像は送る瞬間に作り始める。
   画像の Promise が解けたら、描き直しの要りを立て、送っていなければ**その場で** `composeNow()` で送る（主スレッドの `requestAnimationFrame` を待たない。時計を止めた画面で固まらない）。
   同じ盤の組み立てと、その格子は同じ送りに載せる（Worker の `addDice` が格子を引けずに投げることが無い）。`createImageBitmap` が reject したら、今の格子の失敗と同じく `onRenderFailed`（数字の盤）
6. **`composeNow()` は描くループの `tick` の描く部分と同じ組み方で、`stepOnce` を呼ばない**（選ぶ計算を進めない。止めた時計の上で、送るたびに計算が 1 歩進むことが無い）。
   **投げたら、`tick` と同じく `fail()`**（選びかけを捨て、予約を取り消し、`onFailure` で数字の盤へ。1 度だけ）

- 2 のため、時刻が絵より先へ進んでも、絵の遅れは「1 回の描画の時間」までになる（遅い端末で、ログと読み上げが先に止まり、絵が少し遅れて止まる幅もこれまで）。
  止まった後は、最後の送りが `durationMs` の後の姿を組むので、必ず止まった姿で終わる
- `page.clock` で時計を止めた画面: `runFor` の間は主スレッドの描くループが同期で回り、送れない間は要りだけが立つ。`runFor` の後に `drawn` が届くと、止まった時刻で組んで送る（主スレッドの `requestAnimationFrame` を待たない）。
  `drawn`・`presented` は Worker から届き、`presented` の前の Worker の rAF は `page.clock` の外なので、止めた時計の上でも届く（レビュー役の試しで、止めたまま 4 秒で 46 回）

**単体で固定する組**（Task 1）

- 送っている間に、新しい鍵の盤の要りが 2 回来る → 返事の後の 1 回の送りに、その盤の組み立てと格子が載る（2 回目で上書きされて消えない）
- 載せた鍵は次の送りに載らない／2 度目の `init` の後の送りに、全部の鍵が載り直る
- 古い `seq`・古い世代の `presented` では `data-painted` を立てない／要りが残っていれば立てない／`drawn` だけでは立てない
- 初めは `false`／`ready` が来ない間は送らず `false` のまま／`ready` の後も 1 度も送るまでは `false`／主スレッドの道では、描いて要りが無ければ `true`、要りが立てば `false`
- 返事の後の送りの姿は、返事の時刻の `composeNow()` のもの（覚えた古い姿ではない）
- 格子の画像を待っている盤: 組み立てを載せずに空の盤で送る／待っている間は `data-painted` が `false`／Promise が解けると、送っていなければすぐ、送っていれば `drawn` の後に、組み立てと格子を同じ送りに載せる／reject で `onRenderFailed` を 1 度だけ
- 同じ格子を使う盤が 2 つ → 画像は 1 回だけ作り、1 回だけ載せる
- `composeNow()` を呼んでも選ぶ計算（`stepChoice`）は呼ばれない／`composeNow()` が投げたら `onFailure` を 1 度だけ・以後は送らない

## 倒し方（`render-mode.ts`）

| 起きたこと | `ready` の前 | `ready` の後 |
|---|---|---|
| `Worker` か `transferControlToOffscreen` の型が無い | 初めから `main` | — |
| `new Worker` が同期で投げる | `main`（**Worker を作ってから canvas を移す**ので、canvas はまだ使える。作り直さない） | — |
| Worker の `error`・`messageerror`（束が読めない・Firefox 105〜113 の module の Worker・束の評価の例外） | `main` | 数字の盤（`importFailed`） |
| `unavailable` | `main` | —（`ready` の後には来ない。来たら契約違反として `failed`） |
| `ready` がいつまでも来ない | **倒さない**（期限を置かない。下） | — |
| `failed`・契約に合わない返事 | `main` | 数字の盤（`importFailed`） |
| `contextLost` | `main`（作る途中で失った） | 数字の盤（`contextLost`） |
| 主スレッド用の描画器の塊（`dice-renderer.ts` の動的 import）が reject する | 数字の盤（`importFailed`） | 同 |
| 主スレッドでも描画器を作れない | 数字の盤（`webgl2`） | 同 |

- `main` へ倒す時点で、Worker をすぐ `terminate` する（倒した後に遅れて来た返事も、世代と終えた Worker で二重に捨てる）。canvas を移していれば `key` を替えて作り直す
- 一度 `main` へ倒したら、同じページの中では Worker に戻さない。品質を替えても `main` のまま
- **`ready` の期限では倒さない**（ADR 決定 2。2 回目のレビューの勧めどおり）。わけ:
  - Worker の `init` も、文脈の作成と環境の地図（PMREM）のシェーダーで同じ GPU プロセスを待つ。SwiftShader では文脈を作るだけで数秒かかる（`docs/adr/0039` の追記 #785）。
    込んだ CI では 10 秒を越えうる（推測）。期限で倒すと、この ADR が直したい込み具合のときにこそ主スレッドへ倒れ、同じページでは戻らない
  - 倒した後に主スレッドで作る時間が足されると、E2E の `STAGE_READY_TIMEOUT_MS`（20 秒。`e2e/support/dice-stage.ts:209`）を越えうる
  - 主スレッドの `setTimeout` の期限は、`page.clock` を止めると進まず、`runFor` で飛ばすと誤って切れる。時計を止めた E2E の前提が増える
- 受け入れること: `ready` も失敗も返さずに黙って固まる Worker では、盤は空のまま（数字は隠した数字の盤が読み上げ、ログにも出る）。そういう固まり方が実際にあるという根拠は無い。
  E2E では `expectStage3d` が `data-renderer` と `data-painted="true"` を `STAGE_READY_TIMEOUT_MS` まで待つので、固まりは赤として見える。PR 3 の本文に、CI と手元の `ready` までの時間の分布を記録する（固まりの兆しの記録として）
- 見分け方: 舞台の根 `.dice-stage3d` に `data-renderer="worker" | "main"`
- jsdom（単体）には `transferControlToOffscreen` も `Worker` も無いので、今の `stage-3d.test.tsx` は自然に `main` の道の試験として意味を保つ。Worker の道は偽の Worker を注入して試す

## 時計（ADR 決定 3）

- 再生の時刻・選び方の予算（`COMPUTE.frameBudgetMs`）・止まりの判定（`use-dice-clock.ts` の `setInterval` と `performance.now()`）は主スレッドのまま
- Worker は時刻を読まない。描いた後の「次の表示まで待つ」だけに Worker の `requestAnimationFrame` を使い、引数を読まない（入口の `stage-worker.ts` だけ。処理の側へは関数で注入）
- **時計を止めると、主スレッドの描くループが回らず、新しい `draw` は送られない。絵は最後に描いた姿で止まる**
- `page.clock.runFor(n)` の間は、送れない間に要りが立つだけなので、今のように進めた分の全部のコマを描かない（今は `runFor(2_500)` で 37〜44 秒。`dice-stage.spec.ts:180` のコメント）。これが短くなると見込む（測る）
- 裏のタブ: Worker の `requestAnimationFrame` は止まりうるので、`presented` が遅れる（`drawn` は rAF を待たないので、送り方は止まらない）。主スレッドの描くループも裏では回らない（`mayCompute`）ので、戻ったときに続く
- E2E の `shootBoard` は、撮る前に `data-painted="true"` を Node 側の `expect.poll`（`page.evaluate` を繰り返す）で待つ。ページの `requestAnimationFrame` を使う待ち（`locator` の安定待ち）は、時計を止めた画面で固まるので使わない
- 時計を止めた E2E（`dice-stage.spec.ts:117` の 8D6・`:176` の伏せた振り・`:473`・`:499`・`:556`・`:810`・`:941`）は、`shootBoard` が描き終えを待つ形になるだけで、主張（転がる間は動く・止まった後はバイトで同じ・DOM に出目が無い）は変えない

## E2E の差し替え（検査を弱めない）

| 所 | 今の見方 | 移した後 |
|---|---|---|
| `support/dice-stage.ts` の `trackWebglContexts`・`liveWebglContexts` | `addInitScript` で主スレッドの `HTMLCanvasElement.prototype.getContext` を包み、`window.__trackedGl` で数える | 主スレッドの包みは残し（`main` の道）、**Worker の束の応答を `context.route` で包み**、`OffscreenCanvas.prototype.getContext` を包む字句を前に足す。数えるのは `window` と全部の `page.workers()` の合計。最初の `goto` より前に呼ぶ（今と同じ約束） |
| 包み方 | — | `const response = await route.fetch(); await route.fulfill({ response, body: PREFIX + (await response.text()) })`。**応答のヘッダー（本番と同じ CSP・型・キャッシュ）を落とさない**。自分で `contentType` だけの応答を作らない（CSP が外れて、違反の検査が恒真になる） |
| 「`getContext(webgl2)` が null を返す」（`dice-stage.spec.ts:337`・`:903`・`:1139`・`:1156` の 4 本。`:1156` は幅ごとに回る） | 主スレッドで拒む | 補助 `denyWebgl2(page)` を足し、**主スレッドと Worker の両方で拒む**。主張（数字の盤・理由の一言・箱が動かない）は変えない。片方だけ拒む形は使わない（Worker だけ拒むと `main` へ倒れて 3D が出る。それは下の新しい試験で別に固定する） |
| 「`WEBGL_lose_context` で文脈を落とす」（`:358`） | 主スレッドの canvas の `getContext('webgl2')` から落とす（移した後は `InvalidStateError`） | `trackWebglContexts` を通し、Worker の中の生きた文脈を `page.workers()` の `evaluate` で落とす。`main` の道の同じ試験も 1 本残す（`transferControlToOffscreen` を消して） |
| 「品質を 20 回切り替える」（`:435`） | 生きた文脈は 1 つ・総数は 21 | 同じ数で見る（Worker は 1 つのまま、canvas を移し替える。前の描画器は `forceContextLoss` してから作る）。加えて `page.workers()` が 1 つ |
| 「区画の割り方が替わっても作り直さない」（`:556`） | 文脈は 1 つのまま | 同じ |
| 3D の塊の数（`:77`・`:294`） | 印を含む js は 1 本（`STAGE_CHUNK`） | 印を含む js は**ちょうど 2 本で、`STAGE_CHUNK` と `STAGE_WORKER_CHUNK`**（`/\/assets\/stage-worker-[\w-]+\.js$/`。名前は Vite の束の現物から写す）。主スレッドで描くとき用の塊（`MAIN_RENDERER_CHUNK`）は**届かない**ことも見る |
| 「3D の塊が読めない」（`:380`） | `STAGE_CHUNK` を落とす → `importFailed` | 変えない。加えて **Worker の束だけを落とす → 3D のまま `data-renderer="main"`・理由の一言なし・`MAIN_RENDERER_CHUNK` が届く** と、**`transferControlToOffscreen` を消して `MAIN_RENDERER_CHUNK` を落とす → 数字の盤・`importFailed`** を足す |
| 動きを減らす設定で塊を取りに行かない（`:272`） | 塊も印も届かない | Worker の束も主スレッド用の塊も届かないことを足す |
| `expectStageDomHidesValues` の許可の一覧（`e2e/support/dice-stage.ts:362`） | `data-*` は名指しの 5 つ | `data-renderer`（`^(worker\|main)$`）・`data-painted`（`^(true\|false)$`）を、**値の形の検査つき**で足す。**許可を広げる変更なので (b)**（下の一覧） |
| `shootBoard`・`expectStage3d` | 盤を撮る・canvas が見える | 撮る前に `data-painted="true"` を待つ（強める）。`expectStage3d` は `data-renderer` が在ること・`data-painted="true"` になることも見る |
| 足す | — | 「Chromium では `data-renderer="worker"`」・「`transferControlToOffscreen` を消すと `main` で 3D・CSP の違反なし」・`@webkit` の短い spec（下） |

- **WebKit**: `dice-stage.spec.ts` は `@core`・`@webkit` に入っていない（冒頭のコメント）。`e2e/specs/dice-stage-webkit.spec.ts`（名前は実装で決める）に `@webkit` の 1〜2 本を足す:
  開いて 2D6 を振り、3D の舞台が出て `data-renderer="worker"`・出目がログと同じ・CSP の違反とコンソールのエラーが無い。
  Playwright の WebKit が `worker` にならなかったら、期待を緩めず、理由（版・WebGL2 の可否）を調べて PR 本文に書き、まとめ役へ返す

## 字句の試験の書き換え（`apps/dice-web/tests/stage-lazy-boundary.test.ts`）

今の `staticReach` は、相対の静的な import（`import type` も含む）だけを辿り、動的 import と `new URL(…, import.meta.url)` の先を辿らない。移した後、そのままでは次の 2 つが赤になる。

1. 「three・cannon-es を読むファイルは、全部 `DiceStage3D.tsx` から静的に辿れる」（119 行）: Worker の側（`stage-worker.ts`・`worker-runtime.ts`）と、動的 import の先の `dice-renderer.ts` は静的に辿れない
2. Task 2 の「Worker の束から辿れるファイルは時刻を読まない」: 型だけの import（`import type { TrayDraw } from './use-tray-rolls'` など）も辿ると、`use-tray-rolls.ts` の `performance.now`・`requestAnimationFrame` に届く

**辿り方を 2 つ足す**（`staticReach` は残す。`main.tsx` から入口の束を辿る試験（105 行）は今のまま）:

- `chunkReach(entry)`: 相対の静的な import に加えて、`src/stage/` の中への動的 `import()` と、`new Worker(new URL('<文字列>', import.meta.url), …)` の `<文字列>` の先を辿る。
  1 の試験はこれで辿る（`DiceStage3D.tsx` から）。**辿れる範囲が広がる**ので、代わりに「静的でない辺で届くファイル」を名指しで固定する（`dice-renderer.ts` と `stage-worker.ts` から静的に届くものだけ。ほかが増えたら赤）
- `valueReach(entry)`: 相対の静的な import のうち、値を読む辺だけを辿る（`import type`・`export type`・名前が全部 `type` の import を辿らない）。
  2 の試験（`stage-worker.ts` から）と、Worker の束の `requestAnimationFrame` の置き場（`stage-worker.ts` だけ）の試験はこれで辿る

**壊して赤を見る**（原則 VII）: `worker-runtime.ts` に `performance.now()` を書く／`worker-runtime.ts` に `requestAnimationFrame` を書く／`shapes.ts`（Worker から値で届く）に `Date.now()` を書く／
`use-offscreen-stage.ts` の `new Worker` の引数を `blob:` の URL にする／別のファイルに `new Worker` を書く／`chunkReach` の名指しに無いファイルへ動的 import を足す。
型だけの辺を外しても、値の辺は見逃さないことも壊して見る: `worker-runtime.ts` に `import { createTrayEngine } from './use-tray-rolls'`（値）を書くと、時刻の禁止が赤になる（同じ読み先を `import type` にすると緑のまま）

## (b) に当たるもの（PR 本文に「何を・なぜ」を書く）

| 変更 | 何を弱める・広げるか | なぜ | 代わりに足す検査 |
|---|---|---|---|
| `stage-lazy-boundary.test.ts` の `Worker` の禁止に `stage/use-offscreen-stage.ts` だけの例外 | `Worker` の字句を 1 ファイルで許す | ADR 決定 5 | そのファイルの `new Worker` の引数の形（`new URL('./…', import.meta.url)` と `{ type: 'module' }` だけ）・`blob:`・`SharedWorker`・`importScripts` は今のまま禁止 |
| 同じ試験の 119 行の辿り方を `staticReach` から `chunkReach` へ | three を読んでよいファイルの集合が、動的 import と Worker の先まで広がる | 主スレッド用の描画器を動的 import に、Worker の側を Worker の束に置くため（ADR 決定 5） | 静的でない辺で届くファイルの名指し・`main.tsx` からの静的な辿り（105 行）は変えない |
| Worker の束の時刻の禁止を `valueReach`（型だけの辺を辿らない）で見る | 型だけで繋がるファイルの中身を見ない | 型は実行時に束に入らない | 新しい検査そのもの。値の辺を足したら赤になることを壊して見る |
| `expectStageDomHidesValues` の許可の一覧に `data-renderer`・`data-painted` | 舞台の DOM に出てよい属性が 2 つ増える | 描き方と描き終えを E2E が見分けるため（ADR 決定 2・3） | 値の形の検査（2 語ずつ）。出目を含む値は通らない |
| `scripts/lib/layer-direction.mjs` の `WEB_IO_FILES` に `apps/dice-web/src/stage/dice-renderer.ts`・`worker-runtime.ts`・`stage-worker.ts` の 3 本 | この 3 本を純粋判断の層から外し、端末 I/O の層に数える。`use` で始まらないのに、ブラウザの大域（canvas の `webglcontextlost`・WebGL・Worker の `self`・`requestAnimationFrame`）に触れてよくなる。純粋判断の層の規則（読んでよい先は `domain`・`protocol`・`web-kit/pure` だけ）がこの 3 本に掛からなくなる | 描画器は今 `use-dice-renderer.ts`（同期フックの層）にあり、Worker からも読むためにフックの外へ出す。Worker の処理は描画器を読むので、純粋判断の層に置くと「純粋判断が端末 I/O を読む」で監査が赤になる（`LAYER_ALLOWED` の `web/pure` に `web/io` は無い）。名前を `use-` にすると、フックでないのにフックの層に入る | 3 本の読み先は端末 I/O の規則（`domain`・`web/pure`・`web-kit/pure`・`web-kit/device`）で見られる。`react` を読まない（`FORBIDDEN_EXTERNAL_LAYERS`）。Worker の束の時刻の禁止（`valueReach`）がこの 3 本の中身を別に見る。純粋判断のファイル（`render-mode.ts`・`worker-protocol.ts`・`stage-scene.ts` ほか）は純粋判断のまま |

## 変異

`scripts/lib/mutation-declarations/apps-dice-web.mjs` のうち、移す・直すファイルに当たる 17 本を見た（`scripts/mutations/` の `+++ b/apps/dice-web/src/stage/<file>` で数えた）。

| 変異 | 当たるファイル | 移した後 |
|---|---|---|
| `m4056`（環境の地図の場面を逆にする） | `use-dice-renderer.ts` の `createEnvironmentMap` | **作り直す**（`dice-renderer.ts` へ移すのでパッチの行が当たらない）。意味は同じ。試験 `stage-3d.test.tsx` は `main` の道で見る。Worker の道でも同じ関数を通ることを `worker-runtime` の単体で固定する |
| `m3996`・`m5567`（WebGL2 の下調べ） | `use-stage-mode.ts` | 変えない（数字の盤へ倒すかの下調べは今のまま）。パッチが当たるかを `mutation-patch-check` で見る |
| `m3993`〜`m3995`（理由の優先） | `stage-mode.ts` | 変えない |
| `m3997`（静的 import） | `StageHost.tsx` | 変えない。Worker の束も動的 import の先に在ることは `stage-lazy-boundary.test.ts` が見る |
| `m5568`・`m5570` | `StageHost.tsx` | 触る行が近ければパッチが外れうる。外れたら作り直す（意味は同じ） |
| `m4031`・`m4032` | `use-tray-rolls.ts` | `composeNow` を出すときに行が動けば作り直す（意味は同じ） |
| `m4046`〜`m4055` | `stage-scene.ts` | 変えない（場面は両側で共有） |

**足す変異**（名前から ID を導く。`docs/adr/0043`。宣言に `id` を書かない）:

- 倒し方: Worker の型があっても `main` を返す／`ready` の前の失敗で `main` へ倒れない／`ready` の後の失敗で `main` へ倒れる（数字の盤にならない）／倒したときに `terminate` しない
- 送り方: 返事を待たずに送る／載せ物を送る瞬間でなく要りの立った時点で決める（上書きで組み立てが消える）／世代が替わっても受けた鍵の集合を空にしない／返事の `seq` を見ずに `data-painted` を立てる／`drawn` で `data-painted` を立てる（`presented` を待たない）／返事の後に覚えた古い姿を送る（`composeNow` を呼ばない）／世代の違う返事を捨てない／格子の画像が揃う前に組み立てを載せる／画像を待っている間も `data-painted` を立てる／画像が揃っても送り直さない／`composeNow` が `stepOnce` を呼ぶ／`composeNow` の例外を `fail()` へ回さない
- Worker の処理: `init` で WebGL2 が取れないのに `unavailable` を返さない／2 度目の `init` で前の描画器を解かない（文脈が溜まる）／文脈の喪失を返さない／契約に合わない通信を描く／`drawn` を `afterPresent` の後まで遅らせる（コマ数が減る。単体で `drawn` が描いた直後の同じタスクで返ることを見る）
- 契約: `pose` の型の検査を外す（`v.unknown()`）
- 格子: `imageOrientation` を外す（数字が上下逆）／`premultiplyAlpha: 'none'` を外す／`atlasKeyOf` から `cellPx` を外す（品質を替えても古い大きさの格子を引く）

E2E だけが見る壊れ方は、変異にせず PR 本文に「壊して E2E の赤を見た」記録を書く（`docs/adr/0029` の #832 の追記・#840）。とくに「Worker の rAF を待たずに `drawn` を返す」（Task 4）。

## 測り方

**道具**: 調査役の停止の記録（`/home/vscode/wt-orch/main-849/e2e/fixtures/test.ts` の未コミットの差分）を、**PR 3 で `e2e/fixtures/` に、環境変数で入れたときだけ効く形でコミットする**（既定では何もしない）。
流し直せるようにするため。`page` と `openPeer` の文脈に `addInitScript` で 50ms の間隔のタイマーを置き、遅れが 500ms を超えた回を `exposeBinding` で JSONL へ書く。
**刻みの回数も書く**（試験の終わりに、文脈ごとの刻みの総数を 1 行）。刻みが 0 の文脈（道具が生きていない）は、集計から外して数を別に出す。
`page.clock.install()` する試験でも、道具は先に握った `setInterval`・`performance.now` で実時間で刻む（試し `lag-clock-probe.mjs` で確かめた。PR 3 の自己テストで同じことを固定する）。

**比べ方**（同じ手元・同じコマンド。前は main、後は PR 3 の枝）:

1. `pnpm -C e2e e2e specs/dice --retries 0`（既定のワーカー数）を 3 回
2. CI に近い `--workers 2` で 1 回
3. #850 の再現（別の context のページで重い WebGL を回して GPU を詰まらせる）で、#850 が延ばした 3 つの待ちの所（`openLog`・振りの停止・`closeSheets`）を、**元の値**（`SETTLE_TIMEOUT_MS` 10 秒・`SHEET_CLOSE_TIMEOUT_MS` 5 秒・`LAYOUT_FOLLOW_TIMEOUT_MS` 5 秒・`settleLayout` 10 秒）にした手元の差分で `--repeat-each 5 --retries 0`

**待ちを元へ戻す基準**（PR 4。全部を満たしたら戻す。満たさなければ戻さず、数字を PR 本文と ISSUE に残す）:

- 1・2 の全部の回で、刻みが 0 の文脈が無く（あれば、その回をやり直す）、主スレッドの停止の最長が 1 秒未満、500ms 超の回数が main の 5% 以下
- 3 の全部が通る
- 戻した枝で CI の E2E の全シャードが 3 回続けて緑（流し直しで数える）

PR 3 の本文には 1・2 の前後の表（刻みの総数・500ms 超・5 秒超・最長）を載せる（ADR の効き目の記録）。手元の Chromium の描画の状態（`gpu_compositing`）も CDP の `SystemInfo` で写す（レビュー役の `gpu-info.mjs` の形）。

## PR の並び（原則 IX・`docs/guides/pr-granularity.md`）

| # | 題（案） | 中身 | 分けるわけ |
|---|---|---|---|
| 1 | `docs(adr): propose drawing the dice stage in a worker (#849)` | ADR 0044（Proposed）・この計画・ADR の一覧の 1 行 | 新しい ADR は Proposed で入れ、別の PR で Accepted にする（`AGENTS.md`・`docs/adr/0030` 決定 1 の追記） |
| 2 | `docs(adr): accept 0044` | ADR 0044 を Accepted に。`docs/adr/0039` に「決定 4 と追記（#725 の 3）の Worker の禁止は 0044 が改める」の短い追記。追記のステータスは `docs/adr/0030` の 73 行の形で「Accepted（<起草の日付>起草。PR #<番号> のマージで採択）」と書く。`addenda.md` に 1 行。**(b) に当たる。マージをもって採択する** | 同上 |
| 3 | `feat(dice): draw the 3D stage in a worker with OffscreenCanvas` | 振る舞い「Worker で描く」の全部: 描画器の切り出し・`composeNow`・契約・Worker の処理と入口・倒し方と送り方・`use-offscreen-stage.ts`・`DiceStage3D.tsx` の切り替え・`data-renderer`・`data-painted`・Vite の `worker.format: 'es'`・字句の試験の書き換え（**(b)**）・E2E の補助と spec の書き換え（**(b)** を含む）・`@webkit` の spec・停止の記録の道具・変異・前後の測定 | 1 つの振る舞い（利用者の画面で、3D が Worker で描かれ、倒れても今と同じに見える）。正常系と、倒れる異常系を含む。途中の層だけの PR を作らない（`pr-granularity.md` の既定・原則 X） |
| 4 | `test(e2e): restore dice wait timeouts after moving the stage off the main thread` | 測り方の基準を満たしたら、#850 の 3 つの待ちと `settleLayout` を元の値へ。`dice-layout.spec.ts:1180`（15 秒）ほか #850 が残した長さの違う待ちは触らない | `pr-granularity.md` の「分割してよい理由」の 1（独立して revert したい）。戻した待ちが CI で揺れたときに、PR 3 の描画を戻さずに待ちだけを戻せるようにする。また、基準の 3 つ目（CI の 3 回）は PR 3 が main に入ってからでないと数えられない |

- 配布（本番デプロイ）は PR 3 の後、利用者が 1 回で行う（`AGENTS.md` (a)。エージェントは行わない）。PR 4 は E2E だけで配布に関係しない
- PR 3 は大きい（新しいファイル 6〜7・E2E の補助と spec・変異）。大きさは分ける理由にしない（`pr-granularity.md`）。内訳はコミットで分ける（Task ごとに Red → Green）

## Tasks（PR 3）

### Task 1: 純粋な部分（契約・倒し方・送り方・格子の鍵）

**Files:** `apps/dice-web/src/stage/worker-protocol.ts`・`render-mode.ts`（新）・`use-face-textures.ts`（`atlasKeyOf` を出す）・`tests/stage-worker-protocol.test.ts`・`tests/stage-render-mode.test.ts`（新）

- [ ] 契約: 正しい `draw`（盤 2 つ・姿つき・載せ物つき）が通る／`pose` が `Float32Array` でない・`type` が知らない・`seq`・`gen` が数でない・`slot` が 0〜3 の外 は落ちる。型はスキーマから導き（`v.InferOutput`）、`RenderSettings`・`StageTokens`・`TrayDraw` と食い違わないことを型の試験で止める。`OffscreenCanvas`・`ImageBitmap` は `v.custom` で型の有無を見る（jsdom に無い型は偽の組み立てを渡す）
- [ ] 倒し方: 上の「倒し方」の表の全部の行（`ready` の前・後）
- [ ] 送り方: 上の「単体で固定する組」の全部
- [ ] 格子の鍵: `cellPx`・`plate` が違えば鍵が違う。`createFaceTextureStore` も同じ関数を使う
- [ ] 変異を足す（倒し方・送り方・契約・格子の鍵）

### Task 2: 描画器の切り出しと Worker の処理

**Files:** `apps/dice-web/src/stage/dice-renderer.ts`（新）・`use-dice-renderer.ts`・`worker-runtime.ts`・`stage-worker.ts`（新）・`use-face-textures.ts`（`ImageBitmap` を作る関数）・`tests/stage-worker-runtime.test.ts`（新）・`scripts/lib/layer-direction.mjs`（`WEB_IO_FILES`）

- [ ] `createDiceRenderer` と `createEnvironmentMap` を `dice-renderer.ts` へ移し、`canvas` の型を `HTMLCanvasElement | OffscreenCanvas` にする。`use-dice-renderer.ts` はそれを動的 import で読む（読み込みの reject は `importFailed`）。今の `stage-3d.test.tsx`・`stage-renderer-unavailable.test.ts` が緑のままを見る（`vi.mock('three')` の先が変わらないこと）
- [ ] `m4056` のパッチを新しいファイルで作り直し、`node scripts/mutation-check.mjs --id 4056` で検出を見る。`node scripts/mutation-patch-check.mjs` で全部当たる
- [ ] `createWorkerRuntime({ post, createRenderer, afterPresent })` が `handle(message)` を返す形。`stage-worker.ts` は `self.onmessage` と `afterPresent = (done) => requestAnimationFrame(() => done())` だけ（追記で rAF を 2 回待つ形に改めた）
- [ ] 赤 → 緑を 1 つずつ: `init` で描画器を作って `ready`／作れなければ `unavailable`／2 度目の `init` は前を `dispose` してから作り、受けた鍵を捨てる／`atlases` の画像からテクスチャを作る／`draw` で描いたら同じタスクで `drawn`、`afterPresent` が呼んだ後に `presented`（どちらも同じ `gen`・`seq`）。`afterPresent` の前に `presented` を返さない／組み立てが要る格子を引けないとき（主スレッドの不変条件 5 が破れた）は `failed`／`builds` は鍵ごとに覚え、`frames` に無い鍵は解く／描画で投げたら `failed` を 1 度だけ／契約に合わない通信は `failed`／文脈の喪失で `contextLost`／`dispose` で全部を解く／全部の返事に今の `gen`
- [ ] 格子の `ImageBitmap`: `createImageBitmap` に `imageOrientation: 'flipY'`・`premultiplyAlpha: 'none'` を渡すことを、偽の `createImageBitmap` で並べて固定する
- [ ] `WEB_IO_FILES` に `dice-renderer.ts`・`worker-runtime.ts`・`stage-worker.ts` を名指しで足す（**(b)**。上の表）。層の監査（`node scripts/audit-*.mjs`）で、3 本が端末 I/O の規則で緑・純粋判断のファイルが 3 本を読んでいないことを見る。
  壊して赤を見る: `render-mode.ts`（純粋判断）から `dice-renderer.ts` を読む
- [ ] 変異を足す（Worker の処理・格子）

### Task 3: Worker で描く（主スレッドの側）と字句の試験

**Files:** `apps/dice-web/src/stage/use-offscreen-stage.ts`（新）・`use-tray-rolls.ts`（`composeNow`）・`DiceStage3D.tsx`・`StageHost.tsx`（要れば知らせの受け口だけ）・`apps/dice-web/vite.config.ts`・`tests/stage-lazy-boundary.test.ts`・`tests/stage-3d-worker.test.tsx`（新）

- [ ] Worker を作る関数を注入できる形にし（既定は `() => new Worker(new URL('./stage-worker.ts', import.meta.url), { type: 'module' })`）、単体は偽の Worker（`postMessage` を記録し、返事を手で送る）で回す
- [ ] 赤 → 緑: 型があれば `data-renderer="worker"` で Worker を作ってから canvas を移す／`new Worker` が投げたら移さずに `main`／`ready` の前の `error`・`messageerror`・`unavailable`・`failed` で `terminate` して canvas を作り直して `main`／`ready` が来ないままでは倒れない（偽の時計を進めても `worker` のまま）／`ready` の後の失敗は数字の盤の知らせ／`main` の描画器の読み込みの reject で `onRenderFailed`／`main` でも作れなければ `onRendererUnavailable`／送り方（偽の Worker が `drawn` を返すまで 2 つ目を送らない・返事の後は `composeNow` の姿・格子の画像を待つ盤は空で送り、揃ったらその場で送る）／`data-painted` の行き来（`presented` で立ち、`drawn` では立たない）／`composeNow` の例外で `onRenderFailed` を 1 度だけ／品質の替えで同じ Worker に新しい世代の `init` と、次の送りで全部の載せ物／外れるときに `dispose` と `terminate`
- [ ] **StrictMode**: 同じ canvas の `transferControlToOffscreen` は 1 度しか呼べない。effect の片付けを 1 マイクロタスク遅らせ、同じ canvas で effect が走り直したら片付けを取り消す（`queueMicrotask` は `page.clock` の偽物の外）。今の StrictMode の試験（`stage-3d.test.tsx:305`）と同じ主張を Worker の道でも書く
- [ ] 置いた状態の姿は覚えの配列を使い回している（`poseOf` の `chosen.pose`）。`draw` は複製で送り、移さない（移すと覚えが空になる。単体で止める）
- [ ] `vite.config.ts` に `worker: { format: 'es' }`。ビルドの現物で Worker の束の名前を確かめ、E2E の `STAGE_WORKER_CHUNK`・`MAIN_RENDERER_CHUNK` に写す。3D の塊（`DiceStage3D-*.js`）に `THREE.WebGLRenderer` の印が残らないこと
- [ ] 字句の試験: 上の「字句の試験の書き換え」の全部（`chunkReach`・`valueReach`・例外・名指し・壊して赤）

### Task 4: E2E の書き換え

**Files:** `e2e/support/dice-stage.ts`・`e2e/specs/dice-stage.spec.ts`・`e2e/specs/dice-stage-webkit.spec.ts`（新・名前は仮）

- [ ] 上の「E2E の差し替え」の表を 1 行ずつ。補助を書き換えたら、**壊した実装で赤を見る**:
  - `trackWebglContexts`: Worker の描画器の `forceContextLoss` を外すと、20 回の試験が赤
  - `denyWebgl2`: Worker 側の拒みを外すと、「数字の盤」の試験が赤（3D が出る）
  - 包み方: `route.fulfill` で応答のヘッダーを落とす形にすると、CSP の違反の検査に頼る試験が意味を失うことを確かめる（違反を起こす字句を足して、正しい包み方では違反が出て、ヘッダーを落とすと出ないこと）
  - 描き終えの合図: `stage-worker.ts` の `afterPresent` を「すぐ呼ぶ」（`presented` を rAF を待たずに返す）に壊すと、時計を止めた 8D6（`:117`）か伏せた振りの公開の前後（`:217`）が赤になる（試しでは、重い描画で 40 回中 40 回が古い絵）。赤にならなければ、その spec に `present-race` の形の比べ（知らせの直後と 1.5 秒後が同じ）を足す
- [ ] 時計を止めた E2E の 1 本（`:117`）で、返事が時計を止めたまま届くこと・`runFor` の時間が縮むことを測る（PR 本文に前後の秒）
- [ ] `@webkit` の spec を足し、CI の `e2e-webkit` で見る（手元は sudo が要るので任せる。`AGENTS.md` の基本コマンド）
- [ ] 触った範囲: `pnpm -C e2e e2e specs/dice-stage.spec.ts --retries 0`・`--repeat-each 3`、`pnpm -C e2e test`・`typecheck`

### Task 5: 測る

- [ ] 停止の記録の道具を `e2e/fixtures/` に入れる（環境変数で入れたときだけ効く。刻みの総数を書く。`page.clock.install()` の下でも実時間で刻むことを自己テストで固定する）
- [ ] 「測り方」の 1・2 を main（道具だけを当てた手元の差分）と枝で流し、前後の表を PR 本文に載せる
- [ ] CI と手元で、Worker を起こしてから `ready` までの時間を記録する（期限は置かない。固まりの兆しの記録として PR 本文に分布を載せる）
- [ ] 1 秒あたりのコマ数を、主スレッドで描く形（main）と Worker の形で比べて PR 本文に載せる（`drawn` と `presented` を分けた効き目の記録）

## Tasks（PR 4）

### Task 6: 待ちを戻す

- [ ] 「測り方」の 3 と基準を満たすことを確かめ、`e2e/support/dice.ts`・`dice-result.ts`・`dice-layout.spec.ts` の 4 つの上限を元の値へ。#850 の本文の「(b) の表」を逆にたどる（戻すのは強める変更なので (b) ではない）
- [ ] 戻した値で `specs/dice` を 3 回・CI を 3 回

## 着手時に確かめること

- Vite 8（rolldown）で `new Worker(new URL(...), { type: 'module' })` が束になり、`/dice/assets/` の下にハッシュつきで出るか。`base: '/dice/'` の下で Worker の URL が正しいか（dev と preview と Caddy 越し。レビュー役の `vite-probe/` が `stage-worker-*.js` を出した形を出発点にする）
- three の描画器を、Worker の束と主スレッドで描くとき用の塊に分けたとき、3D の塊（`DiceStage3D-*.js`）が物理（cannon-es と three の数学の部品）だけになるか。`stage-dependency-scope.test.ts`・`stage-lazy-boundary.test.ts` の「three・cannon-es を読むのは `stage/` だけ」は変わらない
- `ImageBitmap` の格子の向きとアルファ（上の「通信の型」）。とくに札（クリスタル）の縁
- 時計を止めた画面で、Worker の返事（`message`）が届くこと（試しの `clock` では Worker が進むことは見た。返事が主スレッドで受け取られることは、舞台の形では見ていない）
- `page.route` で Worker の束を包む補助が、Caddy 越し（ハッシュつきの名前）でも効くこと。Playwright の WebKit で Worker の要求に `route` が効くかは分からない（WebKit の spec は包みを使わない）
- `OffscreenCanvas` の `webglcontextlost` が Chromium の Worker で届くこと（試しでは `isContextLost()` が真になるのは見たが、事件の受け取りは見ていない）
- Firefox 105〜113 で `{ type: 'module' }` の Worker が、同期で投げるか `error` を出すか（どちらでも `main` へ倒れる。手元に Firefox が無いので、確かめられなければ PR 本文に書く）

## Review Focus

1. 時計: Worker の束が時刻を読まず、`requestAnimationFrame` が入口の 1 か所の合図だけか。時計を止めた E2E が今と同じ主張のままか。`data-painted` の待ちが恒真になっていないか
2. 送り方: 載せ物を送る瞬間に決めているか。世代の替わりで載せ直すか。返事の後に古い姿を送っていないか。格子の画像を待つ盤に組み立てを載せていないか。`drawn` と `presented` の役目が混ざっていないか。`composeNow` が選ぶ計算を進めず、投げたら `fail()` へ行くか
3. 倒し方: 全部の経路が単体と E2E で固定されているか。移した canvas を主スレッドで使おうとする経路が無いか（`InvalidStateError`）。倒したら `terminate` しているか
4. CSP: 本番の行が変わっていない。`new Worker` の形が 1 つに閉じている。`blob:`・`eval` が増えていない。E2E の包みが CSP のヘッダーを落としていない
5. 文脈の後片付け: 品質の替え・外れるとき・StrictMode で、文脈が溜まらず、捨てた canvas に作り直さないか
6. E2E と字句の試験の書き換えが、(b) の一覧の外で弱めていないか（片方だけ拒む・数える対象が空で恒真・辿り方の広げすぎ）
7. 伏せた振り: Worker へ送る `builds` に、伏せた札の数字が入らないか（`labels` が `none` の盤は格子を作らない。今と同じ）

## 実機で確かめる項目（「確かめられなかったこと」へ回す一覧）

- GPU のある PC・スマホでの描画の滑らかさ（Worker の側の fps）と、主スレッドの停止の差
- Safari 16.4〜16.x（OffscreenCanvas はあるが WebGL2 が無い）・Firefox 105〜113（module の Worker が無い）で `main` へ倒れること
- iPhone の実機の Safari 17 以降で `worker` で描けること
