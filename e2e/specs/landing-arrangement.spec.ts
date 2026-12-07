/**
 * 玄関の選択画面の並び（#684 の札・#673 の札の下・#739 の区画）。
 *
 * **タグを付けない（`local` 専用）。** 本番のルーム枠を消費して確かめる種類のものではない。
 *
 * 見るのは要素の矩形どうしの関係だけ（画像の比較は入れない。ADR 0034 決定 4）。
 *
 * - 札: **区画ごとに** 最後の段だけ 1 枚に余らない（段の差は 1 枚以内）・短い段は中央・札はどれも傾かない（扇は #739 でやめた）・
 *   **枚数を変えても同じ規則**（枚数ごとの決め打ちが無い）。列の数は幅の段でなく**区画の中身の幅**で決まる（37.75rem で 2 列・57rem で 3 列）
 * - 札の下: 参加者と招待は段と高さが揃い、合言葉はその下に全幅でたたまれ、「記録を見る」は右端に揃う。
 *   合言葉を開いても上の 2 枚は動かない
 */
import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../fixtures/test';
import { settle } from '../support/style';

/** 測る幅。区画の中身の幅が 37.75rem・57rem を跨ぐ幅と、段の境目（40rem・64rem）の 1px 手前も測る。 */
const WIDTHS: readonly number[] = [320, 390, 639, 640, 768, 960, 1023, 1024, 1280, 1920];

/** 区画の中身の幅（rem）から、その区画で 1 段に並ぶ札の最大の枚数（`index.css` の `@container table-zone` と同じ境目）。 */
function maxPerRowFor(contentRem: number): number {
  if (contentRem >= 57) return 3;
  if (contentRem >= 37.75) return 2;
  return 1;
}

/**
 * 段の割り方の期待値。**画面の実装（`apps/landing/src/hand-rows.ts`）を読まずに、ここで独立に出す**
 * （同じ関数を使うと、関数が壊れても両方が同じに壊れて緑になる）。段の数は要る分だけ・差は 1 枚以内・多い段が先。
 */
function expectedRows(count: number, maxPerRow: number): number[] {
  const rows: number[] = [];
  const rowCount = Math.ceil(count / maxPerRow);
  let left = count;
  for (let r = rowCount; r > 0; r -= 1) {
    const size = Math.ceil(left / r);
    rows.push(size);
    left -= size;
  }
  return rows;
}

interface ZoneMetrics {
  /** 区画の見出し */
  title: string;
  /** 区画の中身の幅（rem） */
  contentRem: number;
  /** 段ごとの枚数（上から） */
  rows: number[];
  /** 段ごとの、並びの箱の左端からの空きと右端までの空き（px） */
  gaps: { left: number; right: number }[];
  /** 札ごとに、傾いているか（並び順） */
  tilted: boolean[];
  /** 札の幅と高さ */
  cardWidths: number[];
  cardHeights: number[];
}

interface HandMetrics {
  zones: ZoneMetrics[];
  handHeight: number;
  overflow: number;
}

/** 札の並びを区画ごとに測る（`getBoundingClientRect()` の外接矩形。傾きは無いので、そのまま段を分けられる）。 */
async function handMetrics(page: Page): Promise<HandMetrics> {
  return page.evaluate(() => {
    const zoneEls = [...document.querySelectorAll<HTMLElement>('.hub-tools .table-zone')];
    if (zoneEls.length === 0) throw new Error('区画が描かれていない（判定が空振りする）');
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const zones = zoneEls.map((zone) => {
      const hand = zone.querySelector<HTMLElement>('.hand');
      const items = [...zone.querySelectorAll<HTMLElement>('.hand > li')];
      if (hand === null || items.length === 0) throw new Error('札が描かれていない（判定が空振りする）');
      const handBox = hand.getBoundingClientRect();
      const style = getComputedStyle(zone);
      const contentPx = zone.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      const boxes = items.map((li) => {
        const card = li.querySelector<HTMLElement>('.tool-card');
        if (card === null) throw new Error('札の中身が無い');
        const r = li.getBoundingClientRect();
        return { top: Math.round(r.top), left: r.left, right: r.right, width: card.offsetWidth, height: card.offsetHeight, transform: getComputedStyle(card).transform };
      });
      const tops = [...new Set(boxes.map((b) => b.top))].sort((a, b) => a - b);
      const rows = tops.map((t) => boxes.filter((b) => b.top === t));
      return {
        title: zone.querySelector('.table-zone-title')?.textContent ?? '',
        contentRem: contentPx / rem,
        rows: rows.map((r) => r.length),
        gaps: rows.map((r) => ({ left: Math.min(...r.map((b) => b.left)) - handBox.left, right: handBox.right - Math.max(...r.map((b) => b.right)) })),
        tilted: boxes.map((b) => b.transform !== 'none' && b.transform !== 'matrix(1, 0, 0, 1, 0, 0)'),
        cardWidths: boxes.map((b) => b.width),
        cardHeights: boxes.map((b) => b.height),
      };
    });
    const all = document.querySelector<HTMLElement>('.hub-tools .table-zones')!.getBoundingClientRect();
    return { zones, handHeight: all.height, overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth };
  });
}

