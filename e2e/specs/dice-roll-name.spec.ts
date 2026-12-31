/**
 * 名前のある保存したパターンで振ると、ログに名前が出る（#919）。`local` 専用（タグ無し）。
 *
 * 盤の描き方に依らないので、3D を待たない数字の盤で開く。パターンは端末の保存を直に置いて用意する。
 */
import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures/test';
import { createRoomAndOpenNumbersDice, joinRoomAndOpenDice, logEntries, openLog, rollButton, secretCheckbox, settleRailLayout } from '../support/dice';
import { lastCard, SETTLE_TIMEOUT_MS } from '../support/dice-result';
import { settleStageFirstPaint } from '../support/dice-stage';
import { parseFrames, watchWebSocketFrames } from '../support/ws-frames';

const NAME_A = 'e2e-roll-name-a';
const NAME_B = 'e2e-roll-name-b';
/** 上限（20 字）いっぱいの名前。行がはみ出さないかは、この長さで見る */
const PATTERN_NAME = '命中判定あいうえおかきくけこさしすせそた';
const SPEC = { terms: [{ count: 10, sides: 20, color: 'auto' }], modifier: -999 };
const EXPR = '10D20-999';
/** 2 つ目は同じ式の名前なし。直前の札の高さを、名前の有無で比べる */
const ITEMS = [
  { id: 'n1', name: PATTERN_NAME, spec: SPEC },
  { id: 'n2', name: '', spec: SPEC },
];

/** パターンを 1 つ保存した状態で開き、参加用 URL を返す */
async function openWithPattern(page: Page): Promise<string> {
  const inviteUrl = await createRoomAndOpenNumbersDice(page, NAME_A);
  await page.evaluate((items) => localStorage.setItem('tasuki.dice.patterns', JSON.stringify({ version: 1, items })), ITEMS);
  await page.reload();
  await settleStageFirstPaint(page);
  return inviteUrl;
}

const pressPattern = (page: Page): Promise<void> => page.locator('.dice-pattern-card').first().click();

/**
 * @requirements #919
 */
test.describe('ダイスのパターンの名前', () => {
  test('Given 2 人のルーム / When 名前のあるパターンで振る / Then 両方のログの行に名前が出る', async ({ page, openPeer }) => {
    // Given
    const inviteUrl = await openWithPattern(page);
    const peer = await openPeer('dice-name-b');
    await joinRoomAndOpenDice(peer.page, inviteUrl, NAME_B);

    // When
    await pressPattern(page);

    // Then
    for (const target of [page, peer.page]) {
      await openLog(target);
      const entry = logEntries(target).first();
      await expect(entry).toBeVisible({ timeout: SETTLE_TIMEOUT_MS });
      await expect(entry.locator('.dice-entry-name')).toHaveText(PATTERN_NAME);
    }
  });

  test('Given 2 人のルーム / When 伏せて名前のあるパターンで振る / Then 相手の画面にも受けた通信にも名前が無い', async ({ page, openPeer }) => {
    // Given: 相手が受けるフレームは、入る前から集める
    const inviteUrl = await openWithPattern(page);
    const peer = await openPeer('dice-name-b');
    const received = watchWebSocketFrames(peer.page);
    await joinRoomAndOpenDice(peer.page, inviteUrl, NAME_B);

    // When
    await secretCheckbox(page).check();
    await pressPattern(page);

    // Then: 行が出るのを待ってから、無いものを確かめる
    await openLog(peer.page);
    await expect(logEntries(peer.page).first()).toBeVisible({ timeout: SETTLE_TIMEOUT_MS });
    await expect(peer.page.locator('main'), '相手の画面に名前が無い').not.toContainText(PATTERN_NAME);
    const withRoll = received.payloads.filter((payload) => payload.includes('"rolls":[{'));
    expect(withRoll.length, '振りを載せたダイスのフレームを受けている').toBeGreaterThan(0);
    for (const payload of received.payloads) {
      const frame = parseFrames([payload])[0] as { type?: unknown } | undefined;
      if (frame?.type === 'dice') expect(payload, 'ダイスのフレームに名前が無い').not.toContain(PATTERN_NAME);
    }
  });

  for (const [width, height] of [[320, 640], [390, 844], [768, 1024], [1280, 800], [1920, 1080]] as const) {
    test(`Given ${width}px / When 20 字の名前のある行を見る / Then 行は横にはみ出さず、名前も合計も行の内側にある`, async ({ page }) => {
      // Given
      await page.setViewportSize({ width, height });
      await openWithPattern(page);

      // When
      await pressPattern(page);
      await openLog(page);
      const entry = logEntries(page).first();
      await expect(entry).toBeVisible({ timeout: SETTLE_TIMEOUT_MS });

      // Then
      const measured = await entry.evaluate((el) => {
        const row = el.getBoundingClientRect();
        const outside = ['.dice-entry-head', '.dice-entry-name', '.dice-entry-expr', '.dice-entry-total'].filter((selector) =>
          [...el.querySelector(selector)!.getClientRects()].some((box) => box.left < row.left - 0.5 || box.right > row.right + 0.5),
        );
        return { outside, overflow: el.scrollWidth - el.clientWidth };
      });
      expect(measured.outside, '行の外へ出た部分').toEqual([]);
      expect(measured.overflow, '行の横のはみ出し').toBeLessThanOrEqual(0);
    });
  }

  for (const [width, height] of [[320, 640], [390, 844], [1280, 800]] as const) {
    test(`Given ${width}px・文字 200% / When 20 字の名前のある行を見る / Then 行は横にはみ出さず、名前・式・出目・合計が重ならない`, async ({ page }) => {
      // Given
      await page.setViewportSize({ width, height });
      await openWithPattern(page);
      await page.evaluate(() => (document.documentElement.style.fontSize = '200%'));

      // When
      await pressPattern(page);
      await openLog(page);
      const entry = logEntries(page).first();
      await expect(entry).toBeVisible({ timeout: SETTLE_TIMEOUT_MS });

      // Then
      const measured = await entry.evaluate((el) => {
        const row = el.getBoundingClientRect();
        const parts = ['.dice-entry-name', '.dice-entry-expr', '.dice-entry-row', '.dice-entry-total'].map((selector) => ({
          selector,
          boxes: [...el.querySelector(selector)!.getClientRects()],
        }));
        const outside = parts.filter(({ boxes }) => boxes.some((box) => box.left < row.left - 0.5 || box.right > row.right + 0.5)).map((p) => p.selector);
        // 行の高さが詰まっていると、続く行の字の箱はわずかに重なる。低い方の半分を超える重なりだけを数える
        const covers = (a: DOMRect, b: DOMRect): boolean =>
          Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
          Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > Math.min(a.height, b.height) / 2;
        const overlaps = parts.flatMap((a, i) =>
          parts
            .slice(i + 1)
            .filter((b) => a.boxes.some((x) => b.boxes.some((y) => covers(x, y))))
            .map((b) => `${a.selector} と ${b.selector}`),
        );
        return { outside, overlaps, overflow: el.scrollWidth - el.clientWidth };
      });
      expect(measured.outside, '行の外へ出た部分').toEqual([]);
      expect(measured.overlaps, '重なった部分').toEqual([]);
      expect(measured.overflow, '行の横のはみ出し').toBeLessThanOrEqual(0);
    });
  }
});

