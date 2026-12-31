/**
 * 札の並びと行の崩れ（#555・一覧 #4・#8・#9・#10・#21）。
 *
 * **タグを付けない（`local` 専用）。** 本番のルーム枠を消費して確かめる種類のものではない。
 *
 * 見るのは要素の矩形どうしの関係だけ（画像の比較は入れない。ADR 0034 決定 4）。
 */
import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures/test';
import { chooseMethod, handCard, joinCheckinTool, openCheckinTool } from '../support/checkin';
import { chooseCard, createRoom as createPokerRoom, joinRoom as joinPokerRoom, resultsSection, turnRecordingOn } from '../support/poker';
import { settle } from '../support/style';

type OpenPeer = (label: string) => Promise<{ page: Page }>;

/** 28 字の名前（一覧 #4 の撮影と同じ長さ）。 */
const LONG_NAME = 'ながいなまえのさんかしゃでございますよろしくおねがいします';
/** 名前を 3 行で切る（`line-clamp`）。 */
const NAME_LINES = 3;

/** 席の最大の幅（10rem）。これを超えて引き伸ばされない（席が 1 枚で全幅、などにならない）。 */
const SEAT_MAX_REM = 10;
/** 席の並びを測る幅。 */
const SEAT_WIDTHS = [320, 390, 768, 1280, 1920];

interface SeatRowMetrics {
  /** 1 行目の席の数 */
  firstRowCount: number;
  /** main（固定幅 6.5rem の折り返し）が 1 行目に並べる席の数。**器の外枠**（`main.ui-page` の内側）の幅から数え、人数で頭打ち */
  expectedCount: number;
  /** 器の外枠の内側の左端から 1 行目の左端まで・1 行目の右端から器の外枠の内側の右端まで */
  leftGap: number;
  rightGap: number;
  maxSeatWidth: number;
  rem: number;
  /** ページ全体が横にはみ出した量（0 以下ならはみ出していない） */
  pageOverflow: number;
}

/**
 * 席の並びの矩形から、1 行目の席の数・左右の空き・席の幅・横のはみ出しを測る（poker・checkin 共通）。
 * 「入る数」は、席の並びの親（中身の幅に合わせて一緒に広がる）でなく、画面で決まる器の外枠（`main.ui-page`）から計算する
 * （親の内側で測ると、はみ出して広がった親を基準に「入る」と数えて通ってしまう）。長さは rem から計算する（文字を大きくしても赤にならない）。
 */
