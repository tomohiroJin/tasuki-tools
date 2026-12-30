/**
 * ダイスの「結果」（#725）。盤の区画・カットインと印・ログのスクロールと伏せ振りの公開・出力（Markdown でコピー・CSV で保存）。
 *
 * - `@core` — ふせて振った振りを本人が公開すると、全員のログの同じ行に出目が出て、相手の盤の札にも出目が出る。
 *   **配布の後の `pnpm e2e:prod` が見る前提**（フレームを書き換えない）。タグは describe の題の先頭（`e2e/tests/spec-tags.test.ts`）
 * - タグ無し（`local` 専用）— 区画・カットイン・ログの領域・錨・出力・幅。**出目と件数は乱数・実際の積み上げに頼れない**ので、
 *   各画面の WebSocket を実サーバーへ中継して、届いた `dice` フレームの値・件数だけを書き換える（`support/dice-result.ts`。
 *   製品コードにテスト用の経路は作らない）。書き換えるものは本番へ流さない
 *
 * 待ちは固定の sleep でなく、見えるもの・数えられるものを待つ。出る時刻の後に「無い」を見る場面は、同じ時刻に出る別のもの
 * （ログの行・「振る」が押せる）を先に待ってから見る（待たずに見ると恒真になる）。
 */
import { readFile } from 'node:fs/promises';
import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../fixtures/test';
import { createRoomAndOpenDice, joinRoomAndOpenDice, logEntries, logRegion, notationInput, readEntry, roll, rollButton, rollNow, secretCheckbox, openLog, closeSheets, settleRailLayout } from '../support/dice';
import {
  SETTLE_TIMEOUT_MS,
  anyCutIn,
  copyButton,
  csvButton,
  entryTop,
  expectCutInRecorded,
  expectNoCutInRecorded,
  recordCutIns,
  recordRollingDrawn,
  trackDiceSockets,
  wasRollingDrawn,
  firstVisibleEntry,
  lastCard,
  logScroller,
  relayDice,
  revealButton,
  scrollLogTo,
  stage,
  trays,
} from '../support/dice-result';
import { addDice, modifierUpButton, variantButton } from '../support/dice-input';
import { expectPainted, settleStageFirstPaint, expectBoardBesideForm, expectSameBox, layoutBoxes, pressUnderFrozenClock, visibleBoard } from '../support/dice-stage';
import { expectTouchTargets } from '../support/a11y';
import { pauseClockNow } from '../support/clock';

const NAME_A = 'e2e-dres-a';
const NAME_B = 'e2e-dres-b';
/**
 * 中継で保つログの件数は、サーバーが持つ上限（`packages/dice-core` の `LOG_LIMIT`）と同じ数。画面に出るのは、そのうち
 * 止まった新しい方の `SHOWN_LOG_ROWS` 件（`LOG_VIEW_LIMIT`）。中継を見せる件数ちょうどにすると、本物の振りが転がる間に件数が減り、
 * サーバーの形と違ってしまう
 */
const SERVER_LOG_ROWS = 220;
const SHOWN_LOG_ROWS = 200;
/** 上限に届いている間の知らせ（`apps/dice-web/src/copy-result.ts` の `logFullText`） */
const LOG_FULL_NOTICE = `直近 ${SHOWN_LOG_ROWS} 件まで。リセットできます`;

/**
 * @requirements #725 設計 §4.4・§16（ふせた振りの公開。公開すると相手の盤にも出る）
 */
test.describe('@core ダイスのふせた振りは、本人が「みんなに見せる」と全員のログと盤に出目が出る', () => {
  test('Given 2 人 / When 片方がふせて振り、止まってから「みんなに見せる」→「見せる」 / Then もう片方のログの同じ行と盤の札に出目が出て、行の数は増えない', async ({
    page,
    openPeer,
  }) => {
    // Given
    await page.clock.install();
    const inviteUrl = await createRoomAndOpenDice(page, NAME_A);
    const peer = await openPeer('dice-result-b');
    const b = peer.page;
    await joinRoomAndOpenDice(b, inviteUrl, NAME_B);

    // When: 転がっている間は公開の操作が無く、止まると出る。
    // 転がっている間に「無い」を見る間だけ、振る側の時計を止める（3D の舞台のソフトウェア描画は遅く、実時間では見る前に止まりうる）。
    // 止めた時計の上では `click()` が固まるので、押す操作は `pressUnderFrozenClock`（有効か・覆われていないかを見て、本物のマウスで押す）で行う
    await pauseClockNow(page);
    await notationInput(page).fill('2D6+1');
    await pressUnderFrozenClock(secretCheckbox(page));
    await pressUnderFrozenClock(rollButton(page));
    // フレームが届いて転がっている（盤が出て「振る」が押せない）ことを先に確かめてから、公開の操作が無いことを見る
    await expect(trays(page)).toHaveCount(1);
    await expect(rollButton(page)).toBeDisabled();
    await expect(revealButton(page)).toHaveCount(0);
    await page.clock.resume();
    await openLog(page);
    const entryA = logEntries(page).first();
    await openLog(b);
    const entryB = logEntries(b).first();
    await expect(entryA).toBeVisible({ timeout: SETTLE_TIMEOUT_MS });
    await expect(entryB).toContainText('伏せて振った', { timeout: SETTLE_TIMEOUT_MS });
    await expect(revealButton(page)).toBeVisible();
    // 相手には、ふせた行に公開の操作が無い
    await expect(revealButton(b)).toHaveCount(0);
    const own = await readEntry(entryA);

    // その場で確かめる: やめると送らず、見せると公開する
    await revealButton(page).click();
    await page.getByRole('button', { name: 'やめる', exact: true }).click();
    await expect(entryB).toContainText('伏せて振った');
    await revealButton(page).click();
    await page.getByRole('button', { name: '見せる', exact: true }).click();

    // Then: 相手の同じ行に出目と合計が出て、行の数は増えない
    await expect(entryB.locator('.dice-entry-value')).toHaveCount(2, { timeout: SETTLE_TIMEOUT_MS });
    const seen = await readEntry(entryB);
    expect(seen.values, '本人が見ていた出目と同じ').toEqual(own.values);
    expect(seen.total, '本人が見ていた合計と同じ').toBe(own.total);
    await expect(logEntries(b)).toHaveCount(1);
    await openLog(page);
    await expect(logEntries(page)).toHaveCount(1);
    await expect(revealButton(page), '公開した後は操作が消える').toHaveCount(0);
    await expect(entryA).not.toContainText('伏せ中');

    // Then: 相手の盤の札にも、本人が見ていた出目が出る
    await expect(stage(b).locator('.dice-card-value')).toHaveText(own.values.map(String));
  });
});