const CARD_WIDTHS = [320, 390, 768, 1280] as const;

/** 直前の札を 1 つの幅で測る。箱の重なり・横の溢れ・名前の頭と式の見え方を返す */
async function measureCard(page: Page) {
  const inside = await lastCard(page).evaluate((card) => {
    const parts = [...card.querySelectorAll(':scope > .dice-last-kicker, :scope > .dice-last-who, :scope > .dice-last-total, :scope > .dice-reveal')]
      .map((child) => ({ name: child.className, box: child.getBoundingClientRect() }));
    const overlaps = parts.flatMap((a, i) =>
      parts
        .slice(i + 1)
        .filter((b) => Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left) > 0.5 && Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top) > 0.5)
        .map((b) => `${a.name} / ${b.name}`),
    );
    const name = card.querySelector('.dice-last-roll');
    let head: { offset: number; shownEm: number } | null = null;
    if (name !== null) {
      const line = card.querySelector('.dice-last-expr')!.getBoundingClientRect();
      const box = name.getClientRects()[0]!;
      head = { offset: box.left - line.left, shownEm: (Math.min(box.right, line.right) - box.left) / Number.parseFloat(getComputedStyle(name).fontSize) };
    }
    // 式の字のうち、式の行と自分の箱の内側に見えている分
    const line = card.querySelector<HTMLElement>('.dice-last-expr')!;
    const lineBox = line.getBoundingClientRect();
    const holder = card.querySelector('.dice-last-formula') ?? line;
    const holderBox = holder.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents([...holder.childNodes].at(-1)!);
    const text = range.getBoundingClientRect();
    const left = Math.max(text.left, lineBox.left, holderBox.left);
    const shown = Math.max(0, Math.min(text.right, lineBox.right, holderBox.right) - left);
    const formula = { shownEm: shown / Number.parseFloat(getComputedStyle(holder).fontSize), whole: shown >= text.width - 0.5 };
    return { overlaps, head, formula };
  });
  const height = (await lastCard(page).boundingBox())?.height ?? Number.NaN;
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  return { ...inside, height, overflow };
}

/**
 * @requirements #919
 */
