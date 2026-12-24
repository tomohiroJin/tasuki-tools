# ADR-0044: ダイスの 3D の舞台の描画を、同じ配信元の Worker の OffscreenCanvas へ移す

- **ステータス**: Proposed
- **関連**: #849・PR #850（待ちを延ばした手当て。本文の「真因」「残した揺れ」）・
  [`docs/adr/0039`](./0039-dice.md) 決定 4（3D は CSP を変えずに描く。この ADR が Worker の禁止の部分を改める）と追記（#725 の 2・#785）・
  憲法の原則 II（技術選定は ADR を通す）・IV（境界の型安全）・
  計画 [`2026-12-24-dice-offscreen-stage.md`](../superpowers/plans/2026-12-24-dice-offscreen-stage.md)

## 背景

**主スレッドが止まる。** GPU の無い環境（CI と手元の Playwright の headless-shell。WebGL は SwiftShader、合成もソフトウェア）では、
主スレッドの WebGL の canvas が合成のたびに読み戻され（`GLES2::ReadPixels`）、主スレッドが GPU プロセスの描画の終わりを待つ。
#850 の調査（ダイスの spec の全件）では、5 秒以上の停止が 109〜132 回・最長 13 秒あった。舞台を数字の盤にすると、0.5 秒以上の停止は 0 回だった。
#850 は E2E の待ちを 30 秒へ延ばして手当てしたが、待ちの合計が 1 本の試験の時間切れを越えうる揺れと、長さの違う待ちの揺れが残った（#850 の「残した揺れ」）。
利用者の端末でも、GPU が弱い・無効の端末では、同じ止まりで入力・幅の切り替え・シートの開け閉めが遅れうる（推測。実機では測っていない）。

**Worker の OffscreenCanvas なら止まらない（実測）。** 同じ重さの描画で、主スレッドの停止（50ms の間隔のタイマーの遅れ）を比べた。

| 試し | 描く場所 | 最長の停止 | 300ms を超えた回 |
|---|---|---|---|
| 調査役（#849。重いシェーダー・約 3fps・10 秒） | 主スレッドの canvas | 1016ms | 16 回 |
| 同 | Worker の OffscreenCanvas | 312ms | 1 回 |
| 設計役（2026-12-24。three 0.187.0 の舞台に近い場面: 透過の材質 8 個・影の地図・PMREM・画素比 2。10 秒） | 主スレッドの canvas | 3605ms | 7 回（測れたのは 7 回だけ。タイマーがほとんど回らない） |
| 同 | Worker の OffscreenCanvas | 7ms | 0 回 |

設計役の試しは、Chromium 160.0.8195.19（Playwright 1.66.0 の headless-shell）で、サーバーを立てず `context.route` で同じ配信元と本番の CSP の文字列
（`deploy/caddy/tasuki.conf:72`）を模した。同じ試しで、次も確かめた。

- three 0.187.0 の `WebGLRenderer` は、Worker の中で `OffscreenCanvas` に WebGL2 の文脈を作って描ける（`WebGL 2.0 (OpenGL ES 3.0 Chromium)`）。
  three の型の宣言も `canvas` に `HTMLCanvasElement | OffscreenCanvas` を受ける（`three/src/renderers/WebGLRenderer.js` の 158 行・3720 行）
- 同じ配信元の module の Worker（`new Worker(new URL('./worker.js', import.meta.url), { type: 'module' })`）は、本番の CSP のまま違反を出さずに動く。
  CSP に `worker-src` が無いときは `child-src` → `script-src` → `default-src` の順に倒れる（MDN「CSP: worker-src」）。本番は `script-src 'self'` なので通る
- `transferControlToOffscreen` の後の主スレッドの canvas の `getContext` は `InvalidStateError` を投げる
- `page.clock` で主スレッドの時計を止めても、Worker の `Date.now()`・`performance.now()`・`requestAnimationFrame` は進み続ける（12 秒で 12.7 秒進んだ）。**`page.clock` は Worker に届かない**

**対応する端末**（MDN の browser-compat-data の `api/OffscreenCanvas.json`・`api/HTMLCanvasElement.json`）:
`transferControlToOffscreen` は Chrome 69・Firefox 105・Safari 16.4。**OffscreenCanvas の `webgl2` の文脈は Safari 17 から**（16.4〜16.x は OffscreenCanvas はあるが WebGL2 が取れない）。

**いまの決めとの関係。** `docs/adr/0039` 決定 4 は「`wasm`・`worker`・`blob:`・`eval` を使う部品を入れない（MUST）」とし、
`apps/dice-web/tests/stage-lazy-boundary.test.ts` が `src/` の字句で `Worker` を禁じている。CSP そのものは変えなくて済むが、この禁止は改める必要がある。