test.describe('ダイスの盤は人ごとの区画に割れ、狭い幅では最新の 1 つだけになる', () => {
  test('Given 2 人 / When 2 人が続けて振る / Then 両方の画面で盤が 2 つ（data-layout は pair）・名前が出る。320px では盤は 1 つ', async ({ page, openPeer }) => {
    // Given: 2 画面とも時計を止める（3D の舞台はソフトウェア描画で遅く、全件の並列では「転がっている間」「盤が残る 4 秒」を実時間で待てない）。
    // 止めた時計の上では盤は転がりの途中・止まった直後のままで、実時間に頼らず盤の数を見られる
    await page.clock.install();
    const inviteUrl = await createRoomAndOpenDice(page, NAME_A);
    const peer = await openPeer('dice-result-pair');
    const b = peer.page;
    await b.clock.install();
    await joinRoomAndOpenDice(b, inviteUrl, NAME_B);
    await pauseClockNow(page);
    await pauseClockNow(b);

    // When: 転がっている間に、もう 1 人が振る（5D6 は 2.65 秒転がる。2 人で 10 個＝盤の上限ちょうど）。止めた時計の上では `click()` が固まるので、押す操作は `pressUnderFrozenClock` で行う
    for (const p of [page, b]) await notationInput(p).fill('5D6');
    // A が先、B が後（狭い幅の「最新の 1 つ」は B になる）。止めた時計の上なので、B が A の盤を見てから振っても閉じない
    await pressUnderFrozenClock(rollButton(page));
    await expect(trays(b)).toHaveCount(1);
    await pressUnderFrozenClock(rollButton(b));

    // Then: どちらの画面にも盤が 2 つ並び、振った人の名前が出る
    for (const p of [page, b]) {
      await expect(stage(p)).toHaveAttribute('data-layout', 'pair');
      await expect(trays(p)).toHaveCount(2);
      await expect(trays(p).filter({ hasText: NAME_A })).toHaveCount(1);
      await expect(trays(p).filter({ hasText: NAME_B })).toHaveCount(1);
    }

    // Then: 狭い幅（40rem 未満）では最新の 1 つだけ。2 人とも転がっている間（B の「振る」が押せない間）に狭め、
    // 狭める前は広い幅で 2 つだったことを確かめてから見る（時間で 1 つに戻るのと見分ける）
    await expect(rollButton(b)).toBeDisabled();
    await expect(trays(b)).toHaveCount(2);
    await b.setViewportSize({ width: 320, height: 800 });
    await expect(trays(b)).toHaveCount(1);
    await expect(stage(b)).toHaveAttribute('data-layout', 'single');
    await expect(trays(b).filter({ hasText: NAME_B })).toHaveCount(1);
  });
});

