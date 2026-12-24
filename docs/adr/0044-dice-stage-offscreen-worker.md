# ADR-0044: ダイスの 3D の舞台の描画を、同じ配信元の Worker の OffscreenCanvas へ移す

- **ステータス**: Accepted（2026-12-24。PR #851 で Proposed として入れ、PR #852 で Accepted に書き換えた。`AGENTS.md` の (b)）
- **関連**: #849・PR #850（待ちを延ばした手当て。本文の「真因」「残した揺れ」）・
  [`docs/adr/0039`](./0039-dice.md) 決定 4（3D は CSP を変えずに描く）と追記（#725 の 2・#725 の 3・#785）。この ADR は 0039 の Worker の禁止の部分を改める・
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
- **Worker が描き終えてすぐ知らせても、その絵が画面に届いているとは限らない**（レビュー役の試し `present-race.mjs` の形）。描き終えの知らせの直後に撮った絵が前のフレームだった回は、
  知らせをすぐ返すと 20 回中 12 回（重さ 200）・40 回中 40 回（重さ 2000）。**描いた後に Worker の `requestAnimationFrame` を 1 回待ってから知らせると、20 回中 0 回・40 回中 0 回**
  （時計を止めても止めなくても。主スレッドの停止は最長 6ms のまま）
- ただし、その rAF を「次を送ってよい」の合図にも兼ねると、1 秒あたりのコマ数が減る（重さ 200 で 29.6 → 21.6fps）。返事を「描いた」（すぐ返す。次を送る合図）と
  「画面に届いた」（rAF の後。描き終えの印にだけ使う）の 2 つに分けると、古い絵は 20 回中 0 回・40 回中 0 回のまま、27.4fps（重さ 2000 では 3.2 → 4.2fps。すぐ返す形は 6.8fps）
- 主スレッドの時計を止めたままでも、Worker の rAF の後の返事は届く。canvas が画面の外・`visibility: hidden`・大きさ 0 でも届いた（レビュー役の試し `raf-throughput.mjs`。止めたまま 4 秒で 46 回）

**対応する端末**（MDN の browser-compat-data。`api/HTMLCanvasElement.json`・`api/OffscreenCanvas.json`・`api/Worker.json`）:

| 機能 | Chrome | Firefox | Safari |
|---|---|---|---|
| `transferControlToOffscreen` | 69 | 105 | 16.4 |
| OffscreenCanvas の `webgl2` の文脈 | — | — | 17 |
| module の Worker（`{ type: 'module' }`） | 80 | 114 | 15 |

Safari 16.4〜16.x は OffscreenCanvas はあるが WebGL2 が取れない。Firefox 105〜113 は OffscreenCanvas はあるが module の Worker が無い。

**いまの決めとの関係。** `docs/adr/0039` 決定 4 は「`wasm`・`worker`・`blob:`・`eval` を使う部品を入れない（MUST）」とし、
同じ ADR の追記（2026-12-07・#725 の 3）の「クリスタル」も「`eval`・wasm・Worker・外部の取得・`three/examples`・`three/addons` を使わない」とする（`docs/adr/0039-dice.md` 244 行）。
`apps/dice-web/tests/stage-lazy-boundary.test.ts` は `src/` の字句で `Worker` を禁じている。CSP そのものは変えなくて済むが、この 2 つの禁止は改める必要がある。

## 決定

### 決定 1: 描画だけを Worker へ移す。時計・転がりの選び方・物理・DOM は主スレッドに残す

| 置き場 | 持つもの |
|---|---|
| **Worker**（`stage/stage-worker.ts` を入口にした束） | three の描画器・場面・形・環境の地図・数字のテクスチャ（主スレッドから受けた画像から作る）・文脈の喪失の受け取り。**時刻を読まない**（決定 3） |
| **主スレッド** | 転がりの選び方と物理（cannon-es）・再生の時刻（`use-tray-rolls.ts` の描くループ・`requestAnimationFrame`・`performance.now`）・止まりの判定（`use-dice-clock.ts`）・区画の矩形（`slotRects`）・盤の名前の DOM・読み上げ用の数字の盤（`NumbersStage`）・トークンの読み取り・書体の待ちと数字の格子の 2D 描画 |

- **送るのは 1 つまで**: 主スレッドは、Worker が「描いた」（`drawn`）を返すまで次を送らない。その間に描くループが回ったら「描き直しが要る」とだけ覚える。
  返事が来たら、**その時点の時刻で姿を組み直して**送る（覚えておいた古いフレームを送らない）。描くのが遅い端末でも、待ち行列が伸びず、絵が時刻から遅れるのは 1 フレームの描画の分までになる
