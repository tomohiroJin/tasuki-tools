/**
 * 3D の舞台の 1 秒あたりのコマ数の測定（ADR 0044 の効き目の記録。#849）。**環境変数 `TASUKI_E2E_MEASURE_FILE` を入れたときだけ登録する**
 * （既定では 1 本も登録されず、CI の結果にも出ない）。主張を見る試験ではなく、測った数を JSONL へ書く道具。
 *
 * 8D6 の転がりの 2 秒間（振って 0.3 秒後から）に、描き方ごとに数える:
 * - 主スレッドの `requestAnimationFrame` の呼び出し（描くループの刻み。主スレッドで描く道では、これが描いたコマ数）
 * - Worker の道: 送った `draw`・返った `drawn`・返った `presented`（`drawn` と `presented` を分けた効き目）
 * 流し方: `TASUKI_E2E_LAG_FILE=/path/lag.jsonl TASUKI_E2E_MEASURE_FILE=/path/measure.jsonl pnpm -C e2e e2e specs/dice-stage-measure.spec.ts --workers 1 --repeat-each 5 --retries 0`
 */
import { appendFileSync } from 'node:fs';
import { expect, test } from '../fixtures/test';
import { createRoomAndOpenDice, notationInput, rollButton } from '../support/dice';
import { WORKER_STATS } from '../support/lag-probe';
import { expectStage3d, removeTransferControl, stageRoot } from '../support/dice-stage';

const MEASURE_FILE = process.env['TASUKI_E2E_MEASURE_FILE'] ?? '';
/** 数える長さ（ms） */
const WINDOW_MS = 2_000;

if (MEASURE_FILE !== '') {
  for (const mode of ['worker', 'main'] as const) {
    test(`測定: ${mode} で 8D6 が転がる ${WINDOW_MS}ms の、1 秒あたりのコマ数`, async ({ page }) => {
      // Worker の数え（`workerProbeScript`）は、fixture が `TASUKI_E2E_LAG_FILE` のあるときに付ける
      expect(process.env['TASUKI_E2E_LAG_FILE'] ?? '', 'この測定は TASUKI_E2E_LAG_FILE も要る（Worker の数えを付けるため）').not.toBe('');
      await page.addInitScript(() => {
        const original = window.requestAnimationFrame.bind(window);
        const counter = { raf: 0 };
        (globalThis as unknown as { __rafCounter: { raf: number } }).__rafCounter = counter;
        window.requestAnimationFrame = (callback: FrameRequestCallback): number =>
          original((time) => {
            counter.raf += 1;
            callback(time);
          });
      });
      if (mode === 'main') await removeTransferControl(page);
      await createRoomAndOpenDice(page, 'measure');
      await expectStage3d(page);
      await expect(stageRoot(page)).toHaveAttribute('data-renderer', mode);

      const read = () =>
        page.evaluate((statsName) => {
          const raf = (globalThis as unknown as { __rafCounter: { raf: number } }).__rafCounter.raf;
          const stats = (globalThis as unknown as Record<string, { draws: number; drawn: number; presented: number } | undefined>)[statsName];
          return { raf, draws: stats?.draws ?? 0, drawn: stats?.drawn ?? 0, presented: stats?.presented ?? 0 };
        }, WORKER_STATS);

      await notationInput(page).fill('8D6');
      await rollButton(page).click();
      await page.waitForTimeout(300);
      const before = await read();
      await page.waitForTimeout(WINDOW_MS);
      const after = await read();
      const seconds = WINDOW_MS / 1_000;
      const row = {
        kind: 'fps',
        mode,
        windowMs: WINDOW_MS,
        rafPerSec: (after.raf - before.raf) / seconds,
        drawsPerSec: (after.draws - before.draws) / seconds,
        drawnPerSec: (after.drawn - before.drawn) / seconds,
        presentedPerSec: (after.presented - before.presented) / seconds,
      };
      appendFileSync(MEASURE_FILE, `${JSON.stringify(row)}\n`);
    });
  }
}
