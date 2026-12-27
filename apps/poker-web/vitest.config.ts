import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// 画面の効果（RoomPage の自動再試行の配線など）を試せるようにするため、
// jsdom と React プラグインを入れている。判定を純粋関数へ切り出しても、
// 効果の配線そのもの（依存配列・タイマーの後始末・再接続での数え直し）は
// 描画しないと確かめられない。構成は apps/landing と同じ形にそろえてある。
//
// **`globals` は落とせない。** `@testing-library/react` の自動 cleanup は
// `afterEach` がグローバルに居るときだけ登録される。落とすと描画した DOM が
// テストをまたいで積み上がり、**「無いこと」を見る検証が前の回の残骸を拾う**
// （実測: 同じ文言を 2 回描画すると `getAllByText` が 2 を返した）。
//
// **`@testing-library/jest-dom` は入れていない。** timer-web と landing は入れて
// いるが、こちらのテストは要素の有無と文言しか見ず、独自の照合子を要さない。
export default defineConfig({
  plugins: [react()],
  test: {
    // 画面を描かない .ts は node、.tsx は jsdom で流す（jsdom を作る時間を省く。#856）。
    // DOM が要る .ts は、1 行目に `// @vitest-environment jsdom` を書く
    projects: [
      { extends: true, test: { name: 'node', environment: 'node', include: ['tests/**/*.test.ts'] } },
      { extends: true, test: { name: 'dom', environment: 'jsdom', include: ['tests/**/*.test.tsx'] } },
    ],
    // 全パッケージが並んで走ると既定の 5 秒を超える（scripts/vitest-dom-timeout.test.mjs。ほかの DOM のパッケージと同じ値）
    testTimeout: 20000,
    // Node 25 以降の壊れたグローバル `localStorage` が jsdom のものを覆わないよう切る（#441）。
    execArgv: ['--no-experimental-webstorage'],
    globals: true,
    // vi.fn() の呼び出しの記録を、テストごとに消す（#499）。この設定には restoreMocks / mockReset が無く、
    // vi.mock の工場で作った vi.fn() の記録は次のテストへ漏れる。mockClear は実装を残すので、工場の既定は残る。
    // mockReset にしないのは、mockReset が工場で後から付けた mockResolvedValue ほかを落とすため（vi.fn(impl) の impl には戻る）。
    // 注意: clearMocks は mockXxxOnce の待ち行列を消さない。*Once はそのテストの中で使い切ること。
    clearMocks: true,
    // `passWithNoTests` は外した。テストが 1 件も無い時期の名残で、
    // 残すと **include が壊れてテストが 1 件も拾われなくなっても緑**になる。
  },
});
