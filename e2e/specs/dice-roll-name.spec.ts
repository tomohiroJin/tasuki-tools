/**
 * 名前のある保存したパターンで振ると、ログに名前が出る（#919）。`local` 専用（タグ無し）。
 *
 * 盤の描き方に依らないので、3D を待たない数字の盤で開く。パターンは端末の保存を直に置いて用意する。
 */
import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures/test';
import { createRoomAndOpenNumbersDice, joinRoomAndOpenDice, logEntries, openLog, secretCheckbox } from '../support/dice';
import { SETTLE_TIMEOUT_MS } from '../support/dice-result';
import { settleStageFirstPaint } from '../support/dice-stage';
import { parseFrames, watchWebSocketFrames } from '../support/ws-frames';

const NAME_A = 'e2e-roll-name-a';
const NAME_B = 'e2e-roll-name-b';
/** 上限（20 字）いっぱいの名前。行がはみ出さないかは、この長さで見る */
const PATTERN_NAME = '命中判定あいうえおかきくけこさしすせそた';
const ITEMS = [{ id: 'n1', name: PATTERN_NAME, spec: { terms: [{ count: 10, sides: 20, color: 'auto' }], modifier: -999 } }];

/** パターンを 1 つ保存した状態で開き、参加用 URL を返す */
async function openWithPattern(page: Page): Promise<string> {
  const inviteUrl = await createRoomAndOpenNumbersDice(page, NAME_A);
  await page.evaluate((items) => localStorage.setItem('tasuki.dice.patterns', JSON.stringify({ version: 1, items })), ITEMS);
  await page.reload();
  await settleStageFirstPaint(page);
  return inviteUrl;
}

const pressPattern = (page: Page): Promise<void> => page.locator('.dice-pattern-card').first().click();

/**
 * @requirements #919
 */
test.describe('ダイスのパターンの名前', () => {
  test('Given 2 人のルーム / When 名前のあるパターンで振る / Then 両方のログの行に名前が出る', async ({ page, openPeer }) => {
    // Given
    const inviteUrl = await openWithPattern(page);
    const peer = await openPeer('dice-name-b');
    await joinRoomAndOpenDice(peer.page, inviteUrl, NAME_B);

    // When
    await pressPattern(page);

    // Then
    for (const target of [page, peer.page]) {
      await openLog(target);
      const entry = logEntries(target).first();
      await expect(entry).toBeVisible({ timeout: SETTLE_TIMEOUT_MS });
      await expect(entry.locator('.dice-entry-name')).toHaveText(PATTERN_NAME);
    }
  });

  test('Given 2 人のルーム / When 伏せて名前のあるパターンで振る / Then 相手の画面にも受けた通信にも名前が無い', async ({ page, openPeer }) => {
    // Given: 相手が受けるフレームは、入る前から集める
    const inviteUrl = await openWithPattern(page);
    const peer = await openPeer('dice-name-b');
    const received = watchWebSocketFrames(peer.page);
    await joinRoomAndOpenDice(peer.page, inviteUrl, NAME_B);

    // When
    await secretCheckbox(page).check();
    await pressPattern(page);

    // Then: 行が出るのを待ってから、無いものを確かめる
    await openLog(peer.page);
    await expect(logEntries(peer.page).first()).toBeVisible({ timeout: SETTLE_TIMEOUT_MS });
    await expect(peer.page.locator('main'), '相手の画面に名前が無い').not.toContainText(PATTERN_NAME);
    const withRoll = received.payloads.filter((payload) => payload.includes('"rolls":[{'));
    expect(withRoll.length, '振りを載せたダイスのフレームを受けている').toBeGreaterThan(0);
    for (const payload of received.payloads) {
      const frame = parseFrames([payload])[0] as { type?: unknown } | undefined;
      if (frame?.type === 'dice') expect(payload, 'ダイスのフレームに名前が無い').not.toContain(PATTERN_NAME);
    }
  });

  for (const [width, height] of [[320, 640], [390, 844], [768, 1024], [1280, 800], [1920, 1080]] as const) {
    test(`Given ${width}px / When 20 字の名前のある行を見る / Then 行は横にはみ出さず、名前も合計も行の内側にある`, async ({ page }) => {
      // Given
      await page.setViewportSize({ width, height });
      await openWithPattern(page);

      // When
      await pressPattern(page);
      await openLog(page);
      const entry = logEntries(page).first();
      await expect(entry).toBeVisible({ timeout: SETTLE_TIMEOUT_MS });

      // Then
      const measured = await entry.evaluate((el) => {
        const row = el.getBoundingClientRect();
        const outside = ['.dice-entry-head', '.dice-entry-name', '.dice-entry-expr', '.dice-entry-total'].filter((selector) =>
          [...el.querySelector(selector)!.getClientRects()].some((box) => box.left < row.left - 0.5 || box.right > row.right + 0.5),
        );
        return { outside, overflow: el.scrollWidth - el.clientWidth };
      });
      expect(measured.outside, '行の外へ出た部分').toEqual([]);
      expect(measured.overflow, '行の横のはみ出し').toBeLessThanOrEqual(0);
    });
  }

  for (const [width, height] of [[320, 640], [390, 844], [1280, 800]] as const) {
    test(`Given ${width}px・文字 200% / When 20 字の名前のある行を見る / Then 行は横にはみ出さず、名前・式・出目・合計が重ならない`, async ({ page }) => {
      // Given
      await page.setViewportSize({ width, height });
      await openWithPattern(page);
      await page.evaluate(() => (document.documentElement.style.fontSize = '200%'));

      // When
      await pressPattern(page);
      await openLog(page);
      const entry = logEntries(page).first();
      await expect(entry).toBeVisible({ timeout: SETTLE_TIMEOUT_MS });

      // Then
      const measured = await entry.evaluate((el) => {
        const row = el.getBoundingClientRect();
        const parts = ['.dice-entry-name', '.dice-entry-expr', '.dice-entry-row', '.dice-entry-total'].map((selector) => ({
          selector,
          boxes: [...el.querySelector(selector)!.getClientRects()],
        }));
        const outside = parts.filter(({ boxes }) => boxes.some((box) => box.left < row.left - 0.5 || box.right > row.right + 0.5)).map((p) => p.selector);
        // 行の高さが詰まっていると、続く行の字の箱はわずかに重なる。低い方の半分を超える重なりだけを数える
        const covers = (a: DOMRect, b: DOMRect): boolean =>
          Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
          Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > Math.min(a.height, b.height) / 2;
        const overlaps = parts.flatMap((a, i) =>
          parts
            .slice(i + 1)
            .filter((b) => a.boxes.some((x) => b.boxes.some((y) => covers(x, y))))
            .map((b) => `${a.selector} と ${b.selector}`),
        );
        return { outside, overlaps, overflow: el.scrollWidth - el.clientWidth };
      });
      expect(measured.outside, '行の外へ出た部分').toEqual([]);
      expect(measured.overlaps, '重なった部分').toEqual([]);
      expect(measured.overflow, '行の横のはみ出し').toBeLessThanOrEqual(0);
    });
  }
});
