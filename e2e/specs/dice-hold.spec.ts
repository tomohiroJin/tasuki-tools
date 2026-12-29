/**
 * 「振る」の長押しで、転がりの強さを選ぶ（#900）。`local` 専用（タグ無し）。
 *
 * 盤の描き方に依らないので、3D を待たない数字の盤で開く。段は固定の待ちでなく、札の表示を待ってから離す。
 * 強さは見た目だけなので出目は見ず、送った命令と届いた振りの `power` を見る。
 */
import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../fixtures/test';
import { createRoomAndOpenNumbersDice, joinRoomAndOpenDice, notationInput, rollButton } from '../support/dice';
import { SETTLE_TIMEOUT_MS } from '../support/dice-result';
import { parseFrames, watchSentFrames, watchWebSocketFrames, type FrameLog } from '../support/ws-frames';

const NAME_A = 'e2e-hold-a';
const NAME_B = 'e2e-hold-b';

const badge = (page: Page): Locator => page.locator('.dice-hold');

/** 送った `dice.roll` の命令 */
const rollsSent = (log: FrameLog): Record<string, unknown>[] =>
  (parseFrames(log.payloads) as Record<string, unknown>[]).filter((frame) => frame['command'] === 'dice.roll');

/** ルームを作って開き、式を入れる。送ったフレームの記録を返す */
async function openWithNotation(page: Page): Promise<{ sent: FrameLog; inviteUrl: string }> {
  const sent = watchSentFrames(page);
  const inviteUrl = await createRoomAndOpenNumbersDice(page, NAME_A);
  await notationInput(page).fill('2D6');
  return { sent, inviteUrl };
}

