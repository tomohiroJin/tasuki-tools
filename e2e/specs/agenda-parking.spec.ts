/**
 * 進行タイマーの「あとで話す」置き場（#942）。`@core` ではない（本番の確かめには入れない・ルームを 1 つ足す）。
 */
import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures/test';
import { joinAgendaTool, loadSampleAndStart, openAgendaTool } from '../support/agenda';

const NAME_A = 'e2e-parking-a';
const NAME_B = 'e2e-parking-b';

const toggle = (page: Page, count: number) => page.getByRole('button', { name: `あとで話す（${count} 件）`, exact: true });
const field = (page: Page) => page.getByRole('textbox', { name: 'あとで話すことを書く', exact: true });

/** たたんだ形なら開く */
async function openParking(page: Page): Promise<void> {
  const button = page.getByRole('button', { name: /^あとで話す（\d+ 件）$/ });
  if ((await button.getAttribute('aria-expanded')) !== 'true') await button.click();
  await expect(field(page)).toBeVisible();
}

/** 「次へ」の上端の、ページの先頭からの位置（px）。欄に打つとページが送られるので、画面の中の位置では比べない */
const nextTop = (page: Page): Promise<number> =>
  page.getByRole('button', { name: '次へ', exact: true }).evaluate((el) => Math.round(el.getBoundingClientRect().top + window.scrollY));

/**
 * @requirements #942
 */
test.describe('進行タイマーの「あとで話す」が増えても操作は動かない', () => {
  for (const viewport of [
    { width: 1280, height: 800 },
    { width: 1024, height: 768 },
  ]) {
    test(`Given ${viewport.width}×${viewport.height} の進行中 / When 10 件置く / Then 「次へ」は 0 件の時と同じ位置`, async ({ page, consoleWatcher }) => {
      await page.setViewportSize(viewport);
      await openAgendaTool(page, NAME_A);
      await loadSampleAndStart(page);
      await openParking(page);
      const before = await nextTop(page);

      for (let i = 1; i <= 10; i += 1) {
        await field(page).fill(`話すこと ${i}`);
        await field(page).press('Enter');
        await expect(toggle(page, i)).toBeVisible();
      }

      expect(await nextTop(page)).toBe(before);
      expect(consoleWatcher.errors).toEqual([]);
    });
  }
});

/**
 * @requirements #942
 */
test.describe('進行タイマーの「あとで話す」は全員で同じ一覧になる', () => {
  test('Given 2 人が進行中の同じルーム / When A が置く・B が消す・A がもう一度置いてコピーする / Then 両方の画面が同じ一覧になり、Markdown に載る', async ({
    page,
    context,
    openPeer,
    consoleWatcher,
  }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const inviteUrl = await openAgendaTool(page, NAME_A);
    await loadSampleAndStart(page);
    const peer = await openPeer('parking-b');
    const b = peer.page;
    await joinAgendaTool(b, inviteUrl, NAME_B);
    await openParking(page);
    await openParking(b);

    // When / Then: A が Enter で置く → B に同じものが見える。欄は空でフォーカスは残る
    await field(page).fill('採用の話');
    await field(page).press('Enter');
    await expect(field(page)).toHaveValue('');
    await expect(field(page)).toBeFocused();
    await expect(toggle(page, 1)).toBeVisible();
    await expect(toggle(b, 1)).toBeVisible();
    await expect(b.getByRole('listitem').filter({ hasText: '採用の話' })).toBeVisible();

    // When / Then: B が消す（その場で確かめる）→ A でも消える
    await b.getByRole('button', { name: '採用の話 を消す', exact: true }).click();
    await b.getByRole('group', { name: '消しますか' }).getByRole('button', { name: '消す', exact: true }).click();
    await expect(toggle(b, 0)).toBeVisible();
    await expect(toggle(page, 0)).toBeVisible();

    // When / Then: もう一度置いてコピーする → Markdown に載る
    await field(page).fill('予算の話');
    await field(page).press('Enter');
    await expect(toggle(b, 1)).toBeVisible();
    await page.getByRole('button', { name: '一覧をコピー', exact: true }).click();
    await expect(page.getByText('コピーしました', { exact: true })).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('## あとで話す\n\n- 予算の話');

    // Then: 幅 320px でも横にはみ出さない（長い 1 件を足して確かめる）
    await field(page).fill('あ'.repeat(80));
    await field(page).press('Enter');
    await page.setViewportSize({ width: 320, height: 640 });
    await expect(toggle(page, 2)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

    expect(consoleWatcher.errors).toEqual([]);
    expect(peer.console.errors).toEqual([]);
  });
});