test.describe('ダイスの当たりの振り（全部最大）にはカットインとログの印が出る', () => {
  test('Given 中継で 2D6 の値を 6・6 に書き換える / When 止まる / Then 転がりを描いた画面ではカットインの層に「全部最大」が出て（描かなかった画面では出ない）、両方の画面のログの行に印が出る。再読み込みの後は層が出ない', async ({
    page,
    openPeer,
  }) => {
    // Given: 2 人とも、伏せていない 2D6 の出目を 6・6 にして受ける
    await relayDice(page, { maxDoubles: true });
    await recordCutIns(page);
    await recordRollingDrawn(page);
    const socketsA = trackDiceSockets(page);
    const inviteUrl = await createRoomAndOpenDice(page, NAME_A);
    const peer = await openPeer('dice-result-cutin');
    const b = peer.page;
    await relayDice(b, { maxDoubles: true });
    await recordCutIns(b);
    await recordRollingDrawn(b);
    const socketsB = trackDiceSockets(b);
    await joinRoomAndOpenDice(b, inviteUrl, NAME_B);
    const sockets = new Map([
      [page, socketsA],
      [b, socketsB],
    ]);
    // 振る前の開閉の数（振りの間に切れたかを、この差で見る）。数えられていることも確かめる（数え損ねると切断を見落とす）
    const beforeRoll = new Map([...sockets].map(([p, log]) => [p, { ...log }]));
    for (const [p, log] of beforeRoll) expect(log.opened, `${p === page ? 'A' : 'B'}: ダイスの WebSocket を数えられている`).toBeGreaterThan(0);

    // When
    await roll(page, '2D6');

    // Then: 止まると、両方の画面のログの行に印と 6・6 が出る。
    // カットインは、その画面が転がりを描いた振りにだけ出る（製品の設計。`cut-in-view.ts` の `nextCutIn`）。負荷で主スレッドが転がりの間ずっと止まった画面は、
    // 止まった後の振りしか描かず、設計どおり層を出さない。そこで、札が転がっている姿（待ちの表示）で描かれたかを先に見て、期待を分ける。
    // ログの行は止まった描画で出るので、行が出た時点で、転がりの描画があったならその記録は済んでいる。
    // 層は 1.8 秒で消え、負荷では確かめの問い合わせが数秒遅れる。見えている間に読むのでなく、出た瞬間に書き留めた記録（題と添え書きが同じ層）を読む
    const drawn = await Promise.all(
      [page, b].map(async (p) => {
        await openLog(p);
        await expect(logEntries(p).first()).toContainText('全部最大', { timeout: SETTLE_TIMEOUT_MS });
        expect((await readEntry(logEntries(p).first())).values).toEqual([6, 6]);
        const label = p === page ? 'A' : 'B';
        // 振りの間に ws が閉じた・開き直した画面は、参加が外れていた間があり、製品は見張りを空にする（`nextCutIn`）。
        // 切れた時刻と転がりの描画の前後は分からないので、出る・出ないのどちらも求めず、「描いた」から外して注記だけ残す
        const now = sockets.get(p)!;
        const then = beforeRoll.get(p)!;
        if (now.closed !== then.closed || now.opened !== then.opened) {
          test.info().annotations.push({ type: 'cut-in-branch', description: `${label}:disconnected` });
          return false;
        }
        const isDrawn = await wasRollingDrawn(p, NAME_A);
        test.info().annotations.push({ type: 'cut-in-branch', description: `${label}:${isDrawn ? 'rolling-drawn' : 'rolling-not-drawn'}` });
        if (isDrawn) await expectCutInRecorded(p, '全部最大', NAME_A);
        else await expectNoCutInRecorded(p);
        return isDrawn;
      }),
    );
    // 少なくとも 1 つの画面は転がりを描いている（両方とも描かなかったなら、カットインを確かめていないので緑にしない）
    if (!drawn.includes(true)) test.info().annotations.push({ type: 'cut-in-branch', description: 'none-drawn: カットインを確かめられなかった（描かなかった・切れた）' });
    expect(drawn, '少なくとも 1 つの画面が転がりを描いた（カットインを確かめた）').toContain(true);

    // Then: 再読み込み（最初から止まっている振り）では層が出ない。印はログの行に残る。
    // 層は出てもすぐ消えるので、いま見えるかでなく、読み込み直した後の記録（`recordCutIns` は読み込みごとに空から）が空であることを見る
    await page.reload();
    await settleStageFirstPaint(page);
    await openLog(page);
    await expect(logEntries(page).first()).toContainText('全部最大', { timeout: SETTLE_TIMEOUT_MS });
    await expectNoCutInRecorded(page);
  });

  test('Given 動きを減らす設定 / When 同じ振りが止まる / Then 層は描かれず、印は出る', async ({ page }) => {
    // Given
    await relayDice(page, { maxDoubles: true });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await createRoomAndOpenDice(page, NAME_A);

    // When: 振る。動きを減らす設定では、行は受け取った直後から出る
    await roll(page, '2D6');
    await openLog(page);
    await expect(logEntries(page).first()).toContainText('全部最大', { timeout: SETTLE_TIMEOUT_MS });

    // Then: 止まる時刻（「振る」が押せるようになる時刻）の後も、層は描かれない
    await expect(rollButton(page)).toBeDisabled();
    await expect(rollButton(page)).toBeEnabled({ timeout: SETTLE_TIMEOUT_MS });
    await expect(anyCutIn(page)).toHaveCount(0);
    await expect(logEntries(page).first()).toContainText('全部最大');
  });
});

