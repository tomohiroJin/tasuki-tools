/**
 * PR ごとの撮影（#806）の Playwright 設定。`e2e/screenshots/capture.shots.ts` だけを流す。
 *
 * 通常の設定（`playwright.config.ts`）を土台にして、拾う場所だけを変える。こうすると globalSetup（Caddy・同期サーバーの起動・ビルド）が
 * 同じで、撮影のために起動を別に書かずに済む。通常の `testDir`（`specs/`）に撮影の spec は無いので、`pnpm e2e` とシャードには混ざらない。
 *
 * **default export は規約の例外**（Playwright が要求する）。
 */
import { defineConfig } from '@playwright/test';
import base from './playwright.config';

export default defineConfig(base, {
  testDir: './screenshots',
  testMatch: '**/*.shots.ts',
  // 撮影は見せるだけ。流し直しで揺れを隠さず、1 回で落ちたら落ちたと見せる
  retries: 0,
  // 5 つの幅で撮り直すので、通常の 1 件より長く掛かる
  timeout: 90_000,
  use: { screenshot: 'off', video: 'off', trace: 'off' },
});
