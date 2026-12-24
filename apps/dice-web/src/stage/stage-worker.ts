/**
 * 舞台の Worker の入口（ADR 0044）。端末 I/O の層。**ここは薄く保つ**: `self.onmessage` を処理（`worker-runtime.ts`）へつなぎ、
 * 「次の表示まで待つ」を `requestAnimationFrame` で渡すだけ。時刻（`performance`・`Date`）も、タイマーも、`requestAnimationFrame` の引数も読まない。
 * `requestAnimationFrame` を書いてよいのはこのファイルだけ（描き終えの合図のためにだけ使う。`tests/stage-lazy-boundary.test.ts` が見る）。
 * 主スレッドで `new Worker(new URL('./stage-worker.ts', import.meta.url), { type: 'module' })` で起こす（`use-offscreen-stage.ts`）。
 */
import { createDiceRenderer } from './dice-renderer';
import { createWorkerRuntime } from './worker-runtime';

const runtime = createWorkerRuntime({
  post: (message) => self.postMessage(message),
  createRenderer: createDiceRenderer,
  afterPresent: (done) => {
    // rAF を 2 回待つ。1 回だと、全件を並列に流した重い描画で、合図（`presented`）の直後に撮った絵が 1 コマ前のままのことがあった
    // （止めた時計の 8D6 を 12 回流して 2 回。2 回待つと 44 回中 0 回）。コンポジタが Worker の最後の絵を取り込むまでに、描画のコマがもう 1 つ要る
    requestAnimationFrame(() => requestAnimationFrame(() => done()));
  },
});

self.onmessage = (event: MessageEvent<unknown>): void => {
  runtime.handle(event.data);
};