test.describe('ダイスのログは自分の領域の中でスクロールし、読んでいる位置は新しい振りや公開で動かない', () => {
  test('Given 中継でサーバーの上限（220 件）のログを届ける / When ログのタブを開く / Then ログは脇の中ほどで、盤と手元の位置と大きさはログが 0 件のときと同じ。ログの領域だけがスクロールし、Tab で領域に入れてキーで動かせる', async ({
    page,
    openPeer,
  }) => {
    // Given
    await relayDice(page, { padTo: SERVER_LOG_ROWS });
    await createRoomAndOpenDice(page, NAME_A);
    await page.setViewportSize({ width: 1280, height: 800 });

    // When / Then: 見える 200 件が出て（知らせも出る）、領域の中でスクロールする
    await openLog(page);
    await expect(logEntries(page)).toHaveCount(SHOWN_LOG_ROWS, { timeout: SETTLE_TIMEOUT_MS });
    await expect(page.getByText(LOG_FULL_NOTICE, { exact: true })).toBeVisible();
    await expect(logRegion(page), '名前がちょうど「ログ」の region は 1 つ').toHaveCount(1);
    const scroller = logScroller(page);
    await expect(scroller).toHaveAttribute('tabindex', '0');
    const wide = await scroller.evaluate((el) => ({ scrolls: el.scrollHeight > el.clientHeight, height: el.clientHeight }));
    expect(wide.scrolls, 'ログの中身は領域より高く、領域がスクロールする').toBe(true);
    // 広い幅では、ログの領域の高さは脇の中ほどの残り（ページの高さの内側）
    expect(wide.height).toBeLessThan(800);

    // ページの先頭のまま、盤と式と「振る」は画面の中にある
    expect(await page.evaluate(() => window.scrollY), 'スクロールしていない').toBe(0);
    await expect(notationInput(page)).toBeInViewport({ ratio: 1 });
    await expect(rollButton(page)).toBeInViewport({ ratio: 1 });
    await expect(visibleBoard(page)).toBeInViewport({ ratio: 1 });
    const filled = await layoutBoxes(page);
    expectBoardBesideForm(filled, '200 件');

    // ログが 0 件の別の画面と比べて、盤と手元の位置と大きさが変わらない（ログの件数が脇も盤も押し広げない）
    const empty = (await openPeer('dice-result-empty')).page;
    await empty.setViewportSize({ width: 1280, height: 800 });
    await createRoomAndOpenDice(empty, NAME_B);
    await openLog(empty);
    await expect(logEntries(empty)).toHaveCount(0);
    const none = await layoutBoxes(empty);
    expectSameBox(filled.board, none.board, '盤');
    expectSameBox(filled.area, none.area, '盤の区画');
    expectSameBox(filled.rail, none.rail, '手元');
    expectSameBox(filled.form, none.form, '式と「振る」');

    // 積む幅（64rem 未満）では、ログは下からのシートで、領域は見出しの行の残りの高さ（画面の 6 割を超えない）
    await page.setViewportSize({ width: 390, height: 800 });
    await openLog(page);
    await expect.poll(() => scroller.evaluate((el) => el.clientHeight)).toBeLessThanOrEqual(800 * 0.6 + 1);
    await expect.poll(() => scroller.evaluate((el) => el.scrollHeight > el.clientHeight), { message: '狭い幅でも領域の中でスクロールする（行が描かれるのを待つ）' }).toBe(true);
    await page.keyboard.press('Escape');
    await page.setViewportSize({ width: 1280, height: 800 });
    await openLog(page);

    // Then: Tab で領域に入り、キーで動かせる（タブ「ログ」の次の Tab は見出しの行のボタン、その次がログの領域）
    // 見出しの行のボタン（切り替え・「リセット」・書き出し）が一覧の前にある（#763・#769・#910）。Tab を進めて領域に着く
    await page.getByRole('tab', { name: /^ログ/ }).focus();
    for (let i = 0; i < 8; i += 1) {
      await page.keyboard.press('Tab');
      if (await scroller.evaluate((el) => el === document.activeElement)) break;
    }
    await expect(scroller).toBeFocused();
    await expectPainted(page);
    await page.keyboard.press('PageDown');
    await expect.poll(() => scroller.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  });

  test('Given 中継で満杯のログ（見える 200 件）を届け、領域を下の方までスクロールして、見えている先頭の行の位置を測る / When もう 1 人が実際に振る・続けて中継で伏せた行の 1 つを公開に書き換える / Then 測った行の画面の上の位置が動かない（1px 以内）', async ({
    page,
    openPeer,
  }) => {
    // Given: B が読む側。作り物の 220 件（見えるのは 200 件。5 件に 1 件がふせた未公開）を受ける
    const inviteUrl = await createRoomAndOpenDice(page, NAME_A);
    const peer = await openPeer('dice-result-reader');
    const b = peer.page;
    await b.setViewportSize({ width: 1280, height: 800 });
    const relay = await relayDice(b, { padTo: SERVER_LOG_ROWS });
    await joinRoomAndOpenDice(b, inviteUrl, NAME_B);
    await openLog(b);
    await expect(logEntries(b)).toHaveCount(SHOWN_LOG_ROWS, { timeout: SETTLE_TIMEOUT_MS });

    // 領域を下の方へ（いちばん下だと、頭打ちで落ちる行が目印になりうる）。見えている先頭の行を目印にする
    await scrollLogTo(b, 0.6);
    await expect.poll(() => logScroller(b).evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
    const anchor = await firstVisibleEntry(b);
    expect(anchor.id, '目印は作り物の行').toMatch(/^ghost-\d+$/);

    // When: もう 1 人が実際に振る。止まると B のログの先頭に新しい行が足される
    const logTab = b.getByRole('tab', { name: `ログ ${SHOWN_LOG_ROWS}`, exact: true });
    await expect(logTab).toBeVisible();
    // 待ち直す `toHaveCount` では、転がっている間だけ減って戻る揺れが見えない。描き直しのたびの件数を全部控える（#896）
    await b.evaluate(() => {
      const seen = new Set<string>();
      const note = (): void => {
        const tab = [...document.querySelectorAll('[role="tab"]')].find((el) => el.textContent?.startsWith('ログ'));
        seen.add(`${tab?.textContent?.trim() ?? ''} / ${document.querySelectorAll('.dice-entry').length} 行`);
        document.documentElement.dataset.seenLogCounts = JSON.stringify([...seen]);
      };
      note();
      new MutationObserver(note).observe(document.body, { subtree: true, childList: true, characterData: true });
    });
    await roll(page, '1D6');
    await expect(logEntries(b).first()).toContainText(NAME_A, { timeout: SETTLE_TIMEOUT_MS });
    const seenCounts = JSON.parse((await b.locator('html').getAttribute('data-seen-log-counts')) ?? '[]') as string[];
    expect(seenCounts, '転がっている間も、止まって行が出た後も、件数は上限のまま').toEqual([`ログ ${SHOWN_LOG_ROWS} / ${SHOWN_LOG_ROWS} 行`]);
    await expect(logTab, '「ログ N」の字も上限のまま').toBeVisible();
    // Then: 読んでいる行は動かない
    expect(Math.abs((await entryTop(b, anchor.id)) - anchor.top), '新しい行が足されても目印の行の位置が動かない').toBeLessThanOrEqual(1);

    // When: 目印より新しい（上の）ふせた行が公開に書き換わる（行が高くなる）
    const index = Number(anchor.id.slice('ghost-'.length));
    const revealedId = `ghost-${Math.floor(index / 5) * 5 + 5}`;
    expect(Number(revealedId.slice('ghost-'.length)), '公開する行は作り物の範囲にある').toBeLessThanOrEqual(SERVER_LOG_ROWS - 1);
    const before = await b.locator(`.dice-entry[data-roll="${revealedId}"]`).evaluate((el) => el.getBoundingClientRect().height);
    relay.revealGhost(revealedId);
    await expect(b.locator(`.dice-entry[data-roll="${revealedId}"] .dice-entry-value`)).toHaveCount(2);
    const after = await b.locator(`.dice-entry[data-roll="${revealedId}"]`).evaluate((el) => el.getBoundingClientRect().height);
    expect(after, '公開で行が高くなっている（高さが変わる場面を測っている）').toBeGreaterThan(before);
    // Then: 目印の行の位置は動かない
    expect(Math.abs((await entryTop(b, anchor.id)) - anchor.top), '上の行が公開で高くなっても目印の行の位置が動かない').toBeLessThanOrEqual(1);
  });
});

/** 件数の知らせが 1 行で、横に溢れないこと */
async function expectOneLineNotice(page: Page, label: string): Promise<void> {
  const size = await page.locator('.dice-log-limit').evaluate((el) => ({
    lines: el.getBoundingClientRect().height / Number.parseFloat(getComputedStyle(el).lineHeight),
    overflow: el.scrollWidth - el.clientWidth,
    page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  }));
  expect(Math.round(size.lines), `${label}: 知らせは 1 行`).toBe(1);
  expect(size.overflow, `${label}: 知らせが横に溢れない`).toBeLessThanOrEqual(0);
  expect(size.page, `${label}: 画面が横に溢れない`).toBeLessThanOrEqual(0);
}

/** 一覧の箱の上端と高さ（px） */
async function listBox(page: Page): Promise<{ top: number; height: number }> {
  return logScroller(page).evaluate((el) => {
    const { top, height } = el.getBoundingClientRect();
    return { top, height };
  });
}

function expectWithin1px(actual: Record<string, number>, expected: Record<string, number>, label: string): void {
  for (const [key, value] of Object.entries(expected)) {
    expect(Math.abs(actual[key]! - value), `${label}: ${key}（${String(value)} → ${String(actual[key])}）`).toBeLessThanOrEqual(1);
  }
}

test.describe('ダイスのログの件数の知らせが出る・文が変わるとき、一覧と読んでいる行は動かない', () => {
  for (const [width, height] of [
    [1280, 800],
    [1024, 640],
  ] as const) {
    test(`Given ${width}×${height} で途中の行を読んでいる / When 中継の件数が 179→180・199→200 に増える / Then 一覧の箱と読んでいる行の位置は 1px 以内・送る形は変わらない`, async ({
      page,
    }) => {
      // Given: 中継は `options` を読み直すので、`padTo` を書き換えると次のフレームから効く
      await page.setViewportSize({ width, height });
      const options = { padTo: 179 };
      await relayDice(page, options);
      await createRoomAndOpenDice(page, NAME_A);
      await openLog(page);
      await expect(logEntries(page)).toHaveCount(179, { timeout: SETTLE_TIMEOUT_MS });
      const panel = page.locator('.dice-rail-panel');
      const notice = page.locator('.dice-log-limit');
      await expect(notice).toHaveCount(0);
      await expect(panel, '一覧が自分で送る形').not.toHaveAttribute('data-log-scroll');

      /** 途中の行を目印にして、件数を `count` にする振りを 1 回行い、一覧と目印が動かないことを見る */
      const growTo = async (count: number): Promise<void> => {
        await scrollLogTo(page, 0.6);
        const anchor = await firstVisibleEntry(page);
        const list = await listBox(page);
        options.padTo = count;
        await roll(page, '1D6');
        await expect(logEntries(page)).toHaveCount(count, { timeout: SETTLE_TIMEOUT_MS });
        // 自分の振りが止まって行が出るまで待つ（件数は、作り物の足し方だけで先に満ちうる）
        await expect(rollButton(page)).toBeEnabled({ timeout: SETTLE_TIMEOUT_MS });
        await expect(notice).toHaveCount(1);
        await expectPainted(page);
        expectWithin1px(await listBox(page), list, `${count} 件: 一覧の箱`);
        expect(Math.abs((await entryTop(page, anchor.id)) - anchor.top), `${count} 件: 読んでいる行の位置が動かない`).toBeLessThanOrEqual(1);
        await expect(panel, `${count} 件: 送る形が変わらない`).not.toHaveAttribute('data-log-scroll');
        await expectOneLineNotice(page, `${count} 件`);
      };

      // When / Then: 知らせが出る（179 → 180）
      await growTo(180);
      // When / Then: 文が変わる（199 → 200）
      options.padTo = 199;
      await roll(page, '1D6');
      await expect(logEntries(page)).toHaveCount(199, { timeout: SETTLE_TIMEOUT_MS });
      await expect(rollButton(page)).toBeEnabled({ timeout: SETTLE_TIMEOUT_MS });
      await growTo(200);
      await expect(notice).toHaveText(LOG_FULL_NOTICE);
    });

    test(`Given ${width}×${height} のいちばん上に内訳つきの 2D6 の行 / When 知らせの無い件数と有る件数を届ける / Then 一覧の箱と先頭の行の見え方は同じ`, async ({
      page,
    }) => {
      // Given: 作り物は添字が 5 の倍数の行がふせ。先頭の添字は「件数 − 1」なので、179・180・200 件はどれも伏せていない 2D6
      await page.setViewportSize({ width, height });
      const options = { padTo: 179 };
      const relay = await relayDice(page, options);
      await createRoomAndOpenDice(page, NAME_A);
      await openLog(page);
      await expect(logEntries(page)).toHaveCount(179, { timeout: SETTLE_TIMEOUT_MS });
      await expect(page.locator('.dice-log-limit')).toHaveCount(0);

      /** 先頭の行の、一覧の上端からの位置・高さ・一覧の中に見えている高さ */
      const firstRow = async (): Promise<Record<string, number>> => {
        await expect(logEntries(page).first().locator('.dice-entry-more'), '先頭は内訳つきの行').toHaveCount(1);
        await expectPainted(page);
        return logEntries(page)
          .first()
          .evaluate((row) => {
            const list = row.closest('.dice-log-scroll')!.getBoundingClientRect();
            const box = row.getBoundingClientRect();
            return { offset: box.top - list.top, height: box.height, shown: Math.min(box.bottom, list.bottom) - Math.max(box.top, list.top) };
          });
      };
      const list = await listBox(page);
      const row = await firstRow();

      // When / Then
      for (const count of [180, 200]) {
        options.padTo = count;
        relay.resend();
        await expect(logEntries(page)).toHaveCount(count);
        await expect(page.locator('.dice-log-limit')).toHaveCount(1);
        expectWithin1px(await firstRow(), row, `${count} 件: 先頭の行`);
        expectWithin1px(await listBox(page), list, `${count} 件: 一覧の箱`);
      }
    });
  }

  for (const width of [320, 390] as const) {
    test(`Given 幅 ${width} のログのシート / When 180 件・200 件の知らせを出す / Then 知らせは 1 行で横に溢れない`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      const options = { padTo: 180 };
      const relay = await relayDice(page, options);
      await createRoomAndOpenDice(page, NAME_A);
      await openLog(page);
      await expect(logEntries(page)).toHaveCount(180, { timeout: SETTLE_TIMEOUT_MS });
      await expectPainted(page);
      await expectOneLineNotice(page, `幅 ${width}・180 件`);

      options.padTo = 200;
      relay.resend();
      await expect(page.locator('.dice-log-limit')).toHaveText(LOG_FULL_NOTICE);
      await expectPainted(page);
      await expectOneLineNotice(page, `幅 ${width}・200 件`);
    });
  }
});

test.describe('ダイスのログを Markdown でコピー・CSV で保存しても、未公開のふせた出目は入らない', () => {
  const NAME_OUT = 'e2e-dres-out';

  /** ふせた 2D6 と、伏せない 1D4 の 2 行のログを作る（古い順に 1・2） */
  async function openLogWithHiddenRoll(page: Page): Promise<void> {
    await createRoomAndOpenDice(page, NAME_OUT);
    await roll(page, '2D6', { secret: true });
    await openLog(page);
    await expect(logEntries(page)).toHaveCount(1, { timeout: SETTLE_TIMEOUT_MS });
    await expect(rollButton(page)).toBeEnabled();
    await secretCheckbox(page).uncheck();
    await roll(page, '1D4');
    await expect(logEntries(page)).toHaveCount(2, { timeout: SETTLE_TIMEOUT_MS });
  }

  test('Given ふせた振りを含むログ / When CSV で保存 / Then 落ちたファイルの名前は dice- で始まり、伏せた行の values と total は空', async ({ page }) => {
    // Given
    await openLogWithHiddenRoll(page);

    // When
    const [download] = await Promise.all([page.waitForEvent('download'), csvButton(page).click()]);

    // Then
    expect(download.suggestedFilename()).toMatch(/^dice-\d{8}-\d{4}\.csv$/);
    const path = await download.path();
    const text = await readFile(path, 'utf8');
    expect(text.startsWith('﻿'), 'BOM つき').toBe(true);
    const lines = text.slice(1).split('\r\n');
    expect(lines[0]).toBe('seq,roller,name,expr,values,colors,modifier,total,secret');
    expect(lines[1], 'ふせた行は values と total が空で、secret は hidden').toMatch(new RegExp(`^"1","${NAME_OUT}","","2D6","","[^"]+","0","","hidden"$`));
    expect(lines[2], '伏せていない行は値が入る').toMatch(new RegExp(`^"2","${NAME_OUT}","","1D4","\\d+","[^"]+","0","\\d+","no"$`));
    expect(lines[3], '末尾は改行で終わる').toBe('');
  });

  test('Given ログ / When Markdown でコピー / Then クリップボードに表の見出しの行があり、ふせた行は「伏せて振った」で合計が空', async ({ page, context }) => {
    // Given
    await openLogWithHiddenRoll(page);
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(page.url()).origin });

    // When
    await copyButton(page).click();

    // Then
    await expect(page.locator('.dice-log-export-status')).toHaveText('コピーしました');
    const lines = (await page.evaluate(() => navigator.clipboard.readText())).split('\n');
    expect(lines[0]).toMatch(/^## ダイスのログ（\d{4}-\d{2}-\d{2} \d{2}:\d{2}）$/);
    expect(lines[2]).toBe('| 順 | 振った人 | 名前 | 式 | 出目 | 修正値 | 合計 | 集計 |');
    expect(lines[4], 'ふせた行').toBe(`| 1 | ${NAME_OUT} |  | 2D6 | 伏せて振った |  |  |  |`);
    expect(lines[5], '伏せていない行').toMatch(new RegExp(`^\\| 2 \\| ${NAME_OUT} \\|  \\| 1D4 \\| .+ \\| \\d+ \\|`));
  });
});

