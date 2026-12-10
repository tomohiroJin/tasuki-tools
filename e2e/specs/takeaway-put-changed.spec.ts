/**
 * 「持ち帰りに入れる」で入れた後に、中身が変わったら一言を消す（#766 の 4 回目のレビュー）。
 *
 * 前は、一言（「持ち帰りに入れました」）が部品ごとの「この部品で押した」でしか消えなかった。入れた中身を枠ごとに口が 1 か所で持ち、
 * どの部品も「入れた中身」と「今の中身」を比べるようにした。次の場面で、どの部品でも同じ答えになることを実画面で固定する:
 *  - poker: 足で入れて記録を足す → シート（「記録をすべて見る」）の部品も、足の部品も「入れました」と言わない（ボタンの字も元へ戻る）
 *  - poker: 脇で入れて記録を足し、390px へ狭める → 足にもシートにも残らない
 *  - roulette: 回し直すと結果の部品が作り直される → 一言が残らない（`ResultCopy` の key）
 *  - checkin: 次の回（`RevealCopy key={round.seq}`）で別の札を開く → 一言が残らない
 * 押し直すと、いまの中身を入れたので一言が戻る。リンク（持ち帰りを開く）は残してよい。
 *
 * タグを付けない（`local` 専用）。
 */
import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures/test';
import { handCard } from '../support/checkin';
import { chooseCard } from '../support/poker';
import { spinButton, spinWaitMs } from '../support/roulette';
import { PUT_TOOLS, putButton } from '../support/takeaway-put';

/** 見えている一言。 */
function said(page: Page) {
  return page.locator('[data-put-stored]').filter({ visible: true });
}

async function addRound(page: Page, title: string): Promise<void> {
  await page.locator('.estimate-item:not(.estimate-item--inline) .estimate-item-title').first().click();
  await page.locator('.estimate-item:not(.estimate-item--inline) .estimate-item-input').fill(title);
  await page.keyboard.press('Enter');
  await chooseCard(page, '3');
  await page.getByRole('button', { name: '次のアイテムへ' }).click();
}

function tool(id: string) {
  const t = PUT_TOOLS.find((x) => x.id === id);
  if (t === undefined) throw new Error(`${id} が PUT_TOOLS に無い`);
  return t;
}

test.describe('入れた後に中身が変わったら、一言を消す（#766 の 4 回目）', () => {
  test('Given poker の足で入れた / When 記録を足してシートを開く / Then 足もシートも「入れました」と言わず、ボタンは「持ち帰りに入れる」へ戻る', async ({ page }) => {
    test.setTimeout(240_000);
    await tool('poker').open(page);
    await page.setViewportSize({ width: 390, height: 900 });
    // 記録が 3 件までは全部が足に出る。4 件目でシートの入口（「記録をすべて見る」）が出る
    for (const t of ['B-2', 'B-3']) await addRound(page, t);
    await page.locator('.room-log--foot').getByRole('button', { name: '持ち帰りに入れる', exact: true }).click();
    await expect(said(page)).toHaveCount(1);
    await addRound(page, 'B-4');
    await expect(said(page), '足の部品: 入れた中身と違う').toHaveCount(0);
    await page.getByRole('button', { name: '記録をすべて見る' }).click();
    const sheet = page.locator('dialog[open]');
    await expect(sheet.getByRole('button', { name: '持ち帰りに入れる', exact: true }), 'シートのボタンも元の字').toBeVisible();
    await expect(sheet.locator('[data-put-stored]'), 'シートの一言').toHaveCount(0);
    // 押し直すと、いまの中身を入れたので戻る
    await sheet.getByRole('button', { name: '持ち帰りに入れる', exact: true }).click();
    await expect(sheet.locator('[data-put-stored]').filter({ visible: true })).toHaveCount(1);
  });

  test('Given poker の脇で入れた / When 記録を足して 390px へ狭める / Then 足にもシートにも一言が残らない', async ({ page }) => {
    test.setTimeout(240_000);
    await tool('poker').open(page);
    await page.setViewportSize({ width: 1280, height: 900 });
    for (const t of ['A-2', 'A-3']) await addRound(page, t);
    await putButton(page).filter({ visible: true }).first().click();
    await expect(said(page)).toHaveCount(1);
    await addRound(page, 'A-4');
    await expect(said(page), '脇の部品').toHaveCount(0);
    await page.setViewportSize({ width: 390, height: 900 });
    await expect(said(page), '足の部品').toHaveCount(0);
    await page.getByRole('button', { name: '記録をすべて見る' }).click();
    await expect(page.locator('dialog[open] [data-put-stored]').filter({ visible: true }), 'シートの部品').toHaveCount(0);
  });

  test('Given roulette で入れた / When 回し直して結果が変わる / Then 作り直された結果の部品に一言が残らない', async ({ page }) => {
    test.setTimeout(240_000);
    await tool('roulette').open(page);
    await page.setViewportSize({ width: 390, height: 900 });
    await putButton(page).click();
    await expect(said(page)).toHaveCount(1);
    const winner = async (): Promise<string> => (await page.locator('main').innerText()).match(/次の進行役\s*(\S+)/)?.[1] ?? '?';
    const before = await winner();
    let after = before;
    for (let i = 0; i < 8 && after === before; i += 1) {
      await spinButton(page).click();
      await page.waitForTimeout(spinWaitMs(1) + 1_000);
      after = await winner();
    }
    expect(after, '回し直して結果が変わるまで試した').not.toBe(before);
    await expect(said(page)).toHaveCount(0);
  });

  test('Given checkin で入れた / When もう一回で別の札を開く / Then 次の回の部品に一言が残らない', async ({ page }) => {
    test.setTimeout(240_000);
    await tool('checkin').open(page);
    await putButton(page).click();
    await expect(said(page)).toHaveCount(1);
    await page.getByRole('button', { name: 'もう一回', exact: true }).click();
    await handCard(page, '雨').click();
    await expect(putButton(page)).toBeVisible();
    await expect(said(page)).toHaveCount(0);
  });
});
