/**
 * 「持ち帰りに入れる」の帯（破線の縁の枠）の、押す前・押した後の見え方（#766 の 1 回目のレビュー）。
 *
 * 前の作りは、押す前から隠した「持ち帰りを開く」が場所を取り（幅 320・390 で縦 60px・1280 で横 265px の空き）、
 * ボタンと添え書きの間が空いていた。押した後のリンクは、添え書きの場所に入れ替わる（帯の高さを変えない）。
 *
 * 10 の道具で、幅 390・1280 で:
 *  - 押す前: リンクは描かれない。ボタンと添え書きの間は、積む幅なら縦 0.5rem 以内・横に並ぶ幅なら横 1rem 以内
 *  - 押した後: 帯の高さの差が 4px 以内・リンクが帯の中に出て（新しいタブ・`/?room=コード&view=takeaway`）、添え書きは場所を残して隠れる。
 *    空いた場所にはチェックの印つきの一言「持ち帰りに入れました」（ボタンと同じ言葉）がリンクと同じ塊で並ぶ（#766 の 2・3 回目のレビュー）
 *  - 字がコントラスト 4.5:1 以上（象牙の札の上の添え書きも。poker・topic は札の中にも置かれる）
 *
 * タグを付けない（`local` 専用）。
 */
import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures/test';
import { scanContrast } from '../support/a11y';
import { PUT_TOOLS, putButton } from '../support/takeaway-put';

const WIDTHS = [390, 1280] as const;
/** 押す前後の帯の高さの差の上限（px）。 */
const MAX_BAND_JUMP = 4;
/** ボタンと添え書きの間の上限（px）。積む幅は縦（`--space-2` = 8px）・横に並ぶ幅は横（`--space-4` = 16px）。 */
const MAX_GAP_STACK = 8.5;
const MAX_GAP_ROW = 16.5;

/**
 * 帯の字（添え書き・リンク・ボタン）のコントラスト。画面全体を走査して、帯の字に当たる失敗だけを見る
 * （ほかの部分の既存の指摘 — ダイスの「まだ振られていません」・track の「記録を消す」 — はこの ISSUE の範囲の外）。
 */
async function expectBandReadable(page: Page, at: string): Promise<void> {
  const scan = await scanContrast(page, 5);
  const mine = (list: readonly string[]): string[] => list.filter((f) => f.includes('持ち帰り') || f.includes('入れ'));
  expect(mine(scan.unmeasurable), `${at}: 帯の字の下地を決められない`).toEqual([]);
  expect(mine(scan.failures), `${at}: 帯の字が AA を満たさない`).toEqual([]);
  expect(scan.measured, `${at}: 字を測れている`).toBeGreaterThan(5);
}

interface BandState {
  readonly bandHeight: number;
  readonly layout: 'row' | 'stack';
  readonly gap: number;
  readonly links: number;
  readonly noteVisibility: string;
}

async function bandState(page: Page): Promise<BandState> {
  return putButton(page).evaluate((button) => {
    const band = button.parentElement!;
    const note = band.querySelector<HTMLElement>('p.ui-note > span')!;
    const b = button.getBoundingClientRect();
    const n = note.getBoundingClientRect();
    const overlap = Math.min(b.bottom, n.bottom) - Math.max(b.top, n.top);
    return {
      bandHeight: band.getBoundingClientRect().height,
      layout: overlap > 0 ? ('row' as const) : ('stack' as const),
      gap: overlap > 0 ? n.left - b.right : n.top - b.bottom,
      links: band.querySelectorAll('a').length,
      noteVisibility: getComputedStyle(note).visibility,
    };
  });
}

for (const tool of PUT_TOOLS) {
  test(`Given ${tool.id} の結果の画面 / When 押す前と押した後を幅 390・1280 で測る / Then 押す前はリンクが無くボタンと添え書きが詰まり、押した後は帯の高さが ${String(MAX_BAND_JUMP)}px 以内で変わらずリンクが入れ替わる`, async ({ page }) => {
    test.setTimeout(180_000);
    await tool.open(page);
    await expect(putButton(page)).toBeVisible();

    const before: Record<number, BandState> = {};
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await tool.reveal?.(page);
      await putButton(page).scrollIntoViewIfNeeded();
      const s = await bandState(page);
      const at = `${tool.id} ${String(width)}px 押す前`;
      expect(s.links, `${at}: リンクは描かない（場所も取らない）`).toBe(0);
      expect(s.noteVisibility, `${at}: 添え書きが見える`).toBe('visible');
      if (s.layout === 'stack') expect(s.gap, `${at}: 積む幅のボタンと添え書きの縦の間`).toBeLessThanOrEqual(MAX_GAP_STACK);
      else expect(s.gap, `${at}: 横に並ぶ幅のボタンと添え書きの横の間`).toBeLessThanOrEqual(MAX_GAP_ROW);
      expect(s.gap, `${at}: 間は 0 以上（重ならない）`).toBeGreaterThanOrEqual(0);
      before[width] = s;
      await expectBandReadable(page, at);
    }

    await page.setViewportSize({ width: 1280, height: 900 });
    await tool.reveal?.(page);
    await putButton(page).scrollIntoViewIfNeeded();
    await putButton(page).click();
    await expect(page.getByRole('button', { name: '持ち帰りに入れました', exact: true })).toBeVisible();
    for (const width of [1280, 390] as const) {
      await page.setViewportSize({ width, height: 900 });
      await tool.reveal?.(page);
      const link = page.getByRole('link', { name: '持ち帰りを開く（新しいタブ）' });
      await expect(link).toBeVisible();
      await link.scrollIntoViewIfNeeded();
      const s = await bandState(page);
      const at = `${tool.id} ${String(width)}px 押した後`;
      expect(s.links, `${at}: リンクが 1 つ出る`).toBe(1);
      // 空いた場所に成功の一言が出て、意味を持つ（リンクだけが浮かない）。帯の中にあり、地（沈んだ敷き）との組が AA を満たす（下の `expectBandReadable`）
      // ボタンと同じ言葉なので、字でなく要素（data-put-stored）で引き当てる
      const said = page.locator('[data-put-stored]').locator('visible=true');
      await expect(said, `${at}: 成功の一言`).toBeVisible();
      await expect(said, `${at}: 成功の一言の字`).toHaveText('持ち帰りに入れました');
      expect(await said.evaluate((el) => el.parentElement!.querySelector('a[href*="view=takeaway"]') !== null), `${at}: 一言とリンクは同じ行（帯の中）`).toBe(true);
      expect(s.noteVisibility, `${at}: 添え書きは場所を残して隠れる`).toBe('hidden');
      expect(Math.abs(s.bandHeight - before[width]!.bandHeight), `${at}: 帯の高さの差`).toBeLessThanOrEqual(MAX_BAND_JUMP);
      await expect(link).toHaveAttribute('target', '_blank');
      await expect(link).toHaveAttribute('href', /^\/\?room=[^&]+&view=takeaway$/);
      // 帯の中に収まる（はみ出して周りを押さない）
      const inside = await link.evaluate((a) => {
        const band = a.closest('div')!;
        const r = a.getBoundingClientRect();
        const bandBox = (a.parentElement!.parentElement ?? band).getBoundingClientRect();
        return r.left >= bandBox.left - 1 && r.right <= bandBox.right + 1 && r.top >= bandBox.top - 1 && r.bottom <= bandBox.bottom + 1;
      });
      expect(inside, `${at}: リンクは帯の中`).toBe(true);
      await expectBandReadable(page, at);
    }
  });
}