/**
 * @requirements #899（ログを「自分の振り」に絞る。絞りはこの画面だけで、ログの行と書き出しに効く）
 */
test.describe('ダイスのログは「自分」の振りに絞れる', () => {
  test('Given 2 人が 1 回ずつ振った / When 「自分」を選ぶ / Then 自分の行だけになり、タブ・シートを経ても保ち、コピーにも自分の行だけが入り、一覧の箱と切り替えは動かない', async ({
    page,
    openPeer,
    context,
  }) => {
    // Given
    const inviteUrl = await createRoomAndOpenDice(page, NAME_A);
    const b = (await openPeer('dice-result-scope')).page;
    await joinRoomAndOpenDice(b, inviteUrl, NAME_B);
    await roll(page, '2D6');
    await openLog(page);
    await expect(logEntries(page)).toHaveCount(1, { timeout: SETTLE_TIMEOUT_MS });
    await roll(b, '1D4');
    await expect(logEntries(page)).toHaveCount(2, { timeout: SETTLE_TIMEOUT_MS });
    const scope = page.getByRole('group', { name: 'ログに出す振り' });
    const mine = scope.getByRole('button', { name: '自分', exact: true });
    await expect(scope.getByRole('button', { name: '全員', exact: true })).toHaveAttribute('aria-pressed', 'true');
    const boxes = async () => ({ list: await logScroller(page).boundingBox(), toggle: await mine.boundingBox() });

    for (const [width, height] of [[1280, 800], [390, 844]] as const) {
      await closeSheets(page);
      await page.setViewportSize({ width, height });
      await openLog(page);
      await scope.getByRole('button', { name: '全員', exact: true }).click();
      await expect(logEntries(page)).toHaveCount(2);
      await expectPainted(page);
      // シートの本文は溢れない（一覧が残りの高さに収まり、送る場所が 2 つにならない）
      if (width < 1024) {
        const over = await page.locator('.dice-log-sheet .ui-drawer-body').evaluate((el) => el.scrollHeight - el.clientHeight);
        expect(over, `${width}: シートの本文が溢れない`).toBeLessThanOrEqual(0);
        // 一覧は見出しの行の残りを取る（シートの高さが決まっていないと、下限の 7.5rem まで潰れる）
        const listHeight = await logScroller(page).evaluate((el) => el.clientHeight);
        expect(listHeight, `${width}: 一覧が画面の 4 割以上の高さを持つ`).toBeGreaterThanOrEqual(height * 0.4);
      }
      const before = await boxes();

      // When
      await mine.click();

      // Then: 自分の行だけ。一覧の箱と押したボタンは動かない
      await expect(logEntries(page)).toHaveCount(1);
      await expect(logEntries(page)).toContainText(NAME_A);
      await expectPainted(page);
      // 押した直後は、ボタンの押し込み（transform の遷移 120ms）が戻る途中でありうるので、戻るまで待って比べる
      await expect.poll(boxes, { message: `${width}: 切り替えで一覧の箱とボタンが動かない` }).toEqual(before);
      await expect(page.getByRole(width >= 1024 ? 'tab' : 'button', { name: 'ログ 2', exact: true, includeHidden: true })).toHaveCount(1);
    }

    // Then: シートを閉じて開き直しても保つ
    await closeSheets(page);
    await openLog(page);
    await expect(mine).toHaveAttribute('aria-pressed', 'true');
    await expect(logEntries(page)).toHaveCount(1);

    // Then: 広い幅へ替え、パターンのタブへ移って戻っても保つ
    await closeSheets(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await openLog(page);
    await page.getByRole('tab', { name: 'パターン', exact: true }).click();
    await openLog(page);
    await expect(mine).toHaveAttribute('aria-pressed', 'true');
    await expect(logEntries(page)).toHaveCount(1);

    // Then: コピーに入るのは自分の行だけ（通し番号は 1 から）
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(page.url()).origin });
    await copyButton(page).click();
    await expect(page.locator('.dice-log-export-status')).toHaveText('コピーしました');
    const rows = (await page.evaluate(() => navigator.clipboard.readText())).split('\n').slice(4).filter((line) => line !== '');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatch(new RegExp(`^\\| 1 \\| ${NAME_A} \\|  \\| 2D6 \\|`));
  });
});

