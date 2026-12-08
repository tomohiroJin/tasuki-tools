import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// 構成は apps/checkin-web と同じ形。**`globals` は落とせない**（@testing-library/react の自動
// cleanup は `afterEach` がグローバルに居るときだけ登録される。poker-web の注釈を参照）。
export default defineConfig({
  plugins: [react()],
  test: {
    include: ['tests/**/*.test.ts', 'tests/**/*.test.tsx'],
    environment: 'jsdom',
    // Node 25 以降の壊れたグローバル `localStorage` が jsdom のものを覆わないよう切る（#441）。
    execArgv: ['--no-experimental-webstorage'],
    globals: true,
    // vi.fn() の呼び出しの記録を、テストごとに消す（#499）。mockReset にしないのは、工場で付けた実装を残すため。
    clearMocks: true,
    setupFiles: ['./tests/setup.ts'],
    // userEvent で組む画面を操作するテストは、CI の実行機が混むと既定 5 秒を超える（checkin-web と同じ理由・同じ値）
    testTimeout: 20000,
  },
});
