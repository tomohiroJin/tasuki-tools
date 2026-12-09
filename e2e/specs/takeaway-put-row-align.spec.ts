/**
 * 「持ち帰りに入れる」が横並びの行に置かれたとき、隣の要素と縦の中心が揃うこと（#763 の /code-review）。
 *
 * 部品が `align-self: flex-start` を言い切っていた間は、行の `align-items: center` を上書きして、
 * 文字 200% や知らせの行で行が高くなると、ボタンだけ上端に付いた。置き場の側で寄せを決める。
 *
 * 測り方: ボタンの置かれた箱（`display: contents` は飛ばす）の直下の子のうち、ボタンと縦に重なり横に重ならないもの
 * （＝同じ行に並ぶ見出し・ほかのボタン）との縦の中心のずれが 1.5px 以内。文字 100%・200%・幅 320・390・640・1280。
 * ボタンが横並びの行に置かれる道具だけを測り、比べた組が 1 件も無いまま緑にならないよう、件数も確かめる
 * （topic・poker・timer・roulette は同じ行に何も並ばない＝この性質の対象外。全道具の大きさは takeaway-put-size が見る）。
 * タグを付けない（`local` 専用）。
 */
import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures/test';
import { PUT_TOOLS, putButton } from '../support/takeaway-put';

const WIDTHS = [320, 390, 640, 1280] as const;
const SCALES = [100, 200] as const;
/** 縦の中心のずれの許容（px）。 */
const TOLERANCE = 1.5;
/** ボタンが横並びの行に置かれる道具（同じ行に見出し・ほかのボタンが並ぶ）。 */
const ROW_TOOL_IDS: readonly string[] = ['dice', 'track', 'agenda', 'checkin', 'vote', 'amida'];
const ROW_TOOLS = PUT_TOOLS.filter((t) => ROW_TOOL_IDS.includes(t.id));

interface RowMate {
  readonly name: string;
  readonly gap: number;
}

async function rowMates(page: Page): Promise<RowMate[]> {
  return putButton(page).evaluate((button) => {
    let box: Element | null = button.parentElement;
    while (box !== null && getComputedStyle(box).display === 'contents') box = box.parentElement;
    if (box === null) return [];
    // `display: contents` の子は、その中身を 1 つ上の階層へ平らにして数える
    const flatten = (el: Element): Element[] =>
      [...el.children].flatMap((c) => (getComputedStyle(c).display === 'contents' ? flatten(c) : [c]));
    const me = button.getBoundingClientRect();
    const result: { name: string; gap: number }[] = [];
    for (const el of flatten(box)) {
      if (el === button || el.contains(button)) continue;
      // 読み上げ用の隠した領域は、行に並ぶ見える要素ではない
      if (el.classList.contains('ui-visually-hidden')) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const verticalOverlap = Math.min(r.bottom, me.bottom) - Math.max(r.top, me.top);
      const horizontalOverlap = Math.min(r.right, me.right) - Math.max(r.left, me.left);
      if (verticalOverlap <= 0 || horizontalOverlap > 0) continue;
      result.push({
        name: (el.textContent ?? '').trim().slice(0, 12),
        gap: Math.abs((r.top + r.bottom) / 2 - (me.top + me.bottom) / 2),
      });
    }
    return result;
  });
}

test.describe('持ち帰りに入れるは、横並びの行で隣と縦の中心が揃う', () => {
  test('横並びの行の道具の一覧が、持ち帰りの道具の一覧から引ける', () => {
    expect(ROW_TOOLS.map((t) => t.id)).toEqual(PUT_TOOLS.map((t) => t.id).filter((id) => ROW_TOOL_IDS.includes(id)));
    expect(ROW_TOOLS).toHaveLength(ROW_TOOL_IDS.length);
  });

  for (const tool of ROW_TOOLS) {
    test(`Given ${tool.id} の結果の画面 / When 幅 320・390・640・1280 と文字 100%・200% で測る / Then 同じ行の隣の要素と縦の中心のずれが ${String(TOLERANCE)}px 以内`, async ({ page }) => {
      test.setTimeout(150_000);
      await tool.open(page);
      await expect(putButton(page)).toBeVisible();
      // 行が高くなる状態を作る（知らせの文が 2〜3 行に折れる・見出しが大きくなる）。同じ行の見出し・知らせの上下に余白を足す。
      // 部品が縦の寄せを言い切っていると、ボタンだけ行の上端に付く。
      await page.evaluate(() => {
        const button = [...document.querySelectorAll('button')].find((b) => (b.textContent ?? '').includes('持ち帰りに入れる'));
        let box: Element | null = button?.parentElement ?? null;
        while (box !== null && getComputedStyle(box).display === 'contents') box = box.parentElement;
        for (const el of box?.querySelectorAll('h2, h3, p:not(.ui-visually-hidden)') ?? []) {
          (el as HTMLElement).style.paddingBlock = '24px';
        }
      });
      let compared = 0;
      for (const scale of SCALES) {
        await page.evaluate((v) => {
          document.documentElement.style.fontSize = `${String(v)}%`;
        }, scale);
        for (const width of WIDTHS) {
          await page.setViewportSize({ width, height: 900 });
          await putButton(page).scrollIntoViewIfNeeded();
          for (const mate of await rowMates(page)) {
            compared += 1;
            expect(mate.gap, `${tool.id} ${String(width)}px・文字 ${String(scale)}%: 隣の「${mate.name}」との縦の中心`).toBeLessThanOrEqual(TOLERANCE);
          }
        }
      }
      // 比べた組が 0 件なら、この道具では何も守っていない（行の作りが変わった）。測る対象を見直す
      expect(compared, `${tool.id}: 同じ行の隣と比べた組の数`).toBeGreaterThan(0);
    });
  }
});
