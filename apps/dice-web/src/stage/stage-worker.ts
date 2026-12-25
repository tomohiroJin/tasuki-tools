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
    // （止めた時計の 8D6 の E2E 1 本を `--repeat-each 12` で流して 6 件落ちた。2 回待つと `--repeat-each 24` で 24 件通った。ADR 0044 の追記（2026-12-25）に条件を書く）。コンポジタが Worker の最後の絵を取り込むまでに、描画のコマがもう 1 つ要る
    requestAnimationFrame(() => requestAnimationFrame(() => done()));
  },
});

self.onmessage = (event: MessageEvent<unknown>): void => {
  runtime.handle(event.data);
};
