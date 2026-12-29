/**
 * 保存したパターンの札の長押しで、転がりの強さを選ぶ（#907）。`local` 専用（タグ無し）。
 *
 * 盤の描き方に依らないので、3D を待たない数字の盤で開く。段は固定の待ちでなく、段の札の表示を待ってから動かす・離す。
 * 指の操作は CDP の touch で送る（ブラウザが列やページを送るかどうかまで実物で見る）。
 */
import type { CDPSession, Locator, Page } from '@playwright/test';
import { expect, test } from '../fixtures/test';
import { createRoomAndOpenNumbersDice, settleScroll } from '../support/dice';
import { settleStageFirstPaint } from '../support/dice-stage';
import { parseFrames, watchSentFrames, type FrameLog } from '../support/ws-frames';

const NAME = 'e2e-pattern-hold';
/** 名前は 1 枚ずつ違い、式は 2D6+番号。列も一覧も送れる件数 */
const ITEMS = Array.from({ length: 20 }, (_, i) => ({
  id: `h${i}`,
  name: `戦闘の命中${i}`,
  spec: { terms: [{ count: 2, sides: 6, color: 'auto' }], modifier: i },
}));

const badge = (page: Page): Locator => page.locator('.dice-hold');
const cards = (page: Page): Locator => page.locator('.dice-pattern-card');
const list = (page: Page): Locator => page.locator('.dice-pattern-cards');

/** 送った `dice.roll` の命令 */
const rollsSent = (log: FrameLog): Record<string, unknown>[] =>
  (parseFrames(log.payloads) as Record<string, unknown>[]).filter((frame) => frame['command'] === 'dice.roll');

/** パターンを保存した状態で開き、札が押せるまで待つ。送ったフレームの記録を返す */
async function openWithPatterns(page: Page): Promise<FrameLog> {
  const sent = watchSentFrames(page);
  await createRoomAndOpenNumbersDice(page, NAME);
  await page.evaluate((items) => localStorage.setItem('tasuki.dice.patterns', JSON.stringify({ version: 1, items })), ITEMS);
  await page.reload();
  await settleStageFirstPaint(page);
  // 押せるようになるまで待つ（trial は待つだけで、押さない）
  await cards(page).first().click({ trial: true });
  return sent;
}

