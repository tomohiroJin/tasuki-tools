import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.{ts,tsx}'],
    environment: 'jsdom',
    // 全パッケージが並んで走ると既定の 5 秒を超える（scripts/vitest-dom-timeout.test.mjs。ほかの DOM のパッケージと同じ値）
    testTimeout: 20000,
    // Node 25 以降の壊れたグローバル `localStorage` が jsdom のものを覆わないよう切る（#441）。
    execArgv: ['--no-experimental-webstorage'],
  },
});
