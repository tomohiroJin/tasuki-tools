/**
 * 主な画面の、隣り合うブロックの重なりと間（#557・#479 B・ADR 0035 決定 1・2）。
 *
 * **タグを付けない（`local` 専用）。** 本番のルーム枠を消費して確かめる種類のものではない。
 *
 * 7 アプリの主な画面を、5 つの幅（320・390・768・1280・1920）で開き、同じ親の子どうしが
 *   - 重ならない
 *   - 縦に積まれた組の間が `--space-2`（8px）以上ある
 * ことを測る。測り方と、偽陽性を除く規則（貼りつく帯・流れの外・変形・字を切る面・線・字の行どうし・表の行・文の中の箱）は
 * `support/block-gaps.ts`。要素の矩形だけを見る（スクリーンショットの比較は入れない。ADR 0035 決定 4）。
 *
 * 画面を足したら、ここに 1 つ足す（`docs/guides/definition-of-done.md` の「新しい画面・部品の作法」）。
 * 文字 200% も、同じ状態で続けて測る（下の `expectBlocksSeparated` が 1 倍と 200% の両方を呼ぶ）。
 */
import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures/test';
import { collectBlocks, expectBlocksSeparated as scanOnce, findBlockProblems, settleAnimations, type BlockScanOptions } from '../support/block-gaps';
import { openAgendaTool } from '../support/agenda';
import { expectRecordsNotOverlapping } from '../support/records-overlap';
import { fillButton, fillDestinations, joinAmidaTool, openAmidaTool, showList, startButton } from '../support/amida';
import { addMemo, editButton, openMemoTool } from '../support/memo';
import { closeSheets, createRoomAndOpenDice as createDiceRoom, logEntries, openLog, openPanel, roll as rollDice } from '../support/dice';
import { chooseMethod, handCard, joinCheckinTool, openCheckinTool } from '../support/checkin';
import { chooseCard, createRoom as createPokerRoom, joinRoom as joinPokerRoom } from '../support/poker';
import { addRouletteGuest, openRouletteTool } from '../support/roulette';
import { createRoom as createTimerRoom, joinAsDriver } from '../support/timer';
import { advanceClocks, advanceToRemaining, openDisplayPage, startGlanceSession } from '../support/timer-glance';
import { joinTopicTool, openTopicTool, setTopic } from '../support/topic';
import { castVote, doneBadge, fillOwnOptions, joinVoteTool, openPoll, openVoteTool, pollRegion } from '../support/vote';

/** 1 倍と文字 200% の両方で測る。文字を大きくすると折り返しが増え、ブロックの間と重なりが最初に崩れる（#555・#556 のレビューで多く出た）。 */
async function expectBlocksSeparated(page: Page, label: string, opts: BlockScanOptions = {}): Promise<void> {
  await scanOnce(page, label, opts);
  await scanOnce(page, label, { ...opts, fontScale: 200 });
}

/** 長い名前（全角 28 字）。席・行の折り返しを出す。 */
const LONG = 'ながいなまえのさんかしゃでございますよろしくおねがいします';

/** 80px の欄と 40px の欄を 8px 空けて並べる。左の欄の中の 1 行は欄より長い */
const clippedRow = (line: string, total = ''): string =>
  `<div style="display:grid;grid-template-columns:80px 40px;column-gap:8px;font:16px/20px sans-serif">
    <span class="who"><span style="display:block;white-space:nowrap;${line}">ながいながいながいながいなまえ</span></span>
    <span class="total" style="${total}">12</span>
  </div>`;

/** 重なりの判定が数える字は、画面で見える分だけ（検査そのものの試験） */
test.describe('重なりの検査は、切られて見えない字を数えない', () => {
  const overlapsOf = async (page: Page, html: string): Promise<string[]> => {
    await page.setContent(html);
    return findBlockProblems(await collectBlocks(page, 'body'))
      .filter((problem) => problem.kind === 'overlap')
      .map((problem) => problem.message);
  };

  test('Given 子が「…」で省く長い字 / When 隣の欄との重なりを調べる / Then 省いた字は重なりにしない', async ({ page }) => {
    // Given / When
    const overlaps = await overlapsOf(page, clippedRow('overflow:hidden;text-overflow:ellipsis'));
    // Then
    expect(overlaps).toEqual([]);
  });

  test('Given 切らずにはみ出す長い字 / When 調べる / Then 重なりを捕まえる', async ({ page }) => {
    // Given / When
    const overlaps = await overlapsOf(page, clippedRow(''));
    // Then
    expect(overlaps).toHaveLength(1);
  });

  test('Given 箱を持たない（display: contents）要素の overflow: hidden / When はみ出す字を調べる / Then 重なりを捕まえる', async ({ page }) => {
    // Given: contents の箱には切る効き目が無い
    const html = clippedRow('').replace('<span class="who">', '<span class="who"><span style="display:contents;overflow:hidden">').replace('</span></span>', '</span></span></span>');
    // When
    const overlaps = await overlapsOf(page, html);
    // Then
    expect(overlaps).toHaveLength(1);
  });

  test('Given 位置指定の無い overflow: hidden の中の position: absolute の字 / When はみ出す字を調べる / Then 重なりを捕まえる', async ({ page }) => {
    // Given: 包含ブロックは外側の欄。内側の overflow: hidden は字を切らない
    const html = clippedRow('position:absolute')
      .replace('<span class="who">', '<span class="who" style="position:relative"><span style="display:block;overflow:hidden;height:20px">')
      .replace('</span></span>', '</span></span></span>');
    // When
    const overlaps = await overlapsOf(page, html);
    // Then
    expect(overlaps).toHaveLength(1);
  });

  test('Given 省いた字の見えている端に、隣の欄が食い込む / When 調べる / Then 重なりを捕まえる', async ({ page }) => {
    // Given / When
    const overlaps = await overlapsOf(page, clippedRow('overflow:hidden;text-overflow:ellipsis', 'margin-left:-40px'));
    // Then
    expect(overlaps).toHaveLength(1);
  });
});

