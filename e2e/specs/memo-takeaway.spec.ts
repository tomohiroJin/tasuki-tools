/**
 * メモの持ち帰り（#956・EARS 18・`docs/adr/0040`）。
 *
 * - 2 人が足した分を「持ち帰りに入れる」と、玄関の持ち帰りのページで読める。名前は、選ばなければ入らない
 * - 持ち出しは入力欄より下にあり、押しても欄と一覧は動かない（位置と高さ。規則の細目は設計 §11）
 * - 一覧の端でさらに送っても欄は動かず、一覧の外を送れば持ち出しへ届く。画面 1 枚分の高さは、フッターの折り返しに追う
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
  // フッターが 2 行になる幅
  { width: 320, height: 800 },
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

    await page.getByRole('checkbox', { name: '書いた人の名前を入れる' }).check();
    const putTop = async () => (await putButton(page).boundingBox())!.y + (await page.evaluate(() => window.scrollY));
    const top = await putTop();
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.getByRole('button', { name: 'Markdown でコピー', exact: true }).click();
    await expect(page.getByText('コピーしました')).toBeVisible();
    expect(Math.abs((await putTop()) - top), '端数の丸めは数えない').toBeLessThan(0.5);
    await putButton(page).click();
    await expect(page.getByRole('button', { name: '持ち帰りに入れました', exact: true })).toBeVisible();
    expect(await boxes(page)).toEqual(before);
  });
}

/** 画面 1 枚分の高さと「窓 − フッター」の差 */
async function screenfulGap(page: Page): Promise<number> {
  const footer = await page.locator('.ui-site-footer').evaluate((el) => el.getBoundingClientRect().height);
  const screenful = (await page.locator('.memo-page').boundingBox())!;
  return Math.round(Math.abs(screenful.height - (page.viewportSize()!.height - footer)));
}

test('Given 幅を変える / When フッターの行数が替わる / Then 画面 1 枚分は「窓 − フッター」のまま', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openMemoTool(page, NAME_A);
  await expect.poll(() => screenfulGap(page)).toBeLessThanOrEqual(1);
  await page.setViewportSize({ width: 320, height: 800 });
  await expect.poll(() => screenfulGap(page)).toBeLessThanOrEqual(1);
});

test('Given 一覧の末尾 / When さらに下へ送る / Then 欄は動かず、一覧の外を送れば持ち出しへ届く', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openMemoTool(page, NAME_A);
  await addMemo(page, '認可', '確かめる');
  await expect(memoRows(page)).toHaveCount(1);
  const before = await boxes(page);
  const takeout = page.getByRole('region', { name: '持ち出し' });

  await memoRegion(page).hover();
  await page.mouse.wheel(0, 400);
  await memoRegion(page).focus();
  await page.keyboard.press('PageDown');
  // 送りが起きないことを見るので、起きるなら起きる時間を置く
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  expect(await boxes(page)).toEqual(before);

  await page.getByRole('heading', { level: 1 }).hover();
  await page.mouse.wheel(0, 2000);
  await expect(takeout.getByRole('button', { name: 'Markdown でコピー', exact: true })).toBeInViewport();
  await expect(putButton(page)).toBeInViewport();
});
