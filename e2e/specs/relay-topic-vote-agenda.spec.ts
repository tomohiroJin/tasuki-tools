/**
 * お題 → 投票 → お題 → 進行タイマーの受け渡し（#423 段 3b）。お題の一覧を候補にして持ち票で投票し、
 * 開票した順を一覧へ戻すと、票数が行に出て、進行タイマーの 1 件目が一番多かった題になる。
 *
 * タグ無し（`local` 専用）: 本番に順を戻せる投票が配られるまで `pnpm e2e:prod` に当てない。
 */
import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../fixtures/test';
import { dialName, openAgendaFromHub } from '../support/agenda';
import { toolCard } from '../support/hub';
import { openTopicTool } from '../support/topic';
import { joinVoteTool, openForm } from '../support/vote';

const [LOW, MIDDLE, TOP] = ['リリースの手順を見直す', 'レビューを待つ時間が長い', '新しい人を受け入れる'] as const;

const plus = (page: Page, option: string): Locator => page.getByRole('button', { name: `${option}に 1 票足す`, exact: true });
const back = (page: Page): Locator => page.getByRole('link', { name: '選択画面へ戻る', exact: true });

/** 1 人の持ち票 3 票を、3 件目に 2 票・2 件目に 1 票入れる */
async function castDots(page: Page): Promise<void> {
  await plus(page, TOP).click();
  await plus(page, TOP).click();
  await plus(page, MIDDLE).click();
  await page.getByRole('button', { name: '入れる', exact: true }).click();
  await expect(page.locator('.vote-done')).toHaveText('入れました');
}

/**
 * @requirements #423
 */
