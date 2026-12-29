/**
 * ダイスのログのリセット（#909）と、「全員 / 自分」の切り替えの置き方（#910）。
 * タグを付けない（`local` 専用）。
 */
import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures/test';
import { expectTouchTargets } from '../support/a11y';
import { closeSheets, createRoomAndOpenDice, createRoomAndOpenNumbersDice, joinRoomAndOpenDice, logEntries, logRegion, openLog, roll } from '../support/dice';
import { SETTLE_TIMEOUT_MS } from '../support/dice-result';

const NAME_A = 'e2e-reset-a';
const NAME_B = 'e2e-reset-b';

const resetButton = (page: Page) => logRegion(page).getByRole('button', { name: 'リセット', exact: true });
const yesButton = (page: Page) => logRegion(page).getByRole('button', { name: 'リセットする', exact: true });
const noButton = (page: Page) => logRegion(page).getByRole('button', { name: 'やめる', exact: true });

test.describe('ダイスのログは、参加者の誰でも全員分をリセットできる', () => {
  test('Given 2 人のルームに振りが 1 件 / When 振っていない側がリセットする / Then 両方のログが空になり、押した本人にだけ知らせる', async ({ page, openPeer }) => {
    // Given
    const inviteUrl = await createRoomAndOpenDice(page, NAME_A);
    const b = (await openPeer('dice-reset-b')).page;
    await joinRoomAndOpenDice(b, inviteUrl, NAME_B);
    await roll(page, '2D6');
    await openLog(page);
    await openLog(b);
    await expect(logEntries(b)).toHaveCount(1, { timeout: SETTLE_TIMEOUT_MS });

    // When
    await resetButton(b).click();
    await yesButton(b).click();

    // Then
    await expect(logEntries(b)).toHaveCount(0);
    await expect(logEntries(page)).toHaveCount(0);
    await expect(logRegion(b).getByRole('status')).toHaveText('ログをリセットしました');
    await expect(logRegion(page).getByRole('status')).toHaveText('');
    await expect(resetButton(b)).toBeDisabled();
  });

  test('Given ほかの人の振りが転がっている / When リセットする / Then 転がっている振りは残り、止まったらログに出る', async ({ page, openPeer }) => {
    // Given
    const inviteUrl = await createRoomAndOpenDice(page, NAME_A);
    const b = (await openPeer('dice-reset-rolling')).page;
    await joinRoomAndOpenDice(b, inviteUrl, NAME_B);
    await roll(page, '1D6');
    await openLog(page);
    await expect(logEntries(page)).toHaveCount(1, { timeout: SETTLE_TIMEOUT_MS });
    await resetButton(page).click();
    // 10D6 は 5 秒ほど転がる。確かめを開いてから振り、転がっているうちに進める
    await roll(b, '10D6');

    // When
    await yesButton(page).click();

    // Then
    await expect(logEntries(page)).toHaveCount(0);
    await expect(logEntries(page)).toHaveCount(1, { timeout: SETTLE_TIMEOUT_MS });
    await expect(logEntries(page)).toContainText(NAME_B);
  });

  test('Given 振りが 1 件 / When 確かめで「やめる」 / Then ログは残り、「リセット」へ戻る', async ({ page }) => {
    // Given
    await createRoomAndOpenNumbersDice(page, NAME_A);
    await roll(page, '2D6');
    await openLog(page);
    await expect(logEntries(page)).toHaveCount(1, { timeout: SETTLE_TIMEOUT_MS });
    await resetButton(page).click();
    await expect(noButton(page)).toBeFocused();

    // When
    await noButton(page).click();

    // Then
    await expect(resetButton(page)).toBeFocused();
    await expect(logEntries(page)).toHaveCount(1);
  });
});

