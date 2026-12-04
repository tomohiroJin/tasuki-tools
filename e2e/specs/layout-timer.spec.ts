/**
 * 器の幅と段組み・読む面（#316 PR 1・設計正本 D1〜D3・E3・E4）: timer。`layout.spec.ts` から割った（#723）。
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
import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures/test';
import {
  LINKED_LONG_BODY,
  LONG_BODY,
  PARAGRAPH_GAP,
  PREVIEW_MAX_GAPS,
  REM,
  type OpenPeer,
  boxOf,
  dockClearance,
  expectBodyScrolls,
  expectNoHorizontalOverflow,
  expectNoHorizontalOverflowSettled,
  expectStatCards,
  pageBox,
  previewLines,
} from '../support/layout';
import { createRoom as createTimerRoom, joinAsDriver } from '../support/timer';
import { expectNarrowTabSkipsPreviewLink, expectWideTabReachesBodyLink, joinTopicTool, setTopic } from '../support/topic';

test.describe('timer は画面ごと（ロビー・セッション・まとめ）に、それぞれ自分の部屋で見る', () => {
  // 以前は同期サーバーのルーム枠が逼迫していたので 1 室で全てを順に見ていた。#387 で E2E の枠は 1000 に広げ、
  // この 3 本は `local` 専用（本番の枠 100 を消費しない）なので、画面ごとの `test` に割った（#597）。
  // 各 `test` は自分の部屋を作り、前の画面を戻す必要が無い（まとめは完成にすると戻れないので、まとめの `test` だけが完成にする）。
  const TIMER_PAGE = 'div.ui-page.stage-inner';

  /** 幅 320 のロビー。ホスト + ドライバーで加わる 1 人（区切りのない 30 字の名前）。 */
  async function openLobby(page: Page, openPeer: OpenPeer, label: string): Promise<string> {
    await page.setViewportSize({ width: 320, height: 640 });
    const code = await createTimerRoom(page, label);
    const guest = await openPeer(`${label}-guest`);
    // 区切りのない 30 字の名前。名前が行の幅を使い切ると、操作が次の行へ折り返す（行の flex-wrap）ので、折り返しが無いと 320 で溢れる
    const guestName = 'W'.repeat(30);
    await joinAsDriver(guest.page, code, guestName);
    await expect(page.getByRole('listitem').filter({ hasText: guestName })).toBeVisible();
    // 合言葉の設定は玄関のルームの画面へ移った（#638）。timer のロビーには無い
    await expect(page.getByLabel('パスフレーズ', { exact: true })).toHaveCount(0);
    return code;
  }

  /** お題ツールで加わり、長いお題（`LINKED_LONG_BODY`）を掲げる。ホストの画面に最後の行まで届くのを待つ。 */
  async function raiseTopic(page: Page, openPeer: OpenPeer, code: string, label: string): Promise<{ page: Page }> {
    const tool = await openPeer(`${label}-tool`);
    await joinTopicTool(tool.page, `/?room=${encodeURIComponent(code)}`, `${label}-t`);
    await setTopic(tool.page, 'FizzBuzz', LINKED_LONG_BODY);
    await expect(page.getByRole('region', { name: 'お題', exact: true })).toContainText('40 行目の説明です。');
    return tool;
  }

  /** 幅 1280 でお題を掲げたロビーから、セッションを始める。 */
  async function startSession(page: Page, openPeer: OpenPeer, label: string): Promise<{ page: Page }> {
    const code = await openLobby(page, openPeer, label);
    await page.setViewportSize({ width: 1280, height: 900 });
    const tool = await raiseTopic(page, openPeer, code, label);
    await page.getByRole('button', { name: 'セッションを開始' }).click();
    await expect(page.getByRole('timer')).toBeVisible();
    return tool;
  }

  /**
   * まとめの検査に要る準備だけでセッションを始める（30 字の名前のドライバーのゲスト 1 人。
   * ロビーの 320 の確認もお題ツールの文脈も作らない）。ドライバー別の札が出るにはゲストが輪に要る。
   */
  async function startSessionWithGuest(page: Page, openPeer: OpenPeer, label: string): Promise<void> {
    const code = await createTimerRoom(page, label);
    const guest = await openPeer(`${label}-guest`);
    // 区切りの無い 30 字の名前は、まとめのドライバー別に並ぶ。名前の切り詰めが外れると 320 で横に溢れるので、割る前と同じ名前で測る
    const guestName = 'W'.repeat(30);
    await joinAsDriver(guest.page, code, guestName);
    await expect(page.getByRole('listitem').filter({ hasText: guestName })).toBeVisible();
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.getByRole('button', { name: 'セッションを開始' }).click();
    await expect(page.getByRole('timer')).toBeVisible();
  }

  test('@webkit Given 幅 320 のロビー（参加者 2 人） / When 幅 1920・1280 のロビーと長いお題を開く / Then ロビーは脇が右・22rem で先頭がお題で、行のアイコンの当たりは重ならない', async ({ page, openPeer }) => {
    // Given 幅 320 のロビー。ホスト + ドライバーで加わる 1 人
    const code = await openLobby(page, openPeer, 'layout-timer');

    // Then 320: ロビーは横に溢れない（B1）。「設定」の字の折れは buttons-timer.spec.ts が全ての部品のボタンで 4 つの幅で見る
    await expectNoHorizontalOverflow(page);

    // When 幅 1280（お題も掲げる）。段の判定は幅 1920 を先に測る（お題の有無で器の段は変わらない）
    await page.setViewportSize({ width: 1920, height: 1080 });
    expect((await pageBox(page, TIMER_PAGE)).outer).toBe(96 * REM);
    await page.setViewportSize({ width: 1280, height: 900 });
    expect((await pageBox(page, TIMER_PAGE)).inner).toBeGreaterThanOrEqual(72 * REM);
    await raiseTopic(page, openPeer, code, 'layout-timer');
    const card = page.getByRole('region', { name: 'お題', exact: true });
    await expectNoHorizontalOverflow(page);

    // Then 脇は右・22rem・間 2rem。操作の面に「セッションを開始」、脇に「参加者」
    const main = await boxOf(page, '.ui-workspace-main');
    const side = await boxOf(page, '.ui-workspace-side');
    expect(main.x + main.width).toBeLessThanOrEqual(side.x);
    expect(side.width).toBeCloseTo(22 * REM, 0);
    expect(side.x - (main.x + main.width)).toBeCloseTo(2 * REM, 0);
    await expect(page.locator('.ui-workspace-main').getByRole('button', { name: 'セッションを開始' })).toBeVisible();
    await expect(page.locator('.ui-workspace-side').getByText(/^参加者 \(/)).toBeVisible();
    // お題は脇の先頭。長くても主役の操作を押し下げない（開始の上端 ≤ 札の上端・下端は最初の画面に収まる）
    const placement = await card.evaluate((el) => {
      const s = el.closest('.ui-workspace-side');
      return { inSide: s !== null, first: s?.firstElementChild === el };
    });
    expect(placement).toEqual({ inSide: true, first: true });
    const start = await page.getByRole('button', { name: 'セッションを開始' }).boundingBox();
    const topicBox = await card.boundingBox();
    if (start === null || topicBox === null) throw new Error('開始ボタンかお題が描かれていない');
    expect(start.y).toBeLessThanOrEqual(topicBox.y);
    expect(start.y + start.height).toBeLessThanOrEqual(900);

    // Then 行のアイコンの当たり（::before）は 44×44 で、隣の当たりと重ならない
    const hits = await page.locator('.lobby-row-icon-button').evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect();
        const b = getComputedStyle(el, '::before');
        const px = (v: string): number => parseFloat(v);
        // 絶対配置の擬似要素の used 値（top/left は px で返る）。幅・高さは inset から決まる
        const left = r.left + px(b.left) - px(getComputedStyle(el).borderLeftWidth);
        const top = r.top + px(b.top) - px(getComputedStyle(el).borderTopWidth);
        return { visible: r.width, left, top, width: px(b.width), height: px(b.height) };
      }),
    );
    expect(hits.length).toBeGreaterThanOrEqual(2);
    for (const h of hits) {
      expect(h.width).toBeGreaterThanOrEqual(44);
      expect(h.height).toBeGreaterThanOrEqual(44);
    }
    // どの 2 つの当たりも、横と縦の両方で重ならない（折り返した行どうしも含む）。丸め誤差 0.5px を許す。
    // 同じ行の組が 1 つも無いと横の検査が空振りするので、組の数も数える。
    let sameRowPairs = 0;
    for (let i = 0; i < hits.length; i++) {
      for (let j = i + 1; j < hits.length; j++) {
        const a = hits[i]!;
        const b = hits[j]!;
        const overlapX = Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left);
        const overlapY = Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top);
        if (Math.abs(a.top - b.top) < 1) sameRowPairs++;
        expect(overlapX > 0.5 && overlapY > 0.5, `当たり ${String(i)} と ${String(j)} が重なる（x ${String(overlapX)} / y ${String(overlapY)}）`).toBe(false);
      }
    }
    expect(sameRowPairs).toBeGreaterThan(0);
  });

  test('Given 幅 1280 でセッションを始めた / When 長いお題・幅 390・320 と開く / Then セッションの脇は上端が揃い、お題は脇の先頭でタイマーは最初の画面に収まり、札は 3 行で切れ、器は変わらず横に溢れない', async ({ page, openPeer }) => {
    // 幅 1280 でセッションを始める（ロビーの検査は上の `test`）
    const tool = await startSession(page, openPeer, 'layout-timer-session');
    const card = page.getByRole('region', { name: 'お題', exact: true });
    expect((await pageBox(page, TIMER_PAGE)).inner).toBeGreaterThanOrEqual(72 * REM);

    // Then セッションの脇は右・22rem・間 2rem で、上端は操作の面の上端に揃う（上に空きを作らない）
    // 脇が操作の面より背が高い場面を作る（実際の参加者の盤は主より低く、人数を増やすと主の方が先に伸びる）。
    // 後の高さの比較に残らないよう、測ったら戻す。
    await page.locator('.ui-workspace-side').evaluate((el) => { el.style.minHeight = '3000px'; });
    const sMain = await boxOf(page, '.ui-workspace-main');
    const sSide = await boxOf(page, '.ui-workspace-side');
    expect(sMain.x + sMain.width).toBeLessThanOrEqual(sSide.x);
    expect(sSide.width).toBeCloseTo(22 * REM, 0);
    expect(sSide.x - (sMain.x + sMain.width)).toBeCloseTo(2 * REM, 0);
    expect(sSide.y).toBeCloseTo(sMain.y, 0);
    // 行は 1 本: 段組みの下端は主と脇の低い方で、gap だけの空き行を下に残さない。
    const ws = await boxOf(page, '.ui-workspace');
    expect(ws.y + ws.height).toBeCloseTo(Math.max(sMain.y + sMain.height, sSide.y + sSide.height), 0);
    await page.locator('.ui-workspace-side').evaluate((el) => { el.style.minHeight = ''; });

    // Then お題は脇の先頭で、本文は札の中でスクロールし、札は上限（24rem）を超えない
    // 同じルームで、40 段落 → 80 段落の順に高さを比べる。札には高さの上限があるので、上限に届かない短い説明と比べると
    // 札のぶんだけ伸びて当然になる。どちらも上限を超える長さで比べ、「上限で止まり、それ以上はページを伸ばさない」を見る。
    await expect(card).toContainText('40 行目の説明です。');
    const sessionPlacement = await card.evaluate((el) => {
      const side = el.closest('.ui-workspace-side');
      return { inSide: side !== null, first: side?.firstElementChild === el };
    });
    expect(sessionPlacement).toEqual({ inSide: true, first: true });
    await expectBodyScrolls(page);
    expect((await boxOf(page, 'section.timer-topic')).height).toBeLessThanOrEqual(24 * REM + 0.5);
    // タイマーの下端は最初の画面（900）に収まる。お題が長くても主役を押し下げない
    const timer = await boxOf(page, '[role="timer"]');
    expect(timer.y + timer.height).toBeLessThanOrEqual(900);
    // お題の札の本文に Tab で入ると、フォーカスの輪は象牙の上で読める濃い色（--coal）になる（WCAG 1.4.11。金だと 1.2〜1.6:1）。
    // timer は要素層の `.ui-reader :focus-visible` を読まないので、timer 自身の規則が当たっていることを見る。
    await page.keyboard.press('Shift'); // キーボード操作のあとの focus() は :focus-visible になる
    const ringColors = await page.evaluate(() => {
      const probe = document.createElement('span');
      probe.style.color = 'var(--coal)';
      document.body.append(probe);
      const coal = getComputedStyle(probe).color;
      probe.remove();
      const body = document.querySelector<HTMLElement>('section.timer-topic .ui-reader-body');
      if (body === null) return { coal, ring: 'なし', focused: false };
      body.focus();
      return { coal, ring: getComputedStyle(body).outlineColor, focused: document.activeElement === body };
    });
    expect(ringColors.focused).toBe(true);
    expect(ringColors.ring).toBe(ringColors.coal);
    // 本文の領域から Tab で、本文の中のリンクに着く（64rem 以上）
    await expectWideTabReachesBodyLink(page.locator('section.timer-topic .ui-reader-body'));
    const longHeight = await page.evaluate(() => document.documentElement.scrollHeight);

    // When 80 段落の説明に差し替える
    await setTopic(tool.page, 'FizzBuzz', `${LINKED_LONG_BODY}\n\n${LONG_BODY.replaceAll('行目', '行目（続き）')}`);
    await expect(card).toContainText('40 行目（続き）の説明です。');
    // Then ページの高さは説明の長さで伸びない（40 段落と 80 段落で 1px 以内）
    const longerHeight = await page.evaluate(() => document.documentElement.scrollHeight);
    expect(Math.abs(longerHeight - longHeight)).toBeLessThanOrEqual(1);

    // When 幅 390
    await page.setViewportSize({ width: 390, height: 844 });
    // Then 札は 3 行で切れ、タイマーは最初の画面に収まる
    const clamp = await previewLines(page, '.ui-reader-preview');
    expect(clamp.visible, '写しで見えている字の行（3 行まで）').toBeLessThanOrEqual(3);
    expect(clamp.visible, '写しは字を見せている').toBeGreaterThanOrEqual(1);
    expect(clamp.total, '切られた行がある（全文が見えていない）').toBeGreaterThan(clamp.visible);
    // 箱の高さの上限（元の検査 `行の高さ × 3 + 1` を弱めない）: 3 行に、段落の間 2 つぶん（見せる行数から決めた固定の数 × トークン `--space-2` の値 8px）を足した値まで
    expect(clamp.height, '写しの箱の高さ（行の高さ × 3 ＋ 段落の間 × 2 ＋ 1 まで）').toBeLessThanOrEqual(clamp.lineHeight * 3 + PREVIEW_MAX_GAPS * PARAGRAPH_GAP + 1);
    // 下端の帯（.ui-actions--dock）の裏に隠れないこと（画面の高さではなく帯の上端と比べる）。
    // 円形計器の大きさは React の状態（useIsWide・useViewportWidth）から決まる（Session.tsx の orbitSizes）。
    // 画面に古い大きさが描かれる瞬間があるとは考えていない: react-dom 19.3.1 では resize は Continuous、
    // matchMedia の change は Discrete（同期）で、getHighestPriorityLanes が両方をまとめて流すので、
    // 64rem をまたぐ 1280→390 では両方の更新が描画の前に反映される。見えるのは、Playwright が描画の前に
    // 強制レイアウトで読んだときだけ。isWide=true・vw=1280 のまま読むと orbit が 460 になって中心が 76px 下がる。
    // 通る回の余白は実測 +32.2px（2026-11-06・CI で 3 回）なので、両方古いと約 −44px で、落ちた回の −47.8px（710.8 > 663）に近い。
    // 片方だけ古い（isWide=false・vw=1280）なら 16px しか下がらず、余白は負にならない。よってアプリの不具合ではなく読む時点の問題（#565）。
    // 待ち時間で隠さず、「最終的に帯の裏に隠れない」まで待つ。隠れたままなら expect の既定の時間で落ちる。
    await expect(page.getByRole('timer')).toBeVisible();
    const clearanceMessage = 'タイマーの下端が下端の帯の裏に隠れている（帯の上端 − タイマーの下端）';
    await expect.poll(() => dockClearance(page), { message: clearanceMessage }).toBeGreaterThanOrEqual(0);
    // poll は最初の合格で止まる。2 フレーム待って普通の expect でもう 1 回読み、落ち着いた後も保たれることを見る
    await page.evaluate(() => new Promise<void>((done) => { requestAnimationFrame(() => { requestAnimationFrame(() => { done(); }); }); }));
    expect(await dockClearance(page), clearanceMessage).toBeGreaterThanOrEqual(0);
    await expectNoHorizontalOverflowSettled(page);

    // 切った本文の中のリンクには Tab が止まらず、「続きを読む」とシートの中のリンクには止まる（#316 PR 4）
    await expectNarrowTabSkipsPreviewLink(page, card);

    // 「続きを読む」でシートに全文が出て、Esc で閉じるとフォーカスが戻る
    const more = page.getByRole('button', { name: '続きを読む' });
    await more.click();
    const sheet = page.locator('dialog.ui-drawer');
    await expect(sheet).toBeVisible();
    await expect(sheet).toContainText('40 行目の説明です。');
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
    await expect(more).toBeFocused();

    // 幅 320 でセッションも横に溢れない
    await page.setViewportSize({ width: 320, height: 640 });
    await expectNoHorizontalOverflowSettled(page);
  });

  test('Given 幅 1920 のセッション / When 完成にして幅 1920・1280・768・640・320 のまとめを開く / Then 器と帯は完了で動かず、まとめは 64rem 以上で 2 列・未満で 1 列', async ({ page, openPeer }) => {
    // まとめは完成にすると戻れないので、この `test` だけが完成にする。完了のあと幅を変えても出続けるので、同じルームで 4 つの幅を測る（#352）
    await startSessionWithGuest(page, openPeer, 'layout-timer-summary');
    await page.setViewportSize({ width: 1920, height: 1080 });
    // L1 の基準: セッションの器の外寸と、上の帯の位置と幅（段の名前や 96rem の直値とは比べない。跳ねないことだけを見る）
    const frameBefore = { page: (await pageBox(page, TIMER_PAGE)).outer, strip: await boxOf(page, '.app-status-strip') };
    await page.getByRole('button', { name: /完成!/ }).click();
    await page.getByRole('dialog').getByRole('button', { name: '完成として記録する' }).click();
    await expect(page.locator('.summary')).toBeVisible();
    // ドライバー別の札が無いと 2 列の検査が空振りする（ゲストはドライバーで加わっている）
    await expect(page.locator('.summary-drivers')).toBeVisible();

    // Then L1（1920）: 完了の前後で器と帯が動かない
    const frameAfter = { page: (await pageBox(page, TIMER_PAGE)).outer, strip: await boxOf(page, '.app-status-strip') };
    expect(frameAfter.page, '完了で器の幅が変わった').toBeCloseTo(frameBefore.page, 0);
    expect(frameAfter.strip.x, '完了で帯の左端が動いた').toBeCloseTo(frameBefore.strip.x, 0);
    expect(frameAfter.strip.width, '完了で帯の幅が変わった').toBeCloseTo(frameBefore.strip.width, 0);

    // Then L2・L3・L4・L5（1920・1280）: 64rem 以上は 2 列。題と帯は上でまたがり、左に統計（縦に積む）・右にドライバー別。中身は器の内側の中央に 64rem 以下
    for (const width of [1920, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      const summary = await boxOf(page, '.summary');
      const stats = await boxOf(page, '.summary-stats');
      const drivers = await boxOf(page, '.summary-drivers');
      const banner = await boxOf(page, '.summary-banner');
      expect(stats.x + stats.width, `${String(width)}: 統計がドライバー別の左に無い`).toBeLessThanOrEqual(drivers.x + 0.5);
      expect(Math.abs(stats.y - drivers.y), `${String(width)}: 統計とドライバー別の上端が揃わない`).toBeLessThanOrEqual(1);
      expect(banner.x, `${String(width)}: 達成の帯が 2 列にまたがらない（左）`).toBeLessThanOrEqual(stats.x + 0.5);
      expect(banner.x + banner.width, `${String(width)}: 達成の帯が 2 列にまたがらない（右）`).toBeGreaterThanOrEqual(drivers.x + drivers.width - 0.5);
      expect(summary.width, `${String(width)}: 中身が 64rem を超える`).toBeLessThanOrEqual(64 * REM + 0.5);
      const frame = await pageBox(page, TIMER_PAGE);
      const innerLeft = frame.innerRight - frame.inner;
      const leftGap = summary.x - innerLeft;
      const rightGap = frame.innerRight - (summary.x + summary.width);
      expect(Math.abs(leftGap - rightGap), `${String(width)}: 中身が器の内側の中央に無い`).toBeLessThanOrEqual(1);
      await expectStatCards(page, 'stacked', `まとめ（${String(width)}）`);
    }

    // Then（768）: 1 列（ドライバー別は統計の下）・中身は 40rem 以下・統計の札は横に 3 枚
    await page.setViewportSize({ width: 768, height: 1024 });
    const mStats = await boxOf(page, '.summary-stats');
    const mDrivers = await boxOf(page, '.summary-drivers');
    expect(mDrivers.y, '768: ドライバー別が統計の下に無い').toBeGreaterThanOrEqual(mStats.y + mStats.height - 0.5);
    expect((await boxOf(page, '.summary')).width, '768: 中身が 40rem を超える').toBeLessThanOrEqual(40 * REM + 0.5);
    await expectStatCards(page, 'row', 'まとめ（768）');

    // Then（640・中の段の下端）: 札は横に 3 枚のまま、値は札の内側に収まる
    await page.setViewportSize({ width: 640, height: 1024 });
    await expectStatCards(page, 'row', 'まとめ（640）');

    // Then L5・L4・L6（320）: 統計の札は縦に積み、数字は札に収まり、横に溢れない
    await page.setViewportSize({ width: 320, height: 640 });
    await expectStatCards(page, 'stacked', 'まとめ（320）');
    await expectNoHorizontalOverflow(page);
  });
});