test.describe('主な画面は隣り合うブロックが重ならず、縦の間が空いている', () => {
  test('Given 説明のページ 4 つ（#767） / When 5 つの幅で開く / Then 区画・札・表の行・節が重ならず、縦の間が 8px 以上（文字 200% も）', async ({ page }) => {
    test.setTimeout(240_000);
    for (const [path, label] of [['/about/', '説明: Tasuki について'], ['/guide/', '説明: 使い方'], ['/privacy/', '説明: データの扱い'], ['/contact/', '説明: お問い合わせ']] as const) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expectBlocksSeparated(page, label, { minNodes: 8 });
    }
  });

  test('Given お問い合わせでコピーできなかった知らせ（いちばん長い・消えない）が出ている（#767） / When 5 つの幅で開く / Then 知らせ・ボタン・案内が重ならず、縦の間が 8px 以上（文字 200% も）', async ({ page }) => {
    test.setTimeout(120_000);
    // コピーを失敗させる（失敗の知らせは 2 秒で消えず、測っている間ずっと出る）
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('denied')) }, configurable: true });
      document.execCommand = () => false;
    });
    await page.goto('/contact/');
    await page.getByRole('button', { name: 'アドレスをコピー' }).click();
    await expect(page.getByRole('status')).toContainText('コピーできません');
    await expectBlocksSeparated(page, '説明: お問い合わせ（コピー失敗の知らせ）', { minNodes: 6 });
  });

  test('Given 玄関（名乗る前・ルームを作った後の道具選び） / When 5 つの幅で開く / Then 隣り合うブロックが重ならず、縦の間が 8px 以上', async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'ルームを作る' })).toBeVisible();
    await expectBlocksSeparated(page, '玄関（名乗る前）', { minNodes: 8 });
    await page.getByLabel('あなたの名前').fill('block-hub');
    await page.getByRole('button', { name: 'ルームを作る' }).click();
    await expect(page.getByRole('list', { name: 'ツール' })).toBeVisible();
    await expectBlocksSeparated(page, '玄関（道具選び）');
  });

  test('Given 玄関の持ち帰りのページ（0 件・伝票が 3 枚） / When 5 つの幅で開く / Then 隣り合うブロックが重ならず、縦の間が 8px 以上（#766）', async ({ page }) => {
    test.setTimeout(150_000);
    await page.goto('/');
    await page.getByLabel('あなたの名前').fill('block-takeaway');
    await page.getByRole('button', { name: 'ルームを作る' }).click();
    await expect(page.getByRole('list', { name: 'ツール' })).toBeVisible();
    await page.getByRole('link', { name: /^持ち帰り/ }).click();
    await expect(page.getByRole('heading', { level: 1, name: '持ち帰り', exact: true })).toBeVisible();
    await expectBlocksSeparated(page, '持ち帰りのページ（0 件）', { minNodes: 8 });
    // 実際に入れた節の代わりに、伝票の形を 3 枚足して並びの間を測る（入れる操作は takeaway.spec が受け持つ）
    await page.evaluate(() => {
      const list = document.querySelector('.tk-slips') ?? document.querySelector('.tk-list');
      if (list === null) throw new Error('一覧が無い');
      const slip = document.createElement('li');
      slip.className = 'tk-slip';
      slip.innerHTML = '<span class="tk-slip-mark"></span><span class="tk-slip-text"><span class="tk-slip-tool">Planning Poker</span><span class="tk-slip-label">見積もりの記録</span><span class="tk-slip-time">10:02 に入れた</span></span><button type="button" class="ui-button ui-button--quiet">外す</button>';
      let ol = document.querySelector('.tk-slips');
      if (ol === null) {
        ol = document.createElement('ol');
        ol.className = 'tk-slips';
        list.querySelector('p.ui-note')?.replaceWith(ol);
      }
      for (let i = 0; i < 3; i += 1) ol.append(slip.cloneNode(true));
    });
    await expectBlocksSeparated(page, '持ち帰りのページ（伝票 3 枚）', { minNodes: 8 });
  });

  test('Given 玄関の「記録を見る」（名乗る前・ルームの選択画面・開いた一覧） / When 幅 320〜1280 と文字 200% で開く / Then ボタンも開いた一覧も、フッターなどほかの要素と重ならず、画面の横幅に収まる（#763）', async ({ page }) => {
    test.setTimeout(150_000);
    const widths = [320, 390, 640, 768, 1024, 1280] as const;
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'ルームを作る' })).toBeVisible();
    for (const width of widths) {
      await page.setViewportSize({ width, height: 800 });
      await expectRecordsNotOverlapping(page, `玄関（名乗る前）${String(width)}px`);
    }
    await page.getByLabel('あなたの名前').fill('block-records');
    await page.getByRole('button', { name: 'ルームを作る' }).click();
    await expect(page.getByRole('list', { name: 'ツール' })).toBeVisible();
    for (const width of widths) {
      await page.setViewportSize({ width, height: 800 });
      await expectRecordsNotOverlapping(page, `玄関（道具選び）${String(width)}px`);
    }
    for (const [label, width] of [['道具選び', 390], ['道具選び', 1280]] as const) {
      await page.setViewportSize({ width, height: 800 });
      await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
      await expectRecordsNotOverlapping(page, `玄関（${label}）${String(width)}px・文字 200%`);
      await page.evaluate(() => { document.documentElement.style.fontSize = ''; });
    }
  });

  test('@webkit Given 招待の URL で開いた玄関（参加を名乗る） / When 5 つの幅で開く / Then 隣り合うブロックが重ならず、縦の間が 8px 以上', async ({ page, openPeer }) => {
    test.setTimeout(120_000);
    await page.goto('/');
    await page.getByLabel('あなたの名前').fill('block-host');
    await page.getByRole('button', { name: 'ルームを作る' }).click();
    const url = await page.getByLabel('参加用 URL').inputValue();
    const guest = await openPeer('block-hub-guest');
    await guest.page.goto(url);
    await expect(guest.page.getByRole('button', { name: '参加する' })).toBeVisible();
    await expectBlocksSeparated(guest.page, '玄関（参加を名乗る）', { minNodes: 8 });
  });

  test('Given poker のルーム（投票中・公開後） / When 5 つの幅で開く / Then 隣り合うブロックが重ならず、縦の間が 8px 以上', async ({ page, openPeer }) => {
    test.setTimeout(120_000);
    const url = await createPokerRoom(page, 'block-poker');
    const guest = await openPeer('block-poker-1');
    await joinPokerRoom(guest.page, url, LONG);
    await expect(page.getByText('参加者（2人）')).toBeVisible();
    await expect(page.getByRole('button', { name: '票を公開する' })).toBeVisible();
    await expectBlocksSeparated(page, 'poker（投票中）');
    await chooseCard(guest.page, '5');
    await chooseCard(page, '8');
    await expect(page.getByRole('button', { name: '次のアイテムへ' })).toBeVisible();
    await expectBlocksSeparated(page, 'poker（公開後）');
  });

  test('Given poker の見積もりの記録（長い名前の束） / When 5 つの幅で開く / Then 隣り合うブロックが重ならず、縦の間が 8px 以上', async ({ page }) => {
    test.setTimeout(120_000);
    await createPokerRoom(page, 'block-poker-log');
    await page.getByRole('button', { name: '記録する' }).click();
    await page.locator('.estimate-item:not(.estimate-item--inline) .estimate-item-title').first().click();
    await page.locator('.estimate-item:not(.estimate-item--inline) .estimate-item-input').fill(LONG);
    await page.keyboard.press('Enter');
    await chooseCard(page, '5');
    await page.getByRole('button', { name: '次のアイテムへ' }).click();
    await expect(page.locator('.estimate-group:visible').first()).toBeVisible();
    await expectBlocksSeparated(page, 'poker（記録の束）');
  });

  test('Given timer のロビーとセッションと映す画面（長い名前の人がいる） / When 5 つの幅で開く / Then 隣り合うブロックが重ならず、縦の間が 8px 以上', async ({ page, openPeer }) => {
    test.setTimeout(180_000);
    const code = await createTimerRoom(page, 'block-timer');
    for (const [i, name] of [LONG, 'さとう'].entries()) {
      const peer = await openPeer(`block-timer-${String(i)}`);
      await joinAsDriver(peer.page, code, name);
    }
    // 作った人も輪に入る（入っていなければ「ドライバーに加わる」が出る）
    await expect(page.locator('.lobby-participant').first()).toBeVisible();
    // 「ドライバーに加わる」か、すでに輪に入った印のどちらかが出るのを待ってから、あれば押す（1 回見るだけだと揺れる）
    const join = page.getByRole('button', { name: 'ドライバーに加わる' });
    await expect(join.or(page.locator('.lobby-participant-badge-driver').first())).toBeVisible();
    if (await join.isVisible()) await join.click();
    await expect(page.locator('.lobby-participant')).toHaveCount(3);
    await expect(page.getByRole('button', { name: 'セッションを開始' })).toBeVisible();
    await expectBlocksSeparated(page, 'timer（ロビー）');
    await page.getByRole('button', { name: 'セッションを開始' }).click();
    await expect(page.getByRole('timer')).toBeVisible();
    await expectBlocksSeparated(page, 'timer（セッション）');
    // 映す画面（#736）。同じ文脈の新しいタブで開く（作った人の同一性で入る）。字が大きく中身が少ないので、測る要素の下限を下げる
    const [display] = await Promise.all([
      page.context().waitForEvent('page'),
      page.getByRole('link', { name: /映す画面を開く/ }).click(),
    ]);
    await expect(display.getByRole('timer')).toBeVisible();
    await expectBlocksSeparated(display, 'timer（映す画面）', { minNodes: 6 });
    await display.close();
  });

  test('Given メモのルーム（空・2 件・直している・子がある。#956） / When 5 つの幅で開く / Then 隣り合うブロックが重ならず、縦の間が 8px 以上', async ({ page }) => {
    test.setTimeout(180_000);
    await openMemoTool(page, 'block-memo');
    await expectBlocksSeparated(page, 'メモ（空）');
    await addMemo(page, '認可', '手順を確かめる');
    await addMemo(page, '配布', '同期サーバーが先');
    await expectBlocksSeparated(page, 'メモ（2 件）');
    // 直している間の帯と、ぶら下げた子・切り替えを入れた形（#956 の PR 3）
    await editButton(page, '配布').click();
    // 帯は出た直後（500 ミリ秒）の押下を受けない。画面には終わりの合図が無いので時間で待つ
    await page.waitForTimeout(600);
    await expectBlocksSeparated(page, 'メモ（直している）');
    await page.getByRole('button', { name: 'ぶら下げる', exact: true }).click();
    await expect(page.getByRole('button', { name: '外に出す', exact: true })).toBeVisible();
    await expectBlocksSeparated(page, 'メモ（子がある・直している）');
    await page.getByRole('button', { name: 'やめる', exact: true }).click();
    await page.getByRole('button', { name: 'ぶら下げる', exact: true }).click();
    await expectBlocksSeparated(page, 'メモ（ぶら下げて足す）');
  });

  test('Given 話題の区切りが 2 つあるメモのルーム（#956） / When 5 つの幅で開く / Then 隣り合うブロックが重ならず、縦の間が 8px 以上', async ({ page, openPeer }) => {
    test.setTimeout(180_000);
    // 名前は切れない長さにする（切れて見えない 2 行目の字まで、検査が重なりに数える）
    const url = await openMemoTool(page, 'block-memo');
    await addMemo(page, '認可', '手順を確かめる');
    await addMemo(page, '配布', '同期サーバーが先');
    const peer = await openPeer('block-memo-topics-b');
    await joinTopicTool(peer.page, url, 'block-memo-topics-b');
    const board = peer.page.getByRole('region', { name: 'お題の一覧', exact: true });
    await peer.page.getByRole('tab', { name: /^お題の一覧/ }).click();
    await board.getByLabel('足す話題').fill(LONG);
    await board.getByLabel('足す話題').press('Enter');
    await board.getByRole('button', { name: LONG, exact: true }).click();
    await board.getByRole('button', { name: '場に出す', exact: true }).click();
    await expect(page.locator('.memo-destination')).toContainText(LONG);
    await addMemo(page, '順番', '先に同期サーバー');
    await addMemo(page, '確認', '画面で見る');
    await expect(page.locator('.memo-section')).toHaveCount(2);
    await expectBlocksSeparated(page, 'メモ（話題の区切り 2 つ）');
  });

  test('Given あみだのルーム（入れる・選ぶ・結果のあみだ・結果の誰がどれか） / When 5 つの幅で開く / Then 隣り合うブロックが重ならず、縦の間が 8px 以上（#764）', async ({ page, openPeer }) => {
    test.setTimeout(180_000);
    const url = await openAmidaTool(page, 'block-amida');
    const peer = await openPeer('block-amida-b');
    await joinAmidaTool(peer.page, url, 'block-amida-b');
    await expectBlocksSeparated(page, 'あみだ（入れる・空）');
    await fillDestinations(page, [{ name: LONG, count: 3 }, { name: 'レビュー', count: 1 }]);
    // 用意は全員で共有される。もう 1 人の画面にも同じ行が出て、「変えた人」の知らせが出る（#784）
    await expect(peer.page.getByLabel('行き先 2 の名前', { exact: true })).toHaveValue('レビュー');
    await expect(peer.page.locator('.amida-readout')).toContainText('さんが変えました');
    await expectBlocksSeparated(page, 'あみだ（入れる・誰かが変えた）');
    await expectBlocksSeparated(peer.page, 'あみだ（入れる・もう 1 人の画面）');
    await startButton(page).click();
    await expect(page.getByRole('button', { name: /^1 列目・/ })).toBeVisible();
    await expectBlocksSeparated(page, 'あみだ（選ぶ）');
    await fillButton(page).click();
    await showList(page, 20_000);
    await expectBlocksSeparated(page, 'あみだ（結果・誰がどれか）');
    await page.getByRole('tab', { name: 'あみだ', exact: true }).click();
    await expectBlocksSeparated(page, 'あみだ（結果・あみだ）');
  });

  test('Given 伏せない回のあみだ（選ぶ・縦線の下に行き先が並ぶ。#784） / When 5 つの幅で開く / Then 隣り合うブロックが重ならず、縦の間が 8px 以上', async ({ page, openPeer }) => {
    test.setTimeout(180_000);
    const url = await openAmidaTool(page, 'block-amida-open');
    const peer = await openPeer('block-amida-open-b');
    await joinAmidaTool(peer.page, url, 'block-amida-open-b');
    await fillDestinations(page, [{ name: LONG, count: 3 }, { name: 'レビュー', count: 1 }]);
    await page.getByRole('switch', { name: '行き先を開くまで伏せる', exact: true }).click();
    await expect(page.getByRole('switch', { name: '行き先を開くまで伏せる', exact: true })).not.toBeChecked();
    await startButton(page).click();
    await expect(page.getByRole('button', { name: /^1 列目・/ })).toBeVisible();
    await expect(page.getByRole('img', { name: '伏せた行き先', exact: true })).toHaveCount(0);
    await expectBlocksSeparated(page, 'あみだ（伏せない・選ぶ）');
  });

  test('Given timer の映す画面（一時停止・残りわずか・時間切れ。#768） / When 5 つの幅で開く / Then 隣り合うブロックが重ならず、縦の間が 8px 以上', async ({ page, context, openPeer }) => {
    test.setTimeout(180_000);
    // 札の間・札の中の字の行が、状態が変わっても重ならず、字を 200% にしても間が空いている。残りわずか・時間切れは画面の時計を進めて作る
    // （「自由」のルールなら、残りが 0 になっても交代を待たず、走ったまま「時間切れ」の札になる。#768 のレビュー: 以前は題が時間切れなのに交代待ちを測っていた）
    const { guest } = await startGlanceSession(page, openPeer);
    const display = await openDisplayPage(page, context);
    await guest.getByRole('button', { name: '一時停止', exact: true }).click();
    await expect(display.getByText('一時停止中', { exact: true })).toBeVisible();
    await expectBlocksSeparated(display, 'timer（映す画面・一時停止）', { minNodes: 6 });
    await guest.getByRole('button', { name: '再開', exact: true }).click();
    await expect(display.getByText('進行中', { exact: true })).toBeVisible();
    await advanceToRemaining([page, display], 5);
    await expect(display.getByText('残りわずか', { exact: true })).toBeVisible();
    await expectBlocksSeparated(display, 'timer（映す画面・残りわずか）', { minNodes: 6 });
    await advanceClocks([page, display], 182_000);
    await expect(display.getByText('時間切れ', { exact: true })).toBeVisible();
    await expect(display.getByText('進行中', { exact: true })).toHaveCount(0);
    await expect(display.getByText('00:00', { exact: true })).toBeVisible();
    await expectBlocksSeparated(display, 'timer（映す画面・時間切れ）', { minNodes: 6 });
  });

  test('Given timer の映す画面（交代待ち。#768） / When 5 つの幅で開く / Then 隣り合うブロックが重ならず、縦の間が 8px 以上', async ({ page, context, openPeer }) => {
    test.setTimeout(180_000);
    // 「交代を待つ」のルールで、時間切れから 84 秒たった交代待ち（過ぎた時間が主役）
    await startGlanceSession(page, openPeer, '交代を待つ');
    const display = await openDisplayPage(page, context);
    await advanceClocks([page, display], 180_000 + 84_000);
    await expect(display.getByText('交代待ち', { exact: true })).toBeVisible();
    await expectBlocksSeparated(display, 'timer（映す画面・交代待ち）', { minNodes: 6 });
  });

  test('Given roulette のルーム（入る人が並ぶ・回した後） / When 5 つの幅で開く / Then 隣り合うブロックが重ならず、縦の間が 8px 以上', async ({ page }) => {
    test.setTimeout(120_000);
    await openRouletteTool(page, 'block-roulette');
    for (const name of [LONG, 'さとう', 'すずき']) await addRouletteGuest(page, name);
    await expectBlocksSeparated(page, 'roulette（回す前）');
    await page.getByRole('button', { name: 'ルーレットを回す' }).click();
    await expect(page.getByRole('button', { name: 'もう一度回す' })).toBeVisible({ timeout: 20_000 });
    await expectBlocksSeparated(page, 'roulette（回した後）');
  });

  test('Given agenda の組む画面（ステップあり）と進行中 / When 5 つの幅で開く / Then 隣り合うブロックが重ならず、縦の間が 8px 以上', async ({ page }) => {
    test.setTimeout(120_000);
    await openAgendaTool(page, 'block-agenda');
    await expect(page.getByRole('button', { name: 'サンプルから選ぶ', exact: true })).toBeVisible();
    await expectBlocksSeparated(page, 'agenda（組む画面・空）');
    await page.getByRole('button', { name: 'サンプルから選ぶ', exact: true }).click();
    await page.getByRole('button', { name: /サンプル：KPT のふりかえり/ }).click();
    await expect(page.getByRole('button', { name: 'ルームに読み込む', exact: true })).toBeVisible();
    await expectBlocksSeparated(page, 'agenda（組む画面・ステップあり）');
    await page.getByRole('button', { name: 'ルームに読み込む', exact: true }).click();
    await expect(page.getByRole('button', { name: '開始', exact: true })).toBeEnabled();
    await page.getByRole('button', { name: '開始', exact: true }).click();
    await expect(page.getByRole('button', { name: '次へ', exact: true })).toBeVisible();
    await expectBlocksSeparated(page, 'agenda（進行中）');
  });

  test('agenda のサンプル一覧は 5 つの幅で収まり、サンプルから下書きを編集できる（#636）', async ({ page }) => {
    await openAgendaTool(page, 'block-agenda-samples');
    const toggle = page.getByRole('button', { name: 'サンプルから選ぶ', exact: true });
    await toggle.click();
    const samples = page.getByRole('button', { name: /^サンプル：/ });
    await expect(samples).toHaveCount(15);
    await expectBlocksSeparated(page, 'agenda（サンプル一覧）');

    for (const width of [320, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await settleAnimations(page);
      await expect(samples).toHaveCount(15);
      await expect(samples.last()).toBeVisible();
      const overflow = await samples.evaluateAll((buttons) => Math.max(
        document.documentElement.scrollWidth - document.documentElement.clientWidth,
        ...buttons.map((button) => button.scrollWidth - button.clientWidth),
      ));
      expect(overflow, `${width}px で横にはみ出した量`).toBe(0);
    }

    await samples.filter({ hasText: 'リファインメント（PBR）' }).click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByRole('textbox', { name: '会の名前' })).toHaveValue('リファインメント（PBR）');
    const firstStep = page.getByRole('textbox', { name: 'ステップ 1 の名前' });
    await expect(firstStep).toHaveValue('説明');
    await expect(page.getByRole('textbox', { name: 'ステップ 10 の名前' })).toHaveValue('まとめ');
    await firstStep.fill('お題の説明');
    const sampleRepeat = page.getByRole('combobox', { name: 'サンプルのくりかえし' });
    await expect(sampleRepeat).toHaveValue('3');
    await sampleRepeat.selectOption('2');
    await expect(page.getByRole('textbox', { name: 'ステップ 7 の名前' })).toHaveValue('まとめ');
    await expect(firstStep).toHaveValue('お題の説明');
    await expect(page.getByRole('button', { name: 'ルームに読み込む', exact: true })).toBeEnabled();
  });

  test('Given agenda の進行中の帯 / When 640〜1280 の幅・文字 100%・150%・200% で開く / Then 延長の 3 つのボタンは隣と重ならず、ボタンは帯の外へ出ず、ページは横に溢れない（#557 レビューの 6）', async ({ page }) => {
    test.setTimeout(120_000);
    await openAgendaTool(page, 'block-agenda-band');
    await page.getByRole('button', { name: 'サンプルから選ぶ', exact: true }).click();
    await page.getByRole('button', { name: /サンプル：KPT のふりかえり/ }).click();
    await page.getByRole('button', { name: 'ルームに読み込む', exact: true }).click();
    await expect(page.getByRole('button', { name: '開始', exact: true })).toBeEnabled();
    await page.getByRole('button', { name: '開始', exact: true }).click();
    await expect(page.getByRole('button', { name: '次へ', exact: true })).toBeVisible();
    const problems: string[] = [];
    for (const scale of [100, 150, 200]) {
      await page.evaluate((v) => { document.documentElement.style.fontSize = `${String(v)}%`; }, scale);
      for (const width of [640, 660, 700, 767, 768, 1024, 1280]) {
        await page.setViewportSize({ width, height: 900 });
        await settleAnimations(page);
        const m = await page.evaluate(() => {
          const bar = document.querySelector('.run-controls')!.getBoundingClientRect();
          const buttons = [...document.querySelectorAll('.run-controls button')].map((b) => b.getBoundingClientRect());
          const extend = [...document.querySelectorAll('.run-extend-button')].map((b) => b.getBoundingClientRect());
          let overlap = 0;
          for (let i = 1; i < extend.length; i += 1) overlap = Math.max(overlap, extend[i - 1]!.right - extend[i]!.left);
          // 字がボタンからはみ出す（箱が縮んで、字を折らない `nowrap` の字が外へ出る）。箱どうしは重ならないので、重なりでは拾えない
          const clipped = [...document.querySelectorAll('.run-controls button')].filter((b) => {
            const r = document.createRange();
            r.selectNodeContents(b);
            const t = r.getBoundingClientRect();
            const box = b.getBoundingClientRect();
            return b.scrollWidth - b.clientWidth > 0.5 || t.right > box.right + 0.5 || t.left < box.left - 0.5;
          }).map((b) => `${(b.textContent ?? '').trim()}（箱 ${Math.round(b.getBoundingClientRect().width)}px）`);
          return {
            clipped,
            overflow: document.documentElement.scrollWidth - innerWidth,
            outside: Math.max(0, ...buttons.map((b) => Math.max(bar.left - b.left, b.right - bar.right))),
            overlap,
            bar: bar.width,
          };
        });
        const where = `文字 ${String(scale)}%・${String(width)}`;
        if (m.overlap > 0.5) problems.push(`${where}: 延長のボタンが ${m.overlap.toFixed(1)}px 重なる`);
        // 文字 200% の 64rem 以上は、脇の帯が 46〜282px まで潰れる既知の壊れ（main も同じ。一覧の補遺の記録）。重なりだけ見て、帯の外・溢れは 200% の 640〜768 と 100%・150% で見る
        const known = scale === 200 && width >= 1024;
        if (!known && m.clipped.length > 0) problems.push(`${where}: 字がボタンからはみ出す: ${m.clipped.join('・')}`);
        if (!known && m.outside > 0.5) problems.push(`${where}: ボタンが帯の外へ ${m.outside.toFixed(1)}px 出る（帯 ${m.bar.toFixed(0)}px）`);
        if (!known && m.overflow > 0.5) problems.push(`${where}: ページが ${String(m.overflow)}px 横に溢れる`);
      }
    }
    expect(problems).toEqual([]);
  });

  test('Given topic のルーム（お題なし・長いお題あり） / When 5 つの幅で開く / Then 隣り合うブロックが重ならず、縦の間が 8px 以上', async ({ page }) => {
    test.setTimeout(120_000);
    await openTopicTool(page, 'block-topic');
    await expect(page.getByLabel('タイトル')).toBeVisible();
    await expectBlocksSeparated(page, 'topic（お題なし）');
    // 長い段落（折り返す）と 1 行の短い段落を交互に並べる。1 行の段落どうしの間も測る
    const body = Array.from({ length: 8 }, (_, i) => (i % 2 === 0 ? `段落 ${String(i + 1)}。お題の説明をここに書きます。折り返しても段落の間と行間が区別できることを確かめるための文です。` : `短い段落 ${String(i + 1)}。`)).join('\n\n');
    await setTopic(page, 'ふりかえりのお題', body);
    await expectBlocksSeparated(page, 'topic（お題あり）');
  });

  test('Given checkin のルーム（やり方を選ぶ・札を出す途中・開いた後） / When 5 つの幅で開く / Then 隣り合うブロックが重ならず、縦の間が 8px 以上', async ({ page, openPeer }) => {
    test.setTimeout(120_000);
    const url = await openCheckinTool(page, 'block-checkin');
    for (const [i, name] of [LONG, 'さとう', 'すずき'].entries()) {
      const peer = await openPeer(`block-checkin-${String(i)}`);
      await joinCheckinTool(peer.page, url, name);
    }
    await expect(page.getByRole('group', { name: 'やり方を選んでください' })).toBeVisible();
    await expectBlocksSeparated(page, 'checkin（やり方を選ぶ）');
    await chooseMethod(page, 'チェックイン', '今日の天気');
    await expect(handCard(page, '晴れ')).toBeVisible();
    await expectBlocksSeparated(page, 'checkin（札を出す前）');
    await handCard(page, '晴れ').click();
    // 出した後の状態（選んだ札の印）を待ってから測る
    await expect(handCard(page, '晴れ')).toHaveAttribute('aria-pressed', 'true');
    await expectBlocksSeparated(page, 'checkin（札を出した後）');
    await page.getByRole('button', { name: '待たずに開く', exact: true }).click();
    await expect(page.getByRole('button', { name: 'もう一回', exact: true })).toBeVisible();
    await settleAfterReveal(page);
    await expectBlocksSeparated(page, 'checkin（開いた後）');
  });

  test('Given 投票のルーム（作る・投票中・選んだ・入れた後・開票。2 行に折れる長い候補と長い名前の人がいる） / When 5 つの幅で開く / Then 隣り合うブロックが重ならず、縦の間が 8px 以上（#765）', async ({ page, openPeer }) => {
    test.setTimeout(360_000);
    const url = await openVoteTool(page, 'block-vote');
    const peer = await openPeer('block-vote-1');
    await joinVoteTool(peer.page, url, LONG);
    await expect(peer.page.getByRole('heading', { level: 2, name: '問いを出す' })).toBeVisible();
    await expectBlocksSeparated(page, '投票（作る・ひな形）', { minNodes: 12 });
    await page.getByRole('radio', { name: '自分で書く', exact: true }).check();
    await expectBlocksSeparated(page, '投票（作る・自分で書く）', { minNodes: 12 });
    await fillOwnOptions(page, ['そば', 'カレー', 'パン', 'おにぎり', '駅前の定食屋さん（2 階の奥の席が空いていれば）']);
    await expectBlocksSeparated(page, '投票（作る・候補を 5 つ入れた）', { minNodes: 12 });
    await page.getByRole('radio', { name: 'ひな形で始める', exact: true }).check();
    const question = 'ランチはどこにする？';
    const long = '駅前の定食屋さん（2 階の奥の席が空いていれば）';
    await openPoll(page, { question, options: ['そば', 'カレー', 'パン', 'おにぎり', 'ラーメン', 'うどん', long, 'パスタ', 'すし', 'まだ決めない'] });
    await expect(pollRegion(page, question)).toBeVisible();
    await expectBlocksSeparated(page, '投票（投票中）', { minNodes: 12 });
    await page.getByRole('radio', { name: long, exact: true }).check();
    await expectBlocksSeparated(page, '投票（選んだ）', { minNodes: 12 });
    await castVote(page, question, long);
    await expect(doneBadge(page)).toBeVisible();
    await expectBlocksSeparated(page, '投票（入れた後）', { minNodes: 12 });
    await page.getByRole('button', { name: '開票する', exact: true }).click();
    await expect(page.getByRole('list', { name: '開票の結果' })).toBeVisible();
    await expectBlocksSeparated(page, '投票（開票）', { minNodes: 12 });
  });

  test('Given ダイスのルーム（振る前・振った後・ログを開いた手元・枠を開いた画面） / When 5 つの幅で開く / Then 隣り合うブロックが重ならず、縦の間が 8px 以上（#769）', async ({ page }) => {
    test.setTimeout(240_000);
    await createDiceRoom(page, 'block-dice');
    await expectBlocksSeparated(page, 'ダイス（振る前）', { minNodes: 8 });
    await rollDice(page, '2D6+1');
    await openLog(page);
    await expect(logEntries(page).first()).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole('button', { name: '振る', exact: true })).toBeEnabled({ timeout: 10_000 });
    await closeSheets(page);
    await expectBlocksSeparated(page, 'ダイス（振った後）', { minNodes: 8 });
    // 枠（式を組む・保存する）を開いた画面。枠の中だけを測る（背景は覆われる）
    await openPanel(page);
    await expectBlocksSeparated(page, 'ダイス（枠）', { scope: 'dialog.dice-panel', minNodes: 8 });
    await closeSheets(page);
    // 名前のあるパターンで振った行（#919）。上の状態を変えないよう、最後にパターンを保存して開き直す
    await page.evaluate(() =>
      localStorage.setItem(
        'tasuki.dice.patterns',
        JSON.stringify({ version: 1, items: [{ id: 'n1', name: '命中判定あいうえおかきくけこさしすせそた', spec: { terms: [{ count: 2, sides: 6, color: 'auto' }], modifier: 1 } }] }),
      ),
    );
    await page.reload();
    await page.locator('.dice-pattern-card').first().click();
    await openLog(page);
    await expect(logEntries(page).first().locator('.dice-entry-name')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole('button', { name: '振る', exact: true })).toBeEnabled({ timeout: 10_000 });
    await closeSheets(page);
    await expectBlocksSeparated(page, 'ダイス（名前つきの行）', { minNodes: 8 });
  });
});

/** 開いた直後の演出が終わるのを、席と帯の矩形が 2 回続けて同じになるまで待つ（時間では待たない）。 */
async function settleAfterReveal(page: Page): Promise<void> {
  let previous = '';
  await expect.poll(async () => {
    const now = await page.evaluate(() => ['.seat-row', '.round-dock'].map((s) => JSON.stringify(document.querySelector(s)?.getBoundingClientRect())).join('|'));
    const same = now === previous;
    previous = now;
    return same;
  }, { message: '開いた後の帯と席の矩形が落ち着かない' }).toBe(true);
}
