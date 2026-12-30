/**
 * お題の一覧から時間割を作る（#423 段 2）。お題で出した 3 件を進行タイマーで足し、始めると 2 人目に 1 件目の題が出る。
 *
 * タグ無し（`local` 専用）: 本番に一覧の入ったお題が配られるまで `pnpm e2e:prod` に当てない。
 * **一覧を作ってから進行タイマーを開く。** 参加した時にお題が届くことも、この順で通る。
 */
import { expect, test } from '../fixtures/test';
import { dialName, joinAgendaTool, openAgendaFromHub } from '../support/agenda';
import { openTopicTool } from '../support/topic';

const TITLES = ['リリースの手順を見直す', 'レビューを待つ時間が長い', '新しい人を受け入れる'];

/**
 * @requirements #423
 */
test.describe('お題の一覧から時間割を作る', () => {
  test('Given お題の一覧に 3 件 / When 進行タイマーで足して読み込み開始する / Then 2 人目の画面に 1 件目の題が出る', async ({
    page,
    openPeer,
    consoleWatcher,
  }) => {
    // Given
    const inviteUrl = await openTopicTool(page, 'e2e-import-a');
    await page.getByRole('tab', { name: /^お題の一覧/ }).click();
    const field = page.getByRole('region', { name: 'お題の一覧', exact: true }).getByLabel('足す話題');
    await field.fill(TITLES.join('\n'));
    await field.press('Enter');
    await expect(page.getByRole('tab', { name: /^お題の一覧/ })).toHaveAccessibleName('お題の一覧 3 件');
    await page.getByRole('link', { name: '選択画面へ戻る', exact: true }).click();
    await openAgendaFromHub(page);
    const viewer = await openPeer('import-viewer');
    await joinAgendaTool(viewer.page, inviteUrl, 'e2e-import-b');

    // When: 開いて、足すボタンを二度押しする（2 回目は、ずれて来た行の操作に当たらない）
    await page.getByRole('button', { name: 'お題の一覧から足す（3 件）', exact: true }).click();
    await page.getByRole('button', { name: '3 件（15 分）を足す', exact: true }).dblclick();

    // Then
    await expect(page.getByRole('textbox', { name: 'ステップ 1 の名前' })).toHaveValue(TITLES[0]!);
    await expect(page.getByRole('textbox', { name: 'ステップ 1 の名前' })).toBeFocused();
    await expect(page.getByRole('textbox', { name: 'ステップ 3 の名前' })).toHaveValue(TITLES[2]!);
    await expect(page.getByRole('textbox', { name: 'ステップ 4 の名前' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: '元に戻す', exact: true })).toBeInViewport();

    // When
    await page.getByRole('button', { name: 'ルームに読み込む', exact: true }).click();
    await page.getByRole('button', { name: '開始', exact: true }).click();

    // Then
    await expect(dialName(viewer.page)).toHaveText(TITLES[0]!);
    expect(consoleWatcher.errors).toEqual([]);
  });
});
