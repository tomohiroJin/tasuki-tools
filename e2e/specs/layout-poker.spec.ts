/**
 * 器の幅と段組み・読む面（#316 PR 1・設計正本 D1〜D3・E3・E4）: poker。`layout.spec.ts` から割った（#723）。
 *
 * **タグを付けない（`local` 専用）。** 本番のルーム枠を消費して確かめる種類のものではない。
 *
 * 段組みは 2 区画（操作の面 `.ui-workspace-main`・脇 `.ui-workspace-side`）。poker は脇が左の読む面、
 * お題ツールは脇が右の読む面（タブつき）、timer は脇が右の参加者・メモ。
 * 狭い幅の「続きを読む」→ シート → Esc → フォーカスが戻る検査は `invite-sheet-md.spec.ts` にあるので、ここでは重ねない。
 *
 * 区画の位置は**区画どうしの相対位置**で見る（px の直値で見ると器の余白を変えるたびに壊れる）。
 * 押せる大きさ（44px）とボタンの字の折れは、`buttons.spec.ts`・`buttons-timer.spec.ts`・`buttons-checkin-roulette.spec.ts` が全画面・4 つの幅で合否にする（#316 PR 4・`expectScreenAcrossWidths`）。
 *
 * 測る補助は `support/layout.ts`。
 */
import { expect, test } from '../fixtures/test';
import {
  LONG_BODY,
  MAIN_MIN,
  PARAGRAPH_GAP,
  PREVIEW_MAX_GAPS,
  REM,
  addLongNameVoter,
  boxOf,
  cardHandRowSizes,
  expectBodyScrolls,
  expectNamesFitSeats,
  expectNoHorizontalOverflow,
  expectPageFitsScreen,
  expectReaderFitsScreen,
  expectReaderStaysOnScreen,
  openPokerWithTopic,
  openPokerWithTopicTool,
  pageBox,
  previewLines,
  settleWorkspace,
} from '../support/layout';
import { chooseCard, createRoom as createPokerRoom, turnRecordingOn } from '../support/poker';
import { setTopic } from '../support/topic';

