/**
 * 玄関の選択画面の並び（#684 の札・#673 の札の下・#739 の区画）。
 *
 * **タグを付けない（`local` 専用）。** 本番のルーム枠を消費して確かめる種類のものではない。
 *
 * 見るのは要素の矩形どうしの関係だけ（画像の比較は入れない。ADR 0034 決定 4）。
 *
 * - 区画: 40rem（640px）未満は 1 つの段、40rem 以上は 2 つの段（始める・決める ／ 進める・記録する）。64rem 以上も 2 つの段のまま（#766 で 2 × 2 の格子をやめた。札の少ない区画の下の空きが無くなる）。
 *   **640px 以上で区画の並び全体の高さは 950px 以下**（#21 の旧の上限は 800。区画が 1 列に積まれると 640〜682px で 1000px を越えた。
 *   #735 の 9 枚目で 950 にした。下の MAX_ZONES_HEIGHT）
 * - 札: 区画の中は 1 列（札の列を増やす規則は、区画の幅が足りず使われないので置かない）・どの札も同じ幅・傾かない・
 *   **枚数を変えても崩れない**（枚数ごとの決め打ちが無い。札 1 枚の高さが揃い・区画が段の途中で割れず・区画どうしが重ならない。
 *   高さの上限は**いまの 9 枚に対して**置く。枚数を足すと上限を越えうる（設計 §14・§16・§17 の表）ので、札を足すときは上限か並びを見直す）
 * - 札の下（#766）: 参加者（左）と、仲間を招く＋合言葉（右・招待の下に積む）。高さは中身なり（面を引き伸ばさない）。「記録を見る」は右端に揃う。
 *   合言葉を開いても参加者と招待は動かない
 */
import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../fixtures/test';
import { settle } from '../support/style';

/** 測る幅。段の境目（40rem = 640px・64rem = 1024px）の 1px 手前と、2 つの段の窓（640〜）の両端も測る。 */
const WIDTHS: readonly number[] = [320, 390, 639, 640, 682, 683, 768, 960, 1023, 1024, 1280, 1920];

/**
 * 640px 以上での、区画の並び全体の高さの上限（px）。初めは #21 の旧の上限の 800。
 * #735 で 9 枚目（あみだくじ）を足し、640〜723px が 928px・1024px 以上が 812px になったので、
 * 利用者の承認（2026-12-08）で 800 から 950 にした（設計 §17）。
 */
const MAX_ZONES_HEIGHT = 950;

/**
 * 参加者（左の列）と合言葉（右の列の末尾）の下端の差の上限（px・640px 以上）。右の列は 招待＋合言葉、左は 参加者＋みんなを呼ぶ。
 * 面を引き伸ばさないので、人数・QR で差が出る。参加者 3 人で実測した値の上に置いた（#766）。
 */
const MAX_ROOM_COLUMN_GAP = 160;

/**
 * 640px 未満での、区画の並び全体の高さの上限（px）。
 * #573 で 8 枚目（投票）を足し、639px が 1104px になったので、利用者の承認（2026-12-08）で 1100 から 1150 にした（設計 §16）。
 * #735 で 9 枚目（あみだくじ）を足し、639px が 1207px になったので、利用者の承認（2026-12-08）で 1150 から 1250 にした（設計 §17）。
 * 320・390 は `card-rows.spec.ts` の #21 の 1100 のまま（実測 1087）。
 */
const MAX_ZONES_HEIGHT_NARROW = 1250;

interface ZoneMetrics {
  /** 区画の見出し */
  title: string;
  /** 区画の左端（px） */
  left: number;
  /** 区画の右端（px） */
  right: number;
  /** 区画の上端・下端（ページの座標） */
  top: number;
  bottom: number;
  /** 区画の箱の断片の数（段の途中で割れると 2 以上） */
  fragments: number;
  /** 札の左端・右端（並び順） */
  cardLefts: number[];
  cardRights: number[];
  /** 札の上端を丸めた値（並び順）。同じ値が 2 つあれば横に並んでいる */
  cardTops: number[];
  /** 札ごとに、傾いているか（並び順） */
  tilted: boolean[];
  /** 札の幅と高さ */
  cardWidths: number[];
  cardHeights: number[];
}

interface HandMetrics {
  zones: ZoneMetrics[];
  /** 区画の並び全体（`.table-zones`）の高さ */
  handHeight: number;
  overflow: number;
}

