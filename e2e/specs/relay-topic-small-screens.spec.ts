/**
 * お題・投票・進行タイマーを狭い画面で使う時の、次の一手と結果が画面に入ること（#423）。
 *
 * タグ無し（`local` 専用）: 本番に一覧の入ったお題が配られるまで `pnpm e2e:prod` に当てない。
 */
import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../fixtures/test';
import { openAgendaTool } from '../support/agenda';
import { joinTopicTool, openTopicTool } from '../support/topic';
import { fillOwnOptions, joinVoteTool, openForm, openPoll, openVoteTool } from '../support/vote';

const PHONE = { width: 390, height: 800 };
/** 画面に全部が入っている（`toBeInViewport` の既定は 1px でも通る） */
const WHOLE = { ratio: 0.99 };

async function addTopics(page: Page, titles: readonly string[]): Promise<void> {
  await page.getByRole('tab', { name: /^お題の一覧/ }).click();
  const field = page.getByRole('region', { name: 'お題の一覧', exact: true }).getByLabel('足す話題');
  await field.fill(titles.join('\n'));
  await field.press('Enter');
}

/**
 * @requirements #423
 */
test.describe('狭い画面で次の一手と結果が画面に入る', () => {
  for (const { label, size, count, kind } of [
    { label: 'スマホで持ち票の 30 件', size: PHONE, count: 30, kind: '持ち票' as const },
    { label: '背の低い画面で最多が 2 行目', size: { width: 320, height: 256 }, count: 3, kind: '1 つ選ぶ' as const },
  ]) {
    test(`Given ${label} / When 開票する / Then 押した人にも押していない人にも 1 位の行が見える`, async ({ page, openPeer }) => {
      // 候補 30 個を 1 欄ずつ書くので、混んだ機械では既定の時間を超える
      test.setTimeout(120_000);
      await page.setViewportSize(size);
      const url = await openVoteTool(page, 'e2e-small-a');
      const peer = (await openPeer('small-viewer')).page;
      await peer.setViewportSize(size);
      await joinVoteTool(peer, url, 'e2e-small-b');
      const options = Array.from({ length: count }, (_, i) => `${String(i + 1)} 番の話題`);
      await openPoll(page, { options, kind });
      await expect(peer.locator('.vote-row').first()).toBeVisible();
      if (kind === '持ち票') await page.getByRole('button', { name: `${options[count - 1]!}に 1 票足す`, exact: true }).click();
      else await page.locator('.vote-row').nth(1).click();
      await page.getByRole('button', { name: '入れる', exact: true }).click();
      await expect(page.locator('.vote-done')).toBeVisible();
      // 押していない人は一覧の末尾を見ている
      await peer.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));

      await page.getByRole('button', { name: '開票する', exact: true }).click();

      for (const [who, p] of [['押した人', page], ['押していない人', peer]] as const) {
        await expect(p.locator('.vote-tally[data-top="true"]'), `${who}: 1 位の行`).toBeInViewport(WHOLE);
        if (size === PHONE) await expect(p.getByRole('list', { name: '開票の結果' }).locator('..').getByText('開票の結果'), `${who}: 見出し`).toBeInViewport(WHOLE);
      }
    });
  }

  test('Given スマホで候補を書いている / When 「候補を足す」を二度押しする / Then 足した 1 欄が画面の中にあり、打った字が入る', async ({ page }) => {
    await page.setViewportSize(PHONE);
    await openVoteTool(page, 'e2e-small-c');
    await fillOwnOptions(page, ['そば', 'カレー', 'パン', 'おにぎり', 'ラーメン']);
    const form = openForm(page);

    await form.getByRole('button', { name: '候補を足す', exact: true }).dblclick();

    const added = form.getByRole('textbox', { name: '候補 6', exact: true });
    await expect(added).toBeFocused();
    await expect(added).toBeInViewport(WHOLE);
    await expect(form.getByRole('textbox', { name: /^候補 \d+$/ })).toHaveCount(6);
    await page.keyboard.type('うどん');
    await expect(added).toHaveValue('うどん');
  });

  test('Given スマホでお題を時間割に足した / When 知らせの行から読み込む / Then 「開始」が画面の中にある。長い題は欄の下に全部読める', async ({ page, openPeer }) => {
    const long = '新しい人を受け入れる時の進め方と、最初の一週間にお願いする作業を決める';
    await page.setViewportSize(PHONE);
    const url = await openAgendaTool(page, 'e2e-small-d');
    const writer = (await openPeer('small-writer')).page;
    await joinTopicTool(writer, url, 'e2e-small-e');
    await addTopics(writer, [long, 'リリースの手順を見直す', '新しい人を受け入れる']);
    await page.getByRole('button', { name: 'お題の一覧から足す（3 件）', exact: true }).click();
    await page.getByRole('button', { name: '3 件（15 分）を足す', exact: true }).click();

    const notice = page.locator('.builder-added');
    const load = notice.getByRole('button', { name: 'ルームに読み込む', exact: true });
    await expect(load).toBeInViewport(WHOLE);
    await expect(page.locator('.builder-row-full')).toHaveText([long]);
    await expectNoHorizontalOverflow(page.locator('.builder-row-full'));

    await load.click();

    const start = page.getByRole('button', { name: '開始', exact: true });
    await expect(start).toBeEnabled();
    await expect(start).toBeInViewport(WHOLE);
    await expect(start).not.toBeFocused();
  });

  test('Given スマホ / When 一部の行が入らない形で足す / Then 件数は理由と同じ所に出て、下端の帯は重ならない', async ({ page }) => {
    await page.setViewportSize(PHONE);
    await openTopicTool(page, 'e2e-small-f');
    await addTopics(page, ['足せる題', 'あ'.repeat(120)]);

    const meta = page.locator('.topic-list-meta');
    await expect(meta.getByText('1 件を足しました')).toBeInViewport(WHOLE);
    await expect(meta.getByText('話題は 40 字までです。短くしてください。')).toBeInViewport(WHOLE);
    await expect(page.locator('.topic-list-bar[data-shown]')).toHaveCount(0);
  });

  test('Given 候補を書き終えた / When 「候補を足す」を Enter で二度押しする / Then 空の欄のまま送らない', async ({ page }) => {
    await openVoteTool(page, 'e2e-small-j');
    await fillOwnOptions(page, ['そば', 'カレー']);
    const form = openForm(page);

    await form.getByRole('button', { name: '候補を足す', exact: true }).focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');

    await expect(form.getByRole('textbox', { name: '候補 3', exact: true })).toBeFocused();
    await expect(form.getByText(/が空です/)).toHaveCount(0);
  });

  for (const bar of ['足しました', '元に戻す'] as const) {
    test(`Given スマホで下端の帯に「${bar}」 / When 入らない行だけを足す / Then 理由の行と帯は重ならない`, async ({ page }) => {
      await page.setViewportSize(PHONE);
      await openTopicTool(page, 'e2e-small-g');
      await addTopics(page, ['残る題', '消す題']);
      const field = page.getByRole('region', { name: 'お題の一覧', exact: true }).getByLabel('足す話題');
      const strip = page.locator('.topic-list-bar');
      if (bar === '元に戻す') {
        await page.getByRole('button', { name: '消す題', exact: true }).click();
        await page.getByRole('group', { name: /消す題/ }).getByRole('button', { name: '消す', exact: true }).click();
        await expect(strip.getByRole('button', { name: '元に戻す', exact: true })).toBeVisible();
      } else {
        await expect(strip.getByText('2 件を足しました')).toBeVisible();
      }

      await field.fill(['あ'.repeat(120), 'い'.repeat(121)].join('\n'));
      await field.press('Enter');

      await expect(page.locator('.topic-list-rejected').first()).toBeVisible();
      await expect.poll(() => overlapping(page, '.topic-list-bar[data-shown]', '.topic-list-status p'), { message: '帯が理由に重なる' }).toBe(0);
      if (bar === '元に戻す') {
        await strip.getByRole('button', { name: '元に戻す', exact: true }).click();
        await expect(page.getByRole('button', { name: '消す題', exact: true })).toBeVisible();
      } else {
        await expect(strip.getByText('2 件を足しました')).toHaveCount(0);
      }
    });
  }

  for (const width of [390, 1280]) {
    for (const [kept, line] of [['もうある題', '話題 3'], ['長い行の理由', 'あ'.repeat(50)]] as const) {
      test(`Given 幅 ${String(width)} の 28 件の一覧で${kept}が残っている / When 消す / Then 「元に戻す」が画面の中に見えて、戻せる`, async ({ page }) => {
        await page.setViewportSize({ width, height: 800 });
        await openTopicTool(page, 'e2e-small-k');
        await addTopics(page, Array.from({ length: 28 }, (_, i) => `話題 ${String(i + 1)}`));
        const panel = page.getByRole('region', { name: 'お題の一覧', exact: true });
        await expect(panel.locator('.topic-list-items > li')).toHaveCount(28);
        const field = panel.getByLabel('足す話題');
        await field.fill(['足す題', line].join('\n'));
        await field.press('Enter');
        await expect(panel.locator('.topic-list-items > li')).toHaveCount(29);

        await page.getByRole('button', { name: '話題 2', exact: true }).click();
        await page.getByRole('group', { name: /話題 2/ }).getByRole('button', { name: '消す', exact: true }).click();

        const undo = page.locator('.topic-list-bar').getByRole('button', { name: '元に戻す', exact: true });
        await expect(undo).toBeInViewport(WHOLE);
        await undo.click();
        await expect(page.getByRole('button', { name: '話題 2', exact: true })).toBeVisible();
      });
    }
  }

  for (const width of [390, 320]) {
    test(`Given 幅 ${String(width)} でお題を時間割に足した / When 行を直して読み込めなくする / Then 打っている欄は上下に動かない`, async ({ page, openPeer }) => {
      await page.setViewportSize({ width, height: 800 });
      const url = await openAgendaTool(page, 'e2e-small-h');
      const writer = (await openPeer('small-writer-2')).page;
      await joinTopicTool(writer, url, 'e2e-small-i');
      await addTopics(writer, ['リリースの手順を見直す', '新しい人を受け入れる']);
      await page.getByRole('button', { name: 'お題の一覧から足す（2 件）', exact: true }).click();
      await page.getByRole('button', { name: '2 件（10 分）を足す', exact: true }).click();
      await expect(page.locator('.builder-added-load')).toBeVisible();

      for (const [field, value] of [
        [page.getByRole('spinbutton', { name: 'ステップ 1 の分' }), ''],
        [page.getByRole('textbox', { name: 'ステップ 2 の名前' }), ''],
        [page.getByRole('spinbutton', { name: 'ステップ 1 の分' }), '999'],
      ] as const) {
        await field.focus();
        const top = await field.evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
        const before = await field.inputValue();
        await field.fill(value);
        await expect(page.locator('.builder-added-reason')).toBeVisible();
        expect(await field.evaluate((el) => el.getBoundingClientRect().top + window.scrollY)).toBeCloseTo(top, 0);
        await field.fill(before);
        await expect(page.locator('.builder-added-load')).toBeVisible();
      }
    });
  }
});

/** `over` の箱と重なる `under` の要素の数 */
async function overlapping(page: Page, over: string, under: string): Promise<number> {
  return page.evaluate(
    ([a, b]) => {
      const tops = [...document.querySelectorAll(a!)].map((e) => e.getBoundingClientRect());
      return [...document.querySelectorAll(b!)].filter((e) => {
        const r = e.getBoundingClientRect();
        return tops.some((t) => r.top < t.bottom && r.bottom > t.top && r.left < t.right && r.right > t.left);
      }).length;
    },
    [over, under],
  );
}

/** 全文の行が、行の箱の中で折り返している（切れていない・横にはみ出さない） */
async function expectNoHorizontalOverflow(full: Locator): Promise<void> {
  expect(await full.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
}