## 決定

### 決定 1: 描画だけを Worker へ移す。時計・転がりの選び方・物理・DOM は主スレッドに残す

| 置き場 | 持つもの |
|---|---|
| **Worker**（`stage/stage-worker.ts` を入口にした束） | three の描画器・場面・形・環境の地図・数字のテクスチャ（主スレッドから受けた画像から作る）・文脈の喪失の受け取り。**時計を持たない**（`requestAnimationFrame`・タイマー・`performance.now`・`Date` を読まない） |
| **主スレッド** | 転がりの選び方と物理（cannon-es）・再生の時刻（`use-tray-rolls.ts` の描くループ・`requestAnimationFrame`・`performance.now`）・止まりの判定（`use-dice-clock.ts`）・区画の矩形（`slotRects`）・盤の名前の DOM・読み上げ用の数字の盤（`NumbersStage`）・トークンの読み取り・書体の待ちと数字の格子の 2D 描画 |

- 主スレッドは毎フレーム、盤ごとの姿（位置と向き）と区画の矩形を Worker へ送る。Worker は受けたフレームを描き、描き終えたことを返す
- **送るのは 1 つまで**（描き終えの返事が来るまで次を送らず、その間に来たフレームは最新の 1 つだけ持つ）。描くのが遅い端末で、待ち行列が伸びない
- 数字の格子は主スレッドが 2D の canvas に描き、`ImageBitmap` にして Worker へ移す（書体の読み込みを主スレッドの `document.fonts` のまま使う。2D の canvas は読み戻しの止まりの元ではない）
- 入力は無い（canvas は操作もフォーカスも受けない。いまの `pointer-events: none` のまま）

物理を Worker へ移さないのは、止まりの根が描画の読み戻しで物理ではないこと（#850 の調査）、
物理はすでに 1 フレーム 8ms の予算で分けてあること（`docs/adr/0039` の追記（#725 の 2）決め 3）、
そして時計を主スレッドに 1 つだけ置けば、`page.clock` で止めた E2E が今のまま意味を持つことによる（決定 3）。

### 決定 2: 倒し方は 3 段。Worker → 主スレッドの描画 → 数字の盤

1. **Worker で描く**: `HTMLCanvasElement.prototype.transferControlToOffscreen` と `Worker` の型があれば、まず Worker を使う（**型の有無だけを見て、文脈は作らない**。`docs/adr/0039` の追記（#785）と同じ理由）
2. **主スレッドで描く（今のまま）**: 型が無い・Worker の束が読めない（`error`）・Worker の中で WebGL2 が取れない（Safari 16.4〜16.x）・Worker が描画器を作れないと知らせたとき。
   移した canvas は主スレッドでもう使えないので、**canvas を作り直して**今の描画器（`createDiceRenderer`）を使う
3. **数字の盤**: 主スレッドでも描画器を作れない（今の `webgl2` の理由）。文脈の喪失（`contextLost`）・描画の例外（`importFailed`）は、どちらの描き方でも今と同じ理由で数字の盤へ戻す（描き方を替えて試し直さない）

- 1 から 2 へ倒すのは**利用者に知らせない**（見た目も読み上げも同じ）。理由の一言（`FALLBACK_NOTES`）は 3 へ倒したときだけ
- どちらで描いているかは、舞台の根の `data-renderer`（`worker` か `main`）で見分ける。値はこの 2 語だけで、出目を含まない
- 倒すかどうかの判断は純粋関数に置き、単体で 3 段の全部の組を固定する。E2E は Chromium で `worker` を、
  `transferControlToOffscreen` を消した端末で `main` を、両方の WebGL2 を拒んだ端末で数字の盤を固定する

### 決定 3: 時計は主スレッドの 1 つだけ。Worker は時計を読まない

- 再生の時刻・選び方の予算・止まりの判定は、今のまま主スレッドの `performance.now()` と `requestAnimationFrame`・`setInterval` で決める
- Worker は受けた姿を描くだけで、自分では時刻を進めない。**`page.clock` で主スレッドの時計を止めると、新しいフレームは送られず、絵は止まる**
  （時計を止めた E2E（`dice-stage.spec.ts:117`・`:176` ほか）は意味を保つ）
- Worker が時計を読まないことは、Worker の束のファイルの字句の試験で止める（`requestAnimationFrame`・`setTimeout`・`setInterval`・`performance`・`Date` の禁止）
- 描き終えを待つために、舞台の根に `data-painted`（`true` か `false`。送ったフレームを描き終えたか）を置く。
  E2E は時計を止めたまま、撮る前にこれを待つ（Node 側から読み直す待ち。ページの `requestAnimationFrame` に頼らない）

### 決定 4: 通信の型は Valibot の契約を正本にし、受ける側で検める