- 何を載せるか（盤の組み立て・数字の格子）は**送る瞬間に決める**。Worker がまだ受けていない分だけ載せ、描き直し（品質の替え）で Worker が持ち物を捨てたら、次の送りで全部を載せ直す。
  **数字の格子の画像（`createImageBitmap` は非同期）がまだ揃っていない盤は、組み立てを載せず空の盤で送る。** 画像が揃ったら描き直しを要る印にし、送れるならその場で送る。揃うまでは描き終えの印を立てない
- 数字の格子は主スレッドが 2D の canvas に描き、`ImageBitmap` にして Worker へ移す（書体の読み込みを主スレッドの `document.fonts` のまま使う）。
  three は `ImageBitmap` に `flipY`・`premultiplyAlpha` を当てない（`three/src/renderers/webgl/WebGLTextures.js` の 980〜989 行）ので、向きとアルファは `createImageBitmap` の選択肢（`imageOrientation: 'flipY'`・`premultiplyAlpha: 'none'`）で決める
- 入力は無い（canvas は操作もフォーカスも受けない。いまの `pointer-events: none` のまま）

物理を Worker へ移さないのは、止まりの根が描画の読み戻しで物理ではないこと（#850 の調査）、
物理はすでに 1 フレーム 8ms の予算で分けてあること（`docs/adr/0039` の追記（#725 の 2）決め 3）、
そして時刻を主スレッドに 1 つだけ置けば、`page.clock` で止めた E2E が今のまま意味を持つことによる（決定 3）。

### 決定 2: 倒し方は 3 段。Worker → 主スレッドの描画 → 数字の盤

1. **Worker で描く**: `Worker` と `HTMLCanvasElement.prototype.transferControlToOffscreen` の型があれば、まず Worker を使う（**型の有無だけを見て、文脈は作らない**。`docs/adr/0039` の追記（#785）と同じ理由）
2. **主スレッドで描く（今のまま）**: Worker が描画器を作れたと知らせる（`ready`）前に、次のどれかが起きたとき。
   - `new Worker` が同期で投げた（canvas を移す前に Worker を作るので、canvas はまだ使える）
   - Worker の `error`・`messageerror`（束が読めない・Firefox 105〜113 の module の Worker）
   - Worker の中で WebGL2 が取れない・描画器や環境の地図を作れない（Safari 16.4〜16.x ほか）と知らせた（`unavailable`）

   倒した時点で Worker をすぐ `terminate` する。canvas はもう移してあるので、**canvas を作り直して**今の描画器（`createDiceRenderer`）を使う。
   **`ready` が来るまでの期限では倒さない。** Worker の `init` も、文脈の作成と環境の地図のシェーダーで、込んだ GPU プロセスを待つ。期限で倒すと、この ADR が直したい込み具合のときにこそ主スレッドへ倒れ、
   同じページでは戻らない（主スレッドで作る分の時間も足される）。倒すのは、はっきりした失敗（上の 4 つ）だけにする。
   受け入れること: `ready` も失敗も返さずに黙って固まる Worker では、盤は空のまま（数字は隠した数字の盤が読み上げ、ログにも出る）。そういう固まり方が実際にあるという根拠は無い。
   E2E は `expectStage3d` の待ち（`STAGE_READY_TIMEOUT_MS`）で、固まりを赤として見る
3. **数字の盤**: 次のとき。
   - 主スレッドでも描画器を作れない（今の `webgl2` の理由）
   - 主スレッドで描くとき用の塊の読み込みに失敗した（今の `importFailed` の理由）
   - **`ready` の後**に、文脈の喪失（`contextLost`）・描画の例外・Worker の `error`・`messageerror`・契約に合わない返事のどれかが起きた（今と同じ理由。描き方を替えて試し直さない）

- 1 から 2 へ倒すのは**利用者に知らせない**（見た目も読み上げも同じ）。理由の一言（`FALLBACK_NOTES`）は 3 へ倒したときだけ
- どちらで描いているかは、舞台の根の `data-renderer`（`worker` か `main`）で見分ける。値はこの 2 語だけで、出目を含まない
- Worker への `init` のたびに世代の番号を上げ、Worker の返事は全部その番号を付ける。今の世代でない返事は捨てる（品質の替えの前の返事・倒した後に届いた返事を取り違えない）
- 倒すかどうかの判断は純粋関数に置き、単体で全部の組を固定する。E2E は Chromium で `worker` を、
  `transferControlToOffscreen` を消した端末で `main` を、両方の WebGL2 を拒んだ端末で数字の盤を固定する