async function centerOf(target: Locator): Promise<{ x: number; y: number }> {
  const box = await target.boundingBox();
  if (box === null) throw new Error('箱が測れない');
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

const touch = (cdp: CDPSession, type: 'touchStart' | 'touchMove' | 'touchEnd', at?: { x: number; y: number }) =>
  cdp.send('Input.dispatchTouchEvent', { type, touchPoints: at === undefined ? [] : [at] });

const scrollOf = (page: Page) => list(page).evaluate((el) => ({ left: el.scrollLeft, top: el.scrollTop, pageY: window.scrollY }));

/**
 * @requirements #907
 */
test.describe('パターンの札の長押しで強さを選ぶ', () => {
  const WIDTHS = [
    [320, 640],
    [390, 844],
    [768, 1024],
    [1280, 800],
    [1920, 1080],
  ] as const;

  for (const [width, height] of WIDTHS) {
    test(`Given ${width}px / When 札を強まで押す / Then 段の札は画面の内側に出て段組みは動かず、外で離せば振らない`, async ({ page }) => {
      // Given
      await page.setViewportSize({ width, height });
      const sent = await openWithPatterns(page);
      const card = cards(page).first();
      await card.scrollIntoViewIfNeeded();
      // 押した札は 2px 沈むので、変形を含まない段組みの位置で比べる
      const boxes = () =>
        page.evaluate(() =>
          ['.dice-stage-area', '.dice-rail', '.dice-form', '.dice-pattern-cards', '.dice-pattern-card'].map((selector) => {
            const { offsetLeft, offsetTop, offsetWidth, offsetHeight } = document.querySelector<HTMLElement>(selector)!;
            return { selector, offsetLeft, offsetTop, offsetWidth, offsetHeight, scrollY: window.scrollY };
          }),
        );
      const before = await boxes();
      const at = await centerOf(card);

      // When
      await page.mouse.move(at.x, at.y);
      await page.mouse.down();
      await expect(badge(page)).toContainText('強');

      // Then
      const box = (await badge(page).boundingBox())!;
      const pressed = (await card.boundingBox())!;
      expect(box.x, '段の札の左端').toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, '段の札の右端').toBeLessThanOrEqual(width);
      expect(box.y, '段の札の上端').toBeGreaterThanOrEqual(0);
      expect(box.y + box.height, '段の札は押している札の上').toBeLessThanOrEqual(pressed.y);
      expect(await boxes()).toEqual(before);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      await page.mouse.move(1, 1);
      await page.mouse.up();
      await expect(badge(page)).toHaveCount(0);
      expect(rollsSent(sent)).toEqual([]);
    });
  }

  test('Given 1280×800 で下端に半分隠れた札 / When 強まで押して、一覧の外（隠れた部分の上）で離す / Then 振らない', async ({ page }) => {
    // Given
    await page.setViewportSize({ width: 1280, height: 800 });
    const sent = await openWithPatterns(page);
    // 一覧の下端が札の中ほどに来るまで、一覧だけを送る
    const at = await list(page).evaluate((el) => {
      const edge = el.getBoundingClientRect();
      const card = el.querySelectorAll<HTMLElement>('.dice-pattern-card')[10]!;
      el.scrollTop += card.getBoundingClientRect().top + card.offsetHeight / 2 - edge.bottom;
      const box = card.getBoundingClientRect();
      return { x: box.left + box.width / 2, inside: edge.bottom - 6, hidden: edge.bottom + 6, bottom: box.bottom };
    });
    if (at.hidden >= at.bottom) throw new Error(`札が下端で半分隠れていない: ${JSON.stringify(at)}`);
    await page.mouse.move(at.x, at.inside);
    await page.mouse.down();
    await expect(badge(page)).toContainText('強');

    // When
    await page.mouse.move(at.x, at.hidden);
    await page.mouse.up();

    // Then: 次の短い 1 回だけが届くことで、外で離した方は振っていないことを確かめる
    await expect(badge(page)).toHaveCount(0);
    await cards(page).nth(9).click();
    await expect.poll(() => rollsSent(sent).length).toBe(1);
    expect(rollsSent(sent)[0]).toMatchObject({ modifier: 9 });
    expect(rollsSent(sent)[0]).not.toHaveProperty('power');
  });

  test('Given 320px・文字 200% / When 札を強まで押す / Then 段の札は画面からはみ出さない', async ({ page }) => {
    // Given
    await page.setViewportSize({ width: 320, height: 640 });
    await openWithPatterns(page);
    await page.evaluate(() => (document.documentElement.style.fontSize = '200%'));
    const card = cards(page).first();
    await card.scrollIntoViewIfNeeded();
    const at = await centerOf(card);

    // When
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    await expect(badge(page)).toContainText('強');

    // Then
    const box = (await badge(page).boundingBox())!;
    expect(box.x, '段の札の左端').toBeGreaterThanOrEqual(0);
    expect(box.x + box.width, '段の札の右端').toBeLessThanOrEqual(320);
    expect(box.y, '段の札の上端').toBeGreaterThanOrEqual(0);
  });

  for (const width of [320, 390] as const) {
    test(`Given ${width}px で右端に覗く札 / When 強まで押す / Then どの段の札も画面の右からはみ出さない`, async ({ page }) => {
      // Given
      await page.setViewportSize({ width, height: 844 });
      await openWithPatterns(page);
      const at = await cards(page).evaluateAll((all) => {
        const edge = all[0]!.closest('.dice-pattern-cards')!.getBoundingClientRect().right;
        const peeking = all.map((card) => card.getBoundingClientRect()).find((box) => box.right > edge && box.left < edge - 16);
        if (peeking === undefined) throw new Error('右端に覗く札が無い');
        return { x: peeking.left + 8, y: peeking.top + peeking.height / 2 };
      });
      // 段は短い間しか見えないので、画面の中で段が変わるたびに右端を控えておき、後で読む
      await page.evaluate(() => {
        const seen: Record<string, number> = {};
        Object.assign(window, { badgeRights: seen });
        new MutationObserver(() => {
          const badge = document.querySelector('.dice-hold');
          if (badge !== null) seen[badge.textContent ?? ''] = badge.getBoundingClientRect().right;
        }).observe(document.body, { childList: true, subtree: true, characterData: true });
      });

      // When
      await page.mouse.move(at.x, at.y);
      await page.mouse.down();
      await expect(badge(page)).toContainText('強');

      // Then
      const rights = await page.evaluate(() => (window as unknown as { badgeRights: Record<string, number> }).badgeRights);
      expect(Object.keys(rights)).toEqual(['弱', 'ふつう', '強']);
      for (const [label, right] of Object.entries(rights)) expect(right, `「${label}」の右端`).toBeLessThanOrEqual(width);
    });
  }

  test('Given 札にフォーカス / When Space を強まで押し続けて離す / Then その札の式で 1 回だけ振り、strong が載る', async ({ page }) => {
    // Given
    const sent = await openWithPatterns(page);
    await cards(page).nth(1).focus();

    // When
    await page.keyboard.down('Space');
    await expect(badge(page)).toContainText('強');
    await page.keyboard.up('Space');

    // Then
    await expect.poll(() => rollsSent(sent).length).toBe(1);
    expect(rollsSent(sent)[0]).toMatchObject({ power: 'strong', modifier: 1 });
  });
});

