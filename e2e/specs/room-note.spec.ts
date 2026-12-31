/**
 * ルームの「いまどこ」の一行メモ（#941・タグ無し = `local` 専用。実ルームの枠を使う）。
 *
 * ここは実ブラウザで次がつながっていることを見る。
 *
 * - A が玄関で書く → timer にいる B に見える（読み上げの欄にも入る）
 * - B が timer で直す → 玄関の A に届く
 * - 後から入った C の最初の画面（玄関）に、直した文が見える
 * - 320px でも横にはみ出さず、玄関のボタンの字は折れず、timer の詰めた見出しはボタンのぶんの段を増やさない
 * - timer の狭い幅では、見出し語が本文と同じ行の頭にあり、上の「選択画面へ戻る」と 8px 以上あく
 *
 * 規則の単体は `apps/tasuki-sync/test/room-note-handlers.test.ts`、実 WS は `live-ws.room-note.test.ts`。
 */
import { expect, test } from '../fixtures/test';
import type { Page } from '@playwright/test';
import { toolCard } from '../support/hub';

async function createHubRoom(page: Page, name: string): Promise<string> {
  await page.goto('/');
  await page.getByLabel('ルーム名').fill('いまどこの回帰');
  await page.getByLabel('あなたの名前').fill(name);
  await page.getByRole('button', { name: 'ルームを作る' }).click();
  await expect(page.getByRole('list', { name: 'ツール' })).toBeVisible();
  return page.getByLabel('参加用 URL').inputValue();
}

async function joinHub(page: Page, url: string, name: string): Promise<void> {
  await page.goto(url);
  await page.getByLabel('あなたの名前').fill(name);
  await page.getByRole('button', { name: '参加する' }).click();
  await expect(page.getByRole('list', { name: 'ツール' })).toBeVisible();
}

/** メモの本文。 */
function noteValue(page: Page) {
  return page.locator('.ui-room-note-value');
}

async function overflow(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

test.describe('ルームの「いまどこ」', () => {
  test('Given 玄関の A と timer の B / When A が書き、B が直し、C が後から入る / Then 互いに見え、C の最初の画面に直した文が出る', async ({
    page,
    openPeer,
  }) => {
    const url = await createHubRoom(page, 'あや');

    const b = await openPeer('room-note-timer');
    await joinHub(b.page, url, 'いずみ');
    await toolCard(b.page, 'TDD Mob Pro Timer').click();
    await expect(b.page.getByRole('button', { name: 'いまどこを書く' })).toBeVisible();

    await page.getByRole('button', { name: 'いまどこを書く' }).click();
    await page.getByRole('textbox', { name: 'いまどこ' }).fill('失敗時のテストを書いている');
    await page.getByRole('textbox', { name: 'いまどこ' }).press('Enter');
    await expect(noteValue(page)).toHaveText('失敗時のテストを書いている');
    await expect(noteValue(b.page)).toHaveText('失敗時のテストを書いている');
    await expect(b.page.locator('p.ui-visually-hidden[aria-live="polite"]').filter({ hasText: 'いまどこ: ' })).toHaveText(
      'いまどこ: 失敗時のテストを書いている',
    );

    await b.page.getByRole('button', { name: 'いまどこを直す' }).click();
    await b.page.getByRole('textbox', { name: 'いまどこ' }).fill('次は文言');
    await b.page.getByRole('button', { name: '保存' }).click();
    await expect(noteValue(page)).toHaveText('次は文言');

    const c = await openPeer('room-note-late');
    await joinHub(c.page, url, 'うみ');
    await expect(noteValue(c.page)).toHaveText('次は文言');
  });

  test('Given 320px の玄関と timer のセッション / When 空のメモと長いメモで見る / Then 横にはみ出さず、空なら見出しの段は増えない', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await createHubRoom(page, 'あや');
    await expect(page.getByRole('button', { name: 'いまどこを書く' })).toBeVisible();
    expect(await overflow(page), '玄関（空）の横のはみ出し').toBe(0);
    const hubStart = (await page.getByRole('button', { name: 'いまどこを書く' }).boundingBox())!;
    expect(hubStart.height, '玄関のボタンの字が折れている').toBeLessThan(60);

    await toolCard(page, 'TDD Mob Pro Timer').click();
    await page.getByRole('button', { name: 'セッションを開始' }).click();
    await expect(page.getByRole('timer')).toBeVisible();
    const start = page.getByRole('button', { name: 'いまどこを書く' });
    await expect(start).toBeVisible();
    // 詰めた見出しは 1 行のまま（書くボタンと戻るの縦の中心が揃う）
    const startBox = (await start.boundingBox())!;
    const backBox = (await page.locator('.ui-room-header .ui-page-header-back').boundingBox())!;
    expect(Math.abs(startBox.y + startBox.height / 2 - (backBox.y + backBox.height / 2))).toBeLessThan(8);

    await start.click();
    await page.getByRole('textbox', { name: 'いまどこ' }).fill('a'.repeat(80));
    await page.getByRole('textbox', { name: 'いまどこ' }).press('Enter');
    await expect(noteValue(page)).toHaveText('a'.repeat(80));
    expect(await overflow(page), 'timer（80 字）の横のはみ出し').toBe(0);

    // 見出し語の行は、ふつうの文で見る（空白の無い長い英字は、次の行へ送ってから折る）
    await page.getByRole('button', { name: 'いまどこを直す' }).click();
    await page.getByRole('textbox', { name: 'いまどこ' }).fill('ログイン失敗時のテストを書いている。次は画面の文言を直す');
    await page.getByRole('textbox', { name: 'いまどこ' }).press('Enter');
    await expect(noteValue(page)).toContainText('ログイン失敗時');
    await page.setViewportSize({ width: 390, height: 844 });
    const labelBox = (await page.locator('.ui-room-note-label').boundingBox())!;
    const valueBox = (await noteValue(page).boundingBox())!;
    expect(valueBox.y, '本文が見出し語より下の行から始まっている').toBeLessThan(labelBox.y + labelBox.height);
    const back = (await page.locator('.ui-room-header .ui-page-header-back').boundingBox())!;
    const noteBox = (await page.locator('.ui-room-note').boundingBox())!;
    expect(noteBox.y - (back.y + back.height), '戻るとメモの間が詰まっている').toBeGreaterThanOrEqual(7.5);
  });
});
