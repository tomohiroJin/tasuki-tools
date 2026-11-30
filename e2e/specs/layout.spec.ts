/**
 * 器の幅と段組み・読む面（#316 PR 1・設計正本 D1〜D3・E3・E4）: お題ツールと玄関。
 *
 * **タグを付けない（`local` 専用）。** 本番のルーム枠を消費して確かめる種類のものではない。
 *
 * 段組みは 2 区画（操作の面 `.ui-workspace-main`・脇 `.ui-workspace-side`）。poker は脇が左の読む面、
 * お題ツールは脇が右の読む面（タブつき）、timer は脇が右の参加者・メモ。
 * 狭い幅の「続きを読む」→ シート → Esc → フォーカスが戻る検査は `invite-sheet-md.spec.ts` にあるので、ここでは重ねない。
 *
 * 区画の位置は**区画どうしの相対位置**で見る（px の直値で見ると器の余白を変えるたびに壊れる）。
 * 押せる大きさ（44px）とボタンの字の折れは、`buttons.spec.ts`・`buttons-timer.spec.ts`・`buttons-checkin-roulette.spec.ts` が全画面・4 つの幅で合否にする（#316 PR 4・`expectScreenAcrossWidths`）。
 *
 * 測る補助は `support/layout.ts`。poker は `layout-poker.spec.ts`、timer は `layout-timer.spec.ts`（#723 で割った）。
 */
import { expect, test } from '../fixtures/test';
import {
  LONG_BODY,
  MAIN_MIN,
  REM,
  boxOf,
  expectBodyScrolls,
  expectNoHorizontalOverflow,
  expectReaderFitsScreen,
  expectReaderStaysOnScreen,
  expectSideIsReaderOnly,
  pageBox,
  relayTopicSyncAsDegraded,
} from '../support/layout';
import { openTopicTool, setTopic } from '../support/topic';

test.describe('お題ツールの部屋は読む面を右に持つ', () => {
  test('Given 幅 1920 / When 部屋を開く / Then 器は 1536px で、操作の面の右に読む面が並び、読む面の右端は器の内側の右端に揃う', async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 900 });
    await openTopicTool(page, 'layout-topic-wide');
    const box = await pageBox(page);
    expect(box.outer).toBe(96 * REM);
    const reader = await boxOf(page, '.ui-reader');
    const main = await boxOf(page, '.ui-workspace-main');
    expect(main.x + main.width).toBeLessThanOrEqual(reader.x);
    expect(reader.x + reader.width).toBeCloseTo(box.innerRight, 0);
    expect(reader.y).toBeCloseTo(main.y, 0);
  });

  test('Given 幅 1280・長い説明 / When お題を掲げる / Then 器の内側は 1152px 以上で、操作の面が左・読む面が右。本文は札の中でスクロールし、下までスクロールしても読む面は画面に留まる', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await openTopicTool(page, 'layout-topic-mid');
    await setTopic(page, 'FizzBuzz', LONG_BODY);
    expect((await pageBox(page)).inner).toBeGreaterThanOrEqual(72 * REM);
    const reader = await boxOf(page, '.ui-reader');
    const main = await boxOf(page, '.ui-workspace-main');
    expect(main.x + main.width).toBeLessThanOrEqual(reader.x);
    expect(main.width).toBeGreaterThanOrEqual(MAIN_MIN);
    await expectBodyScrolls(page);
    await expectReaderFitsScreen(page);
    // 操作の面が長いのはお題ツール（作る・書く）。実画面で足りなければ背を伸ばして、下までスクロールできる場面を必ず作る
    await page.locator('.ui-workspace-main').evaluate((el) => { el.style.minHeight = '3000px'; });
    expect(await page.evaluate(() => document.documentElement.scrollHeight > innerHeight)).toBe(true);
    await expectReaderStaysOnScreen(page);
  });

  test('Given 幅 1280・長い説明 / When 定型に落ちた知らせが出ている / Then 知らせは操作の面にあり、下までスクロールしても読む面と脇の区画が画面に留まる', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    // Given: 届く状態を「定型に落ちた」に書き換える中継を掛けてから開く（知らせは立っている間ずっと出る）
    await relayTopicSyncAsDegraded(page);
    await openTopicTool(page, 'layout-topic-notice');
    // When: 長い説明のお題を掲げる
    await setTopic(page, 'FizzBuzz', LONG_BODY);
    await expect(page.getByRole('status').filter({ hasText: '定型のお題にしました' })).toBeVisible();
    await page.locator('.ui-workspace-main').evaluate((el) => { el.style.minHeight = '3000px'; });
    // Then
    await expectReaderStaysOnScreen(page);
    await expectSideIsReaderOnly(page);
  });

  test('Given 幅 320 / When 部屋を開く / Then 横に溢れず、場のお題 → 書く → 作るの順に積み、下に空きを残さない', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 900 });
    await openTopicTool(page, 'layout-topic-narrow');
    await expectNoHorizontalOverflow(page);
    const side = await boxOf(page, '.ui-workspace-side');
    const main = await boxOf(page, '.ui-workspace-main');
    const workspace = await boxOf(page, '.ui-workspace');
    expect(side.y + side.height).toBeLessThanOrEqual(main.y);
    expect(main.x).toBeCloseTo(side.x, 0);
    expect(workspace.y + workspace.height).toBeCloseTo(main.y + main.height, 0);
  });
});

test.describe('玄関の器', () => {
  test('Given 幅 1280 / When 名乗る画面を開く / Then 器は 640px（読む・入力する）', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/');
    await expect(page.getByLabel('あなたの名前')).toBeVisible();
    expect((await pageBox(page)).outer).toBe(40 * REM);
  });

  test('Given 幅 1280 / When ルームを作る / Then 道具選びの器は 1152px', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/');
    await page.getByLabel('あなたの名前').fill('layout-hub');
    await page.getByRole('button', { name: 'ルームを作る' }).click();
    await expect(page.getByRole('list', { name: 'ツール' })).toBeVisible();
    expect((await pageBox(page)).outer).toBe(72 * REM);
  });
});