/** 札の並びを区画ごとに測る（`getBoundingClientRect()` の外接矩形。傾きは無いので、そのまま比べられる）。 */
async function handMetrics(page: Page): Promise<HandMetrics> {
  return page.evaluate(() => {
    const zoneEls = [...document.querySelectorAll<HTMLElement>('.hub-tools .table-zone')];
    if (zoneEls.length === 0) throw new Error('区画が描かれていない（判定が空振りする）');
    const zones = zoneEls.map((zone) => {
      const items = [...zone.querySelectorAll<HTMLElement>('.hand > li')];
      if (items.length === 0) throw new Error('札が描かれていない（判定が空振りする）');
      const zoneBox = zone.getBoundingClientRect();
      const boxes = items.map((li) => {
        const card = li.querySelector<HTMLElement>('.tool-card');
        if (card === null) throw new Error('札の中身が無い');
        const r = li.getBoundingClientRect();
        return { top: Math.round(r.top + window.scrollY), left: r.left, right: r.right, width: card.offsetWidth, height: card.offsetHeight, transform: getComputedStyle(card).transform };
      });
      return {
        title: zone.querySelector('.table-zone-title')?.textContent ?? '',
        left: zoneBox.left,
        right: zoneBox.right,
        top: zoneBox.top + window.scrollY,
        bottom: zoneBox.bottom + window.scrollY,
        fragments: zone.getClientRects().length,
        cardLefts: boxes.map((b) => b.left),
        cardRights: boxes.map((b) => b.right),
        cardTops: boxes.map((b) => b.top),
        tilted: boxes.map((b) => b.transform !== 'none' && b.transform !== 'matrix(1, 0, 0, 1, 0, 0)'),
        cardWidths: boxes.map((b) => b.width),
        cardHeights: boxes.map((b) => b.height),
      };
    });
    const all = document.querySelector<HTMLElement>('.hub-tools .table-zones')!.getBoundingClientRect();
    return { zones, handHeight: all.height, overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth };
  });
}

/** 区画どうしが重ならず、どの区画も段の途中で割れず、同じ区画の札は高さが揃う（枚数を変えても守る形の期待）。 */
function expectZonesIntact(m: HandMetrics, label: string): void {
  for (const z of m.zones) {
    expect(z.fragments, `${label}・${z.title}: 区画が段の途中で割れない`).toBe(1);
    expect(new Set(z.cardHeights).size, `${label}・${z.title}: 同じ区画の札の高さが揃う ${z.cardHeights.join(',')}`).toBe(1);
  }
  for (const [i, a] of m.zones.entries()) {
    for (const b of m.zones.slice(i + 1)) {
      const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      expect(w > 0.5 && h > 0.5, `${label}: 区画 ${a.title} と ${b.title} は重ならない`).toBe(false);
    }
  }
}

