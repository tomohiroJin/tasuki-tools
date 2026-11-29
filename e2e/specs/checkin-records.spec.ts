/**
 * Check-in Cards の端末の記録（#671・設計 §1）。札が開くとこの端末に残り、`/checkin/?view=history` で見て・コピーして・消せる。
 *
 * **タグを付けない（`local` 専用）。** 見るのは端末の保存の経路（残る・開き直しても増えない・消せる）で、本番の煙には要らない。
 * 1 人で回す（1 人のルームは札を出すと自動で開く）。ルームは 1 つだけ作る。
 */
import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures/test';
import { chooseMethod, handCard, openCheckinTool, reenterCheckinFromHub } from '../support/checkin';

const NAME = 'rec-checkin-a';

const recordsLink = (page: Page) => page.getByRole('link', { name: 'この端末の記録を見る', exact: true });
const items = (page: Page) => page.locator('li[data-record]');
const mdField = (page: Page) => page.getByRole('textbox', { name: '記録の Markdown' });

/** 1 人で札を出す。1 人のルームでは出した時点で全員が出したことになり、自動で開く */
async function playAndReveal(page: Page, card: string): Promise<void> {
  await handCard(page, card).click();
  await expect(page.getByRole('button', { name: 'Markdown でコピー', exact: true })).toBeVisible();
  await expect(recordsLink(page)).toBeVisible();
}

test('Given 札を開いた / When 記録の画面を見る / Then 1 件残り、コピーでき、開き直しても増えず、消せる（#671）', async ({ page, context }) => {
  await openCheckinTool(page, NAME);
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(page.url()).origin });
  await chooseMethod(page, 'チェックイン', '今日の天気');
  await playAndReveal(page, '晴れ');

  // 札の近くの道から記録の画面へ（戻る道のルームのコードを運ぶ）
  await recordsLink(page).click();
  await expect(page).toHaveURL(/\/checkin\/\?view=history&room=/);
  await expect(page.getByRole('heading', { level: 1, name: 'この端末の記録', exact: true })).toBeVisible();
  await expect(items(page)).toHaveCount(1);
  await expect(items(page).first()).toContainText('チェックイン: 今日の天気');

  // 開くと Markdown が読むだけの欄に出る。コピーは欄の文字列と同じ
  await items(page).first().getByRole('button', { name: /の記録を開く/ }).click();
  await expect(mdField(page)).toHaveAttribute('readonly', '');
  const markdown = await mdField(page).inputValue();
  expect(markdown).toMatch(/^## チェックイン・チェックアウトの記録（\d{4}-\d{2}-\d{2} \d{2}:\d{2}）/);
  expect(markdown).toContain('### チェックイン: 今日の天気');
  expect(markdown).toContain('- 晴れ: 1 人');
  expect(markdown).toContain(`  - ${NAME}`);
  await page.evaluate(() => navigator.clipboard.writeText('コピー前'));
  await page.getByRole('button', { name: 'Markdown でコピー', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'コピーしました' })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(markdown);

  // 再読み込みしても残る。ルームへ戻って開き直しても増えない
  await page.reload();
  await expect(items(page)).toHaveCount(1);
  // 「ルームへ戻る」は玄関のルームの画面へ戻る。玄関の札から入り直す
  await page.getByRole('link', { name: 'ルームへ戻る', exact: true }).click();
  await reenterCheckinFromHub(page);
  await expect(recordsLink(page)).toBeVisible();
  await page.reload();
  await expect(recordsLink(page)).toBeVisible();
  await recordsLink(page).click();
  await expect(items(page)).toHaveCount(1);

  // 次の回を開くと 2 件になる
  await page.getByRole('link', { name: 'ルームへ戻る', exact: true }).click();
  await reenterCheckinFromHub(page);
  await page.getByRole('button', { name: 'もう一回', exact: true }).click();
  await playAndReveal(page, '雨');
  await recordsLink(page).click();
  await expect(items(page)).toHaveCount(2);

  // 1 件消す（開いた記録をこの記録を消す）
  await items(page).first().getByRole('button', { name: /の記録を開く/ }).click();
  await page.getByRole('button', { name: 'この記録を消す', exact: true }).click();
  await expect(items(page)).toHaveCount(1);

  // すべて消す: 確かめてから。やめるなら残り、消すなら 0 件の文言になる
  await page.getByRole('button', { name: '全部消す', exact: true }).click();
  await page.getByRole('button', { name: 'やめる', exact: true }).click();
  await expect(items(page)).toHaveCount(1);
  await page.getByRole('button', { name: '全部消す', exact: true }).click();
  await page.getByRole('group').getByRole('button', { name: '全部消す', exact: true }).click();
  await expect(items(page)).toHaveCount(0);
  await expect(page.getByText('まだ記録はありません', { exact: false })).toBeVisible();

  // ルームのコードが無くても開ける（戻る道は最初の画面）
  await page.goto('/checkin/?view=history');
  await expect(page.getByRole('heading', { level: 1, name: 'この端末の記録', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: '最初の画面へ戻る', exact: true })).toHaveAttribute('href', '/');
});
