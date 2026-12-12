/**
 * 手をかざすと持ち上がる札（`.card`・玄関の説明ページの札・checkin の手札）が、ポインタが下端のすぐ内側にあるとき、揺れ続けない（#766 の 13 回目）。
 *
 * 持ち上げる規則を、持ち上げる要素そのものの `:hover` に置くと、持ち上げた札がポインタの下から外れて戻り、また乗って持ち上がる、を繰り返して止まらない
 * （WebKit の iPhone で「element not stable」のまま 60 秒）。持ち上げは、動かない外側の要素の `:hover` で決める。
 * `.card` の外側の要素は部品の契約（`.card-slot`・`packages/ui/src/elements/card.css`）。
 *
 * **見るのは、ポインタを要素の下端から 1〜2px 内側に置いて待ったときの、要素の上端の揺れ**（持ち上がりが終わった後の 20 回で 0.5px 以内）と、持ち上がること。
 *
 * @requirements #766
 */
import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../fixtures/test';
import { chooseMethod, handCard, openCheckinTool } from '../support/checkin';
import { createRoom } from '../support/poker';

/** ポインタを `box` の下端から `inset` px 内側に置いて待ち、`sample` の上端の揺れと持ち上がりを返す。 */
async function swing(page: Page, anchor: Locator, sample: Locator, inset: number): Promise<{ range: number; lift: number; ys: string }> {
  await anchor.scrollIntoViewIfNeeded();
  await page.mouse.move(2, 2);
  await page.waitForTimeout(500);
  const rest = (await anchor.boundingBox())!;
  const restY = await sample.evaluate((el) => el.getBoundingClientRect().y);
  await page.mouse.move(rest.x + rest.width / 2, rest.y + rest.height - inset);
  const ys: number[] = [];
  for (let i = 0; i < 30; i += 1) {
    ys.push(await sample.evaluate((el) => el.getBoundingClientRect().y));
    await page.waitForTimeout(60);
  }
  const tail = ys.slice(10);
  return { range: Math.max(...tail) - Math.min(...tail), lift: restY - tail[tail.length - 1]!, ys: ys.map((y) => y.toFixed(1)).join(',') };
}

test.describe('手をかざすと持ち上がる札は、下端のすぐ内側で揺れ続けない', () => {
  test('Given poker の手札（.card） / When ポインタを札の下端の 1〜2px 内側に置いて待つ / Then 持ち上がって止まる', async ({ page }) => {
    test.setTimeout(90_000);
    await createRoom(page, 'hover-poker');
    const card = page.locator('.card-hand .card').nth(3);
    await expect(card).toBeVisible();
    await page.waitForTimeout(500);
    for (const inset of [1, 2]) {
      const r = await swing(page, card, card, inset);
      expect(r.range, `下端から ${String(inset)}px 内側の poker の札の上下の揺れ（${r.ys}）`).toBeLessThanOrEqual(0.5);
      expect(r.lift, `下端から ${String(inset)}px 内側: 手をかざすと札は持ち上がる`).toBeGreaterThan(4);
    }
  });

  // Chromium では、直す前は「下端から 1px 内側」で札が持ち上がらない（持ち上げた 2px で札がポインタの下から外れ、ホバーが外れて戻る）。これが赤
  test('Given 玄関の説明ページの札（.site-tool-card） / When ポインタを札の下端の 1〜2px 内側に置いて待つ / Then 持ち上がって止まる', async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/about/');
    const card = page.locator('.site-tool-card').first();
    await expect(card).toBeVisible();
    for (const inset of [1, 2]) {
      const r = await swing(page, card, card, inset);
      expect(r.range, `下端から ${String(inset)}px 内側の説明ページの札の上下の揺れ（${r.ys}）`).toBeLessThanOrEqual(0.5);
      expect(r.lift, `下端から ${String(inset)}px 内側: 手をかざすと札は持ち上がる`).toBeGreaterThan(0.5);
    }
  });

  test('Given checkin の手札（.hand-card・中の .hand-card-body が動く） / When ポインタを札の下端の 1〜2px 内側に置いて待つ / Then 持ち上がって止まる', async ({ page }) => {
    test.setTimeout(90_000);
    await openCheckinTool(page, 'hover-checkin');
    await chooseMethod(page, 'チェックアウト', 'ROTI（時間に見合ったか）');
    const card = handCard(page, '4');
    await expect(card).toBeVisible();
    const body = card.locator('.hand-card-body');
    await page.waitForTimeout(800);
    for (const inset of [1, 2]) {
      const r = await swing(page, card, body, inset);
      expect(r.range, `下端から ${String(inset)}px 内側の checkin の札の上下の揺れ（${r.ys}）`).toBeLessThanOrEqual(0.5);
      expect(r.lift, `下端から ${String(inset)}px 内側: 手をかざすと札は持ち上がる`).toBeGreaterThan(4);
    }
  });

  test('Given poker のチェンジの札（.ct-pick） / When ポインタを札の下端の 1〜2px 内側に置いて待つ / Then 持ち上がって止まる', async ({ page }) => {
    test.setTimeout(90_000);
    await createRoom(page, 'hover-pick');
    await page.keyboard.press('0');
    await expect(page.getByRole('button', { name: '再投票' })).toBeVisible();
    await page.keyboard.press('v');
    await expect(page.getByRole('button', { name: '票を公開する' })).toBeVisible();
    await page.keyboard.press('0');
    const table = page.getByRole('region', { name: 'トランプのポーカー' });
    const card = table.getByRole('group', { name: 'あなたの手' }).getByRole('button').nth(2);
    await expect(card).toBeVisible();
    await page.waitForTimeout(1200);
    for (const inset of [1, 2]) {
      const r = await swing(page, card, card, inset);
      expect(r.range, `下端から ${String(inset)}px 内側のチェンジの札の上下の揺れ（${r.ys}）`).toBeLessThanOrEqual(0.5);
      expect(r.lift, `下端から ${String(inset)}px 内側: 手をかざすと札は持ち上がる`).toBeGreaterThan(3);
    }
  });

  test('Given checkin のやり方の札（.method-option） / When ポインタを札の下端の 1〜2px 内側に置いて待つ / Then 持ち上がって止まる', async ({ page }) => {
    test.setTimeout(90_000);
    await openCheckinTool(page, 'hover-method');
    const option = page.locator('.method-list .method-option').first();
    await expect(option).toBeVisible();
    await page.waitForTimeout(800);
    for (const inset of [1, 2]) {
      const r = await swing(page, option, option, inset);
      expect(r.range, `下端から ${String(inset)}px 内側のやり方の札の上下の揺れ（${r.ys}）`).toBeLessThanOrEqual(0.5);
      expect(r.lift, `下端から ${String(inset)}px 内側: 手をかざすと札は持ち上がる`).toBeGreaterThan(1);
    }
  });
});