test.describe('ダイスのログの操作は、どの幅でも押せる大きさで重ならず、横に溢れない', () => {
  test('Given 自分のふせた振りがある / When 320・768・1280・1920 でログを開いて測る / Then 押せる操作は 44px 以上で重ならず、横に溢れない', async ({ page }) => {
    // Given: 出力の 2 つと、「みんなに見せる」が出ている
    await createRoomAndOpenDice(page, NAME_A);
    await roll(page, '2D6', { secret: true });
    await openLog(page);
    await expect(revealButton(page)).toBeVisible({ timeout: SETTLE_TIMEOUT_MS });

    // When / Then: 幅ごとにログを開き直して測る（積む幅は下からのシート・広い幅は脇のタブで、開き方が違う）
    for (const width of [320, 768, 1280, 1920]) {
      await closeSheets(page);
      await page.setViewportSize({ width, height: 900 });
      await openLog(page);
      await expect(revealButton(page), `${width}: 公開の操作`).toBeVisible();
      await expectTouchTargets(page, `ダイスのログ（${width}）`, 3, '.dice-log');
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${width}: 横に溢れない`).toBeLessThanOrEqual(0);
    }
  });
});

/** 直前の札の名前と式の欄に残す幅（根の字の大きさの何倍か。3 字ほど） */
const NAME_COLUMN_MIN_REM = 3;
const nameColumnRem = (card: Locator): Promise<number> =>
  card.locator('.dice-last-who').evaluate((element) => element.clientWidth / Number.parseFloat(getComputedStyle(document.documentElement).fontSize));

test.describe('ダイスの伏せ中の直前の札は、高さを変えず、押せる大きさで公開できる', () => {
  test('Given 2D6 を振った後と伏せて振った後 / When 320・390・768・1280・1920 で直前の札を測る / Then 札の高さはふつう・伏せ中・確かめで同じで、「みんなに見せる」は 44px 以上・横に溢れず、390×844 では盤と「振る」が画面の中', async ({ page }) => {
    // Given: 伏せていない振りの札の高さを、幅ごとに覚える
    const widths = [320, 390, 768, 1280, 1920];
    const card = lastCard(page);
    const height = async (): Promise<number> => (await card.boundingBox())?.height ?? Number.NaN;
    await createRoomAndOpenDice(page, NAME_A);
    await roll(page, '2D6+1');
    await expect(rollButton(page)).toBeEnabled({ timeout: SETTLE_TIMEOUT_MS });
    const plain: number[] = [];
    for (const width of widths) {
      await page.setViewportSize({ width, height: 844 });
      await settleRailLayout(page);
      plain.push(await height());
    }

    // When
    await roll(page, '2D6+1', { secret: true });
    const reveal = card.getByRole('button', { name: 'みんなに見せる', exact: true });
    await expect(reveal).toBeVisible({ timeout: SETTLE_TIMEOUT_MS });

    // Then
    await expect(secretCheckbox(page), '受け付けられたら「伏せて振る」は外れる').not.toBeChecked();
    for (const [i, width] of widths.entries()) {
      await page.setViewportSize({ width, height: 844 });
      await settleRailLayout(page);
      await expect(card).toContainText('伏せ中');
      expect(await nameColumnRem(card), `${width}: 名前と式の欄の幅`).toBeGreaterThanOrEqual(NAME_COLUMN_MIN_REM);
      expect(await height(), `${width}: 伏せ中の札の高さ`).toBeCloseTo(plain[i] ?? Number.NaN, 0);
      const box = await reveal.boundingBox();
      expect(box?.height ?? 0, `${width}: 当たりの高さ`).toBeGreaterThanOrEqual(44);
      expect(box?.width ?? 0, `${width}: 当たりの幅`).toBeGreaterThanOrEqual(44);
      await expectTouchTargets(page, `直前の札（${width}）`, 1, '.dice-last');
      await reveal.click();
      expect(await height(), `${width}: 確かめている間の札の高さ`).toBeCloseTo(plain[i] ?? Number.NaN, 0);
      await expectTouchTargets(page, `直前の札の確かめ（${width}）`, 2, '.dice-last');
      const outer = await card.boundingBox();
      const inner = await card.locator('.dice-reveal-confirm').boundingBox();
      expect((inner?.y ?? Infinity) + (inner?.height ?? 0), `${width}: 確かめは札の高さに収まる（下の見出しにかぶらない）`)
        .toBeLessThanOrEqual((outer?.y ?? 0) + (outer?.height ?? 0) + 0.5);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${width}: 横に溢れない`).toBeLessThanOrEqual(0);
      await card.getByRole('button', { name: 'やめる', exact: true }).click();
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await settleRailLayout(page);
    const button = await rollButton(page).boundingBox();
    expect((button?.y ?? Infinity) + (button?.height ?? 0), '390×844 で「振る」が画面の中').toBeLessThanOrEqual(844);
    const board = await visibleBoard(page).boundingBox();
    expect(board?.y ?? -1, '390×844 で盤の上端が画面の中').toBeGreaterThanOrEqual(0);
    expect((board?.y ?? Infinity) + (board?.height ?? 0), '390×844 で盤の下端が画面の中').toBeLessThanOrEqual(844);
  });
});

