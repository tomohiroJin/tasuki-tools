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
    requestAnimationFrame(() => done());
  },
});

self.onmessage = (event: MessageEvent<unknown>): void => {
  runtime.handle(event.data);
};
