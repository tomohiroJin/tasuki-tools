/**
 * ダイスの 3D の舞台を WebKit（iPhone 15）で描く短い確かめ（ADR 0044。`@webkit`）。
 *
 * `dice-stage.spec.ts` は `@core`・`@webkit` に入れない（Chromium のソフトウェア描画の WebGL2 と Worker の包みを前提にする）。
 * ここは WebKit で、**主な流れ 1 本**だけを、「ふつう」と、宝石・金属・石・木・骨で見る（どれも式をシェーダーへ差し込むので、組み立てに失敗すると three がコンソールへエラーを出す。#913）: 開いて 2D6 を振ると 3D の舞台が出て、ログの行の出目と隠した数字の盤が同じで、
 * CSP の違反も、余計なコンソールのエラーも無い。
 *
 * - **描き方の期待は、その場の Worker の中で WebGL2 の文脈が作れるかで分ける**（緩めない）。
 *   - 作れるなら `data-renderer="worker"`、エラーは 0 件
 *   - 作れないなら、ADR 0044 決定 2 のとおり `ready` の前の `unavailable` で主スレッドへ倒れ、`data-renderer="main"` で描き終える。
 *     出てよいエラーは、Worker の中の three が文脈を作れなかった知らせ（`Error creating WebGL context`）だけ
 *   - 2026-12-25 の CI（#853）では、Playwright の WebKit（Linux・版 2405）は Worker の中の OffscreenCanvas で `webgl2`・`webgl` とも
 *     `null` を返した（`bitmaprenderer` だけ作れる。主スレッドの OffscreenCanvas では `webgl2` を作れる）。実機の Safari で同じかは確かめていない
 * - 確かめ方: 同じ配信元の Worker の束をもう 1 つ起こし、Playwright の `Worker.evaluate` で、その Worker の中の `OffscreenCanvas` に
 *   `getContext('webgl2')` を呼ぶ（確かめたら止める）。舞台の Worker とは別の実体なので、舞台の文脈には触れない
 * - Worker の束を包む補助（`trackWebglContexts` ほか）は使わない（WebKit の Worker の要求に `route` が効くかは分からない）。
 * - 手元は WebKit の OS の依存に sudo が要るので、CI の `e2e-webkit` が流す（`pnpm e2e:webkit`・`docs/adr/0031` の追記（#674））。
 */
import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures/test';
import { closeSheets, createRoomAndOpenDice, logEntries, openLog, openPanel, readEntry, roll } from '../support/dice';
import { SETTLE_TIMEOUT_MS } from '../support/dice-result';
import { expectNumbersValues, expectPainted, expectStage3d, stageRoot } from '../support/dice-stage';

const NAME = 'webkit-stage';

/** Worker の中の three が文脈を作れなかったときの知らせ（倒れる道でだけ許す） */
const WORKER_CONTEXT_FAILURE = /THREE\.WebGLRenderer: .*Error creating WebGL context/;

/** 舞台の Worker の束と同じものをもう 1 つ起こし、その Worker の中の OffscreenCanvas で WebGL2 の文脈が作れるかを返す */
async function workerCanCreateWebgl2(page: Page): Promise<boolean> {
  const url = await page.evaluate(
    () => performance.getEntriesByType('resource').map((entry) => entry.name).find((name) => /\/stage-worker-[^/]*\.js$/.test(name)) ?? null,
  );
  expect(url, '舞台の Worker の束を読んだ').not.toBeNull();
  const spawned = page.waitForEvent('worker', { predicate: (w) => w.url() === url });
  await page.evaluate((src) => {
    (window as unknown as { __probeWorker?: Worker }).__probeWorker = new Worker(src, { type: 'module' });
  }, url as string);
  const worker = await spawned;
  const can = await worker.evaluate(() => new OffscreenCanvas(4, 4).getContext('webgl2') !== null);
  await page.evaluate(() => (window as unknown as { __probeWorker?: Worker }).__probeWorker?.terminate());
  return can;
}

test.describe('3D の舞台は WebKit（iPhone）でも、Worker で描けるなら Worker で、描けないなら主スレッドで描かれる', () => {
  for (const [material, name] of [['standard', 'ふつう'], ['gem', '宝石'], ['metal', '金属'], ['stone', '石'], ['wood', '木'], ['bone', '骨']] as const) {
    test(`@webkit Given ${name}で開いたダイス / When 2D6 を振る / Then 3D の舞台がその場で描ける道（Worker か主スレッド）で出て、出目がログと同じで、CSP の違反も余計なエラーも無い`, async ({
      page,
      consoleWatcher,
    }) => {
      // Given / When
      await createRoomAndOpenDice(page, NAME);
      await expectStage3d(page);
      await openPanel(page);
      await page.getByLabel('ダイスの見た目').selectOption(material);
      await expect(stageRoot(page)).toHaveAttribute('data-material', material);
      await closeSheets(page);
      await roll(page, '2D6');
      await openLog(page);
      const entry = logEntries(page).first();
      await expect(entry).toBeVisible({ timeout: SETTLE_TIMEOUT_MS });
      const reading = await readEntry(entry);
      await closeSheets(page);

      // Then: 3D のまま描き終える。描き方は、Worker の中で WebGL2 が作れるかで決まる
      await expectStage3d(page);
      await expectPainted(page);
      const workerWebgl2 = await workerCanCreateWebgl2(page);
      test.info().annotations.push({ type: 'worker-webgl2', description: String(workerWebgl2) });
      await expect(stageRoot(page)).toHaveAttribute('data-renderer', workerWebgl2 ? 'worker' : 'main');

      expect(reading.values, '2D6 の出目が 2 つ').toHaveLength(2);
      await expectNumbersValues(page, reading.values);
      expect(consoleWatcher.messages.filter((line) => /content security policy|\bcsp\b/i.test(line)), 'CSP の違反').toEqual([]);
      if (workerWebgl2) {
        expect(consoleWatcher.errors, 'コンソールのエラー').toEqual([]);
      } else {
        // 倒れた理由の知らせは、少なくとも 1 つ出ている。それ以外のエラーは無い
        expect(consoleWatcher.errors.some((line) => WORKER_CONTEXT_FAILURE.test(line)), 'Worker の中で文脈を作れなかった知らせ').toBe(true);
        expect(consoleWatcher.errors.filter((line) => !WORKER_CONTEXT_FAILURE.test(line)), 'ほかのコンソールのエラー').toEqual([]);
      }
    });
  }
});
