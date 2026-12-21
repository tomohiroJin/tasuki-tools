/**
 * PR ごとの撮影（#806）。触ったアプリの主な状態を、DoD の幅（`BLOCK_WIDTHS`）で撮って画像にする。
 *
 * - **見せるためだけに撮る。合否に使わない**（ADR 0035 決定 4）。画素は比べない。画像が撮れれば緑
 * - **通常の `pnpm e2e` には混ざらない。** 通常の設定の `testDir` は `specs/`。ここは `playwright.screenshots.config.ts`
 *   （`pnpm --filter @tasuki/e2e e2e:screens`）だけが拾う。サーバーの起動も同じ globalSetup を使う
 * - 撮るアプリは `TASUKI_SHOT_APPS`（カンマ区切り・既定は全部）。出力先は `TASUKI_SHOT_DIR`（リポジトリの根からの相対。既定は test-results の下）
 * - 画像は `<出力先>/<アプリ>/<状態>-<幅>.png`。表は `targets.json`、着き方は `openers.ts`
 */
import path from 'node:path';
import { mkdirSync } from 'node:fs';
import { test } from '../fixtures/test';
import { TEST_RESULTS_DIR, REPO_ROOT } from '../harness/paths';
import { settleFiniteAnimations } from '../support/a11y';
import { BLOCK_WIDTHS } from '../support/block-gaps';
import { OPENERS } from './openers';
import { loadScreenTargets, resolveShotApps } from './targets';

const SHOT_HEIGHT = 900;
const outDir = process.env['TASUKI_SHOT_DIR']
  ? path.resolve(REPO_ROOT, process.env['TASUKI_SHOT_DIR'])
  : path.join(TEST_RESULTS_DIR, 'screens');
const known = loadScreenTargets().apps.map((a) => a.app);

for (const app of resolveShotApps(process.env, known)) {
  for (const { state, open } of OPENERS[app] ?? []) {
    test(`${app}/${state} を主な幅で撮る`, async ({ page }) => {
      // 1 度開いて、幅だけを変えて撮る（幅ごとに開き直さない。並びの切り替わりも見える）
      await page.setViewportSize({ width: BLOCK_WIDTHS[0], height: SHOT_HEIGHT });
      await open(page);
      mkdirSync(path.join(outDir, app), { recursive: true });
      // ポインタの下の札が浮き上がった状態を撮らない
      await page.mouse.move(0, 0);
      for (const width of BLOCK_WIDTHS) {
        await page.setViewportSize({ width, height: SHOT_HEIGHT });
        await settleFiniteAnimations(page);
        await page.screenshot({ path: path.join(outDir, app, `${state}-${String(width)}.png`), fullPage: true });
      }
    });
  }
}