async function seatRowMetrics(page: Page, listSelector: string): Promise<SeatRowMetrics> {
  return page.locator(listSelector).evaluate((ul) => {
    const lis = [...ul.querySelectorAll(':scope > li')].map((li) => li.getBoundingClientRect());
    const outer = document.querySelector('main.ui-page');
    if (lis.length === 0 || outer === null) throw new Error('席か器の外枠が描かれていない（判定が空振りする）');
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const box = outer.getBoundingClientRect();
    const os = getComputedStyle(outer);
    const innerLeft = box.left + parseFloat(os.paddingLeft);
    const innerRight = box.right - parseFloat(os.paddingRight);
    const gap = parseFloat(getComputedStyle(ul).columnGap);
    const top = lis[0]!.top;
    const row = lis.filter((r) => Math.abs(r.top - top) < 1);
    const fits = Math.floor((innerRight - innerLeft + gap) / (6.5 * rem + gap));
    return {
      firstRowCount: row.length,
      expectedCount: Math.min(lis.length, Math.max(1, fits)),
      leftGap: Math.min(...row.map((r) => r.left)) - innerLeft,
      rightGap: innerRight - Math.max(...row.map((r) => r.right)),
      maxSeatWidth: Math.max(...lis.map((r) => r.width)),
      rem,
      pageOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });
}

/**
 * 席の並びの合否（常に判定する。条件で飛ばさない）:
 * 横にはみ出さない・1 行目の席の数が main と同じ（その幅で入る数。人数で頭打ち）・席が 10rem を超えて伸びない。
 * `centered`（checkin のみ）: 1 行目の左右の空きが等しい。poker は人数が少なく 1 行目が埋まらないとき右に空きが残る（main も同じ。記録のみ）。
 */
function expectSeatRow(m: SeatRowMetrics, where: string, centered: boolean): void {
  expect(m.pageOverflow, `${where}: ページが横にはみ出さない`).toBeLessThanOrEqual(0);
  expect(m.firstRowCount, `${where}: 1 行目の席の数（その幅で入る数。main と同じ）`).toBe(m.expectedCount);
  if (centered) expect(Math.abs(m.leftGap - m.rightGap), `${where}: 1 行目は中央（左 ${String(m.leftGap)}・右 ${String(m.rightGap)}）`).toBeLessThanOrEqual(2);
  expect(m.maxSeatWidth, `${where}: 席は 10rem を超えて引き伸ばされない`).toBeLessThanOrEqual(SEAT_MAX_REM * m.rem + 1);
}

/** 席（`.participants li`）の外寸と、名前の字の行数の上限に収まっているか。 */
async function seatMetrics(page: Page, nameStart: string): Promise<{ seatHeight: number; nameHeight: number; lineHeight: number }> {
  return page.locator('.participants li').filter({ hasText: nameStart }).first().evaluate((li) => {
    const text = li.querySelector('.name-text') ?? li.querySelector('.name');
    if (text === null) throw new Error('名前が描かれていない（判定が空振りする）');
    return {
      seatHeight: li.getBoundingClientRect().height,
      nameHeight: text.getBoundingClientRect().height,
      lineHeight: parseFloat(getComputedStyle(text).lineHeight),
    };
  });
}

test.describe('poker の席の札の並び', () => {
  test('Given 28 字の名前の参加者 / When 4 つの幅で開く / Then 名前は 3 行まで・短い名前の席は伸びない・名前の全文は DOM に残り title は付かない（#4）', async ({ page, openPeer }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const url = await createPokerRoom(page, 'ホスト');
    const guest = await (openPeer as OpenPeer)('cards-long');
    await joinPokerRoom(guest.page, url, LONG_NAME);
    await expect(page.getByRole('heading', { name: '参加者（2人）' })).toBeVisible();
    for (const width of [320, 390, 1280, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      await settle(page);
      const long = await seatMetrics(page, 'ながいなまえ');
      const short = await seatMetrics(page, 'ホスト');
      expect(long.nameHeight, `幅 ${String(width)}: 長い名前は ${String(NAME_LINES)} 行まで`).toBeLessThanOrEqual(long.lineHeight * NAME_LINES + 1);
      if (long.nameHeight > long.lineHeight * 1.5) {
        expect(short.seatHeight, `幅 ${String(width)}: 同じ行の短い名前の席が長い席に引き伸ばされていない`).toBeLessThan(long.seatHeight - long.lineHeight / 2);
      }
    }
    // 全文は DOM に残る（読み上げは一度で全文を読む。`title` は付けない: 名前と説明で二度読まれる）
    await expect(page.locator('.participants li [title]')).toHaveCount(0);
    await expect(page.locator('.participants .name-text').filter({ hasText: LONG_NAME })).toHaveCount(1);
  });

  test('Given 28 字の名前の参加者 / When 幅 390 で名前を押す・Enter を押す / Then 省略された名前だけが押せて、全文に開き、もう一度で閉じる（タッチ・キーボードで全文を読める・#4）', async ({ page, openPeer }) => {
    await page.setViewportSize({ width: 390, height: 900 });
    const url = await createPokerRoom(page, 'ホスト');
    const guest = await (openPeer as OpenPeer)('cards-expand');
    await joinPokerRoom(guest.page, url, LONG_NAME);
    await expect(page.getByRole('heading', { name: '参加者（2人）' })).toBeVisible();
    await settle(page);
    const long = page.locator('.participants .name-text').filter({ hasText: LONG_NAME });
    // 省略されていない短い名前は、ただの文字（ボタンでなく、タブ停止にならない）
    await expect(page.locator('.participants .name-text').filter({ hasText: 'ホスト' })).not.toHaveAttribute('role', 'button');
    await expect(long).toHaveAttribute('role', 'button');
    await expect(long).toHaveAttribute('aria-expanded', 'false');
    const heights = async (): Promise<{ height: number; lineHeight: number }> =>
      long.evaluate((el) => ({ height: el.getBoundingClientRect().height, lineHeight: parseFloat(getComputedStyle(el).lineHeight) }));
    const closed = await heights();
    expect(closed.height).toBeLessThanOrEqual(closed.lineHeight * NAME_LINES + 1);
    // タッチ（クリック）で開く
    await long.click();
    await expect(long).toHaveAttribute('aria-expanded', 'true');
    const open = await heights();
    expect(open.height, '全文に開くと 3 行を超える').toBeGreaterThan(open.lineHeight * NAME_LINES + 1);
    expect(await long.evaluate((el) => el.scrollHeight - el.clientHeight), '開いた名前は切れていない').toBeLessThanOrEqual(1);
    // キーボードで閉じる
    await long.focus();
    await page.keyboard.press('Enter');
    await expect(long).toHaveAttribute('aria-expanded', 'false');
    expect((await heights()).height).toBeLessThanOrEqual(closed.lineHeight * NAME_LINES + 1);
    // キーボードで開く
    await page.keyboard.press('Space');
    await expect(long).toHaveAttribute('aria-expanded', 'true');
  });

  test('Given 1・2・3・6・12・20 人 / When 幅 320〜1920 で開く / Then ページが横にはみ出さず、1 行目の席の数は main と同じで、席は 10rem まで（#9）', async ({ page, openPeer }) => {
    test.setTimeout(480_000);
    await page.setViewportSize({ width: 390, height: 900 });
    const url = await createPokerRoom(page, 'ホスト');
    let joined = 1;
    for (const target of [1, 2, 3, 6, 12, 20]) {
      while (joined < target) {
        joined += 1;
        const peer = await (openPeer as OpenPeer)(`cards-n${String(joined)}`);
        await joinPokerRoom(peer.page, url, `さんか${String(joined)}`);
      }
      await expect(page.getByRole('heading', { name: `参加者（${String(target)}人）` })).toBeVisible();
      for (const width of SEAT_WIDTHS) {
        await page.setViewportSize({ width, height: 900 });
        await settle(page);
        expectSeatRow(await seatRowMetrics(page, '.participants'), `poker・${String(target)} 人・幅 ${String(width)}`, false);
      }
    }
  });

  test('Given 手札を選べる 1920px の画面 / When お題も記録も無い / Then 手札は操作の面の中央にあり、左に寄らない（右が空かない・#8）', async ({ page }) => {
    await createPokerRoom(page, 'ホスト');
    for (const width of [1280, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      await settle(page);
      const { left, right } = await page.evaluate(() => {
        const main = document.querySelector('.ui-workspace-main')?.getBoundingClientRect();
        const cards = [...document.querySelectorAll('.card-hand .card')].map((el) => el.getBoundingClientRect());
        if (main === undefined || cards.length === 0) throw new Error('手札か操作の面が描かれていない（判定が空振りする）');
        const top = cards[0]!.top;
        const row = cards.filter((c) => Math.abs(c.top - top) < 1);
        return { left: Math.min(...row.map((c) => c.left)) - main.left, right: main.right - Math.max(...row.map((c) => c.right)) };
      });
      expect(Math.abs(left - right), `幅 ${String(width)}: 手札の左の空き ${String(left)} と右の空き ${String(right)} が等しい`).toBeLessThanOrEqual(2);
    }
  });

  test('Given お題も記録も無いルーム / When 幅 1280・1920 で開く / Then 操作の面は器の内側いっぱいで、見出しと左右の端が揃う（#8）', async ({ page }) => {
    await createPokerRoom(page, 'ホスト');
    for (const width of [1280, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      await settle(page);
      const { left, right, mainLeft, mainRight } = await page.evaluate(() => {
        const page = document.querySelector('main.ui-page');
        const main = document.querySelector('.ui-workspace-main');
        if (page === null || main === null) throw new Error('器か操作の面が描かれていない（判定が空振りする）');
        const s = getComputedStyle(page);
        const r = page.getBoundingClientRect();
        const m = main.getBoundingClientRect();
        return { left: r.left + parseFloat(s.paddingLeft), right: r.right - parseFloat(s.paddingRight), mainLeft: m.left, mainRight: m.right };
      });
      expect(Math.abs(mainLeft - left), `幅 ${String(width)}: 左端`).toBeLessThanOrEqual(2);
      expect(Math.abs(mainRight - right), `幅 ${String(width)}: 右端`).toBeLessThanOrEqual(2);
    }
  });

  test('Given 記録を入れて「次のアイテムへ」を押した後 / When 幅 320 で開く / Then 束の自動の題は 1 行に収まる（#10）', async ({ page, openPeer }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const url = await createPokerRoom(page, 'ホスト');
    const guest = await (openPeer as OpenPeer)('cards-log');
    await joinPokerRoom(guest.page, url, 'ゲスト');
    await expect(page.getByRole('heading', { name: '参加者（2人）' })).toBeVisible();
    await turnRecordingOn(page);
    await chooseCard(page, '5');
    await chooseCard(guest.page, '5');
    await expect(resultsSection(page)).toBeVisible();
    await page.getByRole('button', { name: '次のアイテムへ' }).click();
    await expect(resultsSection(page)).toHaveCount(0);
    // 名前の無い束が閉じ、ポイントの選択を持つ。もう 1 件開票して、閉じた束を残す
    await chooseCard(page, '3');
    await chooseCard(guest.page, '3');
    await expect(resultsSection(page)).toBeVisible();
    // 名前と「ポイントなし」の選択は 1 行に並ぶか、選択が下の行へ落ちるかのどちらか。名前が 2 行に折れる幅は無い。
    // 折れる幅は札の余白・選択の幅の端数で決まるので、320 から 400 まで 4px ずつ見る
    for (let width = 320; width <= 400; width += 4) {
      await page.setViewportSize({ width, height: 900 });
      await settle(page);
      const title = page.locator('.estimate-group:has(select) .estimate-group-item .estimate-item-title:visible').first();
      await expect(title).toBeVisible();
      await expect(title).toHaveText('見積もり 1');
      const lines = await title.evaluate((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        return new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size;
      });
      expect(lines, `幅 ${String(width)}: 自動の題の字の行は 1 つ`).toBe(1);
    }
  });
});

test.describe('landing の道具の札', () => {
  test('Given 道具を選ぶ画面 / When 幅 320・390 で開く / Then 札は下の欄と左右が揃い、1 枚ずつ低く、並び全体が 2 画面に収まる（#21）', async ({ page }) => {
    await page.goto('/');
    await page.getByLabel('あなたの名前').fill('ホスト');
    await page.getByRole('button', { name: 'ルームを作る' }).click();
    await expect(page.getByRole('heading', { name: '道具を選ぶ' })).toBeVisible();
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 800 });
      // 札を配る動きと、傾きが戻る移り変わりが終わってから測る（取り消された移り変わりで落ちない）
      await settle(page);
      const m = await page.evaluate(() => {
        const cards = [...document.querySelectorAll('.hub-tools .tool-card')].map((el) => el.getBoundingClientRect());
        const panel = document.querySelector('.hub-panel')?.getBoundingClientRect();
        // 区画の並び全体（`.table-zones`）で測る。`.hand` は区画ごとにあり、最初の 1 つだけ測ると全体の高さの上限が空振りする（#739）
        const hand = document.querySelector('.hub-tools .table-zones')?.getBoundingClientRect();
        if (panel === undefined || hand === undefined || cards.length === 0) throw new Error('札か欄が描かれていない（判定が空振りする）');
        return {
          lefts: cards.map((c) => c.left - panel.left),
          rights: cards.map((c) => c.right - panel.right),
          heights: cards.map((c) => c.height),
          handHeight: hand.height,
        };
      });
      for (const d of [...m.lefts, ...m.rights]) expect(Math.abs(d), `幅 ${String(width)}: 札の左右が欄と揃う ${JSON.stringify([m.lefts, m.rights])}`).toBeLessThanOrEqual(1);
      for (const h of m.heights) expect(h, `幅 ${String(width)}: 札の高さ`).toBeLessThanOrEqual(8 * 16);
      // 1100 → 1200（#766）: 持ち帰りの入口（受け皿・約 90px）が「記録する」の区画に入った。札の絵と余白を詰めて札は低くなっている（実測 1178 → 札の並び全体）
      // 1200 → 1260（#956）: 10 枚目の札（メモ）で 1 枚分伸びた（実測 1245）。2 画面（1600）には収まる
      expect(m.handHeight, `幅 ${String(width)}: 札の並びの高さ`).toBeLessThanOrEqual(1260);
    }
  });
});

test.describe('landing の道具の札（文字 200%）', () => {
  test('Given 文字を 200% にした道具を選ぶ画面 / When 幅 320・390 で開く / Then 名前と一行説明の列が細くならず（名前は 3 行以内・説明は 5 行以内）、札は横にはみ出さない（#21）', async ({ page }) => {
    await page.goto('/');
    await page.getByLabel('あなたの名前').fill('ホスト');
    await page.getByRole('button', { name: 'ルームを作る' }).click();
    await expect(page.getByRole('heading', { name: '道具を選ぶ' })).toBeVisible();
    await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 800 });
      await settle(page);
      const m = await page.evaluate(() => {
        const lines = (el: Element): number => {
          const range = document.createRange();
          range.selectNodeContents(el);
          return new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size;
        };
        const names = [...document.querySelectorAll('.hub-tools .tool-name')];
        const summaries = [...document.querySelectorAll('.hub-tools .tool-summary')];
        const cards = [...document.querySelectorAll('.hub-tools .tool-card')].map((el) => el.getBoundingClientRect());
        const panel = document.querySelector('.hub-panel')?.getBoundingClientRect();
        if (names.length === 0 || summaries.length === 0 || panel === undefined) throw new Error('札か欄が描かれていない（判定が空振りする）');
        // 名前の列の幅は、札の格子の名前の列（最後の列）の幅で測る。名前の要素は左寄せ（justify-items: start）で字の幅しか無く、
        // 短い名前（#735 の Amida・5 字）では列が細くなくても要素が細く見える（要素の幅で測ると 92px・列は細くなっていない）
        const columns = [...document.querySelectorAll('.hub-tools .tool-card')].map((el) => {
          const tracks = getComputedStyle(el).gridTemplateColumns.split(' ');
          return parseFloat(tracks[tracks.length - 1] ?? '0');
        });
        return {
          nameWidth: Math.min(...columns),
          nameLines: Math.max(...names.map(lines)),
          summaryLines: Math.max(...summaries.map(lines)),
          overflow: Math.max(...cards.map((c) => c.right - panel.right)),
        };
      });
      expect(m.nameLines, `幅 ${String(width)}・文字 200%: 名前の行数（main は 2 行）`).toBeLessThanOrEqual(3);
      expect(m.summaryLines, `幅 ${String(width)}・文字 200%: 説明の行数`).toBeLessThanOrEqual(5);
      expect(m.nameWidth, `幅 ${String(width)}・文字 200%: 名前の列の幅（格子の最後の列。#21 の壊れでは 36px）`).toBeGreaterThanOrEqual(120);
      expect(m.overflow, `幅 ${String(width)}・文字 200%: 札が欄からはみ出さない`).toBeLessThanOrEqual(1);
    }
  });
});

