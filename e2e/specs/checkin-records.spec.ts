/**
 * Check-in Cards の端末の記録（#671・設計 §1）。札が開くとこの端末に残り、`/checkin/?view=history` で見て・コピーして・消せる。
 *
 * **タグを付けない（`local` 専用）。** 見るのは端末の保存の経路（残る・開き直しても増えない・消せる）で、本番の煙には要らない。
 * 1 人で回す（1 人のルームは札を出すと自動で開く）。ルームは 1 つだけ作る。
 * 記録の画面は**新しいタブ**で開く（同じタブで卓を離れると、ルームの接続が切れて席を外れるため）。元のタブはルームに残る。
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

  // 札の近くの道は新しいタブで開く（戻る道のルームのコードを運ぶ）。元のタブはルームに残る
  const [history] = await Promise.all([context.waitForEvent('page'), recordsLink(page).click()]);
  await expect(history).toHaveURL(/\/checkin\/\?view=history&room=/);
  await expect(history.getByRole('heading', { level: 1, name: 'この端末の記録', exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\/checkin\/\?room=/);
  await expect(recordsLink(page)).toBeVisible();
  await expect(items(history)).toHaveCount(1);
  await expect(items(history).first()).toContainText('チェックイン: 今日の天気');

  // 開くと Markdown が読むだけの欄に出る。コピーは欄の文字列と同じ
  await items(history).first().getByRole('button', { name: /の記録を開く/ }).click();
  await expect(mdField(history)).toHaveAttribute('readonly', '');
  const markdown = await mdField(history).inputValue();
  expect(markdown).toMatch(/^## チェックイン・チェックアウトの記録（\d{4}-\d{2}-\d{2} \d{2}:\d{2}）/);
  expect(markdown).toContain('### チェックイン: 今日の天気');
  expect(markdown).toContain('- 晴れ: 1 人');
  expect(markdown).toContain(`  - ${NAME}`);
  await history.evaluate(() => navigator.clipboard.writeText('コピー前'));
  await history.getByRole('button', { name: 'Markdown でコピー', exact: true }).click();
  await expect(history.getByRole('status').filter({ hasText: 'コピーしました' })).toBeVisible();
  expect(await history.evaluate(() => navigator.clipboard.readText())).toBe(markdown);

  // 再読み込みしても残る。元のタブを開き直しても増えない
  await history.reload();
  await expect(items(history)).toHaveCount(1);
  await page.reload();
  await expect(recordsLink(page)).toBeVisible();
  await history.reload();
  await expect(items(history)).toHaveCount(1);

  // 「ルームへ戻る」は玄関のルームの画面へ戻る。玄関の札から入り直せる
  await history.getByRole('link', { name: 'ルームへ戻る', exact: true }).click();
  await reenterCheckinFromHub(history);
  await history.close();

  // 次の回を開くと 2 件になる（元のタブで続ける）
  await page.getByRole('button', { name: 'もう一回', exact: true }).click();
  await playAndReveal(page, '雨');
  const [again] = await Promise.all([context.waitForEvent('page'), recordsLink(page).click()]);
  await expect(items(again)).toHaveCount(2);

  // 1 件消す（開いた記録をこの記録を消す）。消した知らせが読み上げの領域に出る
  await items(again).first().getByRole('button', { name: /の記録を開く/ }).click();
  await again.getByRole('button', { name: /^この記録を消す/ }).click();
  await expect(items(again)).toHaveCount(1);
  await expect(again.getByRole('status').filter({ hasText: '記録を消しました' })).toBeVisible();

  // すべて消す: 確かめてから。やめるなら残り、消すなら 0 件の文言になる
  await again.getByRole('button', { name: '全部消す', exact: true }).click();
  await again.getByRole('button', { name: 'やめる', exact: true }).click();
  await expect(items(again)).toHaveCount(1);
  await again.getByRole('button', { name: '全部消す', exact: true }).click();
  await again.getByRole('group').getByRole('button', { name: '全部消す', exact: true }).click();
  await expect(items(again)).toHaveCount(0);
  await expect(again.getByText('まだ記録はありません', { exact: false })).toBeVisible();

  // ルームのコードが無くても開ける（戻る道は最初の画面）
  await again.goto('/checkin/?view=history');
  await expect(again.getByRole('heading', { level: 1, name: 'この端末の記録', exact: true })).toBeVisible();
  await expect(again.getByRole('link', { name: '最初の画面へ戻る', exact: true })).toHaveAttribute('href', '/');
});