/** 区画の並びの期待（幅 `width` で、`m` がこの形になっている）。 */
function expectHand(m: HandMetrics, width: number, label: string): void {
  const [start, decide, run, record] = m.zones as [ZoneMetrics, ZoneMetrics, ZoneMetrics, ZoneMetrics];
  if (width < 640) {
    // 1 つの段: 区画は縦に積まれ、左右が揃う
    for (const z of m.zones) {
      expect(z.left, `${label}・${z.title}: 区画の左端が揃う`).toBeCloseTo(start.left, 0);
      expect(z.right, `${label}・${z.title}: 区画の右端が揃う`).toBeCloseTo(start.right, 0);
    }
    expect(decide.top, `${label}: 決めるは始めるの下`).toBeGreaterThan(start.top);
    expect(run.top, `${label}: 進めるは決めるの下`).toBeGreaterThan(decide.top);
    expect(record.top, `${label}: 記録するは進めるの下`).toBeGreaterThan(run.top);
  } else {
    // 2 つの段（640〜。64rem 以上も同じ・#766）は、始める・決めるが左、進める・記録するが右（段の高さを釣り合わせて割る）
    const lefts = [...new Set(m.zones.map((z) => Math.round(z.left)))];
    expect(lefts.length, `${label}: 区画の左端は 2 種類（2 つの段）`).toBe(2);
    expect(decide.left, `${label}: 始めると決めるは同じ段`).toBeCloseTo(start.left, 0);
    expect(record.left, `${label}: 進めると記録するは同じ段`).toBeCloseTo(run.left, 0);
    expect(run.left, `${label}: 進めるは始めるの右の段`).toBeGreaterThan(start.right);
    expect(m.handHeight, `${label}: 並びの高さ（${m.handHeight.toFixed(0)}px）は ${String(MAX_ZONES_HEIGHT)}px 以下（設計 §17）`).toBeLessThanOrEqual(MAX_ZONES_HEIGHT);
  }
  for (const z of m.zones) {
    const where = `${label}・${z.title}`;
    // 区画の中は 1 列: 札はどれも同じ左端・同じ幅で、上から下へ並ぶ
    expect(new Set(z.cardLefts.map(Math.round)).size, `${where}: 札は 1 列`).toBe(1);
    expect(new Set(z.cardTops).size, `${where}: 札は上から下へ並ぶ`).toBe(z.cardTops.length);
    expect(new Set(z.cardWidths).size, `${where}: 札の幅が揃う ${z.cardWidths.join(',')}`).toBe(1);
    expect(z.tilted.some(Boolean), `${where}: 札は傾かない（扇は #739 でやめた）`).toBe(false);
    // 横長の札は 1 枚が低い。絵を上に回す境目は、幅 40rem 未満で 18rem・40rem 以上で 18.5rem（index.css）。
    // 境目を 1 つ（18.5rem）にすると、幅 320 の横長の札（幅 18rem）がこの確かめから外れる
    const landscapeFrom = (width < 640 ? 18 : 18.5) * 16;
    if (z.cardWidths[0]! >= landscapeFrom) expect(z.cardHeights[0]!, `${where}: 横長の札は 1 枚が低い`).toBeLessThanOrEqual(8 * 16);
  }
  expectZonesIntact(m, label);
  if (width < 640) expect(m.handHeight, `${label}: 並びの高さ（${m.handHeight.toFixed(0)}px）は ${String(MAX_ZONES_HEIGHT_NARROW)}px 以下`).toBeLessThanOrEqual(MAX_ZONES_HEIGHT_NARROW);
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
  test('Given 道具を選ぶ画面 / When 幅 320〜1920 で開く / Then 区画は 640px 未満で 1 つの段・以上で 2 つの段になり、並び全体は 640px 以上で 950px 以下で、札は区画の中で 1 列に並び傾かない', async ({ page }) => {
    await openChoice(page);
    expect(await page.locator('.hub-tools .hand > li').count()).toBeGreaterThan(0);
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await settle(page);
      expectHand(await handMetrics(page), width, `幅 ${String(width)}`);
    }
  });

  test('Given 「進める」の区画の札を 1 枚足した・減らした・5 枚・9 枚にした並び / When 幅 640・960・1280 で開く / Then 区画の中は 1 列のまま崩れず、横にはみ出さない（枚数ごとの決め打ちが無い）', async ({ page }) => {
    await openChoice(page);
    const runCount = await page.locator('.hub-tools .table-zone[data-zone="run"] .hand > li').count();
    expect(runCount).toBeGreaterThan(1);
    for (const count of [runCount + 1, runCount - 1, 5, 9]) {
      await page.evaluate((n) => {
        const hand = document.querySelector<HTMLElement>('.hub-tools .table-zone[data-zone="run"] .hand');
        if (hand === null) throw new Error('札の並びが無い');
        while (hand.children.length > n) hand.lastElementChild?.remove();
        while (hand.children.length < n) hand.append(hand.lastElementChild!.cloneNode(true));
      }, count);
      for (const width of [640, 960, 1280]) {
        await page.setViewportSize({ width, height: 900 });
        await settle(page);
        const m = await handMetrics(page);
        const run = m.zones.find((z) => z.title === '進める')!;
        expect(run.cardWidths.length, `${String(count)} 枚に変えた`).toBe(count);
        expect(new Set(run.cardLefts.map(Math.round)).size, `${String(count)} 枚・幅 ${String(width)}: 札は 1 列`).toBe(1);
        expect(new Set(run.cardTops).size, `${String(count)} 枚・幅 ${String(width)}: 札は上から下へ並ぶ`).toBe(count);
        expect(new Set(run.cardWidths).size, `${String(count)} 枚・幅 ${String(width)}: 札の幅が揃う`).toBe(1);
        expectZonesIntact(m, `${String(count)} 枚・幅 ${String(width)}`);
        expect(m.overflow, `${String(count)} 枚・幅 ${String(width)}: 横にはみ出さない`).toBe(0);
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

test.describe('持ち帰りの受け皿（#766 の 1 回目のレビュー）', () => {
  test('Given 道具を選ぶ画面 / When 幅 600〜800 を 20px 刻みで開く / Then 受け皿の名前は 1 行（語の途中で折れない）・受け皿の高さの跳ねは 48px 以下（段の境目 640 を含む）', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openChoice(page);
    let previous: { width: number; height: number } | null = null;
    for (let width = 600; width <= 800; width += 20) {
      await page.setViewportSize({ width, height: 900 });
      await settle(page);
      const m = await page.evaluate(() => {
        const tray = document.querySelector('.tray')!.getBoundingClientRect();
        const name = document.querySelector('.tray-name')!;
        const style = getComputedStyle(name);
        const lineHeight = parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.5;
        return { height: tray.height, nameLines: Math.round(name.getBoundingClientRect().height / lineHeight), nameWidth: name.getBoundingClientRect().width };
      });
      const where = `幅 ${String(width)}`;
      expect(m.nameLines, `${where}: 受け皿の名前（「持ち帰り」）は 1 行`).toBe(1);
      if (previous !== null) expect(Math.abs(m.height - previous.height), `${where}: 受け皿の高さの跳ね（${String(previous.width)} → ${String(width)}）`).toBeLessThanOrEqual(48);
      previous = { width, height: m.height };
    }
  });
});

test.describe('玄関の文字 200%（#766 の 2 回目のレビュー）', () => {
  test('Given 道具を選ぶ画面 / When 文字を 200% にして幅 320・390・640 で開く / Then 受け皿の名前は 1 行（1 字ずつ折れない）・受け皿は 1 列に積んで高さは 520px 以下（実測 320 で 494px・以前は 1056px）・件数の札は中身の高さ', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openChoice(page);
    await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
    for (const width of [320, 390, 640]) {
      await page.setViewportSize({ width, height: 900 });
      await settle(page);
      const m = await page.evaluate(() => {
        const tray = document.querySelector('.tray')!.getBoundingClientRect();
        const name = document.querySelector('.tray-name')!;
        const style = getComputedStyle(name);
        const lineHeight = parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.5;
        const count = document.querySelector('.tray-count')!.getBoundingClientRect();
        const countStyle = getComputedStyle(document.querySelector('.tray-count')!);
        const pad = parseFloat(countStyle.paddingTop) + parseFloat(countStyle.paddingBottom);
        const open = document.querySelector('.tray-open')!.getBoundingClientRect();
        return {
          height: tray.height,
          nameLines: Math.round(name.getBoundingClientRect().height / lineHeight),
          countHeight: count.height,
          countPad: pad,
          countCenter: count.top + count.height / 2 - tray.top,
          trayHeight: tray.height,
          openLeft: open.left,
          trayLeft: tray.left,
          overflow: document.documentElement.scrollWidth - window.innerWidth,
        };
      });
      const where = `幅 ${String(width)}・文字 200%`;
      expect(m.nameLines, `${where}: 受け皿の名前は 1 行`).toBe(1);
      expect(m.height, `${where}: 受け皿の高さ`).toBeLessThanOrEqual(520);
      // 件数の札は、数の行の高さに余白を足しただけ（縦に伸びていない）
      expect(m.countHeight - m.countPad, `${where}: 件数の札は 1 行の高さ`).toBeLessThanOrEqual(80);
    }
  });

  test('Given 参加者 3 人の選択画面 / When 文字を 200% にして幅 1280・1920 で開く / Then 下段は列が足りなければ 1 列に積み、招待の URL は切れず、積んだ 2 つのボタンは幅と左端が揃う', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openChoice(page);
    await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
    for (const width of [1280, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      await settle(page);
      const m = await page.evaluate(() => {
        const rect = (el: Element | null) => (el === null ? null : el.getBoundingClientRect());
        const roster = rect(document.querySelector('#hub-roster-heading')!.closest('section'))!;
        const invite = rect(document.querySelector('#hub-invite-heading')!.closest('section'))!;
        const input = document.querySelector<HTMLInputElement>('input[aria-label="参加用 URL"]')!;
        const buttons = [...document.querySelectorAll('.hub-invite-actions .ui-button')].map((b) => b.getBoundingClientRect());
        return {
          stacked: invite.top >= roster.bottom - 1,
          urlClipped: input.scrollWidth - input.clientWidth,
          buttonLefts: buttons.map((b) => Math.round(b.left)),
          buttonWidths: buttons.map((b) => Math.round(b.width)),
          buttonTops: buttons.map((b) => Math.round(b.top)),
          inviteRight: invite.right,
          buttonRights: buttons.map((b) => b.right),
          overflow: document.documentElement.scrollWidth - window.innerWidth,
        };
      });
      const where = `幅 ${String(width)}・文字 200%`;
      expect(m.urlClipped, `${where}: 招待の URL は切れない（見切れ ${String(m.urlClipped)}px）`).toBeLessThanOrEqual(1);
      expect(m.buttonRights.every((r) => r <= m.inviteRight + 1), `${where}: ボタンは招待の面の中`).toBe(true);
      if (new Set(m.buttonTops).size > 1) {
        // 積んだ（2 段）: 幅と左端が揃う
        expect(new Set(m.buttonLefts).size, `${where}: 積んだボタンの左端 ${m.buttonLefts.join(',')}`).toBe(1);
        expect(new Set(m.buttonWidths).size, `${where}: 積んだボタンの幅 ${m.buttonWidths.join(',')}`).toBe(1);
      }
      if (width === 1280) expect(m.stacked, `${where}: 列が足りないので 1 列に積む`).toBe(true);
    }
  });
});

test.describe('landing の札の下の並び（#673・#766）', () => {
  test('Given 参加者 3 人の選択画面 / When 幅 320〜1920 で開く / Then 参加者（左）と招待・合言葉（右に積む）が段をなし、右の列は招待の下に合言葉で、「記録を見る」は右端に揃う', async ({ page, openPeer }) => {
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
        // 参加者（左）と、招待（右の列の上）。上端が揃い、幅も等しい。下端は揃えない（面を引き伸ばして中を空けない）
        expect(Math.abs(m.roster.top - m.invite.top), `${where}: 参加者と招待の上端`).toBeLessThanOrEqual(1);
        expect(m.invite.left, `${where}: 招待は参加者の右`).toBeGreaterThan(m.roster.right);
        expect(Math.abs(m.roster.width - m.invite.width), `${where}: 左右の列の幅`).toBeLessThanOrEqual(1);
        // 左右の列の釣り合い: 下端の差が大きすぎない（片側に大きな空きを作らない。参加者 3 人で実測してから置いた上限）
        const rightBottom = m.passphrase.bottom;
        expect(Math.abs(m.roster.bottom - rightBottom), `${where}: 左右の列の下端の差`).toBeLessThanOrEqual(MAX_ROOM_COLUMN_GAP);
      } else {
        expect(m.invite.top, `${where}: 1 列に積む`).toBeGreaterThanOrEqual(m.roster.bottom);
        expect(Math.abs(m.roster.left - m.invite.left), `${where}: 左端`).toBeLessThanOrEqual(1);
      }
      // 合言葉は招待の下に、同じ幅で（#673 の全幅の行から移した）
      expect(m.passphrase.top, `${where}: 合言葉は招待の下`).toBeGreaterThanOrEqual(m.invite.bottom);
      expect(Math.abs(m.passphrase.left - m.invite.left), `${where}: 合言葉の左端は招待と同じ`).toBeLessThanOrEqual(1);
      expect(Math.abs(m.passphrase.right - m.invite.right), `${where}: 合言葉の右端は招待と同じ`).toBeLessThanOrEqual(1);
      // たたんだ合言葉は低い（開いた口は 370px を超えていた）。640 未満は全幅で積むので、もとの 200px のまま。
      // 640 以上は右の列が半分の幅になり、字が折れて 640px で 206px になる（#766。以前は全幅で 130px 以下）ので 240px（640 未満まで緩めない）
      expect(m.passphrase.height, `${where}: たたんだ合言葉の高さ`).toBeLessThanOrEqual(width >= 640 ? 240 : 200);
      // 「記録を見る」は両列の下で、右端が右の列の右端を越えず、右半分にある
      expect(m.history.top, `${where}: 記録を見るは両列の下`).toBeGreaterThanOrEqual(Math.max(m.roster.bottom, m.passphrase.bottom));
      expect(m.history.right, `${where}: 記録を見るの右端`).toBeLessThanOrEqual(m.passphrase.right + 1);
      expect(m.history.left, `${where}: 記録を見るは右寄せ`).toBeGreaterThan((m.roster.left + m.passphrase.right) / 2);
    }
  });

  test('Given たたんだ合言葉 / When 開く・QR コードを開く / Then 参加者と招待は動かず、開いた口は読む幅に収まり、QR を開いても参加者は動かない', async ({ page }) => {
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
      expect(withQr.roster, `${where}: QR を開いても参加者は動かない`).toEqual(before.roster);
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
