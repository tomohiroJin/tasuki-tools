/**
 * ダイスの共通手順と選択子（#725）。
 *
 * **ダイスは玄関の札に載っていない**ので、ルームは玄関で作って（または招待 URL で入って）、
 * 同じ文脈のまま `/dice/?room=CODE` を直接開く。名乗りは玄関で済んでいるので、ダイスの画面は名前を聞かない。
 */
import { expect, type Locator, type Page } from '@playwright/test';

/** ダイスの画面が開いていること（公開パスと見出し）。 */
async function expectDiceOpen(page: Page): Promise<void> {
  await expect.poll(() => new URL(page.url()).pathname, { message: 'ダイスの公開パス' }).toBe('/dice/');
  await expect(page.getByRole('heading', { level: 1, name: 'ダイス', exact: true })).toBeVisible();
}

/** 参加用 URL からルームのコードを読む。 */
function roomCodeOf(inviteUrl: string): string {
  const code = new URL(inviteUrl).searchParams.get('room');
  if (code === null || code === '') throw new Error(`参加用 URL にルームのコードが無い: ${inviteUrl}`);
  return code;
}

/** 玄関でルームを作り、そのルームのダイスを直接開く。**参加用 URL** を返す。 */
export async function createRoomAndOpenDice(page: Page, name: string): Promise<string> {
  await page.goto('/');
  await page.getByLabel('あなたの名前').fill(name);
  await page.getByRole('button', { name: 'ルームを作る' }).click();
  const inviteUrl = await page.getByLabel('参加用 URL').inputValue();
  await page.goto(`/dice/?room=${encodeURIComponent(roomCodeOf(inviteUrl))}`);
  await expectDiceOpen(page);
  return inviteUrl;
}

/**
 * 参加用 URL を玄関で開いて名乗り、同じルームのダイスを直接開く。
 * **呼び出し側は必ず別の `BrowserContext` の page を渡すこと**（同じ文脈だと 1 人目として復帰する）。
 */
export async function joinRoomAndOpenDice(page: Page, inviteUrl: string, name: string): Promise<void> {
  await page.goto(inviteUrl);
  await page.getByLabel('あなたの名前').fill(name);
  await page.getByRole('button', { name: '参加する' }).click();
  await expect(page.getByRole('list', { name: 'ツール' })).toBeVisible();
  await page.goto(`/dice/?room=${encodeURIComponent(roomCodeOf(inviteUrl))}`);
  await expectDiceOpen(page);
}

/** 式の入力欄。 */
export function notationInput(page: Page): Locator {
  return page.getByLabel('式', { exact: true });
}

/** 「振る」のボタン。 */
export function rollButton(page: Page): Locator {
  return page.getByRole('button', { name: '振る', exact: true });
}

/** 「ふせて振る」のチェック。 */
export function secretCheckbox(page: Page): Locator {
  return page.getByLabel('ふせて振る', { exact: true });
}

/** 式を入れて振る。 */
export async function roll(page: Page, notation: string, options: { secret?: boolean } = {}): Promise<void> {
  await notationInput(page).fill(notation);
  if (options.secret === true) await secretCheckbox(page).check();
  await rollButton(page).click();
}

/** ログの区画（見出し「ログ」）。 */
export function logRegion(page: Page): Locator {
  return page.getByRole('region', { name: 'ログ', exact: true });
}

/** ログの行（新しい順）。 */
export function logEntries(page: Page): Locator {
  return logRegion(page).locator('.dice-entry');
}

/** ログの 1 行から読んだ値。 */
export interface EntryReading {
  readonly values: readonly number[];
  readonly modifier: number;
  readonly total: number;
}

/** ログの行から、出目・修正値・合計を読む（修正値の表記が無ければ 0）。 */
export async function readEntry(entry: Locator): Promise<EntryReading> {
  const values = (await entry.locator('.dice-entry-value').allTextContents()).map(Number);
  const totalText = (await entry.locator('.dice-entry-total').textContent()) ?? '';
  const total = /合計\s*(-?\d+)/.exec(totalText);
  if (total === null) throw new Error(`合計が読めない: ${totalText}`);
  const modifier = /^\s*([+-]\d+)/.exec(totalText);
  return { values, modifier: modifier === null ? 0 : Number(modifier[1]), total: Number(total[1]) };
}
