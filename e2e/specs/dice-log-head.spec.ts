/**
 * ダイスのログの見出し行（「ログ」・「全員 / 自分」の切り替え・「リセット」と、その下の「Markdown でコピー」「CSV で保存」。#910。持ち帰りに入れる帯は #766 で主の列へ出した）が、重ならず・詰まらず・揃うこと（#763）。
 *
 * 利用者の言葉（当時）:「（ダイス）ログタイトルと持ち帰りに入れるやマークダウン CSV が横並びにかぶっている」。いまは持ち帰りに入れる帯が見出しの行に無い。
 * 直す前の実測（幅 320〜1280 の 14 通り × 文字 100%・200% = 28 通り）では、箱どうしの食い込みは 0 件だったが、
 * 見出しが「知らせの行」まで含む高い箱の中央に寄って、ボタンの行より 17px 下に落ち、「ログ」だけがボタンの下端に揃って見えた
 * （幅 600〜1280 と文字 200% の 1024 以上）。狭い幅では見出しの横にボタン 1 つだけが並び、残りは次の行へ折れた。
 *
 * 測るのは
 *   - 見出しとボタンの箱が重ならない
 *   - 同じ行に並ぶ箱どうしの横の間が 8px（`--space-2`）以上（1 つの切り替えの 2 つは、つながっているので除く）
 *   - 同じ行に並ぶ見出しとボタンは、縦の中心が 2px 以内で揃う
 *   - 書き出しの 2 つは、見出しの行より下から始まる（#910）
 *   - 見出しは行の左端
 * タグを付けない（`local` 専用）。
 */
import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures/test';
import { createRoomAndOpenDice, logRegion, openLog, roll } from '../support/dice';

/** 640 の前後 1px と、狭い・広い端。 */
const WIDTHS = [320, 360, 390, 480, 639, 640, 641, 768, 1024, 1280] as const;

interface Box {
  readonly name: string;
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

async function headBoxes(page: Page): Promise<{ head: Box; items: Box[] }> {
  return page.evaluate(() => {
    const box = (el: Element, name: string) => {
      const r = el.getBoundingClientRect();
      return { name, left: r.left, right: r.right, top: r.top, bottom: r.bottom };
    };
    const head = document.querySelector('.dice-log-head');
    if (head === null) throw new Error('ログの見出しの行が無い');
    const items = [...head.querySelectorAll('h2, button')].map((el) => box(el, (el.textContent ?? '').trim().slice(0, 12)));
    return { head: box(head, 'head'), items };
  });
}

const overlapW = (a: Box, b: Box): number => Math.min(a.right, b.right) - Math.max(a.left, b.left);
const overlapH = (a: Box, b: Box): number => Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);

async function expectHeadClean(page: Page, label: string): Promise<void> {
  const { head, items } = await headBoxes(page);
  expect(items.length, `${label}: 見出し 1 つと、全員 / 自分の 2 つ・「リセット」・書き出しの 2 つ（持ち帰りに入れる帯は主の列。#766）`).toBe(6);
  const [title, ...buttons] = items as [Box, ...Box[]];
  expect(Math.abs(title.left - head.left), `${label}: 見出しは行の左端`).toBeLessThan(1);
  for (let i = 0; i < items.length; i += 1) {
    for (let j = i + 1; j < items.length; j += 1) {
      const a = items[i]!;
      const b = items[j]!;
      const w = overlapW(a, b);
      const h = overlapH(a, b);
      expect(w > 0.5 && h > 0.5, `${label}: 「${a.name}」と「${b.name}」の箱が重なる`).toBe(false);
      // 同じ行（縦に半分以上重なる）に並ぶ 2 つは、横の間が 8px 以上
      const inOneSwitch = [a.name, b.name].every((name) => name === '全員' || name === '自分');
      if (!inOneSwitch && h > Math.min(a.bottom - a.top, b.bottom - b.top) / 2) {
        const gap = a.left < b.left ? b.left - a.right : a.left - b.right;
        expect(gap, `${label}: 「${a.name}」と「${b.name}」の横の間`).toBeGreaterThanOrEqual(8);
      }
    }
  }
  for (const b of buttons) {
    if (overlapH(title, b) > 0) {
      const centerGap = Math.abs((title.top + title.bottom) / 2 - (b.top + b.bottom) / 2);
      expect(centerGap, `${label}: 同じ行の見出しと「${b.name}」の縦の中心`).toBeLessThanOrEqual(2);
    }
  }
  const [all, , reset, ...takes] = buttons as [Box, Box, Box, ...Box[]];
  for (const b of takes) expect(b.top, `${label}: 書き出しは、見出し・切り替え・「リセット」より下の行`).toBeGreaterThanOrEqual(Math.max(title.bottom, all.bottom, reset.bottom) - 0.5);
}

