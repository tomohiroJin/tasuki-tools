/**
 * 玄関の在席のチップと、持ち帰りの行き来（#766）。
 *
 * **タグを付けない（`local` 専用）。**
 *
 * - 在席が 0 人・1 人・全道具に人がいる、の 3 状態で、札の高さと札の並び（`.table-zones`）の高さが 1px 以内で同じ（札が在席で伸びない）。
 *   全道具の状態は、実際に 1 人を Planning Poker へ入れたうえで、残りの札と小道具に同じ要素（チップ）を差し込んで作る（全部の道具に人を入れる代わり）
 * - チップの字（炭 on 真鍮）のコントラスト・強制カラーで輪郭が残る・動かない
 * - 持ち帰りの入口 → ページ → 戻る で WebSocket を張り直さず、URL を直接開くと同じページへ着く
 */
import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures/test';
import { createHubRoom, joinHubRoom } from '../support/dice-hub';
import { toolCard } from '../support/hub';
import { settle } from '../support/style';
import { expectReadable, expectTouchTargets, scanContrast } from '../support/a11y';
import { TOOL_IDS } from '../support/tool-lists';

const WIDTHS = [320, 390, 640, 768, 1024, 1280, 1920] as const;

async function cardHeights(page: Page): Promise<{ cards: number[]; zones: number }> {
  return page.evaluate(() => ({
    cards: [...document.querySelectorAll('.tool-card')].map((c) => Math.round(c.getBoundingClientRect().height * 10) / 10),
    zones: Math.round(document.querySelector('.table-zones')!.getBoundingClientRect().height * 10) / 10,
  }));
}

