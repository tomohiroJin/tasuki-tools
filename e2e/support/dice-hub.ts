/**
 * 玄関の小道具からダイスへ入る手順と、小道具・札の矩形を測る補助（#725 の外回り）。
 *
 * ダイスは玄関の札に載っていない。入口は札の脇の小道具（`a.hub-prop`）で、`support/dice.ts`（凍結）が使う
 * 「`/dice/?room=CODE` を直接開く」道とは別に、**小道具を押して入る**道をここに持つ。
 */
import { expect, type Locator, type Page } from '@playwright/test';
import { settleStageFirstPaint } from './dice-stage';

/** 小道具の名前（見える字そのもの。`aria-label` で別の名前を付けない）。 */
export const PROP_NAME = 'Dice';

/** 玄関の選択画面の小道具（札の並びの外にある 1 つのリンク）。 */
export function propLink(page: Page): Locator {
  return page.getByRole('link', { name: /^Dice\b/ });
}

/** 玄関でルームを作り、選択画面に着く。**参加用 URL** を返す。 */
export async function createHubRoom(page: Page, name: string): Promise<string> {
  await page.goto('/');
  await page.getByLabel('あなたの名前').fill(name);
  await page.getByRole('button', { name: 'ルームを作る' }).click();
  await expect(page.getByRole('list', { name: 'ツール' })).toBeVisible();
  return page.getByLabel('参加用 URL').inputValue();
}

/**
 * 参加用 URL を玄関で開いて名乗り、選択画面に着く。
 * **呼び出し側は必ず別の `BrowserContext` の page を渡すこと**（同じ文脈だと 1 人目として復帰する）。
 */
export async function joinHubRoom(page: Page, inviteUrl: string, name: string): Promise<void> {
  await page.goto(inviteUrl);
  await page.getByLabel('あなたの名前').fill(name);
  await page.getByRole('button', { name: '参加する' }).click();
  await expect(page.getByRole('list', { name: 'ツール' })).toBeVisible();
}

/** 参加用 URL からルームのコードを読む。 */
export function roomCodeOf(inviteUrl: string): string {
  const code = new URL(inviteUrl).searchParams.get('room');
  if (code === null || code === '') throw new Error(`参加用 URL にルームのコードが無い: ${inviteUrl}`);
  return code;
}

/** ダイスの画面が開いていること（公開パスと見出し）。 */
export async function expectDiceScreen(page: Page, code: string): Promise<void> {
  await expect.poll(() => new URL(page.url()).pathname, { message: 'ダイスの公開パス' }).toBe('/dice/');
  expect(new URL(page.url()).searchParams.get('room'), 'ダイスのルームは玄関のルームと同じ').toBe(code);
  await expect(page.getByRole('heading', { level: 1, name: 'ダイス', exact: true })).toBeVisible();
  // 最初の表示の間はフレームが出ず、シートや幅の変化が届かない（`settleStageFirstPaint`）。小道具から入る道も、同じ待ちを通す
  await settleStageFirstPaint(page);
}

/** 選択画面の名簿の、名前の行。 */
export function rosterRow(page: Page, name: string): Locator {
  return page.getByRole('list', { name: '参加者' }).getByRole('listitem').filter({ hasText: name });
}

/** 矩形（ビューポート基準。箱を測る同じ瞬間に、重なりを見る 2 つを読む）。 */
export interface Rect {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

/** 小道具の矩形と、札の矩形（並び順）。札は傾くので外接矩形で、重なりは多めに見える側（偽の緑にならない向き）。 */
export async function propAndCardRects(page: Page): Promise<{ prop: Rect; cards: Rect[] }> {
  return page.evaluate(() => {
    const rect = (el: Element): { left: number; right: number; top: number; bottom: number } => {
      const r = el.getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
    };
    const prop = document.querySelector('.hub-tools .hub-prop');
    const cards = [...document.querySelectorAll('.hub-tools .hand .tool-card')];
    if (prop === null || cards.length === 0) throw new Error('小道具か札が描かれていない（判定が空振りする）');
    return { prop: rect(prop), cards: cards.map(rect) };
  });
}

/** 小道具が重なってはいけない、札以外の部品（見出し・場のお題・名簿などのパネル・記録を見る）の矩形。名前つき。 */
export async function neighborRects(page: Page): Promise<Array<{ name: string; rect: Rect }>> {
  return page.evaluate(() => {
    const selectors = ['.hub-section-title', '.hub-topic', '.hub-panel', '.hub-foot', '.landing-hero'];
    const found: Array<{ name: string; rect: { left: number; right: number; top: number; bottom: number } }> = [];
    for (const selector of selectors) {
      for (const el of document.querySelectorAll(selector)) {
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        found.push({ name: selector, rect: { left: r.left, right: r.right, top: r.top, bottom: r.bottom } });
      }
    }
    return found;
  });
}

/** 2 つの矩形が重なっている面積（重ならなければ 0。接するだけも 0）。 */
export function overlapArea(a: Rect, b: Rect): number {
  const x = Math.min(a.right, b.right) - Math.max(a.left, b.left);
  const y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  return x > 0 && y > 0 ? x * y : 0;
}