- 主スレッド ⇄ Worker の通信の契約は `stage/worker-protocol.ts` の Valibot のスキーマを 1 か所の正本にし、TypeScript の型はそこから導く（原則 IV・VIII）
- **受ける側（Worker の `message`・主スレッドの `message`）で `safeParse` する。** 合わなければ描画の例外と同じに扱う（Worker は「失敗」を返し、主スレッドは数字の盤へ戻す）
- 姿は `Float32Array` で送る（複製で送り、移さない。置いた状態の姿は覚えの中の配列を使い回しているため、移すと覚えが壊れる）

### 決定 5: `docs/adr/0039` 決定 4 の Worker の禁止を、この形に限って改める。CSP は変えない

- **本番の CSP の行は変えない（MUST）。** `worker-src` も足さない（`script-src 'self'` に倒れて通る）
- 許すのは、**同じ配信元の束を `new Worker(new URL('<相対の文字列>', import.meta.url), { type: 'module' })` で起こす形だけ**（MUST）。
  `blob:`・`data:`・`importScripts`・`SharedWorker`・`eval`・`new Function`・wasm は、今のまま禁じる
- `new Worker` を書いてよいファイルは 1 つ（舞台の Worker を起こす主スレッド側のファイル）。`stage-lazy-boundary.test.ts` はこれ以外の `Worker` を今のまま赤にし、
  そのファイルの引数が上の形であることを足して見る
- Worker の束は 3D の塊と同じく、動きを減らす設定・WebGL2 の型の無い端末では読み込まない。three の描画器を含む束は、Worker の束と、主スレッドで描くとき用の塊に分け、
  **1 つの端末が受け取るのはどちらか一方**にする（両方を届けない）

## 影響

- `docs/adr/0039` 決定 4 の「`worker` を使う部品を入れない」は、決定 5 の形に限って外れる。決定 4 のほか（three・cannon-es・CSP を変えない・3D は `stage/` に閉じる・遅延読み込み）は変えない。
  `docs/adr/0039` の追記（#725 の 2）決め 3 の「主スレッドの上で分け、Worker・wasm は使わない」は**物理の計算の話**で、物理は主スレッドに残るので変わらない
- **検査を弱める箇所**（`AGENTS.md` の (b)。実装の PR の本文に書く）: `stage-lazy-boundary.test.ts` の `Worker` の禁止に、1 ファイルの例外を足す。
  代わりに、そのファイルの引数の形と、Worker の束の時計の禁止を足す
- E2E の WebGL の文脈を見る所（`trackWebglContexts`・「`getContext(webgl2)` が null を返す」の 4 本・`WEBGL_lose_context` で落とす 1 本）は、
  主スレッドの `getContext` の差し替えでは Worker に届かない（`addInitScript` は Worker で走らない）。Worker の束の応答を `route` で包み、
  `OffscreenCanvas.prototype.getContext` を差し替える補助へ書き換える（Chromium で、包んだ字句が Worker の入口より先に走り、
  `page.workers()` の `evaluate` で文脈を数え・落とせることを試しで確かめた）。どの検査も、今と同じ主張を Worker の側でも主スレッドの側でも確かめる形にし、弱めない
- `e2e/specs/dice-stage.spec.ts` は WebKit の組（`@core`・`@webkit`）に入っていない。WebKit（`e2e-webkit`・iPhone 15）で Worker の描画が動くことは、`@webkit` の短い spec を足して CI で確かめる
- 3D の塊の数が変わる: 今は「three・cannon-es の印を含む js は 1 本」だが、Worker で描く端末では「物理の塊（cannon-es）と Worker の束（three）の 2 本」になる。E2E の数え方を直す（届く本の組を名指しで固定する。緩めない）
- 待ちの上限（#850 で 30 秒へ延ばした `SETTLE_TIMEOUT_MS`・`SHEET_CLOSE_TIMEOUT_MS`・`LAYOUT_FOLLOW_TIMEOUT_MS`・`settleLayout`）は、移した後に主スレッドの停止を測り、計画の基準を満たしたら元の値へ戻す（強める変更）
- 負担: 主スレッドと Worker の 2 つの描き方を持ち続ける（Safari 16.4〜16.x と、Worker の使えない端末のため）。描画器と場面のコードは両方で共有し、違うのは起こし方と通信だけにする
- 実機（GPU のある PC・スマホ）での効き目は測っていない。GPU のある端末は合成で読み戻さないので、差は小さいと見込む（推測）

### 段

計画の PR の並びのとおり、この ADR（Proposed）→ 採択（Accepted。別の PR）→ 描画器の切り出し → Worker の側と通信の契約 → 切り替えと E2E の書き換え → 待ちを戻す、の順に入れる。
