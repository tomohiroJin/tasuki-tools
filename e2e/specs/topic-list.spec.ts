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
/** 主の区画のタブ。一覧のタブの名前には件数が付く（「お題の一覧 3 件」）。 */
const listTab = (page: Page): Locator => page.getByRole('tab', { name: /^お題の一覧/ });
const writeTab = (page: Page): Locator => page.getByRole('tab', { name: 'お題を書く', exact: true });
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
    await listTab(page).click();
    const field = panel(page).getByLabel('足す話題');
    await field.fill(TITLES.join('\n'));
    await field.press('Enter');

    // Then: B に並ぶ（B は書く面のまま。件数がタブに出る）
    await expect(listTab(guest.page)).toHaveAccessibleName('お題の一覧 3 件');
    await listTab(guest.page).click();
    await expect(rows(guest.page)).toHaveText(TITLES);
    await expect(field).toHaveValue('');
    await expect(field).toBeFocused();

    // When: B が 3 行目をいちばん上へ
    await panel(guest.page).getByRole('button', { name: TITLES[2]!, exact: true }).click();
    await panel(guest.page).getByRole('button', { name: '先頭へ', exact: true }).click();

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

  for (const width of [390, 1280]) {
    test(`Given 幅 ${width} / When 開く / Then タブの行が開いた画面に入っている`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await openTopicTool(page, 'e2e-list-tabs');
      await expect(listTab(page)).toBeInViewport({ ratio: 1 });
      await expect(writeTab(page)).toBeInViewport({ ratio: 1 });
      expect(await page.evaluate(() => scrollY)).toBe(0);
    });
  }

  test('Given 書いている人 / When ほかの人が足す / Then タブの件数が変わり、書きかけとフォーカスは動かない', async ({ page, openPeer }) => {
    const inviteUrl = await openTopicTool(page, 'e2e-list-writer');
    const guest = await openPeer('list-adder');
    await joinTopicTool(guest.page, inviteUrl, 'e2e-list-adder');
    const title = page.getByLabel('タイトル');
    await title.fill('書いている途中');

    await listTab(guest.page).click();
    await panel(guest.page).getByLabel('足す話題').fill(TITLES.join('\n'));
    await panel(guest.page).getByLabel('足す話題').press('Enter');

    await expect(listTab(page)).toHaveAccessibleName('お題の一覧 3 件');
    await expect(writeTab(page)).toHaveAttribute('aria-selected', 'true');
    await expect(title).toHaveValue('書いている途中');
    await expect(title).toBeFocused();
  });

  test('Given 幅 390 で開いた行 / When 「下へ」を続けて押す / Then ボタンは同じ位置のままで、同じ話題が動く', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 600 });
    await openTopicTool(page, 'e2e-list-mover');
    await listTab(page).click();
    const titles = Array.from({ length: 12 }, (_, i) => `${i + 1} 番の話題`);
    await panel(page).getByLabel('足す話題').fill(titles.join('\n'));
    await panel(page).getByLabel('足す話題').press('Enter');
    await expect(rows(page)).toHaveCount(12);
    await panel(page).getByRole('button', { name: titles[2]!, exact: true }).click();
    const down = panel(page).getByRole('button', { name: '下へ', exact: true });
    // 下に余白を残した位置まで送る（スクロールできる状態で測る）
    await down.evaluate((el) => scrollBy(0, el.getBoundingClientRect().top - 300));
    const before = (await down.boundingBox())!;
    for (const at of [3, 4, 5]) {
      await page.mouse.click(before.x + before.width / 2, before.y + before.height / 2);
      await expect(rows(page).nth(at)).toHaveText(titles[2]!);
      await expect.poll(async () => Math.abs((await down.boundingBox())!.y - before.y)).toBeLessThanOrEqual(1);
    }
  });

  /** 2 人で開き、A が足した一覧が B にも並ぶところまで。 */
  async function two(page: Page, openPeer: (label: string) => Promise<{ page: Page }>, titles: readonly string[], name: string): Promise<Page> {
    const inviteUrl = await openTopicTool(page, `${name}-a`);
    const guest = await openPeer(`${name}-guest`);
    await joinTopicTool(guest.page, inviteUrl, `${name}-b`);
    await listTab(page).click();
    await addTopics(page, titles);
    await listTab(guest.page).click();
    await expect(rows(guest.page)).toHaveText([...titles]);
    return guest.page;
  }

  async function addTopics(page: Page, titles: readonly string[]): Promise<void> {
    const field = panel(page).getByLabel('足す話題');
    await field.fill(titles.join('\n'));
    await field.press('Enter');
    await expect(rows(page)).toHaveCount(titles.length);
  }

  const openRow = (page: Page, title: string): Promise<void> =>
    panel(page).getByRole('button', { name: new RegExp(`^\\d*\\s*${title}`) }).click();
  const actionButton = (page: Page, name: string): Locator => panel(page).getByRole('button', { name, exact: true });

  test('Given 2 人が同じ話題を直している / When 後の人が保存する / Then 先の直しは黙って消えず、もう一度の保存で上書きする', async ({ page, openPeer }) => {
    const other = await two(page, openPeer, TITLES, 'e2e-list-edit');
    for (const p of [page, other]) {
      await openRow(p, TITLES[0]!);
      await actionButton(p, '直す').click();
    }
    const field = (p: Page) => panel(p).getByRole('textbox', { name: '話題を直す' });
    await field(page).fill('先の直し');
    await field(other).fill('後の直し');

    await field(page).press('Enter');
    await expect(rows(page).first()).toHaveText('先の直し');
    await field(other).press('Enter');

    await expect(panel(other).getByRole('alert')).toContainText('ほかの人が直しました');
    await expect(panel(other).getByRole('alert')).toContainText('先の直し');
    await expect(field(other)).toHaveValue('後の直し');
    await expect(rows(page).first()).toHaveText('先の直し');

    await field(other).press('Enter');
    await expect(rows(page).first()).toHaveText('後の直し');
    await expect(rows(other).first()).toHaveText('後の直し');
  });

  test('Given 話題を消した / When 「元に戻す」 / Then 全員の一覧の同じ位置へ戻る', async ({ page, openPeer }) => {
    const other = await two(page, openPeer, TITLES, 'e2e-list-undo');
    await openRow(page, TITLES[1]!);
    await actionButton(page, '消す').click();
    await expect(rows(other)).toHaveText([TITLES[0]!, TITLES[2]!]);
    await expect(actionButton(other, '元に戻す')).toHaveCount(0);

    await actionButton(page, '元に戻す').click();
    await expect(rows(page)).toHaveText(TITLES);
    await expect(rows(other)).toHaveText(TITLES);
  });

  test('Given 場に出した / When 次を出す / Then 印がほかの人の画面にも出る', async ({ page, openPeer }) => {
    const other = await two(page, openPeer, TITLES, 'e2e-list-mark');
    const marks = panel(other).locator('.topic-list-mark');
    await openRow(page, TITLES[0]!);
    await actionButton(page, '場に出す').click();
    await expect(marks).toHaveText(['場に出ています']);
    await openRow(page, TITLES[1]!);
    await actionButton(page, '場に出す').click();
    await expect(marks).toHaveText(['出した', '場に出ています']);
  });

  test('Given 幅 390 / When 下のほうの行を押す / Then 知らせと押したボタンが画面の中に見える', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 600 });
    await openTopicTool(page, 'e2e-list-bar');
    await listTab(page).click();
    const titles = Array.from({ length: 12 }, (_, i) => `${i + 1} 番の話題`);
    await addTopics(page, titles);
    await openRow(page, titles[9]!);
    const down = actionButton(page, '下へ');
    // 押すボタンが画面の下端の近くに来る位置まで送ってから、そのまま押す
    await down.evaluate((el) => scrollBy(0, el.getBoundingClientRect().bottom - innerHeight + 4));
    await down.click();
    await expect(rows(page).nth(10)).toHaveText(titles[9]!);
    const notice = panel(page).getByText('動かしました');
    await expect(notice).toBeInViewport({ ratio: 1 });
    await expect(down).toBeInViewport({ ratio: 1 });
    const covered = async () => {
      const bar = (await panel(page).locator('.topic-list-bar').boundingBox())!;
      const button = (await down.boundingBox())!;
      return button.y + button.height > bar.y && button.y < bar.y + bar.height;
    };
    await expect.poll(covered, { message: '帯が押したボタンを隠している' }).toBe(false);
  });

  for (const width of [390, 1280]) {
    test(`Given 幅 ${width} で足す欄に書いている / When ほかの人が場に出す / Then 欄の画面の位置は変わらない`, async ({ page, openPeer }) => {
      await page.setViewportSize({ width, height: 600 });
      const other = await two(page, openPeer, TITLES, 'e2e-list-still');
      const field = panel(page).getByLabel('足す話題');
      await field.fill('書いている途中');
      await field.evaluate((el) => scrollBy(0, el.getBoundingClientRect().top - 200));
      const before = (await field.boundingBox())!;

      await openRow(other, TITLES[0]!);
      await actionButton(other, '場に出す').click();

      await expect(page.getByRole('region', { name: 'お題', exact: true }).getByRole('heading', { level: 3, name: TITLES[0]! })).toBeVisible();
      await expect.poll(async () => Math.abs((await field.boundingBox())!.y - before.y)).toBeLessThanOrEqual(1);
      await expect(field).toHaveValue('書いている途中');
    });
  }

  // ブラウザのスクロールアンカーが上の行を追うと、触っている行が動く場面（use-keep-in-place がその描画だけアンカーを切る）
  test('Given 下の行を開いている / When 画面の上端の行がほかの人の操作で下がる / Then 開いた行の画面の位置は変わらない', async ({ page, openPeer }) => {
    await page.setViewportSize({ width: 390, height: 600 });
    const titles = Array.from({ length: 12 }, (_, i) => `${i + 1} 番の話題`);
    const other = await two(page, openPeer, titles, 'e2e-list-anchor');
    await panel(page).locator('.topic-list-row').nth(5).click();
    const touched = panel(page).getByRole('button', { name: '下へ', exact: true });
    await panel(page).locator('.topic-list-row').nth(2).evaluate((el) => scrollBy(0, el.getBoundingClientRect().top));
    const before = (await touched.boundingBox())!;

    await panel(other).locator('.topic-list-row').nth(1).click();
    await actionButton(other, '下へ').click();

    await expect(rows(page).nth(2)).toHaveText(titles[1]!);
    await expect.poll(async () => Math.abs((await touched.boundingBox())!.y - before.y)).toBeLessThanOrEqual(1);
  });

  // 触っている所が画面の外の時は、ブラウザのスクロールアンカーに任せる（#448）。
  // `@core` は付けない: アンカーの無い WebKit（CI の `@core`・`@webkit`）では、この場面で画面が動く
  for (const width of [390, 1280]) {
    for (const touched of ['足した後', '行を開いた後'] as const) {
      test(`Given 幅 ${width} で${touched}に下へ送って読んでいる / When ほかの人が場に出す・上の行を消す / Then 見えている行は動かない`, async ({ page, openPeer }) => {
        await page.setViewportSize({ width, height: 600 });
        const titles = Array.from({ length: 20 }, (_, i) => `話題その${i + 1}番`);
        const other = await two(page, openPeer, titles, 'e2e-list-read');
        const items = panel(page).locator('.topic-list-row');
        if (touched === '足した後') await panel(page).getByLabel('足す話題').focus();
        else await items.nth(0).click();
        const reading = items.filter({ hasText: '話題その15番' });
        await reading.evaluate((el) => scrollBy(0, el.getBoundingClientRect().top - 200));
        const top = async () => (await reading.boundingBox())!.y;
        const before = await top();

        await panel(other).locator('.topic-list-row').nth(1).click();
        await actionButton(other, '場に出す').click();
        await expect(page.getByRole('region', { name: 'お題', exact: true }).getByRole('heading', { level: 3, name: titles[1]! })).toBeVisible();
        await expect.poll(async () => Math.abs((await top()) - before), { message: '場に出したら動いた' }).toBeLessThanOrEqual(2);

        await actionButton(other, '消す').click();
        await expect(items).toHaveCount(19);
        await expect.poll(async () => Math.abs((await top()) - before), { message: '上の行を消したら動いた' }).toBeLessThanOrEqual(2);
      });
    }
  }

  for (const width of [320, 390, 768, 1280]) {
    test(`Given 幅 ${width} / When 「全部消す」を押す / Then 確かめの「全部消す」は同じ場所に出ない`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await openTopicTool(page, 'e2e-list-clear');
      await listTab(page).click();
      await addTopics(page, TITLES);
      const button = actionButton(page, '全部消す');
      await button.scrollIntoViewIfNeeded();
      const at = async () => {
        const box = (await button.boundingBox())!;
        return { ...box, y: box.y + (await page.evaluate(() => scrollY)) };
      };
      const open = await at();
      await button.click();
      await expect(actionButton(page, 'やめる')).toBeVisible();
      const yes = await at();
      const overlaps =
        open.x < yes.x + yes.width && yes.x < open.x + open.width && open.y < yes.y + yes.height && yes.y < open.y + open.height;
      expect(overlaps, `開くボタン ${JSON.stringify(open)} と確かめ ${JSON.stringify(yes)} が重なる`).toBe(false);
    });
  }
});
