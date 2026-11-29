/**
 * うちわけの左の列が、計測の状態の出入りで動かないこと（#706）。
 *
 * 「切り替える」の欄の主のボタン（開始を兼ねる）の位置（`getBoundingClientRect().top`）を、
 * 開始 → 休憩 → 止める → 取り消しが出る → 取り消しが消える、の各状態で測り、1px 以内で同じであることを見る。
 * 広い幅（2 段）と狭い幅（1 列に落ちる）の両方で測る。取り消しの時間切れ（10 秒）は実時間で待つ。
 *
 * タグは付けない（local 専用。ルームを 2 つ作り、取り消しの時間切れを実時間で待つので、本番の枠と時間を使わない。`e2e/tests/spec-tags.test.ts`）。
 */
import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures/test';
import { nowPanel, openTrackTool, startWork, switchPanel } from '../support/track';

/** 「切り替える」の欄の主のボタン（止まっているときは「開始」）の上端（px）。 */
async function mainButtonTop(page: Page): Promise<number> {
  return switchPanel(page)
    .getByRole('button', { name: /^(開始|切り替える)$/ })
    .evaluate((el) => el.getBoundingClientRect().top);
}

/** 経過が 2 秒を超えるまで待つ（1 秒に満たない区切りは残らない）。 */
async function waitElapsed(page: Page): Promise<void> {
  await expect.poll(async () => (await nowPanel(page).locator('.track-digits').textContent()) ?? '').toMatch(/0:00:0[2-9]/);
}

const WIDTHS = [
  { name: '広い幅', width: 1280, height: 900 },
  { name: '狭い幅（1 列）', width: 390, height: 844 },
] as const;

/**
 * @requirements #706
 */
test.describe('うちわけの左の列は状態の出入りで動かない', () => {
  for (const { name, width, height } of WIDTHS) {
    test(`Given ${name} / When 開始・休憩・止める・取り消しの出入りをする / Then 「切り替える」の主のボタンの位置が 1px 以内で変わらない`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await openTrackTool(page, `e2e-track-stable-${width}`);
      // 取り消しが出ていないときは、場所取りの行（`.track-ghost-undo`）が場所を取る
      const undoPlaceholder = nowPanel(page).locator('.track-ghost-undo');

      // 記録が空・止まっている
      await expect(nowPanel(page)).toContainText('計測していません');
      const base = await mainButtonTop(page);
      const measured: [string, number][] = [['記録が空', base]];

      // 計測中
      await startWork(page, '設計');
      await expect(nowPanel(page).locator('.track-now-name')).toHaveText('設計');
      measured.push(['計測中（取り消しが出る）', await mainButtonTop(page)]);
      await expect(nowPanel(page).getByRole('button', { name: '取り消す', exact: true })).toBeVisible();
      await waitElapsed(page);
      // 取り消しが消えるまで待つ（時間切れ）
      await expect(nowPanel(page).getByRole('button', { name: '取り消す', exact: true })).toHaveCount(0, { timeout: 20_000 });
      await expect(undoPlaceholder).toHaveCount(1);
      measured.push(['計測中（取り消しが消えた）', await mainButtonTop(page)]);

      // 休憩中
      await nowPanel(page).getByRole('button', { name: '休憩にする', exact: true }).click();
      await expect(nowPanel(page).locator('.track-now-name')).toHaveText('休憩');
      measured.push(['休憩中', await mainButtonTop(page)]);
      await waitElapsed(page);

      // 止める → 止まっていて、取り消しが出る
      await nowPanel(page).getByRole('button', { name: '止める', exact: true }).click();
      await expect(nowPanel(page)).toContainText('計測していません');
      await expect(nowPanel(page).getByRole('button', { name: '取り消す', exact: true })).toBeVisible();
      measured.push(['止まっている（取り消しが出る）', await mainButtonTop(page)]);

      // 取り消しが消える
      await expect(nowPanel(page).getByRole('button', { name: '取り消す', exact: true })).toHaveCount(0, { timeout: 20_000 });
      measured.push(['止まっている（取り消しが消えた）', await mainButtonTop(page)]);

      for (const [state, top] of measured) {
        expect(Math.abs(top - base), `${state} の主のボタンの上端（${top}）が、最初（${base}）から ${Math.abs(top - base)}px 動いた`).toBeLessThanOrEqual(1);
      }
    });
  }
});
