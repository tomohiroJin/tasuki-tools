/**
 * 「持ち帰りに入れる」のボタンの大きさが、10 の道具のどこでも同じであること（#763）。
 *
 * 利用者の言葉:「持ち帰りに入れるのボタンがすべての機能でサイズあっていない」。
 * 部品は 1 つ（`TakeawayPutButton`）だが、置き場の CSS で道具ごとに大きさが変わっていた
 *   - timer・roulette: 縦に積む枠の中で横いっぱいに伸びる（幅 288〜707px）
 *   - dice・agenda・amida: 隣の「Markdown でコピー」「CSV で保存」が小さい変種（36px）で、背が揃わない
 *
 * 測り方: 自分の字の幅（ボタンの中の字を重ねた箱の幅）＋左右の padding・枠 に等しい（＝伸びていない）・高さが 44px・
 * 同じ行の `.ui-button--secondary` の背が自分と同じ。道具の箱の大きさ（幅）も、全道具が同じ幅で同じ高さになる。
 *
 * タグを付けない（`local` 専用。10 の道具のルームを作る）。
 */
import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures/test';
import { PUT_TOOLS, putButton } from '../support/takeaway-put';

/** 測る幅。 */
const WIDTHS = [320, 390, 768, 1280] as const;

/** 押せる大きさの下限（px）。 */
const MIN_TARGET = 44;

interface PutMeasure {
  readonly width: number;
  readonly height: number;
  readonly naturalWidth: number;
  readonly className: string;
  readonly siblingHeights: readonly { name: string; height: number }[];
}

async function measure(page: Page): Promise<PutMeasure> {
  return putButton(page).evaluate((button) => {
    const rect = button.getBoundingClientRect();
    const style = getComputedStyle(button);
    // 字を重ねた箱（直下の span のうち飾りでないもの）の幅＋束の絵の箱（飾りの span・絵と字との間の余白を含む）の幅 ＝ 中身だけで決まる幅
    const inner = button.querySelector(':scope > span:not([aria-hidden="true"])') as HTMLElement;
    const mark = button.querySelector(':scope > span[aria-hidden="true"]') as HTMLElement;
    const naturalWidth =
      inner.getBoundingClientRect().width +
      mark.getBoundingClientRect().width +
      parseFloat(style.paddingLeft) +
      parseFloat(style.paddingRight) +
      parseFloat(style.borderLeftWidth) +
      parseFloat(style.borderRightWidth);
    const siblings = [...(button.parentElement?.querySelectorAll('button.ui-button--secondary, a.ui-button--secondary') ?? [])]
      .filter((el) => el !== button && el.getBoundingClientRect().height > 0)
      .map((el) => ({ name: (el.textContent ?? '').trim().slice(0, 16), height: el.getBoundingClientRect().height }));
    return { width: rect.width, height: rect.height, naturalWidth, className: button.className, siblingHeights: siblings };
  });
}

/** 全道具で比べる値（道具どうしで 1px を超えて違ってはいけないもの）。 */
interface PutCompare {
  readonly width: number;
  readonly height: number;
  readonly paddingInline: number;
  readonly fontSize: number;
}

async function compareValues(page: Page): Promise<PutCompare> {
  return putButton(page).evaluate((button) => {
    const rect = button.getBoundingClientRect();
    const style = getComputedStyle(button);
    return {
      width: rect.width,
      height: rect.height,
      paddingInline: parseFloat(style.paddingLeft) + parseFloat(style.paddingRight),
      fontSize: parseFloat(style.fontSize),
    };
  });
}

test.describe('持ち帰りに入れるボタンは、どの道具でも同じ大きさ・同じ見た目', () => {
  test('Given 10 の道具の結果の画面 / When 同じ幅（320・390・768・1280）で測って道具どうしを比べる / Then 幅・高さ・左右の padding・字の大きさの最大と最小の差が 1px 以内（対象自身から期待を作らない・#763 のレビュー）', async ({ openPeer }) => {
    test.setTimeout(400_000);
    const byWidth = new Map<number, { id: string; v: PutCompare }[]>();
    for (const tool of PUT_TOOLS) {
      const { page } = await openPeer(tool.id);
      await tool.open(page);
      await expect(putButton(page)).toBeVisible();
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 900 });
        await tool.reveal?.(page);
        await putButton(page).scrollIntoViewIfNeeded();
        const rows = byWidth.get(width) ?? [];
        rows.push({ id: tool.id, v: await compareValues(page) });
        byWidth.set(width, rows);
      }
    }
    for (const width of WIDTHS) {
      const rows = byWidth.get(width) ?? [];
      expect(rows.length, `${String(width)}px: 全道具を測った`).toBe(PUT_TOOLS.length);
      for (const key of ['width', 'height', 'paddingInline', 'fontSize'] as const) {
        const values = rows.map((r) => r.v[key]);
        const spread = Math.max(...values) - Math.min(...values);
        const detail = rows.map((r) => `${r.id}=${r.v[key].toFixed(1)}`).join(' ');
        expect(spread, `${String(width)}px: ${key} が道具どうしで揃う（${detail}）`).toBeLessThanOrEqual(1);
      }
    }
  });

  for (const tool of PUT_TOOLS) {
    test(`Given ${tool.id} の結果の画面 / When 幅 320・390・768・1280 で測る / Then 伸びずに字の幅のまま・高さ 44px・同じ行の隣のボタンと背が同じ・同じ変種`, async ({ page }) => {
      test.setTimeout(150_000);
      await tool.open(page);
      await expect(putButton(page)).toBeVisible();

      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 900 });
        await tool.reveal?.(page);
        await putButton(page).scrollIntoViewIfNeeded();
        const m = await measure(page);
        const at = `${tool.id} ${String(width)}px`;
        expect(m.className, `${at}: 変種`).toBe('ui-button ui-button--secondary');
        expect(m.height, `${at}: 高さ`).toBeGreaterThanOrEqual(MIN_TARGET);
        expect(m.height, `${at}: 高さは 44px`).toBeCloseTo(MIN_TARGET, 0);
        expect(m.width, `${at}: 幅は字の幅のまま（伸びていない）`).toBeCloseTo(m.naturalWidth, 0);
        for (const s of m.siblingHeights) expect(s.height, `${at}: 隣の「${s.name}」と背が同じ`).toBeCloseTo(m.height, 0);
      }
    });
  }
});
