/**
 * ダイスの 3D の舞台を WebKit（iPhone 15）で描く短い確かめ（ADR 0044。`@webkit`）。
 *
 * `dice-stage.spec.ts` は `@core`・`@webkit` に入れない（Chromium のソフトウェア描画の WebGL2 と Worker の包みを前提にする）。
 * ここは WebKit で、**主な流れ 1 本**だけを見る: 開いて 2D6 を振ると 3D の舞台が出て、ログの行の出目と隠した数字の盤が同じで、
 * CSP の違反もコンソールのエラーも無い。
 *
 * - `data-renderer` は**緩めない**（`worker` を期待する）。Playwright の WebKit が `worker` にならなければ、期待を緩めずに理由
 *   （版・WebGL2 の可否）を調べて PR 本文に書く（`docs/superpowers/plans/2026-12-24-dice-offscreen-stage.md`）。
 * - Worker の束を包む補助（`trackWebglContexts` ほか）は使わない（WebKit の Worker の要求に `route` が効くかは分からない）。
 * - 手元は WebKit の OS の依存に sudo が要るので、CI の `e2e-webkit` が流す（`pnpm e2e:webkit`・`docs/adr/0031` の追記（#674））。
 */
import { expect, test } from '../fixtures/test';
import { closeSheets, createRoomAndOpenDice, logEntries, openLog, readEntry, roll } from '../support/dice';
import { SETTLE_TIMEOUT_MS } from '../support/dice-result';
import { expectNumbersValues, expectStage3d, stageRoot } from '../support/dice-stage';

const NAME = 'webkit-stage';

test.describe('3D の舞台は WebKit（iPhone）でも Worker で描かれる', () => {
  test('@webkit Given 開いたダイス / When 2D6 を振る / Then 3D の舞台が data-renderer=worker で出て、出目がログと同じで、CSP の違反もエラーも無い', async ({ page, consoleWatcher }) => {
    // Given / When
    await createRoomAndOpenDice(page, NAME);
    await expectStage3d(page);
    await roll(page, '2D6');
    await openLog(page);
    const entry = logEntries(page).first();
    await expect(entry).toBeVisible({ timeout: SETTLE_TIMEOUT_MS });
    const reading = await readEntry(entry);
    await closeSheets(page);

    // Then: 3D のまま、Worker の OffscreenCanvas で描く。出目は隠した数字の盤がログと同じ並びで持つ
    await expectStage3d(page);
    // TMP-DIAG（#853 の調べ。消す）: WebKit が主スレッドへ倒れた理由を CI のログへ出す
    const diag = await page.evaluate(() => {
      const probe = (make: () => unknown) => {
        try {
          return String(make() !== null);
        } catch (e) {
          return `throws: ${String(e)}`;
        }
      };
      return {
        ua: navigator.userAgent,
        worker: typeof Worker,
        offscreen: typeof OffscreenCanvas,
        transferControl: typeof (HTMLCanvasElement.prototype as { transferControlToOffscreen?: unknown }).transferControlToOffscreen,
        offscreenWebgl2: typeof OffscreenCanvas === 'undefined' ? 'n/a' : probe(() => new OffscreenCanvas(4, 4).getContext('webgl2')),
        offscreenWebgl: typeof OffscreenCanvas === 'undefined' ? 'n/a' : probe(() => new OffscreenCanvas(4, 4).getContext('webgl')),
        canvasWebgl2: probe(() => document.createElement('canvas').getContext('webgl2')),
      };
    });
    console.log(`TMP-DIAG ${JSON.stringify(diag)} messages=${JSON.stringify(consoleWatcher.messages)}`);
    // TMP-DIAG: 同じ束で Worker をもう 1 つ起こし、Worker の中で文脈が作れるかを属性ごとに見る
    const workerUrl = await page.evaluate(
      () => performance.getEntriesByType('resource').map((e) => e.name).find((n) => /stage-worker-[^/]*\.js/.test(n)) ?? null,
    );
    console.log(`TMP-DIAG workerUrl=${workerUrl} workers=${page.workers().map((w) => w.url()).join(',')}`);
    if (workerUrl !== null) {
      const spawned = page.waitForEvent('worker', { timeout: 10_000 });
      await page.evaluate((url) => {
        (window as unknown as { tmpDiagWorker: Worker }).tmpDiagWorker = new Worker(url, { type: 'module' });
      }, workerUrl);
      const w = await spawned;
      const inWorker = await w.evaluate(() => {
        const tryCtx = (type: string, attrs?: object) => {
          try {
            const ctx = new OffscreenCanvas(4, 4).getContext(type as 'webgl2', attrs as WebGLContextAttributes);
            return ctx === null ? 'null' : 'ok';
          } catch (e) {
            return `throws: ${String(e)}`;
          }
        };
        return {
          offscreen: typeof OffscreenCanvas,
          webgl2: tryCtx('webgl2'),
          webgl2Three: tryCtx('webgl2', { alpha: true, antialias: true, powerPreference: 'high-performance', depth: true, stencil: false, premultipliedAlpha: true, preserveDrawingBuffer: false, failIfMajorPerformanceCaveat: false }),
          webgl2NoAa: tryCtx('webgl2', { antialias: false }),
          webgl: tryCtx('webgl'),
          bitmaprenderer: tryCtx('bitmaprenderer'),
        };
      });
      console.log(`TMP-DIAG inWorker=${JSON.stringify(inWorker)}`);
    }
    await expect(stageRoot(page)).toHaveAttribute('data-renderer', 'worker');
    expect(reading.values, '2D6 の出目が 2 つ').toHaveLength(2);
    await expectNumbersValues(page, reading.values);
    expect(consoleWatcher.messages.filter((line) => /content security policy|\bcsp\b/i.test(line)), 'CSP の違反').toEqual([]);
    expect(consoleWatcher.errors, 'コンソールのエラー').toEqual([]);
  });
});