### 決定 3: 時刻は主スレッドの 1 つだけ。Worker の `requestAnimationFrame` は「画面に届いた」の合図にだけ使う

- 再生の時刻・選び方の予算・止まりの判定は、今のまま主スレッドの `performance.now()` と `requestAnimationFrame`・`setInterval` で決める
- **Worker は時刻を読まない。** 受けた姿をそのまま描く。`performance`・`Date`・`setTimeout`・`setInterval` を使わない
- 例外は 1 つ: Worker は描いたらすぐ「描いた」（`drawn`）を返し、その後に自分の `requestAnimationFrame` を 1 回待って「画面に届いた」（`presented`）を返す
  （背景の実測。待たないと、知らせの直後の絵が前のフレームのことがある。待つのを次の送りの合図にも兼ねると、コマ数が減る）。
  `drawn` は送り方（次を送ってよい）にだけ、`presented` は描き終えの印にだけ使う。
  **コールバックの引数（時刻）は読まない。** `requestAnimationFrame` を書いてよいのは Worker の入口のファイル（`stage-worker.ts`）だけで、処理の側へは「次の表示まで待つ」関数として注入する
- `page.clock` で主スレッドの時計を止めると、描くループが回らず、新しい姿は送られない。絵は最後に描いた姿で止まる。Worker の `requestAnimationFrame` は `page.clock` の外なので、止めた時計の上でも描き終えの返事は届く
  （時計を止めた E2E（`dice-stage.spec.ts:117`・`:176` ほか）は意味を保つ）
- 描き終えを待てるよう、舞台の根に `data-painted`（`true` か `false`）を置く。`true` は「最後に送った姿の `presented` が来た、かつ描き直しの要りが無い、かつ待っている格子の画像が無い」。初めの値は `false` で、Worker で描く道では、`ready` の後に 1 度でも送るまで `true` にしない（固まった Worker が描き終えに見えないように）。主スレッドで描く道（`data-renderer="main"`）では `presented` が無いので、描くループが描き終え、描き直しの要りも待っている格子の画像も無いときに `true` にする。
  E2E は撮る前に、これを Node 側から読み直して待つ（ページの `requestAnimationFrame` に頼らない）
- Worker の時刻の禁止と `requestAnimationFrame` の置き場は、Worker の束の字句の試験で止める

### 決定 4: 通信の型は Valibot の契約を正本にし、受ける側で検める

- 主スレッド ⇄ Worker の通信の契約は `stage/worker-protocol.ts` の Valibot のスキーマを 1 か所の正本にし、TypeScript の型はそこから導く（原則 IV・VIII）
- **受ける側（Worker の `message`・主スレッドの `message`）で `safeParse` する。** 合わなければ、Worker は「失敗」を返し、主スレッドは決定 2 のとおりに倒す
- 姿は `Float32Array` で送る（複製で送り、移さない。置いた状態の姿は覚えの中の配列を使い回しているため、移すと覚えが壊れる）

### 決定 5: `docs/adr/0039` の Worker の禁止を、この形に限って改める。CSP は変えない

- **本番の CSP の行は変えない（MUST）。** `worker-src` も足さない（`script-src 'self'` に倒れて通る）
- 許すのは、**同じ配信元の束を `new Worker(new URL('<相対の文字列>', import.meta.url), { type: 'module' })` で起こす形だけ**（MUST）。
  `blob:`・`data:`・`importScripts`・`SharedWorker`・`eval`・`new Function`・wasm は、今のまま禁じる
- `new Worker` を書いてよいファイルは 1 つ（舞台の Worker を起こす主スレッド側のファイル）。`stage-lazy-boundary.test.ts` はこれ以外の `Worker` を今のまま赤にし、
  そのファイルの引数が上の形であることを足して見る
- Worker の束は 3D の塊と同じく、動きを減らす設定・WebGL2 の型の無い端末では読み込まない。three の描画器を含む束は、Worker の束と、主スレッドで描くとき用の塊（動的 import の先）に分ける。
  **Worker を選ばない端末（型が無い）は主スレッド用の塊だけを、Worker で描けた端末は Worker の束だけを受け取る。型だけで Worker を選び、決定 2 の 2 段目へ倒れた端末
  （Safari 16.4〜16.x・Firefox 105〜113・Worker の中で描画器を作れない端末）は、両方を受け取る**