test.describe('ダイスの伏せ中の直前の札は、文字 200% でも字と操作が重ならず押せる', () => {
  test('Given 文字 200% で伏せて振った / When 320・390・1280 で直前の札と確かめを測る / Then 中身は重ならず、操作は 44px 以上で、横に溢れない', async ({ page }) => {
    // Given
    await createRoomAndOpenDice(page, NAME_A);
    await roll(page, '2D6+1', { secret: true });
    const card = lastCard(page);
    const reveal = card.getByRole('button', { name: 'みんなに見せる', exact: true });
    await expect(reveal).toBeVisible({ timeout: SETTLE_TIMEOUT_MS });
    await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });

    for (const width of [320, 390, 1280]) {
      // When
      await page.setViewportSize({ width, height: 844 });
      await settleRailLayout(page);

      // Then: 見出し・名前と式・合計・操作の箱が互いに重ならない
      const overlaps = await card.evaluate((element) => {
        const boxes = [...element.querySelectorAll(':scope > .dice-last-kicker, :scope > .dice-last-who, :scope > .dice-last-total, :scope > .dice-reveal')]
          .map((child) => ({ name: child.className, box: child.getBoundingClientRect() }));
        const found: string[] = [];
        boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => {
          const x = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left);
          const y = Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top);
          if (x > 0.5 && y > 0.5) found.push(`${a.name} / ${b.name}`);
        }));
        return found;
      });
      expect(overlaps, `${width}: 札の中身が重なる`).toEqual([]);
      expect(await nameColumnRem(card), `${width}: 名前と式の欄の幅`).toBeGreaterThanOrEqual(NAME_COLUMN_MIN_REM);
      await expectTouchTargets(page, `直前の札・文字 200%（${width}）`, 1, '.dice-last');
      await reveal.click();
      await expectTouchTargets(page, `直前の札の確かめ・文字 200%（${width}）`, 2, '.dice-last');
      // 確かめは、下に続く操作（積む幅は札の行の次、広い幅は札の次）に重ならない
      const under = await card.evaluate((element) => {
        const holder = element.closest('.dice-rail-meta') ?? element;
        const confirm = element.querySelector('.dice-reveal-confirm');
        const next = holder.nextElementSibling;
        if (confirm === null || next === null) return Number.NaN;
        return confirm.getBoundingClientRect().bottom - next.getBoundingClientRect().top;
      });
      expect(under, `${width}: 確かめが下の操作にかぶる px`).toBeLessThanOrEqual(0.5);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${width}: 横に溢れない`).toBeLessThanOrEqual(0);
      await card.getByRole('button', { name: 'やめる', exact: true }).click();
    }
  });
});

/**
 * ダイスの画面の字は常用の層（base）だけで足り、ext 層（`zkgn-*-ext.woff2`）を引かない（ほかの道具の同種の検査と同じ。#725 設計 §12.10）。
 * base と ext の `unicode-range` が重なると、重なった字を 400・500 で出しただけで ext を引く（`packages/ui/tests/font-ranges.test.mjs` が重なりを見る）。
 */
test.describe('ダイスの画面は ext 層の書体を引かない', () => {
  test('Given 利用者名が英数 / When 全種類のダイスを足し・色ちがいの項を足し・修正値を付け・伏せて振って公開する / Then ログが出るまで ext の woff2 を 1 度も要求しない', async ({ page }) => {
    // Given
    const fonts: string[] = [];
    page.on('request', (request) => { if (request.url().endsWith('.woff2')) fonts.push(request.url().split('/').pop() ?? request.url()); });
    await createRoomAndOpenDice(page, 'e2e-dext-a');

    // When
    for (const sides of [4, 6, 8, 10, 12, 20, 100]) await addDice(page, sides, 1);
    await variantButton(page, 1, '1D4').click();
    await modifierUpButton(page).click();
    await closeSheets(page);
    await secretCheckbox(page).check();
    await rollNow(page);
    await openLog(page);
    await expect(logEntries(page).first()).toBeVisible({ timeout: SETTLE_TIMEOUT_MS });
    await revealButton(page).click();
    await page.getByRole('button', { name: '見せる', exact: true }).click();
    await expect(revealButton(page)).toHaveCount(0);
    await page.evaluate(() => document.fonts.ready);

    // Then: 書体は読まれている（数えられている）うえで、ext は 1 つも無い
    expect(fonts.length, '書体の要求を数えられている').toBeGreaterThan(0);
    expect(fonts.filter((name) => /-ext[.-]/.test(name)), '常用の層に無い字が画面に出ている').toEqual([]);
  });
});