function expectHand(m: HandMetrics, label: string, counts?: readonly number[]): void {
  for (const [z, zone] of m.zones.entries()) {
    const where = `${label}・${zone.title}`;
    const count = counts?.[z] ?? zone.cardWidths.length;
    const rows = expectedRows(count, maxPerRowFor(zone.contentRem));
    expect(zone.rows, `${where}: 段ごとの枚数（区画の中身 ${zone.contentRem.toFixed(1)}rem）`).toEqual(rows);
    expect(Math.max(...zone.rows) - Math.min(...zone.rows), `${where}: 段の差は 1 枚以内（最後の段だけ余らない）`).toBeLessThanOrEqual(1);
    for (const [i, gap] of zone.gaps.entries()) {
      expect(Math.abs(gap.left - gap.right), `${where}: ${String(i + 1)} 段目は中央（左の空き ${gap.left.toFixed(1)}・右の空き ${gap.right.toFixed(1)}）`).toBeLessThanOrEqual(1.5);
    }
    expect(new Set(zone.cardWidths).size, `${where}: 札の幅が揃う ${zone.cardWidths.join(',')}`).toBe(1);
    expect(zone.tilted.some(Boolean), `${where}: 札は傾かない（扇は #739 でやめた）`).toBe(false);
    // 横長の札は 1 枚が低い（絵を上に回す幅 16rem 未満は別。ここでは 16rem 以上だけ見る）
    if (zone.cardWidths[0]! >= 16 * 16) expect(zone.cardHeights[0]!, `${where}: 横長の札は 1 枚が低い`).toBeLessThanOrEqual(8 * 16);
  }
  expect(m.overflow, `${label}: 横にはみ出さない`).toBe(0);
}

async function openChoice(page: Page): Promise<void> {
  await page.goto('/');
  await page.getByLabel('あなたの名前').fill('ホスト');
  await page.getByRole('button', { name: 'ルームを作る' }).click();
  await expect(page.getByRole('heading', { name: '道具を選ぶ' })).toBeVisible();
  // 手をかざした札は持ち上がる。測る前にポインタを札の外へ出す
  await page.mouse.move(0, 0);
}