test.describe('ダイスの右書きの長い名前', () => {
  test('Given 320px・20 字のアラビア字の名前 / When 直前の札で省く / Then 名前の頭が残る', async ({ page }) => {
    // Given: 同じ字の繰り返しでない 20 字（頭と末尾を取り違えない）
    const name = 'هجوممزدوجبالسيفالكبي';
    await page.setViewportSize({ width: 320, height: 640 });
    await openWithPattern(page);
    await page.evaluate((items) => localStorage.setItem('tasuki.dice.patterns', JSON.stringify({ version: 1, items })), [{ id: 'r1', name, spec: SPEC }]);
    await page.reload();
    await settleStageFirstPaint(page);

    // When
    await pressPattern(page);
    const label = lastCard(page).locator('.dice-last-roll');
    await expect(label).toHaveText(name, { timeout: SETTLE_TIMEOUT_MS });

    // Then: 字ごとの箱が、名前の箱の内側にあるか
    const seen = await label.evaluate((el) => {
      const box = el.getBoundingClientRect();
      const inside = (index: number): boolean => {
        const range = document.createRange();
        range.setStart(el.firstChild!, index);
        range.setEnd(el.firstChild!, index + 1);
        const rect = range.getBoundingClientRect();
        const middle = (rect.left + rect.right) / 2;
        return middle >= box.left && middle <= box.right;
      };
      return { clipped: el.scrollWidth > el.clientWidth, head: inside(0), tail: inside(el.textContent!.length - 1) };
    });
    expect(seen, '省かれていて、頭が見え、末尾が隠れる').toEqual({ clipped: true, head: true, tail: false });
  });
});

/**
 * @requirements #919
 */
test.describe('ダイスの直前の札の名前', () => {
  for (const [scale, secret] of [['100%', false], ['100%', true], ['200%', false], ['200%', true]] as const) {
    const state = secret ? '伏せ中' : 'ふつう';
    test(`Given ${state}・文字 ${scale} / When 名前の有無で 320・390・768・1280 の直前の札を比べる / Then 高さは同じで、重ならず、名前の頭と式の頭が読める`, async ({ page }) => {
      // Given
      await openWithPattern(page);
      const card = lastCard(page);
      const measureAll = async (line: string) => {
        await page.setViewportSize({ width: 1280, height: 800 });
        await page.evaluate(() => (document.documentElement.style.fontSize = ''));
        await expect(card.locator('.dice-last-expr')).toHaveText(line, { timeout: SETTLE_TIMEOUT_MS });
        await expect(rollButton(page)).toBeEnabled({ timeout: SETTLE_TIMEOUT_MS });
        await page.evaluate((size) => (document.documentElement.style.fontSize = size), scale);
        const measured = [];
        for (const width of CARD_WIDTHS) {
          await page.setViewportSize({ width, height: 844 });
          // 64rem をまたぐと札は作り直される。作り直しの前の要素は箱を持たないので、今の幅の作りに描き変わるのを待つ
          await settleRailLayout(page);
          if (secret) await expect(card).toContainText('伏せ中');
          measured.push(await measureCard(page));
        }
        await page.setViewportSize({ width: 1280, height: 800 });
        await page.evaluate(() => (document.documentElement.style.fontSize = ''));
        return measured;
      };
      const press = async (index: number): Promise<void> => {
        if (secret) await secretCheckbox(page).check();
        await page.locator('.dice-pattern-card').nth(index).click();
      };

      // When
      await press(1);
      const unnamed = await measureAll(EXPR);
      await press(0);
      const named = await measureAll(`${PATTERN_NAME} ${EXPR}`);

      // Then
      for (const [i, width] of CARD_WIDTHS.entries()) {
        const after = named[i]!;
        expect(after.height, `${width}: 名前の有無で札の高さが変わらない`).toBeCloseTo(unnamed[i]!.height, 0);
        expect(after.overlaps, `${width}: 札の中身が重なる`).toEqual([]);
        expect(after.overflow, `${width}: 横に溢れない`).toBeLessThanOrEqual(0);
        expect(Math.abs(after.head?.offset ?? Number.NaN), `${width}: 名前が行の先頭`).toBeLessThanOrEqual(0.5);
        // 名前は「頭 2 字 + …」の 3 字分を下限にする。文字 200% の狭い札と、伏せ中の 320（操作が右の列に入り、行が 3 字分ほど）では、
        // 行を式と分け合うので、名前は頭の 1 字まで。残る幅は合計の数字の幅（出目）で変わる。
        // 伏せ中の 320・文字 100% は、いちばん幅の広い合計（-800・-900）で 1.2018 字分
        const tight = scale === '100%' && secret && width === 320;
        const least = tight ? 1.2 : scale === '100%' ? 3 : 1.3;
        expect(after.head?.shownEm ?? 0, `${width}: 名前の頭が読める`).toBeGreaterThanOrEqual(least);
        expect(after.formula.shownEm, `${width}: 式の頭が読める`).toBeGreaterThanOrEqual(1);
        if (scale === '100%' && (width === 390 || width === 1280)) expect(after.formula.whole, `${width}: 20 字の名前でも式が全部見える`).toBe(true);
      }
    });
  }
});
