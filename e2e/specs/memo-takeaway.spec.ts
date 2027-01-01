/**
 * メモの持ち帰り（#956・EARS 18・`docs/adr/0040`）。
 *
 * - 2 人が足した分を「持ち帰りに入れる」と、玄関の持ち帰りのページで読める。名前は、選ばなければ入らない
 * - 持ち出しは入力欄より下にあり、押しても欄と一覧は動かない（位置と高さ。規則の細目は設計 §11）
 *
 * タグを付けない（`local` 専用）。
 */
import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures/test';
import { addMemo, bodyField, joinMemoTool, keywordField, memoRegion, memoRows, openMemoTool } from '../support/memo';
import { putButton } from '../support/takeaway-put';

const NAME_A = 'e2e-memo-take-a';
const NAME_B = 'e2e-memo-take-b';

/** 欄と一覧の箱（ページの座標。ページを送っても変わらない） */
async function boxes(page: Page): Promise<number[][]> {
  const targets = [keywordField(page), bodyField(page), memoRegion(page)];
  const scrollY = await page.evaluate(() => window.scrollY);
  return Promise.all(
    targets.map(async (target) => {
      const box = (await target.boundingBox())!;
      return [box.x, box.y + scrollY, box.width, box.height].map(Math.round);
    }),
  );
}

test('Given 2 人がメモを足した / When 持ち帰りに入れる / Then 玄関の持ち帰りのページで、名前の無い箇条書きを読める', async ({ page, openPeer }) => {
  const url = await openMemoTool(page, NAME_A);
  const peer = await openPeer('memo-takeaway-b');
  await joinMemoTool(peer.page, url, NAME_B);
  await addMemo(page, '認可', '確かめる');
  await expect(memoRows(peer.page)).toHaveCount(1);
  await addMemo(peer.page, '配布', '順を決める');
  await expect(memoRows(page)).toHaveCount(2);

  await putButton(page).click();
  const opened = page.waitForEvent('popup');
  await page.getByRole('link', { name: '持ち帰りを開く（新しいタブ）' }).click();
  const hub = await opened;

  const text = hub.getByRole('textbox', { name: '持ち帰る Markdown' });
  await expect(text).toHaveValue(/## メモ\n\n- 認可 … 確かめる\n- 配布 … 順を決める/);
  await expect(text).not.toHaveValue(new RegExp(NAME_A));
});

for (const viewport of [
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
]) {
  const size = `${String(viewport.width)}×${String(viewport.height)}`;

  test(`Given ${size} / When 持ち出しを押す / Then 持ち出しは入力欄より下にあり、欄と一覧は動かない`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await openMemoTool(page, NAME_A);
    await addMemo(page, '認可', '確かめる');
    const before = await boxes(page);
    const composer = (await page.locator('.memo-composer').boundingBox())!;
    const takeout = (await page.getByRole('region', { name: '持ち出し' }).boundingBox())!;
    expect(takeout.y).toBeGreaterThanOrEqual(composer.y + composer.height);
    // 画面 1 枚分の下端は、持ち出しが無い時と同じ（窓の高さ − フッター）
    const footer = await page.locator('.ui-site-footer').evaluate((el) => el.getBoundingClientRect().height);
    const first = (await page.locator('.memo-page').boundingBox())!;
    expect(Math.abs(first.height - (viewport.height - footer))).toBeLessThanOrEqual(1);

    await page.getByRole('checkbox', { name: '名前を入れる' }).check();
    await page.getByRole('button', { name: 'Markdown でコピー', exact: true }).click();
    await putButton(page).click();
    await expect(page.getByRole('button', { name: '持ち帰りに入れました', exact: true })).toBeVisible();
    expect(await boxes(page)).toEqual(before);
  });
}
