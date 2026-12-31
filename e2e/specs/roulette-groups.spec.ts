/**
 * 進行役ルーレットで、入る人の全員を組に分ける（#940）。
 *
 * **タグを付けない（`local` 専用）。** クリップボードの権限を使う。
 * 参加者 2 人とゲスト 2 人の 4 人をペアに分け、両方の画面で同じ組になること・もう一度で前回と違う組になること・
 * コピーした Markdown に組が並ぶことを見る。B は動きを減らす設定にする。
 */
import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures/test';
import { addRouletteGuest, joinRouletteTool, openRouletteTool } from '../support/roulette';

const NAME_A = 'grp-roulette-a';
const NAME_B = 'grp-roulette-b';

const cards = (page: Page) => page.getByRole('list', { name: '分けた組' }).locator('.roulette-groups-card');

/** 画面の組を、組ごとの名前の列で読む */
async function groupsOn(page: Page): Promise<string[][]> {
  return cards(page).evaluateAll((list) => list.map((card) => Array.from(card.querySelectorAll('li'), (li) => li.textContent ?? '')));
}

/** 2 人の並び（ペア）を、並び順に依らない文字列にする */
const pairsOf = (groups: string[][]): string[] => groups.map((g) => [...g].sort().join('+')).sort();

/**
 * @requirements #940
 */
test.describe('ルーレットで組に分ける', () => {
  test('Given 4 人 / When ペアに分けて、もう一度分ける / Then 全員の画面で同じ組になり、2 回目は前回と違い、Markdown に組が並ぶ', async ({
    page,
    openPeer,
    consoleWatcher,
  }) => {
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    const inviteUrl = await openRouletteTool(page, NAME_A);
    const peer = await openPeer('roulette-groups-b');
    await peer.page.emulateMedia({ reducedMotion: 'reduce' });
    await joinRouletteTool(peer.page, inviteUrl, NAME_B);
    await addRouletteGuest(page, 'Mika');
    await addRouletteGuest(page, 'Sora');
    await expect(peer.page.getByRole('checkbox')).toHaveCount(4);

    const mode = (p: Page) => p.getByRole('group', { name: '決め方' }).getByRole('button', { name: '組に分ける' });
    await mode(page).click();
    await expect(mode(peer.page), 'B にも決め方が届く').toHaveAttribute('aria-pressed', 'true');

    await page.getByRole('button', { name: '全員を分ける' }).click();
    await expect(cards(page)).toHaveCount(2);
    await expect(cards(peer.page)).toHaveCount(2);
    const first = await groupsOn(page);
    expect(await groupsOn(peer.page), '両方の画面で同じ組').toEqual(first);
    expect(first.flat().sort()).toEqual([NAME_A, NAME_B, 'Mika', 'Sora'].sort());

    // もう一度（分けた直後の間が過ぎるとボタンが押せる）。届くまで待ってから比べる
    await peer.page.getByRole('button', { name: 'もう一度分ける' }).click();
    await expect.poll(async () => pairsOf(await groupsOn(page)), { message: '前回と違う組' }).not.toEqual(pairsOf(first));
    const second = await groupsOn(page);
    for (const pair of pairsOf(second)) expect(pairsOf(first), '前回と同じペアが無い').not.toContain(pair);
    await expect.poll(() => groupsOn(peer.page)).toEqual(second);

    await page.getByRole('button', { name: '結果をコピー' }).click();
    const text = await page.evaluate(() => navigator.clipboard.readText());
    expect(text.split('\n').slice(2)).toEqual([
      '- 決め方：組に分ける',
      '- 組：',
      ...second.map((g, i) => `  ${i + 1}. ${g.join('、')}`),
    ]);

    // 幅 320px でも横にはみ出さない
    await page.setViewportSize({ width: 320, height: 640 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);

    expect(consoleWatcher.errors).toEqual([]);
    expect(peer.console.errors).toEqual([]);
  });
});