test.describe('landing の道具の札と小道具（文字 200%・幅 640 と 1280）', () => {
  test('Given 文字を 200% にした道具を選ぶ画面 / When 幅 640・1280 で開く / Then Dice の小道具は幅が高さより大きく、札の名前は単語の途中で割れず、横にはみ出さない（区画を段に流す条件が字の大きさを見る・#739）', async ({ page }) => {
    await page.goto('/');
    await page.getByLabel('あなたの名前').fill('ホスト');
    await page.getByRole('button', { name: 'ルームを作る' }).click();
    await expect(page.getByRole('heading', { name: '道具を選ぶ' })).toBeVisible();
    await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
    for (const width of [640, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await settle(page);
      await page.mouse.move(0, 0);
      const m = await page.evaluate(() => {
        const prop = document.querySelector('.hub-prop')?.getBoundingClientRect();
        if (prop === undefined) throw new Error('小道具が描かれていない（判定が空振りする）');
        // 単語ごとの Range が 1 行に収まるか（単語の途中で割れていれば、その単語の Range は 2 行以上になる）
        const broken: string[] = [];
        for (const el of document.querySelectorAll('.hub-tools .tool-name, .hub-tools .hub-prop-name')) {
          const node = el.firstChild;
          if (node === null || node.nodeType !== Node.TEXT_NODE) continue;
          const text = node.textContent ?? '';
          for (const match of text.matchAll(/\S+/g)) {
            const range = document.createRange();
            range.setStart(node, match.index ?? 0);
            range.setEnd(node, (match.index ?? 0) + match[0].length);
            if (new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size > 1) broken.push(match[0]);
          }
        }
        const cards = [...document.querySelectorAll('.hub-tools .tool-card')].map((el) => el.getBoundingClientRect());
        return {
          propWidth: prop.width,
          propHeight: prop.height,
          broken,
          overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          cardOverflow: Math.max(...cards.map((c) => c.right - window.innerWidth)),
        };
      });
      const where = `幅 ${String(width)}・文字 200%`;
      expect(m.propWidth, `${where}: Dice の幅（${m.propWidth.toFixed(0)}）は高さ（${m.propHeight.toFixed(0)}）より大きい`).toBeGreaterThan(m.propHeight);
      expect(m.broken, `${where}: 単語の途中で割れた名前`).toEqual([]);
      expect(m.overflow, `${where}: 横にはみ出さない`).toBeLessThanOrEqual(0);
      expect(m.cardOverflow, `${where}: 札が画面からはみ出さない`).toBeLessThanOrEqual(0);
    }
  });
});

test.describe('checkin の札の並びと行', () => {
  test('Given 1・2・3・6・12・20 人 / When 幅 320〜1920 で開く / Then 1 行目の席の数は main と同じで、左右の空きが等しく、人数の行は席の並びの中央にある（右の空きと中央のずれが出ない・#9・#28）', async ({ page, openPeer }) => {
    test.setTimeout(480_000);
    await page.setViewportSize({ width: 390, height: 900 });
    const url = await openCheckinTool(page, 'ホスト');
    await chooseMethod(page, 'チェックイン', '今日の天気');
    let joined = 1;
    for (const target of [1, 2, 3, 6, 12, 20]) {
      while (joined < target) {
        joined += 1;
        const p = await (openPeer as OpenPeer)(`checkin-n${String(joined)}`);
        await joinCheckinTool(p.page, url, `さんか${String(joined)}`);
      }
      await expect(page.locator('.seat-list > li')).toHaveCount(target);
      for (const width of SEAT_WIDTHS) {
        await page.setViewportSize({ width, height: 900 });
        await settle(page);
        const where = `${String(target)} 人・幅 ${String(width)}`;
        expectSeatRow(await seatRowMetrics(page, '.seat-list'), `checkin・${where}`, true);
        const c = await page.evaluate(() => {
          const list = document.querySelector('.seat-list')?.getBoundingClientRect();
          const count = document.querySelector('.seat-count > span');
          if (list === undefined || count === null) throw new Error('席か人数の行が描かれていない（判定が空振りする）');
          const range = document.createRange();
          range.selectNodeContents(count);
          const text = range.getBoundingClientRect();
          return { listCenter: (list.left + list.right) / 2, textCenter: (text.left + text.right) / 2 };
        });
        expect(Math.abs(c.listCenter - c.textCenter), `${where}: 人数の行が席の並びの中央にある`).toBeLessThanOrEqual(2);
      }
    }
  });

  test('Given 6 人が 2 人出した札を出す途中 / When 幅 320・390 で開く / Then 手札は行の右端まで等分で埋まり（#27）、同じ行の札のボタンは高さが揃う', async ({ page, openPeer }) => {
    await page.setViewportSize({ width: 390, height: 900 });
    const url = await openCheckinTool(page, 'ホスト');
    const peers: Page[] = [];
    for (const n of ['ながいなまえのさんかしゃでございますよろしくおねがいします', 'さとう', 'すずき', 'たかはし', 'いとう']) {
      const p = await (openPeer as OpenPeer)(`checkin-${peers.length}`);
      await joinCheckinTool(p.page, url, n);
      peers.push(p.page);
    }
    await chooseMethod(page, 'チェックイン', '今日の天気');
    await handCard(page, '晴れ').click();
    await handCard(peers[0]!, 'くもり').click();
    await expect(page.locator('.seat-count')).toContainText('2 / 6');
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await settle(page);
      const m = await page.evaluate(() => {
        const hand = document.querySelector('.hand')?.getBoundingClientRect();
        const list = document.querySelector('.seat-list')?.getBoundingClientRect();
        const count = document.querySelector('.seat-count > span');
        const cards = [...document.querySelectorAll('.hand .hand-card')].map((el) => el.getBoundingClientRect());
        if (hand === undefined || list === undefined || count === null || cards.length === 0) throw new Error('手札か席が描かれていない（判定が空振りする）');
        const top = cards[0]!.top;
        const firstRow = cards.filter((c) => Math.abs(c.top - top) < 1);
        const rowRight = Math.max(...firstRow.map((c) => c.right));
        // 行ごとに、札のボタンの高さの最大と最小の差を測る
        const rows = new Map<number, number[]>();
        for (const c of cards) rows.set(Math.round(c.top), [...(rows.get(Math.round(c.top)) ?? []), c.height]);
        const heightSpread = Math.max(...[...rows.values()].map((hs) => Math.max(...hs) - Math.min(...hs)));
        return { handRight: hand.right, rowRight, inRow: firstRow.length, heightSpread, listWidth: list.width, countText: count.textContent };
      });
      expect(m.inRow, `幅 ${String(width)}: 手札は 1 行に 2 枚以上`).toBeGreaterThanOrEqual(2);
      expect(Math.abs(m.handRight - m.rowRight), `幅 ${String(width)}: 手札の 1 行目の右端が並びの右端に揃う`).toBeLessThanOrEqual(1);
      expect(m.heightSpread, `幅 ${String(width)}: 同じ行の札のボタンの高さが揃う`).toBeLessThanOrEqual(1);
    }
  });

  test('Given やり方を選ぶ画面 / When 幅 320〜1440 で開く / Then どの札の説明も、最後の行は 3 字以上（最後の 1〜2 字だけが落ちない・#30）', async ({ page }) => {
    await openCheckinTool(page, 'ホスト');
    await expect(page.locator('.method-list .method-prompt').first()).toBeVisible();
    for (const width of [320, 390, 640, 768, 1024, 1280, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await settle(page);
      const lastLines = await page.locator('.method-prompt').evaluateAll((els) =>
        els.flatMap((el) => {
          const node = el.firstChild;
          if (node === null || node.nodeType !== Node.TEXT_NODE) return [];
          const text = node.textContent ?? '';
          const lines = new Map<number, number>();
          for (let i = 0; i < text.length; i++) {
            const range = document.createRange();
            range.setStart(node, i);
            range.setEnd(node, i + 1);
            const rect = range.getClientRects()[0];
            if (rect === undefined) continue;
            const top = Math.round(rect.top);
            lines.set(top, (lines.get(top) ?? 0) + 1);
          }
          const counts = [...lines.entries()].sort(([a], [b]) => a - b).map(([, n]) => n);
          return [{ text: text.slice(0, 12), counts }];
        }),
      );
      expect(lastLines.length, `幅 ${String(width)}: 説明を測れた`).toBeGreaterThan(0);
      for (const { text, counts } of lastLines) {
        if (counts.length > 1) expect(counts[counts.length - 1], `幅 ${String(width)}: 「${text}」の最後の行`).toBeGreaterThanOrEqual(3);
      }
    }
  });
});
