/**
 * 「持ち帰りに入れる」を押した後の帯（一言とリンク）が、文字 200% の狭い幅でも詰まって読めること（#766 の 3 回目のレビュー）。
 *
 * 前の作りは、一言の行を折り返す flex の既定（`align-content: normal`＝引き伸ばし）のままで、帯が添え書きの高さまで高い文字 200% の狭い幅では、
 * 一言とリンクが数百 px 離れた（vote 320 で帯 1338px の上端と下のほう）。また「入れま／した」「新しいタ／ブ）」と語の途中で折れた（Codex）。
 *
 * 10 の道具で、幅 320・390 × 文字 200% で押した後に:
 *  - 一言とリンクが、同じ塊に詰まる（積むときの縦の間 16px 以内・並ぶときの横の間は行の間の広さ以内）
 *  - 一言の字・リンクの字が、語の途中で折れない（`<wbr>` が語の切れ目。語そのものが置き場より長いときは数えない）
 *  - 一言とリンクが帯の破線の内側にある
 * 一言は「持ち帰りに入れました」（ボタンと同じ言葉）で、チェックの印（飾り）がつく。字でなく `[data-put-stored]` で引き当てる。
 *
 * タグを付けない（`local` 専用）。
 */
import { expect, test } from '../fixtures/test';
import { PUT_TOOLS, phraseBreaks, putButton } from '../support/takeaway-put';

/** 積んだ一言とリンクの縦の間の上限（px）。文字 200% で `--space-1`（0.25rem）は 8px。 */
const MAX_STACK_GAP = 16;

for (const tool of PUT_TOOLS) {
  test(`Given ${tool.id} の結果の画面 / When 文字 200% で幅 320・390 に狭めて押した後を測る / Then 一言とリンクは詰まって並び、語の途中で折れず、帯の中にある`, async ({ page }) => {
    test.setTimeout(180_000);
    await tool.open(page);
    await expect(putButton(page)).toBeVisible();
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });
    await page.setViewportSize({ width: 390, height: 900 });
    await tool.reveal?.(page);
    await putButton(page).scrollIntoViewIfNeeded();
    await putButton(page).click();
    const link = page.getByRole('link', { name: '持ち帰りを開く（新しいタブ）' });
    await expect(link).toBeVisible();
    const band = link.locator('xpath=ancestor::div[1]');
    const said = band.locator('[data-put-stored]');
    await expect(said).toHaveCount(1);
    await expect(said).toHaveText('持ち帰りに入れました');

    for (const width of [390, 320] as const) {
      await page.setViewportSize({ width, height: 900 });
      await tool.reveal?.(page);
      await link.scrollIntoViewIfNeeded();
      const at = `${tool.id} ${String(width)}px・文字 200%`;
      const geo = await band.evaluate((b) => {
        const s = b.querySelector<HTMLElement>('[data-put-stored]')!.getBoundingClientRect();
        const a = b.querySelector<HTMLElement>('a')!.getBoundingClientRect();
        const box = b.getBoundingClientRect();
        const border = parseFloat(getComputedStyle(b).borderLeftWidth);
        const overlap = Math.min(s.bottom, a.bottom) - Math.max(s.top, a.top);
        return {
          stacked: overlap <= 0,
          gap: overlap > 0 ? a.left - s.right : a.top - s.bottom,
          inside: [s, a].every((r) => r.left >= box.left + border - 1 && r.right <= box.right - border + 1),
          /** 帯の内側（破線と左右の余白を除く）の幅。語がこれより長ければ、どう描いても途中で折れる。 */
          inner: box.width - border * 2 - parseFloat(getComputedStyle(b).paddingLeft) - parseFloat(getComputedStyle(b).paddingRight),
          /** 一言の字の箱の外（チェックの印と間）・リンクの余白の分。字に使える幅は、帯の内側からこれを引く。 */
          saidExtra: s.width - b.querySelector<HTMLElement>('[data-put-stored] > span')!.getBoundingClientRect().width,
          linkExtra: parseFloat(getComputedStyle(b.querySelector('a')!).paddingLeft) + parseFloat(getComputedStyle(b.querySelector('a')!).paddingRight),
        };
      });
      if (geo.stacked) expect(geo.gap, `${at}: 積んだ一言とリンクの縦の間`).toBeLessThanOrEqual(MAX_STACK_GAP);
      else expect(geo.gap, `${at}: 並んだ一言とリンクの横の間`).toBeLessThanOrEqual(25);
      expect(geo.gap, `${at}: 重ならない`).toBeGreaterThanOrEqual(0);
      expect(geo.inside, `${at}: 一言とリンクが帯の破線の内側`).toBe(true);

      const saidText = said.locator('xpath=./span');
      const said1 = await phraseBreaks(saidText, geo.inner - geo.saidExtra);
      expect(said1.broken, `${at}: 一言の語の途中の折れ`).toEqual([]);
      expect(said1.exempted, `${at}: 一言で免除（語が置き場より長い折れ）が働いていない`).toEqual([]);
      const link1 = await phraseBreaks(link, geo.inner - geo.linkExtra);
      expect(link1.broken, `${at}: リンクの語の途中の折れ`).toEqual([]);
      expect(link1.exempted, `${at}: リンクで免除が働いていない`).toEqual([]);
    }
  });
}