test.describe('動きを減らす設定でも、確かめの後のフォーカスは行き先を持つ', () => {
  test('Given 動きを減らす設定で振りが 1 件 / When 確かめを開いて Tab・「やめる」・「リセットする」 / Then 隠れた操作に止まらず、「リセット」と「全員」へ移る', async ({ page }) => {
    // Given
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await createRoomAndOpenNumbersDice(page, NAME_A);
    await roll(page, '2D6');
    await openLog(page);
    await expect(logEntries(page)).toHaveCount(1, { timeout: SETTLE_TIMEOUT_MS });

    // When / Then: 開いた直後の Tab は「リセットする」、その次は隠れた操作を飛ばす
    await resetButton(page).click();
    await expect(noButton(page)).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(yesButton(page)).toBeFocused();
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => document.activeElement?.closest('.dice-log-head') ?? null), '見出しの行の隠れた操作に止まらない').toBeNull();

    // When / Then: 「やめる」
    await noButton(page).click();
    await expect(resetButton(page)).toBeFocused();

    // When / Then: 「リセットする」
    await resetButton(page).click();
    await yesButton(page).click();
    await expect(logEntries(page)).toHaveCount(0);
    await expect(logRegion(page).getByRole('button', { name: '全員', exact: true })).toBeFocused();
  });
});

test.describe('ダイスのログの見出しの行は、どの幅でも押せて、切り替えと確かめで動かない', () => {
  test('Given 振りが 1 件 / When 幅 320・390・768・1024・1280 で測る / Then はみ出さず 44px 以上で、切り替えても確かめを開いても一覧は動かない', async ({ page }) => {
    test.setTimeout(150_000);
    // Given
    await createRoomAndOpenNumbersDice(page, NAME_A);
    await roll(page, '2D6');

    for (const width of [320, 390, 768, 1024, 1280]) {
      await closeSheets(page);
      await page.setViewportSize({ width, height: width >= 1024 ? 640 : 844 });
      await openLog(page);
      await expect(logEntries(page)).toHaveCount(1, { timeout: SETTLE_TIMEOUT_MS });
      const scope = logRegion(page).getByRole('group', { name: 'ログに出す振り' });
      const mine = scope.getByRole('button', { name: '自分', exact: true });
      const list = page.locator('.dice-log-scroll');
      const boxes = async () => ({ list: await list.boundingBox(), toggle: await mine.boundingBox() });

      // Then: はみ出さず、当たりは 44px 以上
      expect(await page.locator('.dice-log-head').evaluate((el) => el.scrollWidth - el.clientWidth), `${width}: 見出しの行が横に溢れない`).toBeLessThanOrEqual(0);
      await expectTouchTargets(page, `ダイスのログの見出し（${width}）`, 5, '.dice-log-head');
      // 100% の文字では、どの幅でも見出し・切り替え・リセットが 1 行に並ぶ
      const heading = (await logRegion(page).getByRole('heading', { name: 'ログ', exact: true }).boundingBox())!;
      const reset = (await resetButton(page).boundingBox())!;
      expect(Math.abs(heading.y + heading.height / 2 - (reset.y + reset.height / 2)), `${width}: 見出しと「リセット」が同じ行`).toBeLessThanOrEqual(3);

      // When / Then: 切り替え
      const before = await boxes();
      await mine.click();
      await expect(mine).toHaveAttribute('aria-pressed', 'true');
      await expect.poll(boxes, { message: `${width}: 切り替えで動かない` }).toEqual(before);

      // When / Then: 確かめ
      const listBefore = await list.boundingBox();
      await resetButton(page).click();
      await expect(yesButton(page)).toBeVisible();
      expect(await list.boundingBox(), `${width}: 確かめで一覧が動かない`).toEqual(listBefore);
      await noButton(page).click();
      await scope.getByRole('button', { name: '全員', exact: true }).click();
    }
  });

  /**
   * 脇の一覧を削らない。見出しの行が 131px（直す前の 1024・1280 の実測）を超えなければ、一覧の見える高さは減らない。
   */
  test('Given 振りが 1 件・広い幅 / When 見出しの行の高さを測る / Then 2 行と知らせの行に収まる', async ({ page }) => {
    // Given
    await createRoomAndOpenNumbersDice(page, NAME_A);
    await roll(page, '2D6');

    for (const [width, height] of [[1024, 640], [1280, 800]] as const) {
      await page.setViewportSize({ width, height });
      await openLog(page);
      await expect(logEntries(page)).toHaveCount(1, { timeout: SETTLE_TIMEOUT_MS });

      // When
      const head = (await page.locator('.dice-log-head').boundingBox())!;

      // Then
      expect(head.height, `${width}: 見出しの行の高さ`).toBeLessThanOrEqual(132);
    }
  });
});
