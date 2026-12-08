/**
 * 玄関の「記録を見る」（ボタンと、押すと開く道の一覧）が、ほかの見えている要素と重ならないことを測る補助（#763）。
 *
 * 利用者の言葉:「ランディングページの記録を見ると場所が被ってしまっている」。
 * 一覧を流れの外に浮かせていたので、開くと下のフッターのリンクを覆っていた。`block-gaps` は同じ親の子どうしだけを見るので、
 * 別の親（フッター）に被るこの崩れを拾えなかった。ここは親が違っても、字・操作・画像を持つ要素どうしの箱を直接比べる。
 */
import { expect, type Page } from '@playwright/test';

/** 重なりと見なす最小の食い込み（px）。 */
const TOLERANCE = 0.5;

/** 「記録を見る」のボタンと開いた一覧の箱が、見えている別の要素の箱と重なる組。空なら重ならない。 */
export async function recordsOverlaps(page: Page): Promise<string[]> {
  return page.evaluate((tolerance) => {
    const button = document.querySelector('.hub-records > button');
    if (!button) throw new Error('「記録を見る」のボタンが描かれていない（判定が空振りする）');
    const list = document.querySelector('.hub-records-list');
    const subjects: { name: string; el: Element }[] = [{ name: 'ボタン', el: button }];
    if (list) subjects.push({ name: '一覧', el: list });
    const visible = (el: Element): boolean => {
      const r = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && style.visibility !== 'hidden' && style.display !== 'none';
    };
    const candidates = [...document.querySelectorAll('main *, footer, footer *')].filter(visible);
    const out: string[] = [];
    for (const { name, el } of subjects) {
      const a = el.getBoundingClientRect();
      for (const other of candidates) {
        if (other === el || el.contains(other) || other.contains(el)) continue;
        // 一覧とボタンは互いに重ならない別の箱として比べる（ボタンの側で一覧の中身を除く）
        if (name === 'ボタン' && list && (list.contains(other) || other.contains(list))) continue;
        const ownText = [...other.childNodes].some((n) => n.nodeType === 3 && (n.textContent ?? '').trim() !== '');
        if (!ownText && !other.matches('a,button,input,select,textarea,summary,img,svg,li')) continue;
        const b = other.getBoundingClientRect();
        const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (w > tolerance && h > tolerance) {
          out.push(`${name} と ${other.tagName.toLowerCase()}「${(other.textContent ?? '').trim().slice(0, 16)}」`);
        }
      }
    }
    return out;
  }, TOLERANCE);
}

/** 開いた一覧が、画面の横幅の内に収まっている（はみ出さない）。 */
export async function expectRecordsListInsideViewport(page: Page, label: string): Promise<void> {
  const box = await page.locator('.hub-records-list').boundingBox();
  const width = page.viewportSize()?.width ?? 0;
  expect(box, `${label}: 一覧が開いている`).not.toBeNull();
  expect(box!.x, `${label}: 一覧の左端`).toBeGreaterThanOrEqual(-0.5);
  expect(box!.x + box!.width, `${label}: 一覧の右端`).toBeLessThanOrEqual(width + 0.5);
}

/** 「記録を見る」を閉じた状態と開いた状態の両方で、重なりが無いことを測る。 */
export async function expectRecordsNotOverlapping(page: Page, label: string): Promise<void> {
  expect(await recordsOverlaps(page), `${label}（閉じている）`).toEqual([]);
  await page.getByRole('button', { name: '記録を見る' }).click();
  await expect(page.locator('.hub-records-list')).toBeVisible();
  expect(await recordsOverlaps(page), `${label}（開いている）`).toEqual([]);
  await expectRecordsListInsideViewport(page, label);
  await page.getByRole('button', { name: '記録を見る' }).click();
  await expect(page.locator('.hub-records-list')).toHaveCount(0);
}
