import { defineConfig } from 'vitest/config';

export default defineConfig({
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
  },
});
