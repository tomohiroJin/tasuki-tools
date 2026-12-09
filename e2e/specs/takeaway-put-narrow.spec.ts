/**
 * 「持ち帰りに入れる」ボタンの字が、文字 200% の狭い幅でも読めること（#766 の 2 回目のレビュー）。
 *
 * 前の作りは、束の絵（1.5rem）と間が字の列を奪い、文字 200% の 390px で字が 1 字ずつ縦に並んだ（agenda で 210×321・1 字 × 8 行。変更前は 192×130）。
 * 絵は字より先に縮んで消える。10 の道具で、幅 320・390 × 文字 200% で:
 *  - ボタンの見える字の最初の行に 4 字以上入る（1 字ずつ縦に並ばない）。ただし置き場が極端に細く（320px の文字 200% の vote・amida は帯の内側が 124px）、
 *    部品の最小の幅（`.ui-button` の 6rem = 192px）より狭いときは、4 字は入らない。その場合は変更前（#763 より前）の高さ 130px 以下に収まること
 *  - 字の 1 字 1 字が、帯の破線の内側に収まる（破線にかからない）。ボタン自身が最小の幅で帯からはみ出す（上と同じ極端な置き場）ときは、帯の側の問題ではないので見ない
 * 加えて、文字 100% では絵が消えず（1280px・390px とも幅 24px 以上）、字の行も 1 行のまま。
 *
 * タグを付けない（`local` 専用）。
 */
import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures/test';
import { PUT_TOOLS, putButton } from '../support/takeaway-put';

/** 最初の行に入っていてほしい字数（下限）。 */
const MIN_FIRST_LINE = 4;
/** 最初の行に 4 字入らない極端な置き場で、ボタンの高さの上限（px）。#763 より前の高さ（agenda 390 の文字 200% で 192×130）。 */
const MAX_HEIGHT_BEFORE = 130;

interface LabelMetrics {
  /** 見える字（`aria-hidden` でないセル）の字数。 */
  readonly chars: number;
  /** 最初の行の字数。 */
  readonly firstLine: number;
  /** 行の数。 */
  readonly lines: number;
  /** 字の外接の箱が帯の破線の内側（枠線の内）からはみ出した字の数。 */
  readonly outside: number;
  /** 絵の箱の幅（px）。 */
  readonly markWidth: number;
  /** ボタンの高さ（px）。 */
  readonly buttonHeight: number;
  /** ボタン自身が帯の破線の内側に収まっているか（部品の最小の幅で、細い帯からはみ出すと false）。 */
  readonly buttonFits: boolean;
}

async function labelMetrics(page: Page): Promise<LabelMetrics> {
  return putButton(page).evaluate((button) => {
    const band = button.parentElement!;
    const label = [...button.querySelectorAll<HTMLElement>('span[style*="grid-area"]')].find((s) => s.getAttribute('aria-hidden') === null)!;
    const text = [...label.childNodes].find((n) => n.nodeType === Node.TEXT_NODE)!;
    const content = text.textContent ?? '';
    const range = document.createRange();
    const bandBox = band.getBoundingClientRect();
    const border = parseFloat(getComputedStyle(band).borderLeftWidth);
    const tops: number[] = [];
    let outside = 0;
    for (let i = 0; i < content.length; i += 1) {
      range.setStart(text, i);
      range.setEnd(text, i + 1);
      const r = range.getBoundingClientRect();
      if (r.width === 0) continue;
      tops.push(Math.round(r.top));
      if (r.left < bandBox.left + border - 0.5 || r.right > bandBox.right - border + 0.5) outside += 1;
    }
    const firstTop = tops[0]!;
    const mark = button.firstElementChild as HTMLElement;
    return {
      chars: tops.length,
      firstLine: tops.filter((t) => t === firstTop).length,
      lines: new Set(tops).size,
      outside,
      markWidth: mark.getBoundingClientRect().width,
      buttonHeight: button.getBoundingClientRect().height,
      buttonFits: button.getBoundingClientRect().right <= bandBox.right - border + 0.5,
    };
  });
}

for (const tool of PUT_TOOLS) {
  test(`Given ${tool.id} の結果の画面 / When 文字 200% で幅 320・390 に狭めて測る / Then ボタンの字は最初の行に ${String(MIN_FIRST_LINE)} 字以上入り、帯の破線にかからない。文字 100% では絵が残る`, async ({ page }) => {
    test.setTimeout(180_000);
    await tool.open(page);
    await expect(putButton(page)).toBeVisible();

    // 文字 100%: 絵は残り（幅 24px 以上）、字は 1 行
    for (const width of [1280, 390] as const) {
      await page.setViewportSize({ width, height: 900 });
      await putButton(page).scrollIntoViewIfNeeded();
      const m = await labelMetrics(page);
      const at = `${tool.id} ${String(width)}px・文字 100%`;
      expect(m.markWidth, `${at}: 束の絵が残る`).toBeGreaterThanOrEqual(24);
      expect(m.lines, `${at}: 字は 1 行`).toBe(1);
      expect(m.outside, `${at}: 字は帯の破線の内側`).toBe(0);
    }

    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });
    for (const width of [320, 390] as const) {
      await page.setViewportSize({ width, height: 900 });
      await putButton(page).scrollIntoViewIfNeeded();
      const m = await labelMetrics(page);
      const at = `${tool.id} ${String(width)}px・文字 200%`;
      if (m.firstLine < Math.min(MIN_FIRST_LINE, m.chars)) {
        expect(m.buttonHeight, `${at}: 最初の行が ${String(m.firstLine)} 字（全 ${String(m.chars)} 字・${String(m.lines)} 行）なら、変更前の高さ以下`).toBeLessThanOrEqual(MAX_HEIGHT_BEFORE);
      }
      if (m.buttonFits) expect(m.outside, `${at}: 破線にかかる字`).toBe(0);
    }
  });
}