test.describe('poker のルームは広い画面で読む面と操作の面を並べる', () => {
  test('Given 幅 1920・長い説明 / When ルームを開く / Then 器は 1536px で、読む面が左・操作の面が右に揃い、ページは伸びず本文が札の中でスクロールする', async ({ page, openPeer }) => {
    await page.setViewportSize({ width: 1920, height: 900 });
    await openPokerWithTopic(page, openPeer, LONG_BODY);
    expect((await pageBox(page)).outer).toBe(96 * REM);
    const reader = await boxOf(page, '.ui-reader');
    const main = await boxOf(page, '.ui-workspace-main');
    expect(reader.x + reader.width).toBeLessThanOrEqual(main.x);
    expect(main.width).toBeGreaterThanOrEqual(MAIN_MIN);
    expect(reader.y).toBeCloseTo(main.y, 0);
    await expectPageFitsScreen(page);
    await expectBodyScrolls(page);
    // 手札は操作の面の幅で決まる（#348 D9）。1920 では約 53rem あるので、お題を開いていても 1 行に並ぶ
    expect(await cardHandRowSizes(page), '1920 の開いた状態の手札は 1 行').toEqual([10]);
  });

  test('Given 幅 1280・長い説明・長い名前の参加者 / When ルームを開く / Then 器の内側は 1152px 以上で、読む面が左・操作の面が右に揃い、席は場の右端を越えない', async ({ page, openPeer }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const url = await openPokerWithTopic(page, openPeer, LONG_BODY);
    await addLongNameVoter(page, url, openPeer);
    expect((await pageBox(page)).inner).toBeGreaterThanOrEqual(72 * REM);
    const reader = await boxOf(page, '.ui-reader');
    const main = await boxOf(page, '.ui-workspace-main');
    expect(reader.x + reader.width).toBeLessThanOrEqual(main.x);
    expect(reader.y).toBeCloseTo(main.y, 0);
    expect(main.width).toBeGreaterThanOrEqual(MAIN_MIN);
    // 長い名前でも、名前は席（6.5rem）に収まる
    await expectNamesFitSeats(page);
    await expectPageFitsScreen(page);
    await expectBodyScrolls(page);
    // 操作の面が読む面より長い場面でも、読む面は伸びず、最下端まで画面に留まる
    await page.locator('.ui-workspace-main').evaluate((el) => { el.style.minHeight = '3000px'; });
    await expectReaderFitsScreen(page);
    await expectReaderStaysOnScreen(page);
  });

  test('Given 幅 1280・お題が無い / When ルームを開く / Then 脇に記録があり、操作の面は右の列にある', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await createPokerRoom(page, 'layout-no-topic');
    // 記録は既定で切れていて、脇は記録を入れたときに出る（#427・設計 D）
    await turnRecordingOn(page);
    // 脇は記録がある間は在る（お題が無くても記録を持つ）。札の包みは無い
    expect(await page.locator('.room-side').count()).toBe(1);
    expect(await page.locator('.room-topic-side').count()).toBe(0);
    const log = page.locator('.room-log--side');
    await expect(log).toBeVisible();
    await expect(log.getByRole('heading', { name: '見積もりの記録' })).toBeVisible();
    await expect(log.getByText('開票すると、ここに残ります')).toBeVisible();
    // 記録を入れると脇の列が 0 → 0.75fr に広がり、操作の面の列が縮む（0.32 秒・#427）。
    // 滑る間は列の幅が動いているので、右端を落ち着く前に読むとずれる（#569）。まず滑りが終わるのを待つ。
    // （かつては操作の面の max-width が 46rem → 100% へも滑り、中央に寄っていた。#555 で 46rem の中央寄せを外した）
    await settleWorkspace(page);
    // 操作の面は脇の右の列。中央に寄せない（細い幅に絞らず、列の幅いっぱい）。
    // 3 つの箱を同じ瞬間に読む（別々に読むと、間に再配置が挟まる）。描かれていない（矩形 0）と比べが空振りするので投げる。
    // poll の中で投げると繰り返さずにすぐ落ちる（Playwright の仕様）。矩形 0 は待って直るものではないので、それで正しい。
    const readColumns = (): Promise<{ sideRight: number; sideY: number; mainX: number; mainY: number; mainWidth: number; innerRight: number }> =>
      page.evaluate(() => {
        const side = document.querySelector('.ui-workspace-side')?.getBoundingClientRect();
        const main = document.querySelector('.ui-workspace-main')?.getBoundingClientRect();
        const pageEl = document.querySelector('main.ui-page');
        if (side === undefined || main === undefined || pageEl === null) throw new Error('脇か操作の面か器が無い（判定が空振りする）');
        const box = pageEl.getBoundingClientRect();
        if (side.width === 0 || main.width === 0 || box.width === 0) throw new Error('脇か操作の面か器が描かれていない（判定が空振りする）');
        return {
          sideRight: side.right,
          sideY: side.y,
          mainX: main.x,
          mainY: main.y,
          mainWidth: main.width,
          innerRight: box.right - parseFloat(getComputedStyle(pageEl).paddingRight),
        };
      });
    //   （1280 の列は脇 0.75fr・操作の面 1fr で約 41rem。46rem より狭いので、ここでは 46rem の規則が（かつてあった形で）残っていても右端は揃って見える。
    //   46rem に絞らないことは、下で 1920 に広げて見る）
    await expect
      .poll(async () => {
        const c = await readColumns();
        return Math.abs(c.mainX + c.mainWidth - c.innerRight);
      }, { message: '操作の面の右端が器の内側の右端に揃う' })
      .toBeLessThanOrEqual(2);
    // 落ち着いた後にもう一度、同じ瞬間の値で読む（一度通ってから動く場合を逃さない）
    await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    const cols = await readColumns();
    expect(cols.sideRight).toBeLessThanOrEqual(cols.mainX);
    expect(cols.sideY).toBeCloseTo(cols.mainY, 0);
    expect(cols.mainWidth).toBeGreaterThanOrEqual(MAIN_MIN);
    expect(Math.abs(cols.mainX + cols.mainWidth - cols.innerRight), '操作の面の右端が器の内側の右端に揃う').toBeLessThanOrEqual(2);
    // 足の記録は 64rem 以上では描かれない
    await expect(page.locator('.room-log--foot')).toBeHidden();
    // 手札は列の幅を使って 1 段に並ぶ
    const tops = await page.locator('.card-hand .card').evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().top)));
    expect(tops.length).toBe(10);
    expect(new Set(tops).size).toBe(1);
    // 1920 では 2 列目が約 805px で 46rem（736px）より広い。記録を入れても 46rem に絞る規則が残る退行は、ここで右端が約 34px ずれて見える。
    await page.setViewportSize({ width: 1920, height: 1080 });
    await settleWorkspace(page);
    await expect
      .poll(async () => {
        const c = await readColumns();
        return Math.abs(c.mainX + c.mainWidth - c.innerRight);
      }, { message: '1920 でも操作の面の右端が器の内側の右端に揃う（46rem に絞らない）' })
      .toBeLessThanOrEqual(2);
    await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    const wide = await readColumns();
    expect(wide.mainWidth, '1920 の操作の面は 46rem より広い').toBeGreaterThan(46 * REM);
    expect(Math.abs(wide.mainX + wide.mainWidth - wide.innerRight), '1920 でも操作の面の右端が器の内側の右端に揃う').toBeLessThanOrEqual(2);
  });

  test('Given 幅 1280・高さ 800・お題あり・記録する・6 束 / When ルームを開く / Then お題の札と記録の札は左端がそろい、記録のスクロールバーは札の右端に寄り、お題は札の外へはみ出さない（#427）', async ({ page, openPeer }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    // 実測した場面: 短い本文でも、脇の高さの中で札が縮み、本文が記録の札の裏へはみ出していた
    await openPokerWithTopic(page, openPeer);
    await page.getByRole('button', { name: '記録する' }).click();
    for (let i = 0; i < 6; i += 1) {
      await chooseCard(page, '5');
      await page.getByRole('button', { name: '次のアイテムへ' }).click();
    }
    const log = page.locator('.room-log--side');
    await expect(log.locator('.estimate-group')).toHaveCount(6);
    // お題の見出しと記録の見出しの左端: 札の左右・中身の幅がそろう
    const topicHead = await boxOf(page, '.room-topic-side .topic-head h2');
    const logHead = await boxOf(page, '.room-log--side h2');
    expect(Math.abs(topicHead.x - logHead.x), '見出しの左端がずれている').toBeLessThanOrEqual(1);
    const cardBox = await boxOf(page, '.room-topic-side > .ui-reader');
    const logBox = await boxOf(page, '.room-log--side');
    expect(Math.abs(cardBox.x - logBox.x), '札の左端がずれている').toBeLessThanOrEqual(1);
    expect(Math.abs(cardBox.x + cardBox.width - (logBox.x + logBox.width)), '札の右端がずれている').toBeLessThanOrEqual(1);
    // 記録の本文: 右端は札の枠の内側の右端（枠 1px）から 2px 以内。スクロールバーは札の右端に出る
    const m = await page.locator('.room-log--side').evaluate((el) => {
      const card = el.getBoundingClientRect();
      const border = parseFloat(getComputedStyle(el).borderRightWidth);
      const body = el.querySelector('.estimate-log-body')!;
      const b = body.getBoundingClientRect();
      const sel = el.querySelector('.estimate-group-head select')!.getBoundingClientRect();
      return {
        cardInnerRight: card.right - border,
        bodyRight: b.right,
        scrollable: body.scrollHeight > body.clientHeight,
        selectRight: sel.right,
        scrollRangeRight: b.left + body.clientWidth,
      };
    });
    expect(m.scrollable, '記録が溢れていない（前提が崩れている）').toBe(true);
    expect(Math.abs(m.cardInnerRight - m.bodyRight), '記録の本文の右端が札の内側の右端から離れている').toBeLessThanOrEqual(2);
    expect(m.scrollRangeRight - m.selectRight, 'ポイントの欄がスクロールバーに近すぎる').toBeGreaterThanOrEqual(16);
    // お題の札の中身が札の外へはみ出さない（描かれている子の下端が札の下端以内。溢れるなら本文が札の中でスクロールする）
    const spill = await page.locator('.room-topic-side > .ui-reader').evaluate((el) => {
      const card = el.getBoundingClientRect();
      const worst = Math.max(...[...el.children]
        .filter((k) => getComputedStyle(k).display !== 'none')
        .map((k) => k.getBoundingClientRect().bottom - card.bottom));
      return { worst, scroll: el.scrollHeight - el.clientHeight };
    });
    expect(spill.worst, 'お題の中身が札の下へはみ出している').toBeLessThanOrEqual(1);
    expect(spill.scroll, 'お題の札が内側で溢れている').toBeLessThanOrEqual(1);
    // 記録の見出しが画面の中に見える
    expect(logHead.y, '記録の見出しが画面の外').toBeGreaterThanOrEqual(0);
    expect(logHead.y + logHead.height, '記録の見出しが画面の外').toBeLessThanOrEqual(800);
    await expect(log.getByRole('heading', { name: '見積もりの記録' })).toBeInViewport();
  });

  test('Given 幅 1280・高さ 700・長いお題・記録する / When ルームを開く / Then 記録の見出しが画面に見え、札と重ならない（#427）', async ({ page, openPeer }) => {
    await page.setViewportSize({ width: 1280, height: 700 });
    await openPokerWithTopic(page, openPeer, LONG_BODY);
    await page.getByRole('button', { name: '記録する' }).click();
    const heading = page.locator('.room-log--side').getByRole('heading', { name: '見積もりの記録' });
    await expect(heading).toBeInViewport();
    const card = await boxOf(page, '.room-topic-side');
    const h = await heading.boundingBox();
    expect(h!.y, '記録の見出しが札の下端に食い込んでいる').toBeGreaterThanOrEqual(card.y + card.height - 1);
    const body = await page.locator('.room-topic-side .ui-reader-body').evaluate((el) => ({ scroll: el.scrollHeight, client: el.clientHeight }));
    expect(body.scroll, '本文が札の中で溢れていない（前提が崩れている）').toBeGreaterThan(body.client + 1);
  });

  test('Given 幅 1280・記録しない / When 「記録する」を押す / Then 押した状態と押さない状態で見た目が違う（#427）', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await createPokerRoom(page, 'layout-toggle');
    const toggle = page.getByRole('button', { name: '記録する' });
    const look = () => toggle.evaluate((el) => { const s = getComputedStyle(el); return `${s.backgroundColor}|${s.boxShadow}`; });
    const off = await look();
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    expect(await look(), '押した状態が押さない状態と同じ見た目').not.toBe(off);
  });

  test('Given 幅 1280・記録しない・お題を隠した / When ルームを開く / Then 左に空の列を残さず、操作の面は器の内側いっぱいに広がる（#427・#555 一覧 #8）', async ({ page, openPeer }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await openPokerWithTopic(page, openPeer);
    await page.getByRole('button', { name: 'お題を隠す' }).click();
    await expect(page.getByRole('button', { name: 'お題を見る' })).toBeVisible();
    const inner = await pageBox(page);
    await expect.poll(async () => Math.round((await boxOf(page, '.ui-workspace-main')).width), '操作の面が器の内側の幅に落ち着かない').toBe(Math.round(inner.inner));
    const main = await boxOf(page, '.ui-workspace-main');
    expect(Math.abs(main.x - (inner.innerRight - inner.inner)), '操作の面の左端が器の内側の左端に揃う').toBeLessThanOrEqual(2);
    expect(Math.abs(main.x + main.width - inner.innerRight), '操作の面の右端が器の内側の右端に揃う').toBeLessThanOrEqual(2);
  });

  test('Given 幅 1280・記録しない・お題あり / When 「お題を隠す」を押す / Then 隠した直後から閉じ切るまで、閉じかけの札は操作の面（手札）に重ならない（#427・v4.1.0 の規則）', async ({ page, openPeer }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await openPokerWithTopic(page, openPeer);
    const overlap = async (): Promise<number> => {
      // 2 つの箱を別々に測ると、その間に移り変わりが進んで見かけの重なりが出る。1 回の評価で同じ瞬間に測る
      return page.evaluate(() => {
        const side = document.querySelector('.room-topic-side')?.getBoundingClientRect();
        const main = document.querySelector('.ui-workspace-main')?.getBoundingClientRect();
        if (side === undefined || main === undefined) throw new Error('札か操作の面が描かれていない（判定が空振りする）');
        return side.right - main.left; // 正なら札の包みの右端が操作の面へ食い込んでいる
      });
    };
    expect(await overlap(), '開いているとき、札と操作の面が重なっている').toBeLessThanOrEqual(1);
    await page.getByRole('button', { name: 'お題を隠す' }).click();
    expect(await overlap(), '隠した直後に、閉じかけの札が操作の面に重なっている').toBeLessThanOrEqual(1);
    await page.waitForTimeout(400);
    expect(await overlap(), '0.4 秒後に、閉じかけの札が操作の面に重なっている').toBeLessThanOrEqual(1);
    // 閉じ切った後は札の包みの幅が 0 に向かい（列は 2 本のまま）、操作の面は器の内側いっぱいに落ち着く（#555）
    expect((await boxOf(page, '.room-topic-side')).width, '閉じた札の包みの幅が 0 にならない').toBeLessThanOrEqual(1);
    expect(Math.round((await boxOf(page, '.ui-workspace-main')).width)).toBe(Math.round((await pageBox(page)).inner));
  });

  test('Given 幅 1280・記録しない・お題が無い / When ルームを開く / Then 脇も空の列も無く、操作の面は器の内側いっぱいに広がる（#427・#555 一覧 #8）', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await createPokerRoom(page, 'layout-no-side');
    expect(await page.locator('.room-side').count(), '脇が描かれている').toBe(0);
    const main = await boxOf(page, '.ui-workspace-main');
    const inner = await pageBox(page);
    expect(main.width, '操作の面は器の内側の幅').toBeCloseTo(inner.inner, 0);
    expect(Math.abs(main.x - (inner.innerRight - inner.inner)), '操作の面の左端が器の内側の左端に揃う').toBeLessThanOrEqual(2);
  });

  test('Given 幅 1280・お題を開いている / When ルームを開く / Then 「お題を隠す」は見出しと同じ行で、h1 の右隣にある', async ({ page, openPeer }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await openPokerWithTopic(page, openPeer);
    const h1 = await boxOf(page, '.room header h1');
    const toggle = await page.getByRole('button', { name: 'お題を隠す' }).boundingBox();
    if (toggle === null) throw new Error('「お題を隠す」が描かれていない');
    expect(Math.abs(toggle.y + toggle.height / 2 - (h1.y + h1.height / 2))).toBeLessThanOrEqual(16);
    const gap = toggle.x - (h1.x + h1.width);
    expect(gap).toBeGreaterThanOrEqual(0);
    expect(gap).toBeLessThanOrEqual(48);
  });

  test('Given 幅 1280・お題を開いている / When ルームを開く / Then 札は操作の面より狭い（約 43%）', async ({ page, openPeer }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await openPokerWithTopic(page, openPeer);
    const reader = await boxOf(page, '.ui-workspace-side');
    const main = await boxOf(page, '.ui-workspace-main');
    expect(reader.width).toBeLessThan(main.width);
    const ratio = reader.width / (reader.width + main.width);
    expect(ratio).toBeGreaterThan(0.41);
    expect(ratio).toBeLessThan(0.45);
    // 手札の並びは操作の面の幅で決まる（#348 D9）。1280 の開いた状態の操作の面は約 41.1rem
    //   （(1280 - 器の余白 96 - 間隔 32) / 1.75）で、10 枚が 1 行に収まる幅（38.95rem）を超えるので 1 行。
    //   脇の有無で決める誤り（#348 より前の規則）だと、ここが 5 × 2 になる
    expect(await cardHandRowSizes(page), '1280 の開いた状態の手札は 1 行').toEqual([10]);
    //   閉じても（札だけが畳まれ、操作の面の幅は同じ）同じ 1 行で、出し入れで手札が組み替わらない
    await page.getByRole('button', { name: 'お題を隠す' }).click();
    await expect(page.locator('.room-topic-side')).toHaveAttribute('data-state', 'closed');
    expect(await cardHandRowSizes(page), '1280 の閉じた状態の手札は 1 行').toEqual([10]);
    // 1100 の開いた状態は操作の面が約 35rem で 10 枚が収まらない。9 + 1 に割れず 5 × 2 に揃う（コンテナクエリが効いている）
    await page.setViewportSize({ width: 1100, height: 900 });
    await page.getByRole('button', { name: 'お題を見る' }).click();
    await expect.poll(() => cardHandRowSizes(page), '1100 の開いた状態の手札は 5 × 2').toEqual([5, 5]);
  });

  // 隠す・見せる・下ろす・掲げ直すを 1 つのルームで測る。以前は同期サーバーのルーム枠（100）を E2E 全件でちょうど使い切っていたので、
  // 1 つにまとめた（#348）。#387 で E2E の枠は広げたが、動いている検査なのでほどかない
  test('Given 幅 1280・お題を開いている / When 「お題を隠す」「お題を見る」を押し、お題が下ろされ、掲げ直される / Then 札だけが畳まれて記録の上端が脇の上端に寄り、操作の面は動かず、閉じた札は高さ 0・Tab の行き先にならない', async ({ page, openPeer }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const { topicPage } = await openPokerWithTopicTool(page, openPeer, LONG_BODY);
    await turnRecordingOn(page);
    const topic = page.locator('.room-topic-side');
    const logHeading = page.locator('.room-log--side').getByRole('heading', { name: '見積もりの記録' });
    const logTop = async () => (await logHeading.boundingBox())!.y;

    // 開いている間: 記録は札の下にある
    const mainOpen = await boxOf(page, '.ui-workspace-main');
    const sideBox = await boxOf(page, '.ui-workspace-side');
    const cardOpen = await boxOf(page, '.room-topic-side');
    const openLogTop = await logTop();
    expect(openLogTop, '開いた状態で記録の見出しが札の下端より上にある').toBeGreaterThanOrEqual(cardOpen.y + cardOpen.height - 1);

    // 隠す: 札だけが畳まれる
    await page.getByRole('button', { name: 'お題を隠す' }).click();
    await expect(topic).toHaveAttribute('data-state', 'closed');
    await expect.poll(() => topic.evaluate((el) => el.getBoundingClientRect().height), '閉じた札が高さ 0 にならない').toBeLessThanOrEqual(1);
    await expect.poll(() => topic.evaluate((el) => getComputedStyle(el).visibility), '閉じた札が隠れない').toBe('hidden');
    // 記録の上端が脇の上端に寄る（札のあった所へ繰り上がる）
    await expect.poll(async () => Math.abs((await logTop()) - sideBox.y), '記録の上端が脇の上端に寄らない').toBeLessThanOrEqual(48);
    expect(await logTop()).toBeLessThan(openLogTop);
    // 操作の面は動かない（x・幅とも同じ。列は動かない）
    const mainClosed = await boxOf(page, '.ui-workspace-main');
    expect(mainClosed.x, '隠すと操作の面の左端が動いた').toBeCloseTo(mainOpen.x, 0);
    expect(mainClosed.width, '隠すと操作の面の幅が変わった').toBeCloseTo(mainOpen.width, 0);

    // 読み上げからも外れ、aria-controls の指し先は残る。押したボタンにフォーカスが残る
    await expect(page.getByRole('region', { name: 'お題', exact: true })).toHaveCount(0);
    await expect(page.locator('#poker-topic-card'), 'aria-controls の指し先が消えた').toHaveCount(1);
    const show = page.getByRole('button', { name: 'お題を見る' });
    await expect(show).toHaveAttribute('aria-expanded', 'false');
    await expect(show, '押したボタンからフォーカスが落ちた').toBeFocused();

    // Tab: 閉じた札（見えない）へフォーカスが入らない。記録の領域は脇に残る
    for (let i = 0; i < 6; i += 1) {
      await page.keyboard.press('Tab');
      expect(
        await page.evaluate(() => document.activeElement?.closest('.room-topic-side') ?? null),
        `Tab ${i + 1} 回目で閉じた札にフォーカスが入った`,
      ).toBeNull();
    }
    await show.focus();

    // 見せる: 札が戻り、記録は札の下へ、操作の面は動かない
    await show.click();
    await expect(topic).toHaveAttribute('data-state', 'open');
    await expect(page.getByRole('region', { name: 'お題', exact: true })).toBeVisible();
    await settleWorkspace(page);
    const mainReopened = await boxOf(page, '.ui-workspace-main');
    expect(mainReopened.x).toBeCloseTo(mainOpen.x, 0);
    expect(mainReopened.width).toBeCloseTo(mainOpen.width, 0);

    // 下ろす: 札の包みは DOM から外れる（お題の中身が無いので残せない）が、脇と記録は残り、操作の面は動かない
    await topicPage.getByRole('button', { name: '場から下げる' }).click();
    await expect(topic).toHaveCount(0);
    await settleWorkspace(page);
    await expect(page.locator('.room-side')).toHaveCount(1);
    await expect(logHeading).toBeVisible();
    const mainNoTopic = await boxOf(page, '.ui-workspace-main');
    expect(mainNoTopic.x, 'お題が下ろされて操作の面が動いた').toBeCloseTo(mainOpen.x, 0);
    expect(mainNoTopic.width, 'お題が下ろされて操作の面の幅が変わった').toBeCloseTo(mainOpen.width, 0);

    // 掲げ直す: 札の包みが足され、記録は札の下に戻る。操作の面は動かない
    await setTopic(topicPage, 'FizzBuzz2', '次のお題');
    await expect(page.getByRole('region', { name: 'お題', exact: true })).toBeVisible();
    await settleWorkspace(page);
    const mainRaised = await boxOf(page, '.ui-workspace-main');
    expect(mainRaised.x, 'お題が掲げ直されて操作の面が動いた').toBeCloseTo(mainOpen.x, 0);
    expect(mainRaised.width).toBeCloseTo(mainOpen.width, 0);

    // 64rem 未満（幅 900）: 脇の記録は描かず、足の記録を手札・結果の下に出す。隠すと札は即座に消え、操作の面の幅は変わらない
    await page.setViewportSize({ width: 900, height: 900 });
    await settleWorkspace(page);
    await expect(page.locator('.room-log--side')).toBeHidden();
    await expect(page.locator('.room-log--foot')).toBeVisible();
    const hand = await boxOf(page, '.card-hand');
    const foot = await boxOf(page, '.room-log--foot');
    expect(foot.y, '足の記録が手札より下にない').toBeGreaterThanOrEqual(hand.y + hand.height - 1);
    const narrowBefore = (await boxOf(page, '.room-main')).width;
    await page.getByRole('button', { name: 'お題を隠す' }).click();
    await expect(page.getByRole('button', { name: 'お題を見る' })).toBeVisible();
    await expect(topic, '64rem 未満で閉じた札が描かれている').toBeHidden();
    expect((await boxOf(page, '.room-main')).width, '64rem 未満で隠して操作の面の幅が変わった').toBeCloseTo(narrowBefore, 0);
  });

  test('Given 幅 1280・高さ 700・長い説明 / When ルームを開く / Then 札と記録は重ならず、本文は札の中でスクロールする', async ({ page, openPeer }) => {
    await page.setViewportSize({ width: 1280, height: 700 });
    await openPokerWithTopic(page, openPeer, LONG_BODY);
    await turnRecordingOn(page);
    const card = await boxOf(page, '.room-topic-side');
    const heading = await page.locator('.room-log--side').getByRole('heading', { name: '見積もりの記録' }).boundingBox();
    expect(heading, '記録の見出しが描かれていない').not.toBeNull();
    expect(heading!.y, '記録の見出しが札の下端に食い込んでいる').toBeGreaterThanOrEqual(card.y + card.height - 1);
    // 本文は札の中でスクロールする（札が本文の長さまで伸びない）
    const body = await page.locator('.room-topic-side .ui-reader-body').evaluate((el) => ({ scroll: el.scrollHeight, client: el.clientHeight })).catch(() => null);
    if (body === null) throw new Error('札の本文の領域が見つからない');
    expect(body.scroll, '本文が札の中で溢れていない（前提が崩れている）').toBeGreaterThan(body.client + 1);
    // 脇は画面からはみ出さない
    const side = await boxOf(page, '.ui-workspace-side');
    expect(side.y + side.height).toBeLessThanOrEqual(700 + 0.5);
  });

  test('Given 幅 320・長い説明・長い名前の参加者 / When ルームを開く / Then 横に溢れず、お題 → 操作の面の順に積み、本文は 3 行で切れる', async ({ page, openPeer }) => {
    await page.setViewportSize({ width: 320, height: 900 });
    const url = await openPokerWithTopic(page, openPeer, LONG_BODY);
    await addLongNameVoter(page, url, openPeer);
    await expectNoHorizontalOverflow(page);
    await expectNamesFitSeats(page);
    const side = await boxOf(page, '.ui-workspace-side');
    const main = await boxOf(page, '.ui-workspace-main');
    expect(side.y + side.height).toBeLessThanOrEqual(main.y);
    expect(main.x).toBeCloseTo(side.x, 0);
    // 本文は 3 行で切れる（字の行を数える。続きは「続きを読む」のシート（invite-sheet-md.spec.ts が見る））。見えている行は 3 以下で、切られた行がある
    const lines = await previewLines(page, '.ui-reader-preview');
    expect(lines.visible, '写しで見えている字の行（3 行まで）').toBeLessThanOrEqual(3);
    expect(lines.visible, '写しは字を見せている').toBeGreaterThanOrEqual(1);
    expect(lines.total, '切られた行がある（全文が見えていない）').toBeGreaterThan(lines.visible);
    // 箱の高さの上限（元の検査を弱めない）: 3 行の高さ × 3.5 に、見せる行数から決めた固定の数の段落の間（トークン `--space-2` の値 8px × 2）を足した値まで。
    // 行数の数え上げだけでは、箱が伸びても（行数は 3 のまま）緑になる。
    expect(lines.height, '写しの箱の高さ（行の高さ × 3.5 ＋ 段落の間 × 2 まで）').toBeLessThanOrEqual(lines.lineHeight * 3.5 + PREVIEW_MAX_GAPS * PARAGRAPH_GAP);
  });
});