## 影響

- `docs/adr/0039` 決定 4 の「`worker` を使う部品を入れない」と、追記（2026-12-07・#725 の 3）の「クリスタル」の「Worker を使わない」は、決定 5 の形に限って外れる。
  決定 4 のほか（three・cannon-es・CSP を変えない・3D は `stage/` に閉じる・遅延読み込み）は変えない。
  `docs/adr/0039` の追記（#725 の 2）決め 3 の「主スレッドの上で分け、Worker・wasm は使わない」は**物理の計算の話**で、物理は主スレッドに残るので変わらない
- **検査を変える箇所**（`AGENTS.md` の (b)。実装の PR の本文に、何を・なぜを書く。一覧は計画の「(b) に当たるもの」）:
  - `stage-lazy-boundary.test.ts` の `Worker` の禁止に、1 ファイルの例外を足す
  - 同じ試験の「three・cannon-es を読むファイルは `DiceStage3D.tsx` から静的に辿れる」の辿り方を、動的 import と Worker の起こし方の先まで広げる
  - E2E の `expectStageDomHidesValues` の許可の一覧に、属性を 2 つ（`data-renderer`・`data-painted`）、値の形の検査つきで足す
  - `scripts/lib/layer-direction.mjs` の `WEB_IO_FILES` に、`use` で始まらないのにブラウザの大域（canvas の事件・WebGL・Worker の `self`・`requestAnimationFrame`）に触れる 3 本を名指しで足す
  - 代わりに足す検査: `new Worker` の引数の形・Worker の束の時刻の禁止・広げた辿り方で届くファイルの名指し
- E2E の WebGL の文脈を見る所（`trackWebglContexts`・「`getContext(webgl2)` が null を返す」の 4 本・`WEBGL_lose_context` で落とす 1 本）は、
  主スレッドの `getContext` の差し替えでは Worker に届かない（`addInitScript` は Worker で走らない）。Worker の束の応答を `route` で包み、
  `OffscreenCanvas.prototype.getContext` を差し替える補助へ書き換える（Chromium で、包んだ字句が Worker の入口より先に走り、
  `page.workers()` の `evaluate` で文脈を数え・落とせることを試しで確かめた）。どの検査も、今と同じ主張を Worker の側でも主スレッドの側でも確かめる形にし、弱めない
- `e2e/specs/dice-stage.spec.ts` は WebKit の組（`@core`・`@webkit`）に入っていない。WebKit（`e2e-webkit`・iPhone 15）で Worker の描画が動くことは、`@webkit` の短い spec を足して CI で確かめる
- 3D の塊の数が変わる: 今は「three・cannon-es の印を含む js は 1 本」だが、Worker で描く端末では「物理の塊（cannon-es）と Worker の束（three）の 2 本」になる。E2E の数え方を直す（届く本の組を名指しで固定する。緩めない）
- 待ちの上限（#850 で 30 秒へ延ばした `SETTLE_TIMEOUT_MS`・`SHEET_CLOSE_TIMEOUT_MS`・`LAYOUT_FOLLOW_TIMEOUT_MS`・`settleLayout`）は、移した後に主スレッドの停止を測り、計画の基準を満たしたら元の値へ戻す（強める変更）
- 負担: 主スレッドと Worker の 2 つの描き方を持ち続ける（Safari 16.4〜16.x・Firefox 105〜113 と、Worker の使えない端末のため）。描画器と場面のコードは両方で共有し、違うのは起こし方と通信だけにする
- 描き終えの合図（Worker の `requestAnimationFrame` を 1 回待つ）は実測で決めた。仕様が保証する順序ではない。Chromium の版が変わって古い絵を撮るようになれば、E2E の絵の比べが揺れて見える
- 実機（GPU のある PC・スマホ）での効き目は測っていない。GPU のある端末は合成で読み戻さないので、差は小さいと見込む（推測）

### 段

計画の PR の並びのとおり、この ADR（Proposed）→ 採択（Accepted。別の PR）→ Worker で描く（1 本）→ 待ちを戻す、の順に入れる。

## 追記（2026-12-25・#849） — 描き終えの合図は rAF を 2 回待つ・置き場の 2 つ・data-painted の作り

- **ステータス**: Accepted（2026-12-25 起草。PR #853 のマージで採択）

