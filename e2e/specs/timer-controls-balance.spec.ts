/**
 * timer の操作の帯の釣り合い（#979）。タグは付けない。
 *
 * 40rem 以上の帯は部品の既定で右寄せになり、時計の中心より右へ寄って見えた。帯は時計の下の中央に 2×2 で置き、
 * 状態でボタンの数や字が変わっても押す所を動かさない。軸は帯でなく**時計の箱**から取る（対象自身から期待を作らない）。
 */
import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures/test';
import { expectNoHorizontalOverflowSettled } from '../support/layout';
import { createRoom, joinAsDriver, lobbyRotationRow } from '../support/timer';

/** 1 つのボタンの最大幅(px)。広い画面で間延びしないための上限（12rem）。 */
const BUTTON_MAX = 192;

interface Rect {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

interface Dock {
  /** 時計（`role="timer"`）の中心の x。 */
  readonly axis: number;
  /** ボタン。x は画面の左端から、top は帯の上端から（帯より上の中身の高さは状態で変わる） */
  readonly buttons: readonly Rect[];
}

/** 動き（登場の演出・ホバーの浮き）が落ち着いてから帯を読む。 */
async function readDock(page: Page): Promise<Dock> {
  await page.mouse.move(0, 0);
  await page.evaluate(async () => {
    const finite = document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity);
    await Promise.all(finite.map((a) => a.finished.catch(() => undefined)));
  });
  return page.evaluate(() => {
    const timer = document.querySelector('[role="timer"]');
    const dock = document.querySelector('.session-actions');
    if (timer === null || dock === null) throw new Error('時計か操作の帯が無い（判定が空振りする）');
    const t = timer.getBoundingClientRect();
    const top = dock.getBoundingClientRect().top;
    const buttons = [...dock.querySelectorAll('button')].map((b) => {
      const r = b.getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top - top, width: r.width, height: r.height };
    });
    return { axis: t.left + t.width / 2, buttons };
  });
}

function expectCentered(dock: Dock, label: string): void {
  const center = (Math.min(...dock.buttons.map((b) => b.left)) + Math.max(...dock.buttons.map((b) => b.right))) / 2;
  expect(Math.abs(center - dock.axis), `${label}: 帯の中心が時計の中心からずれている（${center - dock.axis}px）`).toBeLessThanOrEqual(1);
}

/** 字だけの箱の中心が時計の中心にそろう（段落の箱は帯の幅いっぱいなので、字の範囲を測る）。 */
async function expectTextCentered(page: Page, selector: string, axis: number, label: string): Promise<void> {
  const center = await page.locator(selector).evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    const r = range.getBoundingClientRect();
    return r.left + r.width / 2;
  });
  expect(Math.abs(center - axis), `${label}: 帯の下の補足が時計の中心からずれている（${center - axis}px）`).toBeLessThanOrEqual(1);
}

/** 同じ場所（左右・帯の中の高さ）。 */
function expectSamePlace(a: Rect, b: Rect, label: string): void {
  for (const key of ['left', 'right', 'top', 'height'] as const) {
    expect(Math.abs(a[key] - b[key]), `${label}: ${key} が動いた（${a[key]} → ${b[key]}）`).toBeLessThanOrEqual(1);
  }
}

test.describe('timer の操作の帯の釣り合い', () => {
  for (const width of [768, 1280, 1920]) {
    test(`Given 幅 ${width} のセッション / When 一時停止と待ちを行き来する / Then 帯は時計の中心にそろい、押す所は動かない`, async ({
      page,
      openPeer,
    }) => {
      // Given
      await page.setViewportSize({ width, height: 900 });
      const code = await createRoom(page, 'e2e-a');
      const guest = await openPeer('timer-balance-guest');
      await joinAsDriver(guest.page, code, 'e2e-b');
      await expect(lobbyRotationRow(page, 'e2e-b', 2)).toHaveCount(1);
      await page.getByRole('button', { name: 'セッションを開始' }).click();
      await expect(page.getByRole('timer')).toBeVisible();
      const actions = page.locator('.session-actions');

      // Then: 動いている
      const running = await readDock(page);
      expect(running.buttons).toHaveLength(4);
      expectCentered(running, '動いている');
      for (const b of running.buttons) expect(b.width, 'ボタンが間延びしている').toBeLessThanOrEqual(BUTTON_MAX + 1);

      // When / Then: 一時停止（主の字が「一時停止」から「再開」へ短くなる）
      await actions.getByRole('button', { name: '一時停止' }).click();
      await expect(actions.getByRole('button', { name: '再開' })).toBeVisible();
      const paused = await readDock(page);
      expectCentered(paused, '一時停止');
      paused.buttons.forEach((b, i) => expectSamePlace(running.buttons[i]!, b, `一時停止の ${i + 1} つ目`));
      await expectTextCentered(page, '#agent-wait-unavailable', paused.axis, '一時停止');

      // When / Then: エージェント待ち（ボタンが 3 つになる）
      await actions.getByRole('button', { name: '再開' }).click();
      await actions.getByRole('button', { name: 'エージェント待ち' }).click();
      await expect(actions.getByRole('button', { name: '待ちを終える' })).toBeVisible();
      const waiting = await readDock(page);
      expect(waiting.buttons).toHaveLength(3);
      expectCentered(waiting, 'エージェント待ち');
      expectSamePlace(running.buttons[0]!, waiting.buttons[0]!, '待ちの時間リセット');
      expectSamePlace(running.buttons[1]!, waiting.buttons[1]!, '待ちのスキップ');
      // 主は同じ段で、動いていたときの主の場所を覆う（右端も同じ）
      const primary = running.buttons[3]!;
      const end = waiting.buttons[2]!;
      expect(Math.abs(end.top - primary.top), '待ちを終えるの段が動いた').toBeLessThanOrEqual(1);
      expect(Math.abs(end.right - primary.right), '待ちを終えるの右端が動いた').toBeLessThanOrEqual(1);
      expect(end.left, '待ちを終えるが一時停止の場所を覆っていない').toBeLessThanOrEqual(primary.left + 1);
    });
  }

  test('Given 幅 320・390 のセッション / When 帯を見る / Then 2 列で 44px 以上、横に溢れない', async ({ page }) => {
    // Given
    await page.setViewportSize({ width: 390, height: 844 });
    await createRoom(page, 'e2e-a');
    await page.getByRole('button', { name: 'セッションを開始' }).click();
    await expect(page.getByRole('timer')).toBeVisible();

    for (const width of [320, 390]) {
      // When
      await page.setViewportSize({ width, height: 844 });

      // Then
      await expectNoHorizontalOverflowSettled(page);
      const { buttons } = await readDock(page);
      expect(buttons, `幅 ${width}`).toHaveLength(4);
      expect(new Set(buttons.map((b) => Math.round(b.left))).size, `幅 ${width}: 2 列でない`).toBe(2);
      for (const b of buttons) {
        expect(b.height, `幅 ${width}: 押せる高さ`).toBeGreaterThanOrEqual(44);
        expect(b.left, `幅 ${width}: 左へはみ出す`).toBeGreaterThanOrEqual(0);
        expect(b.right, `幅 ${width}: 右へはみ出す`).toBeLessThanOrEqual(width);
      }
    }
  });
});