test.describe('ダイスのログの見出し行は、見出しとボタンが重ならず詰まらず揃う', () => {
  test('Given 1 回振ったログ / When 幅 320〜1280（640 の前後 1px を含む）と文字 100%・200% で測る / Then 重ならず・横の間が 8px 以上・同じ行の中心が揃い・書き出しは下の行', async ({ page }) => {
    test.setTimeout(150_000);
    await createRoomAndOpenDice(page, 'dice-head');
    await roll(page, '2d6');
    // ログは既定で閉じている（#769）。幅を替えるたびに、広い幅はタブ・積む幅はシートを開き直す
    await openLog(page);
    await expect(logRegion(page)).toBeVisible();

    for (const scale of [100, 200] as const) {
      await page.evaluate((v) => { document.documentElement.style.fontSize = `${String(v)}%`; }, scale);
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 900 });
        await openLog(page);
        await expectHeadClean(page, `${String(width)}px・文字 ${String(scale)}%`);
      }
    }
  });

  /**
   * @requirements #769 レビュー 8 回目 1（文字 200% の狭い幅で、書き出しのボタンが見出しの行（シート）の右端で切れない）
   * 部品の 44px（200% では 88px）と字の幅が重なって、ボタンが行の幅を超えていた（390 幅で 378px のボタンが 292px の行に）。
   */
  test('Given 1 回振ったログ / When 幅 320・390・1024・1280 と文字 100%・200% で測る / Then 2 つのボタンと見出しが、見出しの行の左右の端を越えない', async ({ page }) => {
    test.setTimeout(150_000);
    await createRoomAndOpenDice(page, 'dice-head-edge');
    await roll(page, '2d6');
    for (const scale of [100, 200] as const) {
      await page.evaluate((v) => { document.documentElement.style.fontSize = `${String(v)}%`; }, scale);
      for (const [width, height] of [[320, 640], [390, 844], [1024, 640], [1280, 800]] as const) {
        await page.setViewportSize({ width, height });
        await openLog(page);
        await expect(logRegion(page)).toBeVisible();
        const { head, items } = await headBoxes(page);
        for (const item of items) {
          expect(item.left, `${String(width)}px・文字 ${String(scale)}%: 「${item.name}」が見出しの行の左端を越えない`).toBeGreaterThanOrEqual(head.left - 0.5);
          expect(item.right, `${String(width)}px・文字 ${String(scale)}%: 「${item.name}」が見出しの行の右端を越えない`).toBeLessThanOrEqual(head.right + 0.5);
        }
        // 箱が収まっても、字だけがはみ出すことがある（箱は max-inline-size で収まり、nowrap の字が箱の外へ出る。#769 レビュー 9 回目 1）。字の範囲（Range の右端）と scrollWidth で測る
        const texts = await page.evaluate(() => {
          const head = document.querySelector('.dice-log-head');
          return [...(head?.querySelectorAll('.dice-log-take > .ui-button') ?? [])].map((button) => {
            const range = document.createRange();
            range.selectNodeContents(button);
            const box = button.getBoundingClientRect();
            const style = getComputedStyle(button);
            // 字の範囲の右端が、ボタンの内側（右の padding・枠を除く）に収まる
            const inner = box.right - Number.parseFloat(style.paddingRight) - Number.parseFloat(style.borderRightWidth);
            // （下の `inner` に字間のぶんを足して返す）
            const rects = [...range.getClientRects()];
            // 字の範囲の右端には、最後の字の後ろの字間（letter-spacing）が含まれる。その 1 字間だけは見逃す（はみ出しは 17〜32px で、これより十分大きい）
            const tracking = Number.parseFloat(style.letterSpacing) || 0;
            return {
              name: (button.textContent ?? '').trim().slice(0, 12),
              textRight: Math.max(...rects.map((r) => r.right)),
              inner: inner + tracking,
              overflow: button.scrollWidth - button.clientWidth,
              // 語の途中で折れていない（#769 レビュー 9 回目 2）: 「Markdown」を 1 つの範囲に取り、1 行（箱 1 つ）に収まる
              markdownLines: (() => {
                const node = [...button.childNodes].find((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? '').includes('Markdown'));
                if (node === undefined) return 0;
                const at = (node.textContent ?? '').indexOf('Markdown');
                const word = document.createRange();
                word.setStart(node, at);
                word.setEnd(node, at + 'Markdown'.length);
                return word.getClientRects().length;
              })(),
            };
          });
        });
        for (const t of texts) {
          expect(t.textRight, `${String(width)}px・文字 ${String(scale)}%: 「${t.name}」の字が箱の内側の右端を越えない`).toBeLessThanOrEqual(t.inner + 0.5);
          expect(t.overflow, `${String(width)}px・文字 ${String(scale)}%: 「${t.name}」の字が横にはみ出さない（scrollWidth）`).toBeLessThanOrEqual(1);
          if (t.name.includes('Markdown')) expect(t.markdownLines, `${String(width)}px・文字 ${String(scale)}%: 「Markdown」が語の途中で折れない`).toBe(1);
        }
      }
    }
  });
});