> 上の決定と本文は変えない。決定 3 の「Worker の `requestAnimationFrame` を 1 回待つ」と、影響の同じ句を、実装で改めた形に置き換える。
> 影響の「WebKit で Worker の描画が動くことは、`@webkit` の短い spec を足して CI で確かめる」も、4 で置き換える。

1. **`presented` は、Worker の `requestAnimationFrame` を 2 回待ってから返す**（決定 3 の「1 回」を改める）。
   実装（Task 4）で、全件を並列に流した重い描画の下では、1 回待った合図の直後に撮った絵が 1 コマ前のままのことがあった
   （1 回待つ形で、止めた時計の 8D6 の E2E 1 本を `--repeat-each 12 --retries 0` で流し、6 件落ちた。同じ条件の別の回は 5 件落ちた。
   落ちた理由は「止まった後に時計を進めて絵が変わった」と「転がっている間に絵が動く」で、どちらも撮った絵が 1 コマ古いときの形）。
   2 回待つ形で同じ 8D6 の試験を `--repeat-each 24` で流し、24 件通った。8D6 の試験と、描き終えの合図の直後に撮る present-race の 2 本
   （Worker と主スレッド）を足して `--repeat-each 20` で流し、60 件通った。present-race の 2 本だけを `--repeat-each 6` で流し、12 件通った
   （いずれも手元の 1 台・Chromium・既定の並列）。
   `drawn`（次を送ってよい）は rAF を待たないままで、変わらない。`requestAnimationFrame` を書いてよいのは `stage-worker.ts` だけ、という決めも変わらない。
   単体の試験（`tests/stage-worker-entry.test.ts`）が「`drawn` は rAF を待たず、`presented` は 2 回目の後」を固定する。
   これも実測で決めた順序で、仕様の保証ではない（影響の同じ注記のとおり）
2. **型と鍵の置き場**: `TrayDraw` は `stage-scene.ts` に、`atlasKeyOf` は `face-atlas.ts` に置いた（計画は `use-tray-rolls.ts`・`use-face-textures.ts`）。
   Worker の束から辿れるファイルは時刻を読めない・フックを持つ層から辿ってはいけない、という層の規則（`audit-dependency-direction`・字句の試験）を満たすため。型と純粋な鍵だけで、振る舞いは変わらない
3. **`data-painted` の作りを 2 つ変えた**（決定 3 の「描き終えの印にだけ使う」は変わらない）:
   - `createMainPaint` の意味: `drew()` は無条件に真、`requested()`（描き直しの要りが立った時）が偽にする。以前は `drew(more)` が「まだ転がっているか」で決まり、
     止めた時計の下では主スレッドの道で `data-painted` が永久に偽だった。`RendererHandle.draw` が描けたかを返し、描けたときだけ `drew` を呼ぶ（描画器がまだ無い間・倒れた直後に残った止めた Worker の取っ手は、描けなかったと返す）
   - `data-painted` は React の状態にせず、根の要素の属性へ直に書く。状態の更新は遅れて描かれるので、止めた時計の上で撮る側が古い true を読みうるため。
     偽にするのは、送った・描いた同じ呼び出しの中
4. **WebKit の `@webkit` の spec は、その場の Worker で WebGL2 が作れるかで期待を分ける**（影響の「WebKit で Worker の描画が動くことを CI で確かめる」を置き換える。検査を弱める変更）。
   CI の `e2e-webkit`（Playwright の WebKit・Linux・版 2405。UA は iPhone を名乗るが iOS の WebKit ではない）では、Worker の中の `OffscreenCanvas` の `getContext` が
   `webgl2`・`webgl` とも `null` を返し、`bitmaprenderer` だけ作れた（主スレッドの `OffscreenCanvas` では `webgl2` を作れた。PR #853 の CI の記録）。
   舞台は決定 2 のとおり `ready` の前の `unavailable` で主スレッドへ倒れ、描き終えた。spec は同じ配信元の Worker の束をもう 1 つ起こして確かめ、
   作れるなら `data-renderer="worker"` とエラー 0 件を、作れないなら `data-renderer="main"`・描き終え（`data-painted="true"`）・倒れた理由の知らせ
   （Worker の中の three の `Error creating WebGL context`）だけが出ることを求める。
   **確かめられなくなったもの**: WebKit で Worker で描く道（CI でも手元でも）。実機の iPhone の Safari で Worker の中の WebGL2 が作れるかは確かめていない。
   作れなければ、iPhone では常に主スレッドの道になり、この ADR の効き目は出ない（見た目は前と同じで、Worker の束を余計に受け取り、コンソールに知らせが 1 行出る）
