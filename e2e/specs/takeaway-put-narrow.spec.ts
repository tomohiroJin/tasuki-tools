/**
 * 「持ち帰りに入れる」ボタンの字が、文字 200% の狭い幅でも読めること（#766 の 2 回目のレビュー）。
 *
 * 前の作りは、束の絵（1.5rem）と間が字の列を奪い、文字 200% の 390px で字が 1 字ずつ縦に並んだ（agenda で 210×321・1 字 × 8 行。変更前は 192×130）。
 * 絵は字より先に縮んで消える。10 の道具で、幅 320・390 × 文字 200% で:
 *  - ボタンの見える字の最初の行に 4 字以上入る（1 字ずつ縦に並ばない）。ただし置き場が極端に細く（320px の文字 200% の vote・amida は帯の内側が 124px）、
 *    部品の最小の幅（`.ui-button` の 6rem = 192px）より狭いときは、4 字は入らない。その場合は変更前（#763 より前）の高さ 130px 以下に収まること
 *  - 字の 1 字 1 字が、帯の破線の内側に収まる（破線にかからない）。**全道具・全部の幅で常に確かめる**（3 回目のレビューで、vote・amida の 320 だけ外していた条件を戻した。外さなくても緑）
  - 字の行の切れ目が語の途中に入らない（語は `<wbr>` で区切る。語そのものが置き場より長いときは数えない）
 * 加えて、文字 100% では絵が消えず（1280px・390px とも幅 24px 以上）、字の行も 1 行のまま。
 *
 * タグを付けない（`local` 専用）。
 */
import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures/test';
import { PUT_TOOLS, phraseBreaks, putButton } from '../support/takeaway-put';

/** 最初の行に入っていてほしい字数（下限）。 */
const MIN_FIRST_LINE = 4;
/**
 * 最初の行に 4 字入らない極端な置き場で、ボタンの高さの上限（px）。**根拠: #763 より前の高さ**。
 * 2 回目の直しの記録（`fix-766-r2`）の「変更前は 192×130」（agenda 390・文字 200%）で、ここで測る vote・amida の 320・文字 200% は 192×129.5（3 回目の直しで再測定）。
 * つまり**実測と同じで余裕は無い**。それでよい理由: この上限は「この ISSUE が高さを悪くしていない」ことを言う物差しで、ボタンの字を行の数・語の切れ目で折る作り（`<wbr>`・`keep-all`）が
 * 変わっても、変更前より背が高くなれば落ちる。余裕を持たせると、悪化を見逃す（上限を上げる変更は、まとめ役の承認が要る）。
 */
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
  /** 字の行の切れ目が語の途中に入った箇所（語が置き場より長いときは数えない）。 */
  readonly midPhrase: readonly string[];
  /** 「語が置き場より長い」と免除した折れ（0 を期待する・4 回目のレビュー）。 */
  readonly exempted: readonly string[];
}

async function labelMetrics(page: Page): Promise<LabelMetrics> {
  const base = await putButton(page).evaluate((button) => {
    const band = button.parentElement!;
    const label = [...button.querySelectorAll<HTMLElement>('span[style*="grid-area"]')].find((s) => s.getAttribute('aria-hidden') === null)!;
    // 字は `<wbr>` で区切った複数のテキストの並び。全部の字を順に読む
    const walker = document.createTreeWalker(label, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    const bandBox = band.getBoundingClientRect();
    const border = parseFloat(getComputedStyle(band).borderLeftWidth);
    const tops: number[] = [];
    let outside = 0;
    for (let node = walker.nextNode() as Text | null; node !== null; node = walker.nextNode() as Text | null) {
      const content = node.textContent ?? '';
      for (let i = 0; i < content.length; i += 1) {
        range.setStart(node, i);
        range.setEnd(node, i + 1);
        const r = range.getBoundingClientRect();
        if (r.width === 0) continue;
        tops.push(Math.round(r.top));
        if (r.left < bandBox.left + border - 0.5 || r.right > bandBox.right - border + 0.5) outside += 1;
      }
    }
    const firstTop = tops[0]!;
    const mark = button.firstElementChild as HTMLElement;
    const cell = label.getBoundingClientRect();
    return {
      chars: tops.length,
      firstLine: tops.filter((t) => t === firstTop).length,
      lines: new Set(tops).size,
      outside,
      markWidth: mark.getBoundingClientRect().width,
      buttonHeight: button.getBoundingClientRect().height,
      cellWidth: cell.width,
    };
  });
  const label = putButton(page).locator('span[style*="grid-area"]:not([aria-hidden])');
  const breaks = await phraseBreaks(label, base.cellWidth);
  return { ...base, midPhrase: breaks.broken, exempted: breaks.exempted };
}

for (const tool of PUT_TOOLS) {
  test(`Given ${tool.id} の結果の画面 / When 文字 200% で幅 320・390 に狭めて測る / Then ボタンの字は最初の行に ${String(MIN_FIRST_LINE)} 字以上入り、帯の破線にかからない。文字 100% では絵が残る`, async ({ page }) => {
    test.setTimeout(180_000);
    await tool.open(page);
    await expect(putButton(page)).toBeVisible();

    // 文字 100%: 絵は残り（幅 24px 以上）、字は 1 行
    for (const width of [1280, 390] as const) {
      await page.setViewportSize({ width, height: 900 });
      await tool.reveal?.(page);
      await putButton(page).scrollIntoViewIfNeeded();
      const m = await labelMetrics(page);
      const at = `${tool.id} ${String(width)}px・文字 100%`;
      expect(m.markWidth, `${at}: 束の絵が残る`).toBeGreaterThanOrEqual(24);
      expect(m.lines, `${at}: 字は 1 行`).toBe(1);
      expect(m.outside, `${at}: 字は帯の破線の内側`).toBe(0);
      expect(m.midPhrase, `${at}: 語の途中の折れ`).toEqual([]);
      expect(m.exempted, `${at}: 免除が働いていない`).toEqual([]);
    }

    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });
    for (const width of [320, 390] as const) {
      await page.setViewportSize({ width, height: 900 });
      await tool.reveal?.(page);
      await putButton(page).scrollIntoViewIfNeeded();
      const m = await labelMetrics(page);
      const at = `${tool.id} ${String(width)}px・文字 200%`;
      if (m.firstLine < Math.min(MIN_FIRST_LINE, m.chars)) {
        expect(m.buttonHeight, `${at}: 最初の行が ${String(m.firstLine)} 字（全 ${String(m.chars)} 字・${String(m.lines)} 行）なら、変更前の高さ以下`).toBeLessThanOrEqual(MAX_HEIGHT_BEFORE);
      }
      expect(m.outside, `${at}: 破線にかかる字`).toBe(0);
      expect(m.midPhrase, `${at}: 語の途中の折れ`).toEqual([]);
      expect(m.exempted, `${at}: 免除（語が置き場より長い折れ）が働いていない`).toEqual([]);
    }
  });
}
