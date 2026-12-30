/**
 * お題の一覧（#448）。2 人で一覧を作り、選んだ話題を場に出して poker まで届くことを見る。
 *
 * タグ無し（`local` 専用）: 本番に一覧の入ったお題が配られるまで `pnpm e2e:prod` に当てない。
 * 話題の文面は書体の常用の層に収まるものを使う（`topic.spec.ts` と同じ理由）。
 */
import { expect, test } from '../fixtures/test';
import { joinRoom as joinPoker } from '../support/poker';
import { joinTopicTool, openTopicTool } from '../support/topic';
import type { Locator, Page } from '@playwright/test';

const TITLES = ['リリースの手順を見直す', 'レビューを待つ時間が長い', '新しい人を受け入れる'];

const panel = (page: Page): Locator => page.getByRole('region', { name: 'お題の一覧', exact: true });
/** 一覧の行の題を、並びのとおりに。 */
const rows = (page: Page): Locator => panel(page).locator('.topic-list-title');

async function expectNoOverflow(page: Page, label: string): Promise<void> {
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), { message: `${label}（${width}）: 横に溢れる` })
      .toBe(true);
  }
}

/**
 * @requirements #448
 */
test.describe('お題の一覧', () => {
  test('Given 2 人のお題の画面と poker / When 貼る・並べ替える・場に出す / Then 全員に届き、poker に題が出る', async ({ page, openPeer, consoleWatcher }) => {
    // Given
    const inviteUrl = await openTopicTool(page, 'e2e-list-a');
    const guest = await openPeer('list-guest');
    await joinTopicTool(guest.page, inviteUrl, 'e2e-list-b');
    const poker = await openPeer('list-poker');
    await joinPoker(poker.page, inviteUrl, 'e2e-list-c');

    // When: A が 3 行を貼る
    const field = panel(page).getByLabel('足す話題');
    await field.fill(TITLES.join('\n'));
    await field.press('Enter');

    // Then: B に並ぶ
    await expect(rows(guest.page)).toHaveText(TITLES);
    await expect(field).toHaveValue('');
    await expect(field).toBeFocused();

    // When: B が 3 行目をいちばん上へ
    await panel(guest.page).getByRole('button', { name: TITLES[2]!, exact: true }).click();
    await panel(guest.page).getByRole('button', { name: 'いちばん上へ', exact: true }).click();

    // Then: A に届く
    const moved = [TITLES[2]!, TITLES[0]!, TITLES[1]!];
    await expect(rows(page)).toHaveText(moved);
    await expect(rows(guest.page)).toHaveText(moved);

    // 行を開いた形で、320 と 1280 ではみ出さない
    await expectNoOverflow(guest.page, '行を開いた一覧');

    // When: A が場に出す
    await panel(page).getByRole('button', { name: TITLES[2]!, exact: true }).click();
    await panel(page).getByRole('button', { name: '場に出す', exact: true }).click();

    // Then: poker に題が出る
    await expect(poker.page.getByRole('region', { name: 'お題', exact: true }).getByRole('heading', { level: 3, name: TITLES[2]! })).toBeVisible();
    await expectNoOverflow(page, '場に出した後');
    await expect(poker.page.getByText(/同期できていません/)).toHaveCount(0);
    await expect(guest.page.getByText(/同期できていません/)).toHaveCount(0);
    expect(consoleWatcher.errors).toEqual([]);
    expect(guest.console.errors).toEqual([]);
    expect(poker.console.errors).toEqual([]);
  });
});