test.describe('お題の一覧を投票で並べ替えて、時間割にする', () => {
  test('Given 一覧に 3 件・2 人 / When 候補にして投票し、順を戻して時間割にする / Then 一番多かった題が先頭で始まる', async ({
    page,
    openPeer,
    consoleWatcher,
  }) => {
    // Given
    const inviteUrl = await openTopicTool(page, 'e2e-relay-a');
    await page.getByRole('tab', { name: /^お題の一覧/ }).click();
    const field = page.getByRole('region', { name: 'お題の一覧', exact: true }).getByLabel('足す話題');
    await field.fill([LOW, MIDDLE, TOP].join('\n'));
    await field.press('Enter');
    await expect(page.getByRole('tab', { name: /^お題の一覧/ })).toHaveAccessibleName('お題の一覧 3 件');
    await back(page).click();
    await toolCard(page, 'Quick Vote').click();
    const peer = await openPeer('relay-b');
    const b = peer.page;
    await joinVoteTool(b, inviteUrl, 'e2e-relay-b');

    // When: 一覧を候補にして始める（選び方は持ち票になる）
    await page.getByRole('button', { name: 'お題の一覧を候補にする（3 件）', exact: true }).click();
    await expect(openForm(page).getByRole('textbox', { name: '候補 3', exact: true })).toHaveValue(TOP);
    await openForm(page).getByRole('button', { name: '始める', exact: true }).click();
    await castDots(page);
    await castDots(b);
    await page.getByRole('button', { name: '開票する', exact: true }).click();
    await page.getByRole('button', { name: 'この順をお題の一覧に戻す', exact: true }).click();

    // Then: 両方の画面に、戻したことと一覧への行き方が出る
    for (const p of [page, b]) {
      await expect(p.getByText('お題の一覧をこの順にしました', { exact: true })).toBeVisible();
      await expect(p.getByRole('link', { name: 'お題の一覧を見る', exact: true })).toBeVisible();
    }

    // Then: お題の一覧が票の順になり、票数が付く
    await b.getByRole('link', { name: 'お題の一覧を見る', exact: true }).click();
    // タブを押さずに、一覧の面が開いている
    await expect(b.getByRole('tab', { name: /^お題の一覧/ })).toHaveAttribute('aria-selected', 'true');
    const list = b.getByRole('region', { name: 'お題の一覧', exact: true });
    // 行の名前は「題、N 票」（ブラウザは区切りの前後に空きを足す）
    const rows = list.getByRole('button', { name: /、 ?\d+ 票$/ });
    await expect(rows).toHaveCount(3);
    for (const [i, [title, votes]] of ([[TOP, 4], [MIDDLE, 2], [LOW, 0]] as const).entries()) {
      await expect(rows.nth(i)).toHaveAccessibleName(new RegExp(`^${title} ?、 ?${String(votes)} 票$`));
    }

    // When: 時間割に足して始める
    await back(page).click();
    await openAgendaFromHub(page);
    await page.getByRole('button', { name: 'お題の一覧から足す（3 件）', exact: true }).click();
    await page.getByRole('button', { name: '3 件（15 分）を足す', exact: true }).click();
    await page.getByRole('button', { name: 'ルームに読み込む', exact: true }).click();
    await page.getByRole('button', { name: '開始', exact: true }).click();

    // Then
    await expect(dialName(page)).toHaveText(TOP);
    expect(consoleWatcher.errors).toEqual([]);
  });

  test('Given 一覧を候補にして、候補を 1 つ足した / When 足した候補を最多にして順を戻す / Then 入れていない候補の名前が出る', async ({
    page,
    consoleWatcher,
  }) => {
    const added = '投票で足した話';
    await openTopicTool(page, 'e2e-relay-a');
    await page.getByRole('tab', { name: /^お題の一覧/ }).click();
    const field = page.getByRole('region', { name: 'お題の一覧', exact: true }).getByLabel('足す話題');
    await field.fill([LOW, MIDDLE].join('\n'));
    await field.press('Enter');
    await expect(page.getByRole('tab', { name: /^お題の一覧/ })).toHaveAccessibleName('お題の一覧 2 件');
    await back(page).click();
    await toolCard(page, 'Quick Vote').click();

    await page.getByRole('button', { name: 'お題の一覧を候補にする（2 件）', exact: true }).click();
    await openForm(page).getByRole('button', { name: '候補を足す', exact: true }).click();
    await openForm(page).getByRole('textbox', { name: '候補 3', exact: true }).fill(added);
    await openForm(page).getByRole('button', { name: '始める', exact: true }).click();
    await plus(page, added).click();
    await plus(page, added).click();
    await plus(page, MIDDLE).click();
    await page.getByRole('button', { name: '入れる', exact: true }).click();
    await page.getByRole('button', { name: '開票する', exact: true }).click();
    await page.getByRole('button', { name: 'この順をお題の一覧に戻す', exact: true }).click();

    await expect(page.getByText('お題の一覧をこの順にしました', { exact: true })).toBeVisible();
    await expect(page.getByText(`一覧に無い 1 件: ${added}`, { exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: '進行タイマーで時間割を作る', exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: 'お題の一覧に足す', exact: true })).toBeVisible();
    expect(consoleWatcher.errors).toEqual([]);
  });

  test('Given 順を戻して票数の付いた一覧 / When 全部消して「元に戻す」 / Then 順も票数も戻る', async ({ page, openPeer, consoleWatcher }) => {
    const inviteUrl = await openTopicTool(page, 'e2e-relay-a');
    await page.getByRole('tab', { name: /^お題の一覧/ }).click();
    const panel = page.getByRole('region', { name: 'お題の一覧', exact: true });
    await panel.getByLabel('足す話題').fill([LOW, TOP].join('\n'));
    await panel.getByLabel('足す話題').press('Enter');
    await expect(panel.locator('.topic-list-title')).toHaveCount(2);
    const voter = (await openPeer('relay-undo')).page;
    await joinVoteTool(voter, inviteUrl, 'e2e-relay-b');
    await voter.getByRole('button', { name: 'お題の一覧を候補にする（2 件）', exact: true }).click();
    await openForm(voter).getByRole('button', { name: '始める', exact: true }).click();
    await plus(voter, TOP).click();
    await plus(voter, TOP).click();
    await voter.getByRole('button', { name: '入れる', exact: true }).click();
    await voter.getByRole('button', { name: '開票する', exact: true }).click();
    await voter.getByRole('button', { name: 'この順をお題の一覧に戻す', exact: true }).click();
    const titles = panel.locator('.topic-list-title');
    const votes = panel.locator('.topic-list-votes');
    await expect(titles).toHaveText([TOP, LOW]);
    // 読み上げの区切り「、」は目に見えない字
    await expect(votes).toHaveText(['、2 票', '、0 票']);

    await panel.getByRole('button', { name: '全部消す', exact: true }).click();
    await panel.getByRole('button', { name: '全部消す', exact: true }).click();
    await expect(titles).toHaveCount(0);
    await panel.getByRole('button', { name: '元に戻す', exact: true }).click();
    await expect(titles).toHaveText([TOP, LOW]);
    await expect(votes).toHaveText(['、2 票', '、0 票']);
    expect(consoleWatcher.errors).toEqual([]);
  });

  test('Given 順を戻した後に一覧が空になった / When 「お題の一覧を見る」 / Then 一覧の面が開く', async ({ page, openPeer, consoleWatcher }) => {
    const inviteUrl = await openTopicTool(page, 'e2e-relay-a');
    await page.getByRole('tab', { name: /^お題の一覧/ }).click();
    const panel = page.getByRole('region', { name: 'お題の一覧', exact: true });
    await panel.getByLabel('足す話題').fill([LOW, TOP].join('\n'));
    await panel.getByLabel('足す話題').press('Enter');
    await expect(panel.locator('.topic-list-title')).toHaveCount(2);
    const voter = (await openPeer('relay-link')).page;
    await joinVoteTool(voter, inviteUrl, 'e2e-relay-b');
    await voter.getByRole('button', { name: 'お題の一覧を候補にする（2 件）', exact: true }).click();
    await openForm(voter).getByRole('button', { name: '始める', exact: true }).click();
    await plus(voter, TOP).click();
    await voter.getByRole('button', { name: '入れる', exact: true }).click();
    await voter.getByRole('button', { name: '開票する', exact: true }).click();
    await voter.getByRole('button', { name: 'この順をお題の一覧に戻す', exact: true }).click();
    await expect(voter.getByRole('link', { name: 'お題の一覧を見る', exact: true })).toBeVisible();
    await panel.getByRole('button', { name: '全部消す', exact: true }).click();
    await panel.getByRole('button', { name: '全部消す', exact: true }).click();
    await expect(panel.locator('.topic-list-title')).toHaveCount(0);

    await voter.getByRole('link', { name: 'お題の一覧を見る', exact: true }).click();
    await expect(voter.getByRole('tab', { name: /^お題の一覧/ })).toHaveAttribute('aria-selected', 'true');
    await expect(voter.getByLabel('足す話題')).toBeVisible();
    await expect(voter.getByLabel('足す話題')).not.toBeFocused();
    expect(consoleWatcher.errors).toEqual([]);
  });
});
