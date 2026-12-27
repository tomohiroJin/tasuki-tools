import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    // 既定は node。`localStorage` を使うテスト（端末側の同一性の保存。#95 S5b）は、1 行目に
    // `// @vitest-environment jsdom` を書く（#856）。WebSocket は各テストが差し替えるので、どちらの環境にも依らない。
    environment: 'node',
    // 全パッケージが並んで走ると既定の 5 秒を超える（scripts/vitest-dom-timeout.test.mjs。ほかの DOM のパッケージと同じ値）
    testTimeout: 20000,
    // Node 25 以降はグローバルの `localStorage` を既定で持ち、`--localstorage-file` が無いと
    // `undefined` を返して jsdom の `localStorage` を覆う（#441）。Web Storage を切って jsdom 側を使う。
    execArgv: ['--no-experimental-webstorage'],
  },
});