test.describe('在席のチップ（#766）', () => {
  test('Given 在席 0 人・1 人・全道具に人がいる / When 幅 320〜1920 で測る / Then 札の高さと札の並びの高さは 3 状態で 1px 以内で同じ', async ({ page, openPeer }) => {
    test.setTimeout(240_000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const inviteUrl = await createHubRoom(page, 'chip-a');
    await page.mouse.move(0, 0);
    const none: Record<number, { cards: number[]; zones: number }> = {};
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await settle(page);
      none[width] = await cardHeights(page);
    }

    const peer = (await openPeer('chip-b')).page;
    await joinHubRoom(peer, inviteUrl, 'chip-b');
    await toolCard(peer, 'Planning Poker').click();
    await expect(page.locator('.presence-chip')).toHaveCount(1);
    await expect(toolCard(page, 'Planning Poker')).toHaveAccessibleName(/1 人がいます/);
    const one: Record<number, { cards: number[]; zones: number }> = {};
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await settle(page);
      one[width] = await cardHeights(page);
    }

    await page.evaluate(() => {
      for (const el of document.querySelectorAll('.tool-card, .hub-prop')) {
        if (el.querySelector('.presence-chip')) continue;
        const chip = document.createElement('span');
        chip.className = 'presence-chip';
        chip.setAttribute('aria-hidden', 'true');
        const n = document.createElement('b');
        n.textContent = '9';
        const unit = document.createElement('small');
        unit.textContent = '人';
        chip.append(n, unit);
        el.append(chip);
      }
    });
    await expect(page.locator('.presence-chip')).toHaveCount(TOOL_IDS.length);
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await settle(page);
      const all = await cardHeights(page);
      for (const [label, other] of [['1 人', one[width]!], ['全道具', all]] as const) {
        expect(Math.abs(other.zones - none[width]!.zones), `幅 ${String(width)}・${label}: 札の並びの高さ`).toBeLessThanOrEqual(1);
        other.cards.forEach((h, i) => expect(Math.abs(h - none[width]!.cards[i]!), `幅 ${String(width)}・${label}・${String(i)} 枚目の札の高さ`).toBeLessThanOrEqual(1));
      }
    }
  });

  test('Given 全道具にチップがある / When 文字を 200% にして幅 320・1280 で開く / Then 横にはみ出さず、チップの字は炭 on 真鍮でコントラスト 4.5:1 以上', async ({ page }) => {
    await createHubRoom(page, 'chip-c');
    await page.evaluate(() => {
      for (const el of document.querySelectorAll('.tool-card')) {
        const chip = document.createElement('span');
        chip.className = 'presence-chip';
        chip.setAttribute('aria-hidden', 'true');
        const n = document.createElement('b');
        n.textContent = '12';
        const unit = document.createElement('small');
        unit.textContent = '人';
        chip.append(n, unit);
        el.append(chip);
      }
    });
    for (const width of [320, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
      await settle(page);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `幅 ${String(width)}・200%: 横のはみ出し`).toBeLessThanOrEqual(0);
      await page.evaluate(() => { document.documentElement.style.fontSize = ''; });
    }
    await page.setViewportSize({ width: 1280, height: 900 });
    await settle(page);
    // 画面全体（チップの字・受け皿の字・件数の札・札の字）を測る
    expectReadable(await scanContrast(page, 10), 8, []);
  });

  test('Given 在席が 0・3・12・120 人 / When 幅 320・390 を文字 100%・200% で測る / Then チップは札の字と重ならず・札の箱からはみ出さず、札の高さは人数で変わらない（#766 の 3 回目のレビュー）', async ({ page }) => {
    test.setTimeout(240_000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await createHubRoom(page, 'chip-e');
    await page.mouse.move(0, 0);
    interface Overlap {
      readonly overlaps: string[];
      readonly outside: string[];
      readonly heights: number[];
      readonly chips: number;
    }
    const measure = async (count: number): Promise<Overlap> =>
      page.evaluate((n) => {
        for (const old of document.querySelectorAll('.presence-chip')) old.remove();
        if (n > 0) {
          for (const el of document.querySelectorAll('.tool-card, .hub-prop')) {
            const chip = document.createElement('span');
            chip.className = 'presence-chip';
            chip.setAttribute('aria-hidden', 'true');
            const num = document.createElement('b');
            num.textContent = String(n);
            const unit = document.createElement('small');
            unit.textContent = '人';
            chip.append(num, unit);
            el.append(chip);
          }
        }
        const overlaps: string[] = [];
        const outside: string[] = [];
        const heights: number[] = [];
        const range = document.createRange();
        for (const card of document.querySelectorAll<HTMLElement>('.tool-card, .hub-prop')) {
          const box = card.getBoundingClientRect();
          heights.push(Math.round(box.height * 10) / 10);
          const chip = card.querySelector('.presence-chip');
          if (chip === null) continue;
          const c = chip.getBoundingClientRect();
          const name = card.textContent?.slice(0, 8) ?? '';
          if (c.right > box.right + 0.5 || c.left < box.left - 0.5 || c.top < box.top - 0.5 || c.bottom > box.bottom + 0.5) outside.push(`${name}: チップが札の箱の外`);
          for (const textEl of card.querySelectorAll('.tool-name, .tool-summary, .hub-prop-name, .hub-prop-summary')) {
            range.selectNodeContents(textEl);
            for (const r of range.getClientRects()) {
              if (r.width === 0) continue;
              const w = Math.min(r.right, c.right) - Math.max(r.left, c.left);
              const h = Math.min(r.bottom, c.bottom) - Math.max(r.top, c.top);
              if (w > 0.5 && h > 0.5) overlaps.push(`${name}: ${textEl.className} と ${String(Math.round(w))}×${String(Math.round(h))}px 重なる`);
            }
          }
        }
        return { overlaps, outside, heights, chips: document.querySelectorAll('.presence-chip').length };
      }, count);

    for (const text200 of [false, true]) {
      await page.evaluate((big) => { document.documentElement.style.fontSize = big ? '200%' : ''; }, text200);
      for (const width of [320, 390] as const) {
        await page.setViewportSize({ width, height: 900 });
        await settle(page);
        const base = await measure(0);
        expect(base.chips).toBe(0);
        for (const count of [3, 12, 120]) {
          const m = await measure(count);
          const at = `幅 ${String(width)}・文字 ${text200 ? '200' : '100'}%・${String(count)} 人`;
          expect(m.chips, `${at}: チップが全部の札・小道具に付く`).toBe(TOOL_IDS.length);
          expect(m.overlaps, `${at}: チップと札の字の重なり`).toEqual([]);
          expect(m.outside, `${at}: チップが札の箱の中`).toEqual([]);
          m.heights.forEach((h, i) => expect(Math.abs(h - base.heights[i]!), `${at}: ${String(i)} 枚目の札の高さ（0 人との差）`).toBeLessThanOrEqual(1));
        }
      }
    }
  });

  test('Given 在席が 0・3 人 / When 幅 640〜1279 を 20px 刻み（境目の 1000・1023 を含む）で測る / Then 札・小道具・チップは段の境目で 2 つに切れない（箱が 1 つ・#766 の 4 回目のレビュー）', async ({ page }) => {
    test.setTimeout(240_000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await createHubRoom(page, 'chip-f');
    await page.mouse.move(0, 0);
    const widths = [...new Set([...Array.from({ length: 32 }, (_, i) => 640 + i * 20), 1000, 1023, 1024, 1279])].sort((a, b) => a - b);
    const split = async (count: number): Promise<string[]> =>
      page.evaluate((n) => {
        for (const old of document.querySelectorAll('.presence-chip')) old.remove();
        if (n > 0) {
          for (const el of document.querySelectorAll('.tool-card, .hub-prop')) {
            const chip = document.createElement('span');
            chip.className = 'presence-chip';
            chip.setAttribute('aria-hidden', 'true');
            const num = document.createElement('b');
            num.textContent = String(n);
            const unit = document.createElement('small');
            unit.textContent = '人';
            chip.append(num, unit);
            el.append(chip);
          }
        }
        const out: string[] = [];
        for (const el of document.querySelectorAll<HTMLElement>('.tool-card, .hub-prop, .presence-chip')) {
          const n0 = el.getClientRects().length;
          if (n0 !== 1) out.push(`${el.className.slice(0, 20)} ${(el.textContent ?? '').slice(0, 8)}: 箱が ${String(n0)} つ`);
        }
        return out;
      }, count);
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 });
      await settle(page);
      for (const count of [0, 3]) expect(await split(count), `幅 ${String(width)}・${String(count)} 人: 段の境目で切れた箱`).toEqual([]);
    }
  });

  test('Given 強制カラー / When チップを見る / Then 実線の輪郭と破線の刻みが残る（色だけに頼らない）', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await createHubRoom(page, 'chip-d');
    await page.evaluate(() => {
      const card = document.querySelector('.tool-card')!;
      const chip = document.createElement('span');
      chip.className = 'presence-chip';
      chip.setAttribute('aria-hidden', 'true');
      chip.textContent = '2人';
      card.append(chip);
    });
    const style = await page.locator('.presence-chip').evaluate((el) => {
      const s = getComputedStyle(el);
      return { border: s.borderTopStyle, borderW: s.borderTopWidth, outline: s.outlineStyle, anim: s.animationName, transition: s.transitionDuration };
    });
    expect(style.border).toBe('solid');
    expect(style.borderW).toBe('1px');
    expect(style.outline).toBe('dashed');
    expect(style.anim, 'チップは動かない').toBe('none');
  });
});

