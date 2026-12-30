/**
 * 持ち票の投票（#423）。1 人が何票かを候補へ振り分け、開票すると両方の画面に票の多い順で同じ結果が出る。
 */
import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../fixtures/test';
import { joinVoteTool, openPoll, openVoteTool, pollRegion } from '../support/vote';

const NAME_A = 'e2e-dots-a';
const NAME_B = 'e2e-dots-b';

const plus = (page: Page, option: string): Locator => page.getByRole('button', { name: `${option}に 1 票足す`, exact: true });
const resultNames = (page: Page): Locator => page.getByRole('list', { name: '開票の結果' }).locator('.vote-tally-option');
const resultCounts = (page: Page): Locator => page.getByRole('list', { name: '開票の結果' }).locator('.vote-tally-count');

/** キーボードだけで `target` へ移る（Tab で順に送る） */
async function tabTo(page: Page, target: Locator, limit = 120): Promise<void> {
  for (let i = 0; i < limit; i += 1) {
    if (await target.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  await expect(target).toBeFocused();
}

const overflowX = (page: Page): Promise<number> => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

/**
 * @requirements #423
 */
test.describe('@core 持ち票の投票', () => {
  test('Given 2 人が同じルーム / When 3 票ずつ入れて開票する（1 人はキーボードだけ） / Then 両方に同じ順と票数が出る', async ({ page, openPeer }) => {
    const question = 'どれから話しますか';
    const inviteUrl = await openVoteTool(page, NAME_A);
    const peer = await openPeer('vote-dots-b');
    const b = peer.page;
    await joinVoteTool(b, inviteUrl, NAME_B);

    await openPoll(page, { question, options: ['手順', '待ち', '受け入れ'], kind: '持ち票' });
    for (const p of [page, b]) await expect(pollRegion(p, question).getByText('残り 3 票（3 票中）')).toBeVisible();

    // A: マウスで 待ち 2 票・手順 1 票
    await plus(page, '待ち').click();
    await plus(page, '待ち').click();
    await plus(page, '手順').click();
    await page.getByRole('button', { name: '入れる', exact: true }).click();
    await expect(page.locator('.vote-done')).toHaveText('入れました');

    // B: キーボードだけで 待ち 1 票・受け入れ 2 票
    await tabTo(b, plus(b, '待ち'));
    await b.keyboard.press('Enter');
    await tabTo(b, plus(b, '受け入れ'));
    await b.keyboard.press('Space');
    await b.keyboard.press('Space');
    await expect(pollRegion(b, question).getByText('残り 0 票（3 票中）')).toBeVisible();
    await tabTo(b, b.getByRole('button', { name: '入れる', exact: true }));
    await b.keyboard.press('Enter');
    await expect(b.locator('.vote-done')).toBeFocused();

    await page.getByRole('button', { name: '開票する', exact: true }).click();
    for (const p of [page, b]) {
      await expect(resultNames(p)).toHaveText(['待ち', '受け入れ', '手順']);
      await expect(resultCounts(p)).toHaveText(['3 票', '2 票', '1 票']);
    }
  });

  test('Given スマホ（390×760）で候補 8 個 / When 開いて票を使い切る / Then 「入れる」と戻し方の一言が画面の中にあり、[+] は帯に隠れない', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 760 });
    await openVoteTool(page, NAME_A);
    const options = Array.from({ length: 8 }, (_, i) => `お題の候補 ${String(i + 1)}`);
    await openPoll(page, { options, kind: '持ち票' });
    const cast = page.getByRole('button', { name: '入れる', exact: true });
    await expect(plus(page, options[0]!)).toBeInViewport();
    await expect(cast, '開いた時に「入れる」が見える').toBeInViewport({ ratio: 1 });
    for (let i = 0; i < 3; i += 1) await plus(page, options[0]!).click();
    // 使い切った [+] は aria-disabled（Playwright は押せないと見なして待つ）。人は押せるので force で押す
    await plus(page, options[1]!).click({ force: true });
    await expect(page.getByText('ほかの候補から戻すと、こちらへ移せます')).toBeInViewport({ ratio: 1 });
    for (const option of options) {
      await tabTo(page, plus(page, option));
      const gap = await plus(page, option).evaluate((el) => document.querySelector('.vote-foot')!.getBoundingClientRect().top - el.getBoundingClientRect().bottom);
      expect(gap, `${option} の [+] が帯に隠れない`).toBeGreaterThanOrEqual(0);
    }
  });

  for (const size of [
    { width: 390, height: 760 },
    { width: 1280, height: 720 },
  ]) {
    test(`Given ${String(size.width)}×${String(size.height)} で候補 15 個 / When 「入れる」をマウスと Enter で押す / Then 画面は勝手に動かず、「入れました」の札が見える`, async ({ page }) => {
      await page.setViewportSize(size);
      await openVoteTool(page, NAME_A);
      const options = Array.from({ length: 15 }, (_, i) => `お題の候補 ${String(i + 1)}`);
      await openPoll(page, { options, kind: '持ち票' });
      const offset = (): Promise<number> => page.evaluate(() => window.scrollY);
      const done = page.locator('.vote-done');

      await plus(page, options[0]!).click();
      const beforeClick = await offset();
      // `locator.click()` は押す前に自分で画面を送るので、利用者と同じく見えている場所をそのまま押す
      const box = (await page.getByRole('button', { name: '入れる', exact: true }).boundingBox())!;
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await expect(done).toBeFocused();
      expect(await offset()).toBe(beforeClick);
      await expect(done).toBeInViewport({ ratio: 1 });

      await plus(page, options[1]!).click();
      const recast = page.getByRole('button', { name: '入れ直す', exact: true });
      await tabTo(page, recast);
      const beforeEnter = await offset();
      await page.keyboard.press('Enter');
      await expect(done).toBeFocused();
      expect(await offset()).toBe(beforeEnter);
      await expect(done).toBeInViewport({ ratio: 1 });
    });
  }

  test('Given 画面を 400% に拡大した大きさ（320×180） / When 候補 8 個の持ち票で [+] へ移る / Then 帯は留まらず、[+] の全体が見える', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 760 });
    const options = Array.from({ length: 8 }, (_, i) => `話題 ${String(i + 1)}`);
    await openVoteTool(page, NAME_A);
    await openPoll(page, { options, kind: '持ち票' });
    await page.setViewportSize({ width: 320, height: 180 });
    await plus(page, options[2]!).focus();
    await expect(plus(page, options[2]!)).toBeInViewport({ ratio: 0.99 });
    await expect(page.locator('.vote-foot')).not.toBeInViewport();
  });

  test('Given 幅 320 / When 候補 30 個の持ち票を開く / Then 横に溢れず、帯は下端に留まり、キーボードで移った先は帯に隠れない', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await openVoteTool(page, NAME_A);
    const options = Array.from({ length: 30 }, (_, i) => `お題の候補 ${String(i + 1)}`);
    await openPoll(page, { options, kind: '持ち票' });
    await expect(plus(page, options[0]!)).toBeVisible();
    expect(await overflowX(page)).toBeLessThanOrEqual(0);

    // 長い作る画面の下で始めても、最初の候補が見える所から始まる（スクロールの位置が残ると一覧の末尾を見たままになる）
    await expect(plus(page, options[0]!)).toBeInViewport();
    // 帯の下端は画面の下端（端数の 1px まで）
    const fromBottom = await page.locator('.vote-foot').evaluate((el) => Math.abs(innerHeight - el.getBoundingClientRect().bottom));
    expect(fromBottom, '帯が下端に留まる').toBeLessThanOrEqual(1);
    for (const index of [0, 9, 19, 29]) {
      await tabTo(page, plus(page, options[index]!));
      const gap = await plus(page, options[index]!).evaluate((el) => {
        const bar = document.querySelector('.vote-foot')!.getBoundingClientRect();
        return bar.top - el.getBoundingClientRect().bottom;
      });
      expect(gap, `候補 ${String(index + 1)} の [+] が帯に隠れない`).toBeGreaterThanOrEqual(0);
    }

    await page.getByRole('button', { name: '開票する', exact: true }).click();
    await expect(resultNames(page)).toHaveCount(30);
    expect(await overflowX(page)).toBeLessThanOrEqual(0);
  });
});