test.describe('landing の道具の札の並び（#684・#739）', () => {
  test('Given 道具を選ぶ画面 / When 幅 320〜1920 で開く / Then 区画ごとに段の差は 1 枚以内で、短い段は中央にあり、列の数は区画の中身の幅で決まり、札は傾かない', async ({ page }) => {
    await openChoice(page);
    const count = await page.locator('.hub-tools .hand > li').count();
    expect(count).toBeGreaterThan(0);
    let sawTwo = false;
    let sawThree = false;
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await settle(page);
      const m = await handMetrics(page);
      expectHand(m, `幅 ${String(width)}`);
      for (const zone of m.zones) {
        if (maxPerRowFor(zone.contentRem) === 2) sawTwo = true;
        if (maxPerRowFor(zone.contentRem) === 3) sawThree = true;
      }
    }
    // 空振りの歯止め: 2 列・3 列になる幅を測っている
    expect(sawTwo, '2 列になる区画の幅を測った').toBe(true);
    expect(sawThree, '3 列になる区画の幅を測った').toBe(true);
  });

  test('Given 「進める」の区画の札を 1 枚足した・減らした・5 枚・9 枚にした並び / When 幅 640・960・1280 で開く / Then 同じ規則で段が割れる（枚数ごとの決め打ちが無い）', async ({ page }) => {
    await openChoice(page);
    const zoneCounts = await page.evaluate(() => [...document.querySelectorAll('.hub-tools .table-zone')].map((z) => z.querySelectorAll('.hand > li').length));
    const runIndex = await page.evaluate(() => [...document.querySelectorAll('.hub-tools .table-zone')].findIndex((z) => z.getAttribute('data-zone') === 'run'));
    expect(runIndex).toBeGreaterThanOrEqual(0);
    const original = zoneCounts[runIndex]!;
    for (const count of [original + 1, original - 1, 5, 9]) {
      // 画面が札ごとに付ける置き場所（始まりの列）を、枚数を変えて付け直す。割り方はここで独立に出す
      await page.evaluate(({ count, plans }) => {
        const hand = document.querySelector<HTMLElement>('.hub-tools .table-zone[data-zone="run"] .hand');
        if (hand === null) throw new Error('札の並びが無い');
        while (hand.children.length > count) hand.lastElementChild?.remove();
        while (hand.children.length < count) hand.append(hand.lastElementChild!.cloneNode(true));
        const items = [...hand.children] as HTMLElement[];
        for (const li of items) for (const max of [2, 3]) li.style.removeProperty(`--hand-start-${String(max)}`);
        for (const { max, rows } of plans) {
          let i = 0;
          for (const size of rows) {
            items[i]!.style.setProperty(`--hand-start-${String(max)}`, String(max - size + 1));
            i += size;
          }
        }
      }, { count, plans: [2, 3].map((max) => ({ max, rows: expectedRows(count, max) })) });
      for (const width of [640, 960, 1280]) {
        await page.setViewportSize({ width, height: 900 });
        await settle(page);
        const m = await handMetrics(page);
        const counts = m.zones.map((z) => z.cardWidths.length);
        expect(counts[runIndex], `${String(count)} 枚に変えた`).toBe(count);
        expectHand(m, `${String(count)} 枚に変えた並び・幅 ${String(width)}`);
      }
    }
  });
});

/** 矩形（**ページの座標**。押すと画面がスクロールするので、画面内の座標で比べると動いていない物が動いて見える）。 */
interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
  width: number;
  height: number;
}

interface RoomMetrics {
  roster: Box;
  invite: Box;
  passphrase: Box;
  history: Box;
  overflow: number;
}