/**
 * @requirements #907（指の長押し。段が出る前の送りは列へ、段が出た後は送らせない）
 */
test.describe('パターンの札の指の長押し', () => {
  test.use({ hasTouch: true });

  for (const [label, viewport, move] of [
    ['横に送る 1 列', { width: 390, height: 844 }, { x: -18, y: 0 }],
    ['縦の一覧', { width: 1280, height: 800 }, { x: 0, y: -18 }],
  ] as const) {
    test(`Given ${label}の札を指で押している / When 段が出た後に 18px ずれてから強で離す / Then 送らず、strong で 1 回振る`, async ({ page }) => {
      // Given
      await page.setViewportSize(viewport);
      const sent = await openWithPatterns(page);
      await settleScroll(page);
      const at = await centerOf(cards(page).first());
      const before = await scrollOf(page);
      const cdp = await page.context().newCDPSession(page);
      await touch(cdp, 'touchStart', at);
      await badge(page).waitFor();

      // When
      for (const step of [1 / 3, 2 / 3, 1]) await touch(cdp, 'touchMove', { x: at.x + move.x * step, y: at.y + move.y * step });
      await expect(badge(page)).toContainText('強');
      await touch(cdp, 'touchEnd');

      // Then
      await expect.poll(() => rollsSent(sent).length).toBe(1);
      expect(rollsSent(sent)[0]).toMatchObject({ power: 'strong' });
      expect(await scrollOf(page)).toEqual(before);
    });
  }

  test('Given 横に送る 1 列 / When 札に触れてすぐ横へ送る / Then 列が動き、振らない', async ({ page }) => {
    // Given
    await page.setViewportSize({ width: 390, height: 844 });
    const sent = await openWithPatterns(page);
    const at = await centerOf(cards(page).first());
    const cdp = await page.context().newCDPSession(page);

    // When
    await touch(cdp, 'touchStart', at);
    for (const dx of [20, 40, 80, 120]) await touch(cdp, 'touchMove', { x: at.x - dx, y: at.y });
    await touch(cdp, 'touchEnd');

    // Then: 列が動いたことを見てから、次の短い 1 回だけが届くことで「振っていない」を確かめる
    await expect.poll(async () => (await scrollOf(page)).left).toBeGreaterThan(0);
    await expect(badge(page)).toHaveCount(0);
    await cards(page).nth(2).click();
    await expect.poll(() => rollsSent(sent).length).toBe(1);
    expect(rollsSent(sent)[0]).toMatchObject({ modifier: 2 });
    expect(rollsSent(sent)[0]).not.toHaveProperty('power');
  });
});

/**
 * @requirements #907（流れている列を指で止めて置いたままにしても、止めた所の札で振らない）
 */
test.describe('惰性の送りを指で止める', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 768, height: 1024 } });

  test('Given 札の列が惰性で流れている / When 指で止めて長く置いてから離す / Then 段は出ず、振らない', async ({ page }) => {
    // Given
    const sent = await openWithPatterns(page);
    const at = await centerOf(cards(page).nth(2));
    const cdp = await page.context().newCDPSession(page);
    // 時刻を詰めて送ると、ブラウザが速い指の払いとして扱い、離した後も流れる
    const now = Date.now() / 1000;
    const swipe = (type: 'touchStart' | 'touchMove' | 'touchEnd', step: number) =>
      cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: type === 'touchEnd' ? [] : [{ x: at.x - step * 25, y: at.y }],
        timestamp: now + step * 0.01,
      });
    await swipe('touchStart', 0);
    for (let step = 1; step <= 10; step += 1) await swipe('touchMove', step);
    await swipe('touchEnd', 10.5);
    const released = (await scrollOf(page)).left;
    await page.waitForTimeout(40);
    if ((await scrollOf(page)).left === released) throw new Error('列が流れていない');

    // When: 出ないことを見るので、弱の境目（300ms）を越える固定の長さを置く
    await touch(cdp, 'touchStart', at);
    await page.waitForTimeout(1_000);
    await expect(badge(page)).toHaveCount(0);
    await touch(cdp, 'touchEnd');

    // Then: 止まった後の短い 1 回だけが届くことで、止めた指では振っていないことを確かめる
    await cards(page).nth(3).click();
    await expect.poll(() => rollsSent(sent).length).toBe(1);
    expect(rollsSent(sent)[0]).not.toHaveProperty('power');
    expect(rollsSent(sent)[0]).toMatchObject({ modifier: 3 });
  });
});

