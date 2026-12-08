/**
 * あみだの枠の高さと、横の溢れ・押せる大きさ・コントラスト・キーボードの流れ（#764）。
 *
 * 選ぶ・たどる・結果（あみだ／誰がどれか）の 4 局面で、枠（`.amida-frame`）と舞台（`.amida-stage`）の高さの差を 0 に保つ
 * （段が変わるたびに画面が跳ねないため）。用意の段は自然に伸びてよいので、差を見ない。
 */
import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures/test';
import { expectReadable, expectScreenAcrossWidths, scanContrast } from '../support/a11y';
import { fillButton, fillDestinations, joinAmidaTool, openAmidaTool, showList, startButton } from '../support/amida';

const WIDTHS = [320, 390, 768, 1280, 1920] as const;

interface Sizes {
  readonly frame: number;
  readonly stage: number;
  readonly overflow: number;
}

async function sizes(page: Page): Promise<Sizes> {
  return page.evaluate(() => ({
    frame: document.querySelector('.amida-frame')!.getBoundingClientRect().height,
    stage: document.querySelector('.amida-stage')!.getBoundingClientRect().height,
    overflow: document.documentElement.scrollWidth - innerWidth,
  }));
}

/** 同じ幅で、局面ごとの高さを集める。 */
async function sweep(page: Page, into: Map<number, Sizes[]>): Promise<void> {
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(100);
    const now = await sizes(page);
    expect(now.overflow, `${width}px: 横に溢れる`).toBeLessThanOrEqual(0);
    into.set(width, [...(into.get(width) ?? []), now]);
  }
}

test.describe('あみだの枠は局面が変わっても高さが動かない', () => {
  test('Given 2 人のルーム / When 選ぶ・結果（誰がどれか）・結果（あみだ）を 5 つの幅で測る / Then 枠と舞台の高さの差は 0px で、横に溢れない', async ({ page, openPeer }) => {
    test.setTimeout(180_000);
    const url = await openAmidaTool(page, 'layout-a');
    const peer = await openPeer('layout-b');
    await joinAmidaTool(peer.page, url, 'layout-b');
    await fillDestinations(page, [{ name: '司会', count: 1 }, { name: '書記', count: 1 }]);
    await startButton(page).click();
    await expect(page.getByRole('button', { name: /^1 列目・/ })).toBeVisible();
    const phases = new Map<number, Sizes[]>();
    await sweep(page, phases);
    await fillButton(page).click();
    await showList(page, 20_000);
    await sweep(page, phases);
    await page.getByRole('tab', { name: 'あみだ', exact: true }).click();
    await sweep(page, phases);
    for (const [width, list] of phases) {
      const frames = list.map((s) => s.frame);
      const stages = list.map((s) => s.stage);
      expect(Math.max(...frames) - Math.min(...frames), `${width}px: 枠の高さが局面で動く（${frames.join(' / ')}）`).toBeLessThanOrEqual(0.5);
      expect(Math.max(...stages) - Math.min(...stages), `${width}px: 舞台の高さが局面で動く（${stages.join(' / ')}）`).toBeLessThanOrEqual(0.5);
    }
  });

  test('Given 結果のあみだ / When 5 つの幅・文字 100% で測る / Then 操作は 44px 以上・重ならず、字は読める（AA）', async ({ page, openPeer }) => {
    test.setTimeout(180_000);
    const url = await openAmidaTool(page, 'a11y-a');
    const peer = await openPeer('a11y-b');
    await joinAmidaTool(peer.page, url, 'a11y-b');
    await fillDestinations(page, [{ name: '司会', count: 1 }, { name: '書記', count: 1 }]);
    await expectScreenAcrossWidths(page, 'あみだ（入れる）', 6);
    await startButton(page).click();
    await expect(page.getByRole('button', { name: /^1 列目・/ })).toBeVisible();
    await expectScreenAcrossWidths(page, 'あみだ（選ぶ）', 4);
    await fillButton(page).click();
    await showList(page, 20_000);
    await expectScreenAcrossWidths(page, 'あみだ（結果・誰がどれか）', 6);
    const scan = await scanContrast(page, 8);
    expectReadable(scan, 8, []);
    await page.getByRole('tab', { name: 'あみだ', exact: true }).click();
    await expectScreenAcrossWidths(page, 'あみだ（結果・あみだ）', 4);
    expectReadable(await scanContrast(page, 8), 8, []);
  });

  test('Given 結果 / When キーボードだけで名前の札から道を選び、Tab で先へ進む / Then 道が示され、読み上げの状態（aria-pressed・status）が付く', async ({ page, openPeer }) => {
    test.setTimeout(120_000);
    const url = await openAmidaTool(page, 'kbd-a');
    const peer = await openPeer('kbd-b');
    await joinAmidaTool(peer.page, url, 'kbd-b');
    await fillDestinations(page, [{ name: '司会', count: 1 }, { name: '書記', count: 1 }]);
    await startButton(page).click();
    await fillButton(page).click();
    await showList(page, 20_000);
    await page.getByRole('tab', { name: 'あみだ', exact: true }).click();
    const names = page.locator('.amida-stage button[aria-pressed]');
    await expect(names.first()).toBeVisible();
    await names.first().focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('.amida-stage button[aria-pressed="true"]')).toHaveCount(1);
    await expect(page.locator('.amida-readout')).toContainText('→');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Space');
    await expect(page.locator('.amida-stage button[aria-pressed="true"]')).toHaveCount(1);
  });

  test('Given 結果 / When 動きを減らす設定にする / Then 選んだ人の道は線の太さ・印・字で示される（色だけに頼らない）', async ({ page, openPeer }) => {
    test.setTimeout(120_000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const url = await openAmidaTool(page, 'rm-a');
    const peer = await openPeer('rm-b');
    await joinAmidaTool(peer.page, url, 'rm-b');
    await fillDestinations(page, [{ name: '司会', count: 1 }, { name: '書記', count: 1 }]);
    await startButton(page).click();
    await fillButton(page).click();
    await showList(page, 20_000);
    await page.getByRole('tab', { name: 'あみだ', exact: true }).click();
    const picked = page.locator('.amida-stage button[aria-pressed="true"]');
    await expect(picked).toHaveCount(1);
    await expect(picked).toContainText('●');
    await expect(page.locator('.amida-stage')).toContainText('◆');
  });
});