async function roomMetrics(page: Page): Promise<RoomMetrics> {
  return page.evaluate(() => {
    const box = (el: Element): { left: number; right: number; top: number; bottom: number; width: number; height: number } => {
      const r = el.getBoundingClientRect();
      return { left: r.left + scrollX, right: r.right + scrollX, top: r.top + scrollY, bottom: r.bottom + scrollY, width: r.width, height: r.height };
    };
    const region = (name: string): ReturnType<typeof box> => {
      const heading = [...document.querySelectorAll('.hub-room h2')].find((h) => h.textContent === name);
      const section = heading?.closest('section');
      if (section === null || section === undefined) throw new Error(`「${name}」の区画が無い（判定が空振りする）`);
      return box(section);
    };
    const link = [...document.querySelectorAll('main button')].find((a) => a.textContent?.trim() === '記録を見る');
    if (link === undefined) throw new Error('「記録を見る」が無い');
    return {
      roster: region('参加者'),
      invite: region('仲間を招く'),
      passphrase: region('合言葉'),
      history: box(link),
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });
}

test.describe('landing の札の下の並び（#673）', () => {
  test('Given 参加者 3 人の選択画面 / When 幅 320〜1920 で開く / Then 参加者と招待は段と高さが揃い、合言葉はその下に全幅でたたまれ、「記録を見る」は右端に揃う', async ({ page, openPeer }) => {
    await openChoice(page);
    const inviteUrl = await page.getByLabel('参加用 URL').inputValue();
    for (const name of ['ながいなまえのさんかしゃでございますよろしく', 'みさき']) {
      const peer = await openPeer(`arrangement-${name}`);
      await peer.page.goto(inviteUrl);
      await peer.page.getByLabel('あなたの名前').fill(name);
      await peer.page.getByRole('button', { name: '参加する' }).click();
      await expect(peer.page.getByRole('list', { name: 'ツール' })).toBeVisible();
    }
    await expect(page.getByRole('list', { name: '参加者' }).getByRole('listitem')).toHaveCount(3);
    await expect(page.getByRole('button', { name: '設定する' })).toHaveAttribute('aria-expanded', 'false');

    for (const width of [320, 390, 639, 640, 768, 1024, 1280, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      await settle(page);
      const m = await roomMetrics(page);
      const where = `幅 ${String(width)}`;
      expect(m.overflow, `${where}: 横にはみ出さない`).toBe(0);
      if (width >= 640) {
        // 2 枚が横に並び、上端・下端が揃う
        expect(Math.abs(m.roster.top - m.invite.top), `${where}: 参加者と招待の上端`).toBeLessThanOrEqual(1);
        expect(Math.abs(m.roster.bottom - m.invite.bottom), `${where}: 参加者と招待の下端`).toBeLessThanOrEqual(1);
        expect(m.invite.left, `${where}: 招待は参加者の右`).toBeGreaterThan(m.roster.right);
        expect(Math.abs(m.roster.width - m.invite.width), `${where}: 2 枚の幅`).toBeLessThanOrEqual(1);
      } else {
        expect(m.invite.top, `${where}: 1 列に積む`).toBeGreaterThanOrEqual(m.roster.bottom);
        expect(Math.abs(m.roster.left - m.invite.left), `${where}: 左端`).toBeLessThanOrEqual(1);
      }
      // 合言葉は 2 枚の下に、左端から右端まで
      expect(m.passphrase.top, `${where}: 合言葉は 2 枚の下`).toBeGreaterThanOrEqual(Math.max(m.roster.bottom, m.invite.bottom));
      expect(Math.abs(m.passphrase.left - m.roster.left), `${where}: 合言葉の左端`).toBeLessThanOrEqual(1);
      expect(Math.abs(m.passphrase.right - m.invite.right), `${where}: 合言葉の右端`).toBeLessThanOrEqual(1);
      // たたんだ合言葉は低い（開いた口は 370px を超えていた）
      expect(m.passphrase.height, `${where}: たたんだ合言葉の高さ`).toBeLessThanOrEqual(width >= 640 ? 130 : 200);
      // 「記録を見る」は合言葉の下で、右端がパネルの右端を越えず、パネルの右半分にある
      expect(m.history.top, `${where}: 記録を見るは合言葉の下`).toBeGreaterThanOrEqual(m.passphrase.bottom);
      expect(m.history.right, `${where}: 記録を見るの右端`).toBeLessThanOrEqual(m.passphrase.right + 1);
      expect(m.history.left, `${where}: 記録を見るは右寄せ`).toBeGreaterThan((m.passphrase.left + m.passphrase.right) / 2);
    }
  });

  test('Given たたんだ合言葉 / When 開く・QR コードを開く / Then 上の 2 枚は動かず、開いた口は読む幅に収まり、QR を開いても 2 枚の下端は揃う', async ({ page }) => {
    await openChoice(page);
    for (const width of [390, 768, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await settle(page);
      const where = `幅 ${String(width)}`;
      const before = await roomMetrics(page);
      await page.getByRole('button', { name: '設定する' }).click();
      const input = page.getByLabel('新しい合言葉');
      await expect(input).toBeVisible();
      const opened = await roomMetrics(page);
      expect(opened.roster, `${where}: 合言葉を開いても参加者は動かない`).toEqual(before.roster);
      expect(opened.invite, `${where}: 合言葉を開いても招待は動かない`).toEqual(before.invite);
      expect(opened.passphrase.height, `${where}: 開くと伸びる`).toBeGreaterThan(before.passphrase.height);
      const inputBox = await input.boundingBox();
      expect(inputBox!.width, `${where}: 入力欄は読む幅（32rem）まで`).toBeLessThanOrEqual(32 * 16 + 1);
      expect(inputBox!.x + inputBox!.width, `${where}: 入力欄はパネルの中`).toBeLessThanOrEqual(opened.passphrase.right);
      expect(opened.overflow, `${where}: 横にはみ出さない`).toBe(0);
      await page.getByRole('button', { name: '閉じる' }).click();
      await expect(input).toBeHidden();
      expect((await roomMetrics(page)).passphrase, `${where}: 閉じると元の高さに戻る`).toEqual(before.passphrase);

      await page.getByRole('button', { name: 'QR コードを表示' }).click();
      await expect(page.getByRole('img', { name: '参加用 URL の QR コード' })).toBeVisible();
      const withQr = await roomMetrics(page);
      if (width >= 640) expect(Math.abs(withQr.roster.bottom - withQr.invite.bottom), `${where}: QR を開いても 2 枚の下端が揃う`).toBeLessThanOrEqual(1);
      expect(withQr.passphrase.top, `${where}: 合言葉は QR の下へ送られる（重ならない）`).toBeGreaterThanOrEqual(withQr.invite.bottom);
      expect(withQr.overflow, `${where}: 横にはみ出さない`).toBe(0);
      await page.getByRole('button', { name: 'QR コードを閉じる' }).click();
    }
  });
});

/**
 * 玄関の「記録を見る」を開いても、ボタン自身は動かない（#671）。
 *
 * 道の一覧は流れの外（ボタンの下に浮かせる）に置く。中央寄せの画面（作成・不在）で
 * 一覧が流れに入ると、ボタンが横と上下にずれる。開いた一覧は狭い幅でも画面からはみ出さない。
 */
test.describe('玄関の「記録を見る」を開いても、ボタンは動かない（#671）', () => {
  /** 要素の矩形をページ基準で返す（スクロール量を足す）。 */
  async function pageBox(locator: Locator): Promise<{ x: number; y: number; width: number; height: number } | null> {
    return locator.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return { x: r.x + window.scrollX, y: r.y + window.scrollY, width: r.width, height: r.height };
    });
  }

  const RECORD_WIDTHS = [320, 640, 1280] as const;

  async function expectStillWhenOpened(page: Page, where: string): Promise<void> {
    const button = page.getByRole('button', { name: '記録を見る' });
    await expect(button, `${where}: 「記録を見る」`).toBeVisible();
    for (const width of RECORD_WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await page.mouse.move(0, 0);
      // ページ基準で測る（クリックの前の画面外の位置から、押すときのスクロールでビューポート基準の y が動くため）
      await button.scrollIntoViewIfNeeded();
      const before = await pageBox(button);
      await button.click();
      await expect(button, `${where} ${width}px: 開いた`).toHaveAttribute('aria-expanded', 'true');
      const links = page.getByRole('link', { name: /の記録$/ });
      await expect(links.first(), `${where} ${width}px: 道が並ぶ`).toBeVisible();
      const after = await pageBox(button);
      expect(before, `${where} ${width}px: 開く前の矩形`).not.toBeNull();
      expect(after, `${where} ${width}px: 開いた後の矩形`).not.toBeNull();
      for (const key of ['x', 'y', 'width', 'height'] as const) {
        expect(Math.abs(after![key] - before![key]), `${where} ${width}px: ボタンの ${key} が動いた`).toBeLessThanOrEqual(1);
      }
      // 開いた一覧は画面の横にはみ出さない
      const count = await links.count();
      for (let i = 0; i < count; i++) {
        const box = await links.nth(i).boundingBox();
        expect(box!.x, `${where} ${width}px: 道の左端`).toBeGreaterThanOrEqual(0);
        expect(box!.x + box!.width, `${where} ${width}px: 道の右端`).toBeLessThanOrEqual(width);
      }
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
        `${where} ${width}px: 横に溢れる`,
      ).toBeLessThanOrEqual(0);

      // 開いた後に Tab で道へ進める
      await page.keyboard.press('Tab');
      await expect(links.first(), `${where} ${width}px: Tab で最初の道へ`).toBeFocused();
      // Esc で閉じ、フォーカスはボタンに残る
      await page.keyboard.press('Escape');
      await expect(button, `${where} ${width}px: Esc で閉じた`).toHaveAttribute('aria-expanded', 'false');
      await expect(button, `${where} ${width}px: Esc 後のフォーカス`).toBeFocused();
      // 再押下でも閉じ、フォーカスはボタンに残る
      await button.click();
      await expect(button).toHaveAttribute('aria-expanded', 'true');
      await button.click();
      await expect(button, `${where} ${width}px: 再押下で閉じた`).toHaveAttribute('aria-expanded', 'false');
      await expect(button, `${where} ${width}px: 再押下後のフォーカス`).toBeFocused();
    }
  }

  test('Given 作成画面 / When 「記録を見る」を開く / Then ボタンは 1px 以内で動かない', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'ルームを作る' })).toBeVisible();
    await expectStillWhenOpened(page, '作成');
  });

  test('Given 存在しないルームコード / When 「記録を見る」を開く / Then ボタンは 1px 以内で動かない', async ({ page }) => {
    await page.goto('/?room=zzzzzzzz');
    await expect(page.getByRole('heading', { name: 'ルームが見つかりません' })).toBeVisible();
    await expectStillWhenOpened(page, '不在');
  });

  test('Given 道具を選ぶ画面 / When 「記録を見る」を開く / Then ボタンは 1px 以内で動かない', async ({ page }) => {
    await openChoice(page);
    await expectStillWhenOpened(page, '選択');
  });
});