async function centerOf(target: Locator): Promise<{ x: number; y: number }> {
  const box = await target.boundingBox();
  if (box === null) throw new Error('箱が測れない');
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** 「振る」の中心でマウスを押し下げる（押したまま返る） */
async function pressDown(page: Page): Promise<{ x: number; y: number }> {
  await expect(rollButton(page)).toBeEnabled();
  const at = await centerOf(rollButton(page));
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  return at;
}

/** 「ログ N」（広い幅はタブ・積む幅はボタン）。止まった振りの数で増える */
const logCount = (page: Page, n: number): Locator =>
  page.getByRole('tab', { name: `ログ ${n}`, exact: true }).or(page.getByRole('button', { name: `ログ ${n}`, exact: true }));

/**
 * @requirements #900
 */
test.describe('「振る」の長押しで強さを選ぶ', () => {
  test('Given 2 人が同じルーム / When 片方が強まで押し続けて離す / Then 1 回だけ振り、命令にも相手へ届く振りにも strong が載る', async ({ page, openPeer }) => {
    // Given
    const { sent, inviteUrl } = await openWithNotation(page);
    const peer = await openPeer('dice-hold-b');
    const received = watchWebSocketFrames(peer.page);
    await joinRoomAndOpenDice(peer.page, inviteUrl, NAME_B);

    // When
    await pressDown(page);
    await expect(badge(page)).toContainText('強');
    await page.mouse.up();

    // Then
    await expect(logCount(page, 1)).toBeVisible({ timeout: SETTLE_TIMEOUT_MS });
    expect(rollsSent(sent).map((frame) => frame['power'])).toEqual(['strong']);
    await expect(badge(page)).toHaveCount(0);
    await expect
      .poll(() =>
        (parseFrames(received.payloads) as { type?: string; state?: { rolls: { power?: string }[] } }[])
          .flatMap((frame) => (frame.type === 'dice' ? (frame.state?.rolls ?? []) : []))
          .map((roll) => roll.power)
          .at(-1),
      )
      .toBe('strong');
  });

  test('Given 強まで押している / When ボタンの外へ外れて離し、そのあと短く押す / Then 外では振らず、短く押した 1 回だけで power は載らない', async ({ page }) => {
    // Given
    const { sent } = await openWithNotation(page);
    await pressDown(page);
    await expect(badge(page)).toContainText('強');

    // When
    await page.mouse.move(1, 1);
    await page.mouse.up();
    await expect(badge(page)).toHaveCount(0);
    await rollButton(page).click();

    // Then
    await expect(logCount(page, 1)).toBeVisible({ timeout: SETTLE_TIMEOUT_MS });
    expect(rollsSent(sent)).toHaveLength(1);
    expect(rollsSent(sent)[0]).not.toHaveProperty('power');
  });

  test('Given 「振る」にフォーカス / When Space を強まで押し続けて離す / Then 1 回だけ振り、strong が載る', async ({ page }) => {
    // Given
    const { sent } = await openWithNotation(page);
    await expect(rollButton(page)).toBeEnabled();
    await rollButton(page).focus();

    // When
    await page.keyboard.down('Space');
    await expect(badge(page)).toContainText('強');
    await page.keyboard.up('Space');

    // Then
    await expect(logCount(page, 1)).toBeVisible({ timeout: SETTLE_TIMEOUT_MS });
    expect(rollsSent(sent).map((frame) => frame['power'])).toEqual(['strong']);
  });

  test('Given 320×640・文字 200% / When 長押しで札が出る / Then 札は画面からはみ出さず、盤も帯も「振る」も動かない', async ({ page }) => {
    // Given
    await page.setViewportSize({ width: 320, height: 640 });
    const { sent } = await openWithNotation(page);
    await page.evaluate(() => (document.documentElement.style.fontSize = '200%'));
    await rollButton(page).scrollIntoViewIfNeeded();
    // 「振る」は押すと 2px 沈む（`.ui-button` の `:active`）。変形を含まない段組みの位置で比べる
    const boxes = () =>
      page.evaluate(() =>
        ['.dice-stage-area', '.dice-form', '.dice-roll'].map((selector) => {
          const { offsetLeft, offsetTop, offsetWidth, offsetHeight } = document.querySelector<HTMLElement>(selector)!;
          return { selector, offsetLeft, offsetTop, offsetWidth, offsetHeight, scrollY: window.scrollY };
        }),
      );
    const before = await boxes();

    // When
    await pressDown(page);
    await expect(badge(page)).toContainText('強');

    // Then
    const box = (await badge(page).boundingBox())!;
    expect(box.x, '札の左端').toBeGreaterThanOrEqual(0);
    expect(box.x + box.width, '札の右端').toBeLessThanOrEqual(320);
    expect(box.y, '札の上端').toBeGreaterThanOrEqual(0);
    expect(await boxes()).toEqual(before);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await page.mouse.move(1, 1);
    await page.mouse.up();
    expect(rollsSent(sent)).toEqual([]);
  });
});

/**
 * @requirements #900（スマートフォンは長押しの後に `click` を出さないことがある）
 */
test.describe('指の長押し', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  test('Given 指で「振る」に触れる / When 強まで置いたままにして離す / Then 1 回だけ振り、strong が載る', async ({ page }) => {
    // Given
    const { sent } = await openWithNotation(page);
    await expect(rollButton(page)).toBeEnabled();
    const at = await centerOf(rollButton(page));
    const cdp = await page.context().newCDPSession(page);

    // When
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] });
    await expect(badge(page)).toContainText('強');
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });

    // Then
    await expect(logCount(page, 1)).toBeVisible({ timeout: SETTLE_TIMEOUT_MS });
    expect(rollsSent(sent).map((frame) => frame['power'])).toEqual(['strong']);
  });

  test('Given 指で長押しの途中 / When ボタンの中で 18px ずれてから離す / Then ページの送りに取られず、strong で 1 回振る', async ({ page }) => {
    // Given
    const { sent } = await openWithNotation(page);
    await expect(rollButton(page)).toBeEnabled();
    const at = await centerOf(rollButton(page));
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] });
    await expect(badge(page)).toContainText('弱');

    // When
    for (const dy of [6, 12, 18]) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: at.x, y: at.y + dy }] });
    await expect(badge(page)).toContainText('強');
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });

    // Then
    await expect(logCount(page, 1)).toBeVisible({ timeout: SETTLE_TIMEOUT_MS });
    expect(rollsSent(sent).map((frame) => frame['power'])).toEqual(['strong']);
  });
});

/**
 * @requirements #900（動きを減らす設定では、ためない）
 */
test.describe('動きを減らす設定の長押し', () => {
  test.use({ reducedMotion: 'reduce' });

  test('Given 動きを減らす設定 / When 「振る」を長く押して離す / Then 札は出ず、power を載せずに 1 回振る', async ({ page }) => {
    // Given
    const { sent } = await openWithNotation(page);

    // When: 出ないことを見るので、強の境目（1.5 秒）を越える固定の長さを押す
    await pressDown(page);
    await page.waitForTimeout(1_800);
    await expect(badge(page)).toHaveCount(0);
    await page.mouse.up();

    // Then
    await expect.poll(() => rollsSent(sent).length).toBe(1);
    expect(rollsSent(sent)[0]).not.toHaveProperty('power');
  });
});