test.describe('持ち帰りのページの経路（#766）', () => {
  test('Given 選択画面 / When 入口を押す・戻る・URL を直接開く / Then 接続を張り直さずに行き来でき、直接開くと同じページに着く', async ({ page }) => {
    const frames: string[] = [];
    page.on('websocket', (ws) => {
      ws.on('framesent', (f) => frames.push(String(f.payload)));
    });
    await createHubRoom(page, 'route-a');
    const code = new URL(page.url()).searchParams.get('room')!;
    const joinsBefore = frames.filter((f) => /"room\.(join|resume)"/.test(f)).length;
    await page.getByRole('link', { name: /^持ち帰り/ }).click();
    await expect(page.getByRole('heading', { level: 1, name: '持ち帰り', exact: true })).toBeVisible();
    expect(new URL(page.url()).searchParams.get('view')).toBe('takeaway');
    expect(new URL(page.url()).searchParams.get('room')).toBe(code);
    await page.getByRole('link', { name: '選択画面へ戻る' }).click();
    await expect(page.getByRole('list', { name: 'ツール' })).toBeVisible();
    expect(new URL(page.url()).searchParams.has('view')).toBe(false);
    // 戻るリンクは、入口で積んだ 1 つを戻る（`history.back()`）。ブラウザの「進む」で持ち帰りのページへ戻れる
    await page.goForward();
    await expect(page.getByRole('heading', { level: 1, name: '持ち帰り', exact: true })).toBeVisible();
    await page.goBack();
    await expect(page.getByRole('list', { name: 'ツール' })).toBeVisible();
    expect(frames.filter((f) => /"room\.(join|resume)"/.test(f)).length, '行き来で join を送り直さない').toBe(joinsBefore);

    await page.goto(`/?room=${encodeURIComponent(code)}&view=takeaway`);
    await expect(page.getByRole('heading', { level: 1, name: '持ち帰り', exact: true })).toBeVisible();
  });

  test('Given 入口 / When 開いて戻るリンクで戻る、を 3 回くり返す・持ち帰りのページを直接開いて戻るリンクを押す / Then 履歴の長さは増えない（積んだ 1 つを戻る・積んでいなければ置き換える）', async ({ page }) => {
    await createHubRoom(page, 'route-h');
    const code = new URL(page.url()).searchParams.get('room')!;
    const length = (): Promise<number> => page.evaluate(() => window.history.length);
    const base = await length();
    for (let i = 0; i < 3; i += 1) {
      await page.getByRole('link', { name: /^持ち帰り/ }).click();
      await expect(page.getByRole('heading', { level: 1, name: '持ち帰り', exact: true })).toBeVisible();
      expect(await length(), `${String(i + 1)} 回目: 入口で 1 つ積む`).toBe(base + 1);
      await page.getByRole('link', { name: '選択画面へ戻る' }).click();
      await expect(page.getByRole('list', { name: 'ツール' })).toBeVisible();
      expect(new URL(page.url()).searchParams.has('view')).toBe(false);
      // 戻っても、積んだ項目は「進む」の先に残るだけで、長さは増えない
      expect(await length(), `${String(i + 1)} 回目: 戻るリンクで履歴が増えない`).toBe(base + 1);
    }
    // 直接開いたページ（積んだ項目が無い）は、置き換えて戻る
    await page.goto(`/?room=${encodeURIComponent(code)}&view=takeaway`);
    await expect(page.getByRole('heading', { level: 1, name: '持ち帰り', exact: true })).toBeVisible();
    const direct = await length();
    await page.getByRole('link', { name: '選択画面へ戻る' }).click();
    await expect(page.getByRole('list', { name: 'ツール' })).toBeVisible();
    expect(await length(), '直接開いたページから戻っても履歴は増えない').toBe(direct);
  });

  test('Given 入口で開いた持ち帰りのページを読み込み直した / When 戻るリンクを押す / Then ページごと読み込み直さず、join・resume を送り直さず、選択画面に着いて合言葉を聞かれない（#766 の 8 回目）', async ({ page }) => {
    const frames: string[] = [];
    page.on('websocket', (ws) => {
      ws.on('framesent', (f) => frames.push(String(f.payload)));
    });
    await createHubRoom(page, 'route-r');
    await page.getByRole('link', { name: /^持ち帰り/ }).click();
    await expect(page.getByRole('heading', { level: 1, name: '持ち帰り', exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('heading', { level: 1, name: '持ち帰り', exact: true })).toBeVisible();
    // 読み込み直した文書の中だけに残る印。戻るでページごと読み込み直されれば消える
    await page.evaluate(() => {
      (window as unknown as { __sameDocument: boolean }).__sameDocument = true;
    });
    const joinsBefore = frames.filter((f) => /"room\.(join|resume)"/.test(f)).length;
    await page.getByRole('link', { name: '選択画面へ戻る' }).click();
    await expect(page.getByRole('list', { name: 'ツール' })).toBeVisible();
    expect(new URL(page.url()).searchParams.has('view')).toBe(false);
    expect(await page.evaluate(() => (window as unknown as { __sameDocument?: boolean }).__sameDocument), 'ページごと読み込み直していない').toBe(true);
    expect(frames.filter((f) => /"room\.(join|resume)"/.test(f)).length, '戻るで join・resume を送り直さない').toBe(joinsBefore);
    await expect(page.getByRole('heading', { level: 1, name: 'Tasuki' })).toBeVisible();
  });

  test('Given 持ち帰りのページ / When Tab で進む / Then 戻るリンクにも入口にも届き、フォーカスの輪が見える', async ({ page }) => {
    await createHubRoom(page, 'route-b');
    const tray = page.getByRole('link', { name: /^持ち帰り/ });
    // 札を配る動きと傾きの戻りが終わってから測る（途中は隣り合う札の矩形が重なる）
    await settle(page);
    await expectTouchTargets(page, '持ち帰りの入口', 1, '.table-zone[data-zone="record"]');
    await tray.focus();
    // キーボードで来たことにする（スクリプトのフォーカスだけでは :focus-visible にならない）
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    await expect(tray).toBeFocused();
    const shadow = await tray.evaluate((el) => getComputedStyle(el).boxShadow);
    expect(shadow, '入口のフォーカスの輪').not.toBe('none');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { level: 1, name: '持ち帰り', exact: true })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: '選択画面へ戻る' })).toBeFocused();
  });
});
