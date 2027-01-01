/**
 * ダイスの 3D の舞台（#725 の 3D の PR）。
 *
 * **タグは付けない**（`@core` にしない）。3D の場面を WebKit の組と `e2e:prod` に入れないため。CSP は手元の Caddy が本番と同じ設定で見る。
 * 凍結した `dice.spec.ts`・`support/dice.ts` は変えず、舞台に固有の補助は `support/dice-stage.ts` に置く。
 *
 * - **WebGL2 が取れることを前提にする**（E2E の Chromium はソフトウェア描画で取れる）。取れなければ 3D を前提にする場面は失敗する
 *   （`test.skip` で飛ばさない）。
 * - 待ちは固定の sleep でなく、状態が出るのを待つ。止まった後に絵が変わらないことだけは、撮り続けて時間を使う（`expectBoardStill`）。
 * - 他人の伏せた振りの値は、公開するまで 3D の DOM（属性と字）にも出ない。公開すると、他人の画面の盤にも出目が出る
 *   （場面として下に置く。判定は `tests/dice-view.test.ts` の `isHiddenRoll` も守る）。
 * - 出目は乱数なので値は固定せず、ログの行（`readEntry`）との一致を見る。
 */
import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures/test';
import { closeSheets, createRoomAndOpenDice, joinRoomAndOpenDice, logEntries, notationInput, openLog, openPanel, readEntry, roll, rollButton, rollNow, createRoomAndOpenNumbersDice } from '../support/dice';
import { presetButton, termColorSelect, variantButton } from '../support/dice-input';
import { SETTLE_TIMEOUT_MS, revealButton } from '../support/dice-result';
import { pauseClockNow } from '../support/clock';
import {
  FALLBACK_NOTE,
  MAIN_RENDERER_CHUNK,
  STAGE_CHUNK,
  STAGE_WORKER_CHUNK,
  THREE_MARKER,
  CANNON_MARKER,
  denyWebgl2,
  denyWebgl2InWorkerOnly,
  installWorkerCspProbe,
  workerCspProbe,
  loseLiveWebglContext,
  liveDrawingBuffer,
  removeTransferControl,
  expectPainted,
  settleStageFirstPaint,
  stageRenderer,
  stageTraffic,
  watchStageTraffic,
  watchWorkerScriptHeaders,
  workerCount,
  expectBoardBesideForm,
  expectBoardStill,
  expectEmptyBoard3d,
  expectNumbersOnly,
  expectNumbersValues,
  expectStage3d,
  expectSameBox,
  expectStageDomHidesValues,
  pressUnderFrozenClock,
  fallbackNote,
  layoutBoxes,
  type LayoutBoxes,
  numbersSlotOf,
  numbersValues,
  liteToggle,
  numeralsSelect,
  qualityToggle,
  pressInPlace,
  shootBoard,
  liveWebglContexts,
  slotOfName,
  STAGE_EMPTY_TEXT,
  stageBoard,
  stageCanvas,
  stageNames,
  stageRoot,
  trackWebglContexts,
  visibleBoard,
  watchScripts,
  closeStageNote,
  stageNote,
  stageNoteClose,
} from '../support/dice-stage';

// 名前に数字を入れない（舞台の DOM に出目の数字が無いことを、字の形で見るため）
const NAME_A = 'stage-a';
const NAME_B = 'stage-b';
const NAME_C = 'stage-c';
const NAME_D = 'stage-d';


/** 止まった後に絵が変わらないことを見続ける長さ。 */
const STILL_HOLD_MS = 2_000;

/** 振りが止まってログの行が出るのを待ち、その行を読む。 */
async function settledEntry(page: Page) {
  await openLog(page);
  const entry = logEntries(page).first();
  await expect(entry).toBeVisible({ timeout: SETTLE_TIMEOUT_MS });
  const reading = await readEntry(entry);
  // 積む幅のログは下からのシート（開いたままだと背景が操作できない）。読んだら閉じる
  await closeSheets(page);
  return reading;
}

/**
 * @requirements #725 設計 §6.5（本番と同じ CSP のまま、3D の舞台が描かれる）
 */
test.describe('ダイスの 3D の舞台は、本番と同じ配信の上で canvas に描かれる', () => {
  test('Given Caddy 越しの /dice/ / When ふたりが振る / Then 舞台は Worker の canvas で描かれ、3D の塊と Worker の束が 1 本ずつだけ届き、CSP の違反もエラーも無い', async ({
    page,
    openPeer,
    consoleWatcher,
    request,
  }) => {
    // Given: Worker の束の応答を包んで文脈を数える（包んだ後も、本番と同じ CSP が応答に残ることを下で見る）
    await trackWebglContexts(page);
    const workerHeaders = watchWorkerScriptHeaders(page);
    const scriptsA = watchScripts(page);
    const inviteUrl = await createRoomAndOpenDice(page, NAME_A);
    const peer = await openPeer('stage-b');
    const scriptsB = watchScripts(peer.page);
    await joinRoomAndOpenDice(peer.page, inviteUrl, NAME_B);
    await expectStage3d(page);
    await expectStage3d(peer.page);
    const emptyBoard = await shootBoard(page);

    // When
    await roll(page, '2D6');
    await roll(peer.page, '1D20');
    await settledEntry(page);
    await settledEntry(peer.page);

    // Then: canvas に、振る前と違う絵（ダイス）が描かれている
    await expectStage3d(page);
    await expectStage3d(peer.page);
    expect((await shootBoard(page)).equals(emptyBoard), '振った後の盤の絵が、空の盤のまま').toBe(false);

    // Then: Chromium では Worker の OffscreenCanvas で描く（主スレッドの canvas ではない）
    await expect(stageRoot(page)).toHaveAttribute('data-renderer', 'worker');
    await expect(stageRoot(peer.page)).toHaveAttribute('data-renderer', 'worker');
    expect(page.workers(), 'Worker は 1 つ').toHaveLength(1);
    const contexts = await liveWebglContexts(page);
    expect(contexts.live, '生きた WebGL2 の文脈は Worker の中の 1 つ').toBe(1);

    // Then: 印を含む js（three・cannon-es）はちょうど 2 本届く: 3D の塊と Worker の束。主スレッドで描くとき用の描画器の塊は届かない
    for (const scripts of [scriptsA, scriptsB]) {
      const marked = (await scripts.markedUrls()).map((url) => new URL(url).pathname);
      expect(marked, '印を含む js は 3D の塊と Worker の束の 2 本だけ').toHaveLength(2);
      expect(marked.filter((path) => STAGE_CHUNK.test(path)), '3D の塊が 1 本').toHaveLength(1);
      expect(marked.filter((path) => STAGE_WORKER_CHUNK.test(path)), 'Worker の束が 1 本').toHaveLength(1);
      expect(scripts.urls.filter((url) => MAIN_RENDERER_CHUNK.test(new URL(url).pathname)), '主スレッド用の描画器の塊は届かない').toEqual([]);
    }

    // Then: Worker の束は three（描画）だけで、cannon-es（物理。主スレッドに残る）を連れてこない（ADR 0044 決定 1。連れてくると Worker の束が膨らみ、物理が 2 本になる）
    const workerUrl = scriptsA.urls.find((url) => STAGE_WORKER_CHUNK.test(new URL(url).pathname));
    expect(workerUrl, 'Worker の束の URL').toBeDefined();
    const workerBody = await (await request.get(workerUrl as string)).text();
    expect(workerBody.includes(THREE_MARKER), 'Worker の束に three がある（印の対照）').toBe(true);
    expect(workerBody.includes(CANNON_MARKER), 'Worker の束に cannon-es が入っていない').toBe(false);

    // Then: 包んだ Worker の束の応答にも、本番と同じ CSP が残っている（落ちていると、下の「CSP の違反が無い」が恒真になる）
    const headers = workerHeaders.headers();
    expect(headers.length, 'Worker の束が届いた').toBeGreaterThan(0);
    for (const header of headers) {
      expect(header['content-security-policy'], 'Worker の束の応答に CSP が残る').toContain("script-src 'self'");
      expect(header['content-type'], 'Worker の束の型が残る').toMatch(/javascript/);
    }

    // Then: CSP の違反も、コンソールのエラーも無い（WebGL・three の警告は error ではない）
    for (const watcher of [consoleWatcher, peer.console]) {
      expect(watcher.messages.filter((line) => /content security policy|\bcsp\b/i.test(line)), 'CSP の違反').toEqual([]);
      expect(watcher.errors, 'コンソールのエラー').toEqual([]);
    }
  });

  test('Given 包んだ Worker の束 / When Worker の中で new Function を試す / Then 断られ（本番と同じ CSP が効いている）、その違反は Worker の console.error として監視に届く', async ({ page, consoleWatcher }) => {
    // 包み方が CSP を落とすと、ここが「許された」になって赤になる（CDP 経由の `evaluate` の中の `eval` は CSP を受けないので、束の字句として試す）。
    // 探りがわざと起こす違反は、この試験の中だけに閉じる（上の試験は「違反が無い」を見るので、探りを入れない）
    await installWorkerCspProbe(page);
    await createRoomAndOpenDice(page, NAME_A);
    await expectStage3d(page);
    expect(await workerCspProbe(page), 'Worker の中で new Function が断られる（CSP が効いている）').toBe('blocked');
    // 対照: Worker の中の違反が、監視（`watchConsole` の Worker の `console`）に届く。届かなければ、上の「違反が無い」は恒真になる
    await expect.poll(() => consoleWatcher.errors.filter((line) => /^\[worker error\] Content Security Policy violation/.test(line)).length, { message: 'Worker の中の CSP の違反が監視に届く' }).toBeGreaterThan(0);
  });

  for (const renderer of ['worker', 'main'] as const) {
    test(`Given 振って止まり、描き終えた（${renderer} で描く） / When 2 秒そのままにする / Then 静かな盤は何も送らず、描くループも回らない（Worker への draw も主スレッドの rAF も 0 回）`, async ({ page }) => {
      // 静かな間に描き続けると、Worker と合成が SwiftShader を取り合い、スクロールなど合成に頼る操作が遅れる（`dice-result` の PageDown の件）
      await watchStageTraffic(page);
      if (renderer === 'main') await removeTransferControl(page);
      await createRoomAndOpenDice(page, NAME_A);
      await roll(page, '2D6');
      await settledEntry(page);
      await expectStage3d(page);
      expect(await stageRenderer(page), `${renderer} で描いている`).toBe(renderer);
      await expectPainted(page);
      // 描き終えた直後の後始末（presented の返事・最後の予約）が済むのを 1 コマ待ってから数え始める
      await page.waitForTimeout(500);
      const before = await stageTraffic(page);
      await page.waitForTimeout(2_000);
      const after = await stageTraffic(page);
      expect(after.draws - before.draws, 'Worker への draw').toBe(0);
      expect(after.raf - before.raf, '主スレッドの rAF').toBe(0);
    });
  }

  test('Given 時計を止めて 8D6 を振る / When 時計を進めて撮る / Then 転がる間は絵が動き、止まった後は時計をどれだけ進めても絵がバイトで同じ（U6）', async ({ page }) => {
    // Given: ページの時計（rAF・performance.now・タイマー）を手で進める。撮る処理が全件の並列で遅れても、転がりの途中を確かに撮れる
    // 全件を並列で流すと、撮る 1 枚ごとに秒単位で遅れる（ソフトウェア描画）。既定の 60 秒を超える
    test.setTimeout(150_000);
    await page.clock.install();
    await createRoomAndOpenDice(page, NAME_A);
    await expectStage3d(page);
    await pauseClockNow(page);

    // When: 振る。盤が出て（待ちの表示）、選ぶ計算を終えるぶんだけ少し進める。
    // 時計が止まっている間の `click()` は、箱が安定するのをページの rAF で待つので固まりうる。押す操作は `pressUnderFrozenClock`（有効か・覆われていないかを見て、本物のマウスで押す）で行う
    await notationInput(page).fill('8D6');
    await pressUnderFrozenClock(rollButton(page));
    await expect(numbersValues(page)).toHaveCount(8);
    await page.clock.runFor(200);

    // Then: 転がっている間は、時計を進めるたびに絵が違う
    const early = await shootBoard(page);
    await page.clock.runFor(300);
    const later = await shootBoard(page);
    expect(later.equals(early), '転がっている間に絵が動く').toBe(false);

    // Then: `durationMs`（3100ms）を超えて進めると止まり、ログの行が出る。その後は何度進めても、撮った絵がバイトで同じ
    await page.clock.runFor(4_500);
    await openLog(page);
    await expect(logEntries(page).first()).toBeVisible();
    const settled = await shootBoard(page);
    for (const step of [1_000, 4_000]) {
      await page.clock.runFor(step);
      expect((await shootBoard(page)).equals(settled), `止まった後に ${step}ms 進めて絵が変わった`).toBe(true);
    }
  });

  // 描き終えの合図（`data-painted="true"`）の直後に撮った絵が、あとで撮った絵と同じ（合図が早すぎて、撮る絵が古いままにならない）。
  // Worker の道（`presented` を待つ）と主スレッドの道（同じタスクで描く前提。ADR 0044 決定 3）の両方で見る
  for (const mode of ['worker', 'main'] as const) {
    test(`Given ${mode} で 8D6 を転がしている途中で時計を止める / When 描き終えの合図の直後と 1.5 秒後に撮る / Then 同じ絵（撮る絵が古くない）`, async ({ page }) => {
      test.setTimeout(150_000);
      await page.clock.install();
      if (mode === 'main') await removeTransferControl(page);
      await createRoomAndOpenDice(page, NAME_A);
      await expectStage3d(page);
      await expect(stageRoot(page)).toHaveAttribute('data-renderer', mode);
      await pauseClockNow(page);
      await notationInput(page).fill('8D6');
      await pressUnderFrozenClock(rollButton(page));
      await expect(numbersValues(page)).toHaveCount(8);
      await page.clock.runFor(200);
      await page.clock.runFor(300);

      // 合図の直後に撮る（`shootBoard` が合図を待ってすぐ撮る）。1.5 秒おいて撮り直しても同じ
      const right = await shootBoard(page);
      await page.waitForTimeout(1_500);
      const later = await shootBoard(page);
      expect(later.equals(right), '合図の直後の絵が、1.5 秒後の絵と同じ').toBe(true);
    });
  }

  test('Given 2D6 を振った / When 止まる / Then 隠した数字の盤の数字が、ログの行の出目と同じ並びで出る', async ({ page }) => {
    // Given
    await createRoomAndOpenDice(page, NAME_A);
    await roll(page, '2D6');
    await expectStage3d(page);

    // When
    const reading = await settledEntry(page);

    // Then: 3D のまま（隠した数字の盤が読み上げを受け持つ）で、数字がログと同じ
    await expectStage3d(page);
    expect(reading.values, '2D6 の出目が 2 つ').toHaveLength(2);
    await expectNumbersValues(page, reading.values);

    // Then: 止まった後は、最後の 1 コマを描き終えたら、実時間で 2 秒撮り続けても絵がバイトで同じ（時計を止めた上の場面と対）
    await expect
      .poll(async () => (await shootBoard(page)).equals(await shootBoard(page)), { message: '止まって絵が落ち着く', timeout: SETTLE_TIMEOUT_MS })
      .toBe(true);
    await expectBoardStill(page, STILL_HOLD_MS);
  });
});

/**
 * @requirements #725 設計 §4.4・§12.4（他人の伏せた振りは、盤にも DOM にも出目を出さない）
 */
test.describe('他人が伏せて振った振りは、3D の舞台の DOM に出目を出さない', () => {
  test('Given ふたりとも数字の盤 / When 片方が伏せて振り、止まってから公開する / Then 公開の前はもう片方の札が「？」で、公開の後は同じ出目になる', async ({
    page,
    openPeer,
  }) => {
    // Given
    const inviteUrl = await createRoomAndOpenNumbersDice(page, NAME_A);
    const peer = await openPeer('stage-b');
    const b = peer.page;
    await denyWebgl2(b);
    await joinRoomAndOpenDice(b, inviteUrl, NAME_B);
    await expectNumbersOnly(b);
    await roll(page, '2D6', { secret: true });
    const reading = await settledEntry(page);
    await expect(numbersValues(b)).toHaveText(['？', '？']);

    // When
    await revealButton(page).click();
    await page.getByRole('button', { name: '見せる', exact: true }).click();

    // Then
    await expectNumbersValues(b, reading.values);
  });

  test('Given ふたりで、片方がふせて振る / When もう片方の舞台を見る / Then 札は「？」で、舞台の DOM（属性と字）にその振りの出目が無い', async ({
    page,
    openPeer,
  }) => {
    // 止めた時計を進める `runFor` は、進めた分の 3D のコマを同期で描く。全件を並列で流すと、`runFor(2_500)` だけで 37〜44 秒かかり
    // （ソフトウェア描画。トレースで 3 回測った）、既定の 60 秒を超えて落ちた。直列（`--workers 1`）ではこの spec を 3 回ずつ流して 144 件とも通る。
    // 止めた時計を秒単位で進める他の試験（上の「8D6 を振る」も 150 秒）と同じく延ばす
    test.setTimeout(150_000);

    // Given: もう片方（B）の時計だけを止めて手で進める（見ている間が転がりの途中であることを、実時間に頼らず固定する）
    const inviteUrl = await createRoomAndOpenDice(page, NAME_A);
    const peer = await openPeer('stage-b');
    const b = peer.page;
    await b.clock.install();
    await joinRoomAndOpenDice(b, inviteUrl, NAME_B);
    await expectStage3d(b);
    await pauseClockNow(b);

    // When: A がふせて振る（B の時計は止まっているので、B の盤は転がりの途中のまま）
    await roll(page, '2D6', { secret: true });
    await expect(numbersValues(b)).toHaveText(['？', '？']);
    await expectStage3d(b);
    await expect(stageNames(b)).toHaveText([NAME_A]);

    // Then: 転がっている間
    await b.clock.runFor(200);
    await expectStageDomHidesValues(b, [NAME_A]);

    // Then: `durationMs`（2200ms）を超えて進めて止まった後も同じ
    await b.clock.runFor(2_500);
    await expectStage3d(b);
    await expect(numbersValues(b)).toHaveText(['？', '？']);
    await expectStageDomHidesValues(b, [NAME_A]);
    await openLog(b);
    await expect(logEntries(b).first()).toContainText('伏せて振った');

    // 振った側には出目が見える（隠すのは他人の画面だけ。対照。A は実時間のまま、止まるのを待つ）
    const reading = await settledEntry(page);
    await expectNumbersValues(page, reading.values);
  });

  test('Given 止まった後、振った本人が「みんなに見せる」で公開する / When もう片方の舞台を公開の前後で見る / Then ログの行ともう片方の盤に出目が出て、盤の絵は字が足されて変わる。本人の盤は数字のまま変わらない', async ({
    page,
    openPeer,
  }) => {
    // 公開のあとも絵をバイトで比べ続ける（ソフトウェア描画の 2 画面）。既定の 60 秒を超えうる
    test.setTimeout(120_000);

    // Given: A がふせて振り、B（時計は実時間のまま）も A も止まった。A の行に「みんなに見せる」が出ている
    // B は目の表記に漢数字を選んでいる（#914。どの表記でも、公開までは面に字を出さず、公開で字が足される）
    const inviteUrl = await createRoomAndOpenDice(page, NAME_A);
    const peer = await openPeer('stage-b');
    const b = peer.page;
    await b.addInitScript(() => localStorage.setItem('tasuki.dice.numerals', JSON.stringify({ version: 1, items: ['kanji'] })));
    await joinRoomAndOpenDice(b, inviteUrl, NAME_B);
    await expectStage3d(page);
    await expectStage3d(b);
    await expect(stageRoot(b)).toHaveAttribute('data-numerals', 'kanji');
    await roll(page, '2D6', { secret: true });
    const reading = await settledEntry(page);
    await openLog(b);
    await expect(logEntries(b).first()).toContainText('伏せて振った', { timeout: SETTLE_TIMEOUT_MS });
    await expect(revealButton(page)).toBeVisible();
    await expectStage3d(b);
    await expect(numbersValues(b)).toHaveText(['？', '？']);
    await expectStageDomHidesValues(b, [NAME_A]);
    await expectNumbersValues(page, reading.values);
    const beforeB = await shootBoard(b);
    const beforeA = await shootBoard(page);

    // When: 公開する（確かめの「見せる」まで）
    await revealButton(page).click();
    await page.getByRole('button', { name: '見せる', exact: true }).click();

    // Then: B のログの同じ行に出目が出る（公開の反映を、ログの行で待ってから、盤を見る）
    const entryB = logEntries(b).first();
    await expect(entryB.locator('.dice-entry-value')).toHaveCount(2, { timeout: SETTLE_TIMEOUT_MS });
    expect((await readEntry(entryB)).values, '公開で B のログに出た出目が、本人が見ていた出目').toEqual(reading.values);

    // Then: B の盤に出目が出る。3D は止まった向きのまま字が足される（絵が変わり、その後は落ち着いて変わらない）
    await expectNumbersValues(b, reading.values);
    await expect.poll(async () => (await shootBoard(b)).equals(beforeB), { message: '公開で B の盤に字が足されて絵が変わる', timeout: SETTLE_TIMEOUT_MS }).toBe(false);
    await expectBoardStill(b, 1_000);

    // Then: 本人の盤（A）は数字のまま・絵も変わらない
    await expectNumbersValues(page, reading.values);
    await expectBoardStill(page, 1_000);
    expect((await shootBoard(page)).equals(beforeA), '公開の前後で、本人の盤の絵が変わった').toBe(true);
  });
});

/**
 * @requirements #725 設計 §4.7・§6.5（動きを減らす設定のときは 3D の塊を取りに行かない）・ADR 0039 決定 4（3D は遅延読み込みの先）
 */
test.describe('3D の塊は、必要なときだけ届く', () => {
  test.describe('動きを減らす設定', () => {
    test.use({ reducedMotion: 'reduce' });

    test('Given 動きを減らす設定 / When 振る / Then 数字の盤が出て、three の塊を取りに行かない（届いた js に印が無い）', async ({ page }) => {
      // Given
      const scripts = watchScripts(page);
      await createRoomAndOpenDice(page, NAME_A);

      // When
      await roll(page, '2D6');
      const reading = await settledEntry(page);

      // Then: 数字の盤。3D の根も canvas も切り替えも無く、設定のために数字だけだと知らせる（#898）
      await expectNumbersOnly(page);
      await expectNumbersValues(page, reading.values);
      await expect(qualityToggle(page)).toHaveCount(0);
      await expect(fallbackNote(page, FALLBACK_NOTE.reducedMotion)).toBeVisible();

      // Then: 入口の js は届いている（見ている対象が在る）が、塊は届かず、印を含む js も無い
      expect(scripts.urls.length, '入口の js は届いている').toBeGreaterThan(0);
      expect(scripts.urls.filter((url) => STAGE_CHUNK.test(new URL(url).pathname)), '3D の塊は届かない').toEqual([]);
      expect(scripts.urls.filter((url) => STAGE_WORKER_CHUNK.test(new URL(url).pathname)), 'Worker の束は届かない').toEqual([]);
      expect(scripts.urls.filter((url) => MAIN_RENDERER_CHUNK.test(new URL(url).pathname)), '主スレッド用の描画器の塊は届かない').toEqual([]);
      expect(await scripts.markedUrls(), '印を含む js が無い').toEqual([]);
    });
  });

  test('Given 動きを減らさない / When 振る / Then 印を含む js が 3D の塊と Worker の束の 2 本だけ届く（印が正しいことの対照）', async ({ page }) => {
    // Given
    const scripts = watchScripts(page);
    await createRoomAndOpenDice(page, NAME_A);

    // When
    await roll(page, '2D6');
    await settledEntry(page);

    // Then
    await expectStage3d(page);
    // 3D で描けている端末には、数字の盤の知らせを出さない（#898）
    await expect(stageNote(page)).toHaveCount(0);
    await expect(stageNoteClose(page)).toHaveCount(0);
    const marked = (await scripts.markedUrls()).map((url) => new URL(url).pathname);
    expect(marked, '印を含む js は 2 本').toHaveLength(2);
    expect(marked.filter((path) => STAGE_CHUNK.test(path)), '3D の塊').toHaveLength(1);
    expect(marked.filter((path) => STAGE_WORKER_CHUNK.test(path)), 'Worker の束').toHaveLength(1);
  });

  test('Given ビルドの成果物 / When 玄関・timer・ダイスの最初の束を集める / Then 印を含むものが無い', async ({ page, request }) => {
    const expectNoMark = async (src: string): Promise<void> => {
      const body = await (await request.get(src)).text();
      expect(body.length, `${src} の本文が読めている`).toBeGreaterThan(1_000);
      expect(body.includes('THREE.WebGLRenderer') || body.includes('ConvexPolyhedronRepresentation'), `${src} に印が無い`).toBe(false);
    };

    // 玄関と timer: 開いて届いた js を集める（届いていることを先に固定する）。
    // 本文は URL から取り直して読む。`/timer/` はルームが無いと玄関へ移るので、移る前の応答の本文は、重なると読めない
    for (const path of ['/', '/timer/']) {
      const scripts = watchScripts(page);
      await page.goto(path);
      await page.waitForLoadState('load');
      expect(scripts.urls.length, `${path} の js が届いている`).toBeGreaterThan(0);
      for (const url of [...scripts.urls]) await expectNoMark(url);
    }

    // ダイスの最初の表示: html が参照する js（入口の束と先読み）だけを取って調べる。舞台の塊は動的 import なので参照に出ない
    const html = await (await request.get('/dice/')).text();
    const referenced = [...html.matchAll(/(?:src|href)="([^"]+\.js)"/g)].map((match) => match[1] as string);
    expect(referenced.length, 'ダイスの html が js を参照している').toBeGreaterThan(0);
    for (const src of referenced) {
      expect(src, '舞台の塊は html から参照されない（先読みもしない）').not.toMatch(STAGE_CHUNK);
      await expectNoMark(src);
    }
  });
});

/**
 * @requirements #725 設計 §4.7（出せないとき・文脈を失ったとき・塊を読めないときは数字の盤へ戻り、出目が読める）
 */
test.describe('3D を出せないときは、数字の盤へ戻って出目が読める', () => {
  test('Given getContext(webgl2) が null を返す / When 開いて振る / Then 数字の盤で出目が出て、理由の一言が出る（塊は取りに行って、舞台が文脈を作れず戻る）', async ({ page }) => {
    // Given: WebGL2 を取れない端末（文書の読み込みより前に差し替える）
    await denyWebgl2(page);
    await createRoomAndOpenDice(page, NAME_A);

    // When
    await roll(page, '2D6');
    const reading = await settledEntry(page);

    // Then
    await expectNumbersOnly(page);
    await expectNumbersValues(page, reading.values);
    await expect(fallbackNote(page, FALLBACK_NOTE.webgl2)).toBeVisible();
    await expect(qualityToggle(page)).toHaveCount(0);
  });

  test('Given 3D が出ている / When WEBGL_lose_context で文脈を落とす / Then 数字の盤に戻り、理由が出て、振れる', async ({ page }) => {
    // Given: 作られた文脈を覚える（Worker の中の文脈を落とすため）
    await trackWebglContexts(page);
    await createRoomAndOpenDice(page, NAME_A);
    await expectStage3d(page);

    // When: 描いている文脈を落とす（Worker の中の `OffscreenCanvas` の文脈。移した後の主スレッドの canvas からは取れない）
    await loseLiveWebglContext(page);

    // Then
    await expect(fallbackNote(page, FALLBACK_NOTE.contextLost)).toBeVisible();
    await expectNumbersOnly(page);
    await roll(page, '2D6');
    const reading = await settledEntry(page);
    await expectNumbersValues(page, reading.values);
    await expectNumbersOnly(page);
  });

  test('Given 3D の塊が読めない（配り直しで古い塊が消えた） / When 開いて振る / Then 数字の盤に退いて出目が読め、理由が出る', async ({ page }) => {
    // Given: 塊のファイルだけを落とす
    await page.route(STAGE_CHUNK, (route) => route.abort());
    await createRoomAndOpenDice(page, NAME_A);

    // When
    await roll(page, '2D6');
    const reading = await settledEntry(page);

    // Then
    await expect(fallbackNote(page, FALLBACK_NOTE.importFailed)).toBeVisible();
    await expectNumbersOnly(page);
    await expectNumbersValues(page, reading.values);
  });

  test('Given transferControlToOffscreen が無い端末 / When 開いて振る / Then 3D のまま主スレッドで描き（data-renderer=main）、理由の一言も CSP の違反も無い。Worker の束は届かない', async ({ page, consoleWatcher }) => {
    // Given: 型を消す（Worker の型はある。canvas を移せない端末）
    await removeTransferControl(page);
    const scripts = watchScripts(page);
    await createRoomAndOpenDice(page, NAME_A);

    // When
    await roll(page, '2D6');
    const reading = await settledEntry(page);

    // Then: 3D のまま（主スレッドの描画）で、出目はログと同じ
    await expectStage3d(page);
    await expect(stageRoot(page)).toHaveAttribute('data-renderer', 'main');
    await expectNumbersValues(page, reading.values);
    await expect(page.getByText('数字だけで表示しています')).toHaveCount(0);
    expect(page.workers(), 'Worker は起こさない').toHaveLength(0);
    expect(scripts.urls.filter((url) => STAGE_WORKER_CHUNK.test(new URL(url).pathname)), 'Worker の束は届かない').toEqual([]);
    expect(scripts.urls.filter((url) => MAIN_RENDERER_CHUNK.test(new URL(url).pathname)), '主スレッド用の描画器の塊が届く').toHaveLength(1);
    expect(consoleWatcher.messages.filter((line) => /content security policy|\bcsp\b/i.test(line)), 'CSP の違反').toEqual([]);
    expect(consoleWatcher.errors, 'コンソールのエラー').toEqual([]);
  });

  test('Given Worker の束だけが読めない / When 開いて振る / Then 3D のまま data-renderer=main で描き、理由の一言は出ず、主スレッド用の描画器の塊が届く', async ({ page, consoleWatcher }) => {
    // Given: Worker の束のファイルだけを落とす（3D の塊は読める）
    await page.route(STAGE_WORKER_CHUNK, (route) => route.abort());
    const scripts = watchScripts(page);
    await createRoomAndOpenDice(page, NAME_A);

    // When
    await roll(page, '2D6');
    const reading = await settledEntry(page);

    // Then: ready の前の失敗は、数字の盤でなく主スレッドの描画へ倒れる
    await expectStage3d(page);
    await expect(stageRoot(page)).toHaveAttribute('data-renderer', 'main');
    await expectNumbersValues(page, reading.values);
    await expect(page.getByText('数字だけで表示しています')).toHaveCount(0);
    expect(scripts.urls.filter((url) => MAIN_RENDERER_CHUNK.test(new URL(url).pathname)), '主スレッド用の描画器の塊が届く').toHaveLength(1);
    expect(consoleWatcher.errors.filter((line) => /content security policy|\bcsp\b/i.test(line)), 'CSP の違反').toEqual([]);
  });

  test('Given Worker の束と主スレッド用の描画器の塊の両方が読めない / When 開いて振る / Then 数字の盤に退いて出目が読め、理由が出る（importFailed）', async ({ page }) => {
    // Given: transferControlToOffscreen を消して主スレッドの道へ倒し、その描画器の塊だけを落とす
    await removeTransferControl(page);
    await page.route(MAIN_RENDERER_CHUNK, (route) => route.abort());
    await createRoomAndOpenDice(page, NAME_A);

    // When
    await roll(page, '2D6');
    const reading = await settledEntry(page);

    // Then
    await expect(fallbackNote(page, FALLBACK_NOTE.importFailed)).toBeVisible();
    await expectNumbersOnly(page);
    await expectNumbersValues(page, reading.values);
  });

  test('Given 主スレッドで描く（transferControlToOffscreen が無い） / When WEBGL_lose_context で文脈を落とす / Then 数字の盤に戻り、理由が出て、振れる', async ({ page }) => {
    // Given
    await removeTransferControl(page);
    await trackWebglContexts(page);
    await createRoomAndOpenDice(page, NAME_A);
    await expectStage3d(page);
    await expect(stageRoot(page)).toHaveAttribute('data-renderer', 'main');

    // When: 主スレッドの canvas の文脈を落とす
    await loseLiveWebglContext(page);

    // Then
    await expect(fallbackNote(page, FALLBACK_NOTE.contextLost)).toBeVisible();
    await expectNumbersOnly(page);
    await roll(page, '2D6');
    const reading = await settledEntry(page);
    await expectNumbersValues(page, reading.values);
  });

  test('Given Worker の束だけが WebGL2 を拒む（主スレッドは取れる） / When 開いて振る / Then 3D のまま data-renderer=main（数字の盤にはならない）', async ({ page }) => {
    // Given: 片方だけ拒む。Worker の中は null、主スレッドは本物（`denyWebgl2` は両方拒むので、ここでは使わない）
    await denyWebgl2InWorkerOnly(page);
    await createRoomAndOpenDice(page, NAME_A);

    // When
    await roll(page, '2D6');
    const reading = await settledEntry(page);

    // Then
    await expectStage3d(page);
    await expect(stageRoot(page)).toHaveAttribute('data-renderer', 'main');
    await expectNumbersValues(page, reading.values);
    await expect(page.getByText('数字だけで表示しています')).toHaveCount(0);
  });
});

/**
 * @requirements #725 設計 §4.7（軽い表示は端末に覚える）・§6.5（描画器の後片付け）
 */
test.describe('3D のダイスの材質と軽い表示は別々に選べ、端末に覚える', () => {
  test('Given 材質と軽い表示の組 / When それぞれを選んで再読み込み / Then 選んだ組のまま、3D は出たまま（初めは「ふつう」で軽い表示は切）', async ({ page }) => {
    // Given: 初めは「ふつう」で軽い表示は切。材質は「ふつう」「クリスタル」「宝石」「金属」「石」「木」「骨」
    await createRoomAndOpenDice(page, NAME_A);
    await expectStage3d(page);
    await openPanel(page);
    await expect(qualityToggle(page)).toHaveValue('standard');
    await expect(qualityToggle(page).locator('option')).toHaveText(['ふつう', 'クリスタル', '宝石', '金属', '石', '木', '骨']);
    await expect(liteToggle(page)).not.toBeChecked();

    // When / Then: 選んで再読み込みしても、選んだ組のまま
    for (const [value, lite] of [['standard', true], ['crystal', false], ['metal', true]] as const) {
      await qualityToggle(page).selectOption(value);
      await liteToggle(page).setChecked(lite);
      await page.reload();
      await settleStageFirstPaint(page);
      await openPanel(page);
      await expect(qualityToggle(page)).toBeVisible();
      await expect(qualityToggle(page)).toHaveValue(value);
      await expect(liteToggle(page)).toBeChecked({ checked: lite });
      await expectStage3d(page);
    }
  });

  test('Given 前の版（軽量版・クリスタル版の 2 つだった頃）で「軽い」を覚えている / When 開く / Then 「ふつう」の軽い表示で出る。前の「crystal」は「ふつう」で出る', async ({ page }) => {
    // Given: 版 1 の保存（'lite'）を端末に置いてから開く
    await createRoomAndOpenDice(page, NAME_A);
    await page.evaluate(() => localStorage.setItem('tasuki.dice.stage-quality', JSON.stringify({ version: 1, items: ['lite'] })));

    // When / Then
    await page.reload();
    await settleStageFirstPaint(page);
    await openPanel(page);
    await expect(qualityToggle(page)).toHaveValue('standard');
    await expect(liteToggle(page)).toBeChecked();
    await page.evaluate(() => localStorage.setItem('tasuki.dice.stage-quality', JSON.stringify({ version: 1, items: ['crystal'] })));
    await page.reload();
    await settleStageFirstPaint(page);
    await openPanel(page);
    await expect(qualityToggle(page)).toHaveValue('standard');
    await expect(liteToggle(page)).not.toBeChecked();
  });

  for (const renderer of ['worker', 'main'] as const) {
  test(`Given 品質を 6 回切り替える（${renderer} で描く） / When 文脈とコンソールを見る / Then 生きた文脈は現在の 1 つだけで、コンソールのエラーが無く、3D のまま`, async ({
    page,
    consoleWatcher,
  }) => {
    // 作り直しは、全件を並列で流すと 1 回ごとに秒単位で遅れる（ソフトウェア描画の文脈の用意）。既定の 60 秒では足りないことがある
    test.setTimeout(180_000);

    // Given: 作られた WebGL2 の文脈を全部覚えておく（GC に頼らず、手放されたかを数える）
    await trackWebglContexts(page);
    // main: Worker で描けない端末（`transferControlToOffscreen` が無い）。主スレッドの描画器の `dispose` も、同じ数え方で確かめる（ADR 0044 の影響）
    if (renderer === 'main') await removeTransferControl(page);
    await createRoomAndOpenDice(page, NAME_A);
    await expectStage3d(page);
    // 描画器ができたしるし: Worker の `OffscreenCanvas` には three が `data-engine` を付けられない（DOM の canvas ではない）ので、
    // 覚えた文脈の総数が 1 つ増え、描き終えた（`data-painted`）ことで待つ
    expect(await stageRenderer(page), `初めは ${renderer} で描く`).toBe(renderer);
    await openPanel(page);

    // When: 切り替えのたびに canvas が作り直される。新しい canvas に描画器（three が `data-engine` を付ける）ができるのを待つ
    // 材質と軽い表示を交互に 1 つずつ替える（6 回）。手放し損ねは、下の「生きた文脈は 1 つ」が 1 回分から捕まえる。主スレッドでブラウザの警告が出る数（約 16 個）までは回さない（#856）
    const looks = [['standard', true], ['crystal', true], ['crystal', false], ['standard', false], ['standard', true], ['crystal', true]] as const;
    const switches = looks.length;
    for (let i = 0; i < switches; i += 1) {
      const [material, lite] = looks[i] as (typeof looks)[number];
      await qualityToggle(page).selectOption(material);
      await liteToggle(page).setChecked(lite);
      await expect(stageRoot(page)).toHaveAttribute('data-material', material);
      await expect(stageRoot(page)).toHaveAttribute('data-lite', String(lite));
      await expect.poll(async () => (await liveWebglContexts(page)).total, { message: `${i + 1} 回目の切り替えで文脈が 1 つ増える`, timeout: 20_000 }).toBe(i + 2);
      await expectPainted(page);
    }

    // Then: 切り替えのたびに作り直した（初めの 1 つ＋切り替えの数）のに、失われていない文脈は今の canvas の 1 つだけ
    await expectStage3d(page);
    await expect(fallbackNote(page, FALLBACK_NOTE.contextLost)).toHaveCount(0);
    const contexts = await liveWebglContexts(page);
    expect(contexts.total, '切り替えのたびに文脈を作り直している（数える対象が在る）').toBe(switches + 1);
    expect(contexts.live, '古い canvas の文脈を手放している').toBe(1);
    expect(workerCount(page), renderer === 'worker' ? 'Worker は 1 つのまま（canvas を移し替える）' : 'Worker を起こさない').toBe(renderer === 'worker' ? 1 : 0);
    await expect(stageRoot(page)).toHaveAttribute('data-renderer', renderer);
    expect(consoleWatcher.errors, 'コンソールのエラー').toEqual([]);
  });
  }
});

/**
 * @requirements #914（目の表記はその人の端末だけの選び。ログ・合計の数字は変えない）
 */
test.describe('3D のダイスの目の表記は選べて、端末に覚え、その人だけが替わる', () => {
  test('Given ふたりで 3D / When A が漢数字・大字・ローマ数字を選んで再読み込み / Then A の盤だけが替わって残り、B の盤とログの数字は変わらない', async ({ page, openPeer }) => {
    // Given: 初めは「数字」
    const inviteUrl = await createRoomAndOpenDice(page, NAME_A);
    const peer = await openPeer('stage-b');
    await joinRoomAndOpenDice(peer.page, inviteUrl, NAME_B);
    await expectStage3d(page);
    await expectStage3d(peer.page);
    await roll(page, '2D6');
    const reading = await settledEntry(page);
    await expect(stageRoot(page)).toHaveAttribute('data-numerals', 'digits');
    await expectPainted(page);
    const digitsBoard = await shootBoard(page);

    // When / Then: 選ぶと盤の字が替わり、再読み込みしても残る
    await openPanel(page);
    await expect(numeralsSelect(page)).toHaveValue('digits');
    await expect(numeralsSelect(page).locator('option')).toHaveText(['数字（1・2・3）', '漢数字（一・二・三）', '大字（壱・弐・参）', 'ローマ数字（I・II・III）']);
    await numeralsSelect(page).selectOption('kanji');
    await expect(stageRoot(page)).toHaveAttribute('data-numerals', 'kanji');
    await closeSheets(page);
    await expectPainted(page);
    await expect.poll(async () => (await shootBoard(page)).equals(digitsBoard), { message: '盤の絵が数字のときから替わる' }).toBe(false);

    await openPanel(page);
    await numeralsSelect(page).selectOption('daiji');
    await expect(stageRoot(page)).toHaveAttribute('data-numerals', 'daiji');
    await numeralsSelect(page).selectOption('roman');
    await expect(stageRoot(page)).toHaveAttribute('data-numerals', 'roman');
    await page.reload();
    await settleStageFirstPaint(page);
    await expectStage3d(page);
    await openPanel(page);
    await expect(numeralsSelect(page)).toHaveValue('roman');
    await expect(stageRoot(page)).toHaveAttribute('data-numerals', 'roman');
    await closeSheets(page);

    // Then: ログの出目は算用数字のまま。B の画面は数字のまま
    await roll(page, '2D6');
    const after = await settledEntry(page);
    for (const value of [...reading.values, ...after.values]) expect(Number.isInteger(value)).toBe(true);
    await expect(stageRoot(peer.page)).toHaveAttribute('data-numerals', 'digits');
    const peerReading = await settledEntry(peer.page);
    expect(peerReading.values).toEqual(after.values);
  });
});

/**
 * @requirements #725 設計 §4.5（盤が増える向き）・Task 8（区画の名前と数字の盤の slot が同じ人を指す）
 */
test.describe('複数の人が振っても、盤は重ならず、区画は数字の盤と同じ並びになる', () => {
  test('Given ふたりが続けて振る（pair） / When 3D の区画の名前と、隠した数字の盤の data-slot を比べる / Then 同じ slot に同じ人', async ({
    page,
    openPeer,
  }) => {
    // Given: 見る画面（A）の時計だけを止める（ソフトウェア描画の全件の並列では、先に振った盤が閉じる 6.2 秒を実時間で待てない）
    await page.clock.install();
    const inviteUrl = await createRoomAndOpenDice(page, NAME_A);
    const peer = await openPeer('stage-b');
    await joinRoomAndOpenDice(peer.page, inviteUrl, NAME_B);
    await expectStage3d(page);
    await pauseClockNow(page);

    // When: 2 人が振る（A は時計が止まっているので、押す操作は `pressUnderFrozenClock`（有効か・覆われていないかを見て、本物のマウスで押す）で行う）
    await notationInput(page).fill('2D6');
    await Promise.all([pressUnderFrozenClock(rollButton(page)), roll(peer.page, '2D6')]);
    await expect(stageNames(page)).toHaveCount(2);

    // Then: pair（左右）で、名前と数字の盤の slot が同じ
    await expect(stageRoot(page)).toHaveAttribute('data-layout', 'pair');
    const slotA = await slotOfName(page, NAME_A);
    const slotB = await slotOfName(page, NAME_B);
    expect(new Set([slotA, slotB]).size, '2 人の区画が別').toBe(2);
    expect(slotA, `${NAME_A} の区画`).toBe(await numbersSlotOf(page, NAME_A));
    expect(slotB, `${NAME_B} の区画`).toBe(await numbersSlotOf(page, NAME_B));
  });

  test('Given 4 人がそれぞれ 2 個ずつ振る（盤の上限 10 個の内） / When 見る / Then 区画は quad で、4 つの盤の名前が重ならず、数字の盤と同じ並びになる', async ({ page, openPeer }) => {
    // Given: 見る画面（A）の時計だけを止める。ソフトウェア描画の 4 画面は 1 人ずつ操作すると遅く、先に振った盤が閉じる（止まって 4 秒）までに
    // 4 人目が振れないことがある。見る画面の時計が止まっていれば、4 つの盤は実時間に頼らず出たまま残る
    await page.clock.install();
    const inviteUrl = await createRoomAndOpenDice(page, NAME_A);
    const peers = [];
    for (const [label, name] of [['stage-b', NAME_B], ['stage-c', NAME_C], ['stage-d', NAME_D]] as const) {
      const peer = await openPeer(label);
      await joinRoomAndOpenDice(peer.page, inviteUrl, name);
      peers.push({ page: peer.page, name });
    }
    await expectStage3d(page);
    await pauseClockNow(page);

    // When: 2D6 は 2200ms（4 人で 8 個。盤の上限 10 個の内）。4 人が振る（A は時計が止まっているので、`fill` のあとの押す操作は `pressUnderFrozenClock`（有効か・覆われていないかを見て、本物のマウスで押す）で行う）
    await notationInput(page).fill('2D6');
    await Promise.all([pressUnderFrozenClock(rollButton(page)), ...peers.map((peer) => roll(peer.page, '2D6'))]);
    await expect(stageNames(page)).toHaveCount(4);

    // Then: quad
    await expect(stageRoot(page)).toHaveAttribute('data-layout', 'quad');
    await expectStage3d(page);
    const owners = [NAME_A, ...peers.map((peer) => peer.name)];
    const slots: number[] = [];
    for (const owner of owners) {
      const slot = await slotOfName(page, owner);
      slots.push(slot);
      expect(slot, `${owner} の区画`).toBe(await numbersSlotOf(page, owner));
    }
    expect(new Set(slots).size, '4 人の区画が全部別').toBe(4);

    // Then: 4 つの名前の箱は重ならず、盤の中に収まる
    const boardBox = await stageBoard(page).boundingBox();
    expect(boardBox).not.toBeNull();
    const boxes = [];
    for (const owner of owners) {
      const box = await stageNames(page).filter({ hasText: owner }).boundingBox();
      expect(box, `${owner} の名前の箱`).not.toBeNull();
      boxes.push({ owner, box: box as NonNullable<typeof box> });
    }
    for (const { owner, box } of boxes) {
      const board = boardBox as NonNullable<typeof boardBox>;
      expect(box.x, `${owner} が盤の左に出ない`).toBeGreaterThanOrEqual(board.x - 0.5);
      expect(box.x + box.width, `${owner} が盤の右に出ない`).toBeLessThanOrEqual(board.x + board.width + 0.5);
      expect(box.y + box.height, `${owner} が盤の下に出ない`).toBeLessThanOrEqual(board.y + board.height + 0.5);
    }
    for (let i = 0; i < boxes.length; i += 1) {
      for (let j = i + 1; j < boxes.length; j += 1) {
        const a = (boxes[i] as (typeof boxes)[number]).box;
        const b = (boxes[j] as (typeof boxes)[number]).box;
        const overlapX = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
        const overlapY = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
        expect(overlapX > 0.5 && overlapY > 0.5, `${(boxes[i] as (typeof boxes)[number]).owner} と ${(boxes[j] as (typeof boxes)[number]).owner} の名前が重なる`).toBe(false);
      }
    }
  });

  test('Given ふたりが同時に振って止まった / When 先の盤が閉じて区画の割り方が替わる / Then 描画器は作り直されず（文脈は 1 つのまま）、残る盤は転がり直さず絵が落ち着いて変わらない', async ({
    page,
    openPeer,
  }) => {
    test.setTimeout(120_000);

    // Given: 文脈を数える。ふたりが同時に振り、pair の盤が 2 つ出る
    // 見る画面（A）の時計は手で進める（全件の並列のソフトウェア描画で、盤が出ている間を実時間で待てない）
    await page.clock.install();
    await trackWebglContexts(page);
    const inviteUrl = await createRoomAndOpenDice(page, NAME_A);
    const peer = await openPeer('stage-b');
    await joinRoomAndOpenDice(peer.page, inviteUrl, NAME_B);
    await expectStage3d(page);
    const created = await liveWebglContexts(page);
    expect(created.live, '描画器の文脈が 1 つ（対応の確かめの文脈は手放されている）').toBe(1);
    await pauseClockNow(page);
    await notationInput(page).fill('2D6');
    await Promise.all([pressUnderFrozenClock(rollButton(page)), roll(peer.page, '2D6')]);
    await expect(stageNames(page)).toHaveCount(2);
    await expect(stageRoot(page)).toHaveAttribute('data-layout', 'pair');

    // When: 止まって 4 秒たつと（2200ms + 4000ms を進める）、盤が閉じて 1 つに替わる（区画の割り方が pair から single へ）
    await page.clock.runFor(2_300);
    await page.clock.runFor(4_200);
    await expect(stageNames(page)).toHaveCount(1);
    await expect(stageRoot(page)).toHaveAttribute('data-layout', 'single');

    // Then: 残る盤は、組み替えの 1 コマが済んだら動かない（転がり直していない）。絵はバイトで同じ
    // 時計を止めたこの試験では、組み替えの後に盤を初めて撮る 1 枚だけが遅い（#769 の測り: 2 枚目以降の平均 65ms に対し 570ms・まれに 5 秒台。canvas の大きさは前後で同じ。遅い間に rAF は 0・long task の中のスクリプトは空で、撮影の合成の経路で時間がかかっている。時計を止めない実時間では 1 枚目から 82〜91ms）。
    // 一致の確かめの 3 秒の中にその 1 枚を入れないよう、先に撮って捨てる（撮影の経路が温まるのを待つ。「2 回の撮影が一致」と 3 秒の約束は変えない）
    await shootBoard(page);
    await expect
      .poll(async () => (await shootBoard(page)).equals(await shootBoard(page)), { message: '組み替えの後、絵が落ち着く', timeout: 3_000 })
      .toBe(true);
    await expectBoardStill(page, 1_500);

    // Then: 描画器は作り直されていない（盤が出たときに作った文脈のまま、新しく作られず、失われていない）
    const contexts = await liveWebglContexts(page);
    expect(contexts.total, '文脈を作り直していない').toBe(created.total);
    expect(contexts.live, '文脈は失われていない').toBe(1);
  });
});

/**
 * @requirements #725 設計 §4.5・#316（どの幅でも横にはみ出さず、押せる操作は 44px 以上で重ならない）
 */
test.describe('3D の舞台はどの幅でも、横にはみ出さない', () => {
  test('Given 3D が出ている / When 320・768・1280・1920 で測る / Then 盤は画面の内に収まり canvas は盤と同じ大きさで、切り替えは 44px 以上で盤と重ならない', async ({
    page,
  }) => {
    // Given
    await createRoomAndOpenDice(page, NAME_A);
    await roll(page, '2D6');
    await settledEntry(page);
    await expectStage3d(page);

    // When / Then: 幅ごとに、盤と canvas の箱が画面の横の範囲に収まり、ページが横に溢れず、
    // 見た目の選択（`select`。#769 から式を組む枠の中）の箱は 44px 以上で、開いた枠の中に収まる（枠は盤の上に重ねて開くので、盤とは重ならない確かめではなく枠の中の確かめにした）
    const panel = await openPanel(page);
    const toggleLabel = qualityToggle(page);
    // 軽い表示は、行の全体（ラベル）が押せる
    const liteLabel = panel.locator('label', { has: liteToggle(page) });
    for (const width of [320, 768, 1280, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      // 枠は中でスクロールする。見た目の選択を枠の中で見える所へ寄せてから測る
      await toggleLabel.scrollIntoViewIfNeeded();
      await expect
        .poll(
          async () => {
            const [board, canvas, label, lite, check, scrollWidth, frame, numerals] = await Promise.all([
              stageBoard(page).boundingBox(),
              stageCanvas(page).boundingBox(),
              toggleLabel.boundingBox(),
              liteLabel.boundingBox(),
              liteToggle(page).boundingBox(),
              page.evaluate(() => document.documentElement.scrollWidth),
              panel.boundingBox(),
              numeralsSelect(page).boundingBox(),
            ]);
            if (board === null || canvas === null || label === null || lite === null || check === null || frame === null || numerals === null) return 'no-box';
            if (numerals.height < 44 - 0.05) return `numerals-small ${numerals.height}`;
            if (numerals.x < frame.x - 0.5 || numerals.x + numerals.width > frame.x + frame.width + 0.5) return `numerals-out ${numerals.x} ${numerals.width}`;
            if (scrollWidth > width) return `page-overflow ${scrollWidth}>${width}`;
            if (board.x < -0.5 || board.x + board.width > width + 0.5) return `board-out ${board.x} ${board.width}`;
            if (Math.abs(canvas.width - board.width) > 1 || Math.abs(canvas.height - board.height) > 1) return `canvas-size ${canvas.width}x${canvas.height} board ${board.width}x${board.height}`;
            if (board.height <= 100) return `board-small ${board.height}`;
            if (label.height < 44 - 0.05) return `toggle-small ${label.height}`;
            if (lite.height < 44 - 0.05) return `lite-small ${lite.height}`;
            // チェックは字と同じ行（部品の `label` の縦積みのままだと、字の上に乗る）
            if (Math.abs(check.y + check.height / 2 - (lite.y + lite.height / 2)) > 2) return `lite-stacked ${check.y} ${check.height} ${lite.y} ${lite.height}`;
            if (lite.x < -0.5 || lite.x + lite.width > width + 0.5) return `lite-out ${lite.x} ${lite.width}`;
            if (label.y < frame.y - 0.5 || label.y + label.height > frame.y + frame.height + 0.5) return `toggle-out-of-panel ${label.y} ${label.height} ${frame.y} ${frame.height}`;
            if (label.x < -0.5 || label.x + label.width > width + 0.5) return `toggle-out ${label.x} ${label.width}`;
            return 'ok';
          },
          { message: `${width}px で舞台と切り替えが収まる`, timeout: 5_000 },
        )
        .toBe('ok');
    }
  });
});

/**
 * @requirements #725 設計 §12.2 の改定（2026-12-06・利用者の決め: 広い幅は盤を左に大きく・入力を右の列に・ログを下に置く）・
 * `docs/adr/0025`（64rem 以上）・§12.3（入力と盤を画面から押し出さない）
 */
test.describe('広い幅では盤が左・入力が右の列・ログが下に並び、盤の箱は CSS が決めて 3D がそれに追従する', () => {
  /** canvas の描画の大きさ（属性）と、見えている箱の大きさの比。箱が変わっても、この比は変わらない。 */
  const bufferRatio = async (page: Page): Promise<number> => {
    const [box, attributes] = await Promise.all([
      stageCanvas(page).boundingBox(),
      // Worker の `OffscreenCanvas` の大きさは DOM の `width` 属性に出ない（移した canvas は 300×150 のまま）。生きた文脈の描画の大きさから読む
      liveDrawingBuffer(page),
    ]);
    if (box === null) throw new Error('canvas の箱が測れない');
    expect(attributes.height / box.height, '描画の縦横の比が箱と同じ').toBeCloseTo(attributes.width / box.width, 1);
    return attributes.width / box.width;
  };

  for (const renderer of ['worker', 'main'] as const) {
  test(`Given 振った後（${renderer} で描く） / When 1280×800・1920×1080・1024×768 で見る / Then 盤は入力の左に並んで画面の中に収まり、ログは下の段。canvas は盤の箱を満たし、描画の大きさは箱に追従する`, async ({ page }) => {
    // Given: 描画の大きさは、覚えた文脈（Worker の中の文脈）から読む。main は Worker で描けない端末（主スレッドの描画器でも同じ追従を確かめる。ADR 0044 の影響）
    await trackWebglContexts(page);
    if (renderer === 'main') await removeTransferControl(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await createRoomAndOpenDice(page, NAME_A);
    await roll(page, '2D6');
    await settledEntry(page);
    await expectStage3d(page);

    // When / Then
    let firstRatio: number | null = null;
    let lastWidth = 0;
    for (const [width, height] of [
      [1280, 800],
      [1920, 1080],
      [1024, 768],
    ] as const) {
      await page.setViewportSize({ width, height });
      const label = `${width}×${height}`;
      await expect(stageBoard(page), `${label}: 盤の全体が画面の中`).toBeInViewport({ ratio: 1 });
      await expect(rollButton(page), `${label}: 振る`).toBeInViewport({ ratio: 1 });
      expect(await page.evaluate(() => window.scrollY), `${label}: スクロールしていない`).toBe(0);
      const boxes = await layoutBoxes(page);
      expectBoardBesideForm(boxes, label);
      expect(boxes.board.bottom, `${label}: 盤の下端が画面の中`).toBeLessThanOrEqual(height);
      expect(boxes.board.right - boxes.board.left, `${label}: 盤の幅が小さすぎない`).toBeGreaterThanOrEqual(340);
      expect(boxes.board.bottom - boxes.board.top, `${label}: 盤の高さが小さすぎない`).toBeGreaterThanOrEqual(440);

      // canvas は盤の箱を満たし、描画の大きさは箱に追従する（箱が変わっても描画の比は変わらない）
      await expect
        .poll(async () => {
          const [board, canvas] = await Promise.all([stageBoard(page).boundingBox(), stageCanvas(page).boundingBox()]);
          if (board === null || canvas === null) return 'no-box';
          return Math.abs(canvas.width - board.width) <= 1 && Math.abs(canvas.height - board.height) <= 1 ? 'ok' : `canvas ${canvas.width}x${canvas.height} board ${board.width}x${board.height}`;
        }, { message: `${label}: canvas が盤の箱を満たす` })
        .toBe('ok');
      const ratio = await bufferRatio(page);
      firstRatio ??= ratio;
      expect(ratio, `${label}: 描画の大きさが箱に追従している`).toBeCloseTo(firstRatio, 1);
      expect(boxes.board.right - boxes.board.left, `${label}: 幅ごとに盤の箱の大きさが違う（測り方が空振りしていない）`).not.toBe(lastWidth);
      lastWidth = boxes.board.right - boxes.board.left;
    }
    expect(await stageRenderer(page), `最後まで ${renderer} で描いている`).toBe(renderer);
  });
  }

  test('Given 画面の高さを変える / When 1280 の幅で 600・800・900 の高さにする / Then 盤の箱は高さに合わせて大きさを変え（下限と上限の中）、入力と同じ高さで、ログと重ならない', async ({ page }) => {
    // Given
    await page.setViewportSize({ width: 1280, height: 800 });
    await createRoomAndOpenDice(page, NAME_A);
    await roll(page, '2D6');
    await settledEntry(page);
    await expectStage3d(page);

    // When / Then
    const heights: number[] = [];
    const boardTops: number[] = [];
    for (const height of [600, 800, 900]) {
      await page.setViewportSize({ width: 1280, height });
      const boxes = await layoutBoxes(page);
      expectBoardBesideForm(boxes, `1280×${height}`);
      heights.push(boxes.board.bottom - boxes.board.top);
      boardTops.push(boxes.board.top);
      // 描画も箱に追従する
      await expect
        .poll(async () => {
          const [board, canvas] = await Promise.all([stageBoard(page).boundingBox(), stageCanvas(page).boundingBox()]);
          return board === null || canvas === null ? 'no-box' : Math.abs(canvas.height - board.height) <= 1 ? 'ok' : `${canvas.height} ${board.height}`;
        })
        .toBe('ok');
      // 画面の高さが十分なら、入力の「振る」も盤も画面の中。低い画面（600）は下限で止まり、ページがスクロールする
      if (height >= 800) await expect(rollButton(page), `1280×${height}: 振る`).toBeInViewport({ ratio: 1 });
    }
    expect(heights[1], '低い画面より高い画面のほうが盤が高い').toBeGreaterThan(heights[0] ?? Number.POSITIVE_INFINITY);
    expect(heights[2], '高い画面ほど盤が高い（#769 で盤の上限 42rem を外し、残りの高さを使い切る）').toBeGreaterThan(heights[1] ?? Number.POSITIVE_INFINITY);
    // 盤の高さは「画面の高さ − 盤の上端（見出しの下）」で縛る（恒真の `≤ 900` でなく）: 下端は画面を越えず、800 以上は下の余白（器の下の余白）を引いた分を使い切る。600 は下限で止まるので、越えないことだけを見る
    for (const [index, height] of [600, 800, 900].entries()) {
      const room = height - (boardTops[index] ?? 0);
      expect(heights[index] ?? 0, `1280×${height}: 盤は画面の下端を越えない（残り ${Math.round(room)}px）`).toBeLessThanOrEqual(height >= 800 ? room : Number.POSITIVE_INFINITY);
      if (height >= 800) expect(heights[index] ?? 0, `1280×${height}: 盤は残りの高さから下の余白（3rem 以内）を引いた分を使い切る`).toBeGreaterThanOrEqual(room - 48);
    }
  });

  test('Given ノート PC のブラウザの高さ / When 1366×768・1366×650・1280×650・1440×700・1280×720・1280×640 と、守らない 1280×600 で振った後を見る / Then 640 以上はスクロールせず盤の全体と「振る」が画面の中。600 は、盤と入力が重ならず・横に溢れず、ページのスクロールで盤の全体と「振る」に届く', async ({ page }) => {
    // Given
    await page.setViewportSize({ width: 1366, height: 650 });
    await createRoomAndOpenDice(page, NAME_A);
    await roll(page, '2D6');
    await settledEntry(page);
    await expectStage3d(page);

    // When / Then
    for (const [width, height] of [
      [1366, 650],
      [1280, 650],
      [1440, 700],
      [1280, 720],
      [1280, 640],
      [1366, 768],
      [1024, 768],
      [1280, 800],
      [1280, 600],
    ] as const) {
      await page.setViewportSize({ width, height });
      const label = `${width}×${height}`;
      const boxes = await layoutBoxes(page);
      expectBoardBesideForm(boxes, label);
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), { message: `${label}: 横スクロールが出ない` }).toBeLessThanOrEqual(0);
      if (height >= 640) {
        // 守る高さ（設計 §12.9）: 盤と「振る」が、スクロールなしで画面の中
        await expect(stageBoard(page), `${label}: 盤の全体が画面の中`).toBeInViewport({ ratio: 1 });
        await expect(rollButton(page), `${label}: 振る`).toBeInViewport({ ratio: 1 });
        expect(await page.evaluate(() => window.scrollY), `${label}: スクロールしていない`).toBe(0);
        // 低い高さでも盤は小さくなりすぎない（盤の箱の高さの下限 22rem）
        expect(boxes.board.bottom - boxes.board.top, `${label}: 盤の高さが小さすぎない`).toBeGreaterThanOrEqual(22 * 16);
      } else {
        // 守らない高さ（640 未満。入力の列の最小の高さは見出しと招待の行の下に収まらない）: ページがスクロールして、盤の全体にも「振る」にも届く
        await stageBoard(page).scrollIntoViewIfNeeded();
        await expect(stageBoard(page), `${label}: スクロールすれば盤の全体が見える`).toBeInViewport({ ratio: 0.99 });
        await rollButton(page).scrollIntoViewIfNeeded();
        await expect(rollButton(page), `${label}: スクロールすれば「振る」が見える`).toBeInViewport({ ratio: 0.99 });
        await page.evaluate(() => window.scrollTo(0, 0));
      }
    }
  });

  test('Given 振った後 / When 幅の境（1025・1024・1023）で見る / Then 横スクロールが出ず、1024 以上は盤が入力の左に並び、1023 は 盤 → 入力 → ログの 1 列に積む', async ({ page }) => {
    // Given
    await page.setViewportSize({ width: 1280, height: 800 });
    await createRoomAndOpenDice(page, NAME_A);
    await roll(page, '2D6');
    await settledEntry(page);
    await expectStage3d(page);

    // When / Then
    for (const width of [1025, 1024, 1023]) {
      await page.setViewportSize({ width, height: 800 });
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), { message: `${width}: 横スクロールが出ない` }).toBeLessThanOrEqual(0);
      const boxes = await layoutBoxes(page);
      if (width >= 1024) {
        expectBoardBesideForm(boxes, `${width}`);
      } else {
        // 積む幅: 盤の区画 → 入力 → ログの順に縦に並ぶ（見た目の順。DOM の順は 入力 → 盤 → ログ のまま）
        expect(boxes.rail.top, `${width}: 手元は盤の下`).toBeGreaterThanOrEqual(boxes.area.bottom - 0.5);
        expect(boxes.rail.bottom, `${width}: 手元は式と「振る」を含む`).toBeGreaterThanOrEqual(boxes.form.bottom - 0.5);
      }
    }
  });

  test('Given 4 人が同じルーム / When 4 人が振って盤が 4 つになる / Then 盤の箱は 1 人のときと同じ位置と大きさで、4 つの名前は同じ箱の中に割れる', async ({ page, openPeer }) => {
    // Given: 見る画面（A）の時計だけを止める（4 つの盤が実時間に頼らず出たまま残る）
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.clock.install();
    const inviteUrl = await createRoomAndOpenDice(page, NAME_A);
    const peers = [];
    for (const [label, name] of [['stage-b', NAME_B], ['stage-c', NAME_C], ['stage-d', NAME_D]] as const) {
      const peer = await openPeer(label);
      await joinRoomAndOpenDice(peer.page, inviteUrl, name);
      peers.push(peer.page);
    }
    await expectStage3d(page);
    await pauseClockNow(page);
    const alone = await layoutBoxes(page);

    // When
    await notationInput(page).fill('2D6');
    await Promise.all([pressUnderFrozenClock(rollButton(page)), ...peers.map((peer) => roll(peer, '2D6'))]);
    await expect(stageNames(page)).toHaveCount(4);
    await expect(stageRoot(page)).toHaveAttribute('data-layout', 'quad');

    // Then: 盤・盤の区画・入力・ログの上端が、1 人のときと同じ
    const quad = await layoutBoxes(page);
    expectSameBox(quad.board, alone.board, '盤の箱');
    expectSameBox(quad.area, alone.area, '盤の区画');
    expectSameBox(quad.form, alone.form, '入力');
    expectSameBox(quad.rail, alone.rail, '手元');
    // 4 つの名前は、その同じ箱の中（左右 2 列・上下 2 段）に収まる
    const names = await stageNames(page).evaluateAll((elements) =>
      elements.map((element) => {
        const rect = element.getBoundingClientRect();
        return { left: rect.left + window.scrollX, top: rect.top + window.scrollY, right: rect.right + window.scrollX, bottom: rect.bottom + window.scrollY };
      }),
    );
    expect(names).toHaveLength(4);
    for (const name of names) {
      expect(name.left, '名前が盤の左に出ない').toBeGreaterThanOrEqual(quad.board.left - 0.5);
      expect(name.right, '名前が盤の右に出ない').toBeLessThanOrEqual(quad.board.right + 0.5);
      expect(name.bottom, '名前が盤の下に出ない').toBeLessThanOrEqual(quad.board.bottom + 0.5);
    }
    expect(new Set(names.map((name) => Math.round(name.top))).size, '名前は 2 段').toBe(2);
  });
});

/**
 * @requirements #725 設計 §4.7（数字の盤へ退く）・§12.2 の改定・§12.3（入力と盤を画面から押し出さない）
 */
test.describe('数字の盤でも、広い幅の段組みは同じで、入力と「振る」は画面の中にあり、振っても入力やログは動かない', () => {
  /** 数字の盤で開いた画面を 1280×800 で測る。振る前と振った後で、入力・盤の区画・ログの上端が動かない。 */
  const expectNumbersLayoutStable = async (page: Page): Promise<void> => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await createRoomAndOpenDice(page, NAME_A);
    await expectNumbersOnly(page);
    const before = await layoutBoxes(page);
    expectBoardBesideForm(before, '振る前');
    // 振る前は、広い幅でも 3D の空の盤と同じ（床と縁の箱が区画を満たし、その中に「まだ振られていません」）
    await expect(visibleBoard(page)).toContainText(STAGE_EMPTY_TEXT);
    const emptyStyle = await visibleBoard(page).evaluate((element) => {
      const style = getComputedStyle(element);
      return { background: style.backgroundColor, borderWidth: style.borderTopWidth };
    });
    expect(emptyStyle.background, '空の数字の盤に床の色がある').not.toBe('rgba(0, 0, 0, 0)');
    expect(emptyStyle.borderWidth, '空の数字の盤に縁がある').not.toBe('0px');
    expect(before.board.bottom - before.board.top, '空の数字の盤は 3D の空の盤と同じ大きさ（高さ）').toBeGreaterThanOrEqual(440);
    expect(before.board.right - before.board.left, '空の数字の盤は 3D の空の盤と同じ大きさ（幅）').toBeGreaterThanOrEqual(340);
    await expect(notationInput(page)).toBeInViewport({ ratio: 1 });
    await expect(rollButton(page)).toBeInViewport({ ratio: 1 });
    await expect(visibleBoard(page)).toBeInViewport({ ratio: 1 });

    await roll(page, '2D6');
    const reading = await settledEntry(page);
    await expectNumbersValues(page, reading.values);
    const after = await layoutBoxes(page);
    expectBoardBesideForm(after, '振った後');
    expect(await page.evaluate(() => window.scrollY), 'スクロールしていない').toBe(0);
    await expect(notationInput(page)).toBeInViewport({ ratio: 1 });
    await expect(rollButton(page)).toBeInViewport({ ratio: 1 });
    await expect(visibleBoard(page)).toBeInViewport({ ratio: 1 });
    // 数字の盤の高さは札の数で変わる（下端は見ない）。左・上・右は動かない
    expectSameBox(after.board, before.board, '数字の盤', 0.5, ['left', 'top', 'right']);
    expectSameBox(after.area, before.area, '盤の区画');
    expectSameBox(after.form, before.form, '入力');
    expectSameBox(after.rail, before.rail, '手元');
  };

  test.describe('動きを減らす設定', () => {
    test.use({ reducedMotion: 'reduce' });

    test('Given 動きを減らす設定 / When 開いて振る / Then 数字の盤が盤の区画の左上に出て、入力と「振る」は画面の中。振っても入力・盤の区画・ログは動かない', async ({ page }) => {
      await expectNumbersLayoutStable(page);
    });
  });

  test('Given getContext(webgl2) が null を返す / When 開いて振る / Then 数字の盤が同じ位置に出て、入力と「振る」は画面の中。振っても入力・盤の区画・ログは動かない', async ({ page }) => {
    // Given: WebGL2 を取れない端末（文書の読み込みより前に差し替える）
    await denyWebgl2(page);

    // When / Then
    await expectNumbersLayoutStable(page);
  });
});

/**
 * @requirements #725 設計 §4.7（数字の盤へ退く）・§12.7（4 人の区画）・§12.9（広い幅の区画は決まった高さを持つ）
 */
test.describe('数字の盤に盤の上限（10 個）まで振っても、盤は区画の中に収まり、入力とログに重ならない', () => {
  test.use({ reducedMotion: 'reduce' });

  // 盤に出せるダイスは全部で 10 個まで（`MAX_STAGE_DICE`。2026-12-07 に 20 個から）。1 人 × 10 個（single）・2 人 × 5 個（pair）・4 人 × 2 個（quad）を、広い幅の下限（1024）と 1280 で見る。
  // 1 人が 10 個を振ると、盤はその 1 人だけになる（`MAX_STAGE_DICE` に届くので、別の人の振りは盤に入らない）
  for (const { players, dice, layout, width, height, overflows, text200 = false } of [
    { players: 1, dice: 10, layout: 'single', width: 1280, height: 800, overflows: false },
    { players: 1, dice: 10, layout: 'single', width: 1024, height: 768, overflows: false },
    { players: 2, dice: 5, layout: 'pair', width: 1280, height: 800, overflows: false },
    { players: 2, dice: 5, layout: 'pair', width: 1024, height: 768, overflows: false },
    { players: 4, dice: 2, layout: 'quad', width: 1024, height: 768, overflows: false },
    // 低い画面（区画の高さの下限 31.5rem）。2 人 × 5 個だけが区画（492px）より高くなる（実測: 中身 528px）。ここだけ中のスクロールで届く
    { players: 1, dice: 10, layout: 'single', width: 1024, height: 640, overflows: false },
    // #769: 盤の札が区画に合わせて縮み、2 人 × 5 個は通常の字の大きさでは最小の区画（1024×560）でも収まる。
    // はみ出して中でスクロールする場面は、文字を 200% にしたとき（札が rem で大きくなる。盤の区画は変わらない）に作る（下の `overflows: true` の分岐。#769 レビュー 7）
    { players: 2, dice: 5, layout: 'pair', width: 1024, height: 640, overflows: false },
    { players: 2, dice: 5, layout: 'pair', width: 1024, height: 560, overflows: false },
    { players: 4, dice: 2, layout: 'quad', width: 1024, height: 640, overflows: false },
    { players: 2, dice: 5, layout: 'pair', width: 1280, height: 800, overflows: true, text200: true },
    { players: 4, dice: 2, layout: 'quad', width: 1280, height: 800, overflows: true, text200: true },
  ] as const) {
  test(`Given 動きを減らす設定の ${players} 人${text200 ? '・文字 200%' : ''} / When ${width}×${height} で ${players} 人が ${dice}D6 を振る / Then 数字の盤の箱は区画からはみ出さず（中身が高ければ盤の中で最後の札まで届き）、ログと入力に重ならず、振る前と区画の大きさが同じ`, async ({ page, openPeer }) => {
    // Given
    // 見る画面（A）の時計だけを止める（盤が実時間に頼らず出たまま残る。3D の 4 人の場面と同じ）
    await page.setViewportSize({ width, height });
    await page.clock.install();
    const inviteUrl = await createRoomAndOpenDice(page, NAME_A);
    if (text200) await page.evaluate(() => void (document.documentElement.style.fontSize = '200%'));
    const peers = [];
    for (const [label, name] of ([['stage-b', NAME_B], ['stage-c', NAME_C], ['stage-d', NAME_D]] as const).slice(0, players - 1)) {
      const peer = await openPeer(label);
      await joinRoomAndOpenDice(peer.page, inviteUrl, name);
      peers.push(peer.page);
    }
    await expectNumbersOnly(page);
    // 知らせ（#898）は盤の中の 1 行を取る。札が区画に収まるかは、閉じた後の盤で見る（出ている間の盤は「知らせは盤の箱を変えずに出て、閉じられる」が見る）
    await closeStageNote(page);
    await pauseClockNow(page);
    const before = await layoutBoxes(page);

    // When: 止めた時計の上では `click()` が固まりうるので、A の押す操作は `pressUnderFrozenClock`（有効か・覆われていないかを見て、本物のマウスで押す）で行う
    await notationInput(page).fill(`${dice}D6`);
    await Promise.all([pressUnderFrozenClock(rollButton(page)), ...peers.map((peer) => roll(peer, `${dice}D6`))]);
    await expect(visibleBoard(page)).toHaveAttribute('data-layout', layout);
    // `data-layout=quad` は盤が 3 つ以上で付くので、4 人目の盤が出る前に測りうる。盤の数が人数に揃うのを待つ
    await expect(visibleBoard(page).locator('.dice-tray')).toHaveCount(players);

    // Then
    const after = await layoutBoxes(page);
    expectBoardBesideForm(after, `${players} 人 × ${dice} 個`);
    expectSameBox(after.area, before.area, '盤の区画');
    expectSameBox(after.form, before.form, '入力');
    expectSameBox(after.rail, before.rail, '手元');
    const board = await visibleBoard(page).evaluate((element) => {
      const rect = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      const trays = [...element.querySelectorAll('.dice-tray')].map((tray) => tray.getBoundingClientRect().bottom + window.scrollY);
      return { bottom: rect.bottom + window.scrollY, scrollHeight: element.scrollHeight, clientHeight: element.clientHeight, overflowY: style.overflowY, trays };
    });
    expect(board.trays).toHaveLength(players);
    expect(after.board.bottom, '盤の箱が区画の下端を越えない').toBeLessThanOrEqual(after.area.bottom + 0.5);
    expect(['auto', 'scroll'], '盤は縦にスクロールできる').toContain(board.overflowY);
    if (overflows) {
      // はみ出す場面（測り方が空振りしていない確かめ）。はみ出す札は盤の中のスクロールで最後の札まで届く（切り捨てず、外へ溢れない）
      expect(board.scrollHeight, `${players} 人 × ${dice} 個（${width}×${height}）: 札が区画より高い`).toBeGreaterThan(board.clientHeight);
      await expect(numbersValues(page).last(), 'スクロール前は最後の札が見えない').not.toBeInViewport({ ratio: 1 });
      await visibleBoard(page).evaluate((element) => element.scrollTo(0, element.scrollHeight));
      await expect(numbersValues(page).last()).toBeInViewport({ ratio: 1 });
    } else {
      // はみ出さない場面。スクロールせずに、最後の札まで区画の中に収まる
      expect(board.scrollHeight, `${players} 人 × ${dice} 個（${width}×${height}）: 盤の中身が区画に収まる`).toBeLessThanOrEqual(board.clientHeight);
      await expect(numbersValues(page).last(), 'スクロールしなくても最後の札が見える').toBeInViewport({ ratio: 1 });
    }
  });
  }
});

/**
 * @requirements #725 設計 §4.7（数字の盤へ退く・盤が 1 つも無いときは空の盤を描く）・§12.9（広い幅の区画は決まった高さを持つ）
 *
 * 動きを減らす設定では、共通の reset が全要素の遷移の長さを 0.01ms にする。数字の盤が値の遷移を切っていないと、空の盤（床・縁・内側の余白）から
 * 札へ替わったフレームに内側の余白と床の色が残り、区画の決まった高さより中身が高くなる（#743: 1024×640 の 4 人 × 2 個で 492px の盤に 493px）。
 * フレームの間に測ると揺れるので、札が入った DOM の変化と同じタスク（MutationObserver の呼び戻し）で盤の箱を読み、決め打ちで見る。
 */
test.describe('数字の盤は、空の盤から札へ替わったその瞬間から、空の盤の余白と床を残さない', () => {
  test.use({ reducedMotion: 'reduce' });

  test('Given 動きを減らす設定の 1024×640 で空の数字の盤 / When 2D6 を振って札が入る / Then 札が入った DOM の変化と同じタスクで、盤の内側の余白は 0・床の色は無く・遷移は 1 つも走らず、中身は盤に収まる', async ({ page }) => {
    // Given
    await page.setViewportSize({ width: 1024, height: 640 });
    await createRoomAndOpenDice(page, NAME_A);
    await expectNumbersOnly(page);
    await expect(visibleBoard(page).locator('.dice-hint'), '振る前は空の盤').toHaveCount(1);
    await visibleBoard(page).evaluate((element) => {
      const store = window as unknown as { __diceSwap?: unknown };
      const observer = new MutationObserver(() => {
        if (element.querySelector('.dice-tray') === null) return;
        observer.disconnect();
        const style = getComputedStyle(element);
        store.__diceSwap = {
          paddingTop: style.paddingTop,
          paddingBottom: style.paddingBottom,
          background: style.backgroundColor,
          transitions: element.getAnimations().length,
          fits: element.scrollHeight <= element.clientHeight,
        };
      });
      observer.observe(element, { childList: true });
    });

    // When
    await roll(page, '2D6');
    await expect(visibleBoard(page).locator('.dice-tray')).toHaveCount(1);

    // Then
    const swap = await page.evaluate(() => (window as unknown as { __diceSwap?: unknown }).__diceSwap);
    expect(swap, '札が入った瞬間の盤').toEqual({ paddingTop: '0px', paddingBottom: '0px', background: 'rgba(0, 0, 0, 0)', transitions: 0, fits: true });
  });
});

/**
 * 積む幅（64rem 未満）の最初の画面: ページの先頭のまま、盤の全体・入力の先頭（よく使う式）・下端の「振る」が画面の中にあり、
 * 見た目の順は 盤 → 入力 → ログ（DOM の順は 入力 → 盤 → ログ のまま。Tab は DOM の順）。箱を返す。
 */
async function expectFirstScreen(page: Page, label: string): Promise<LayoutBoxes> {
  expect(await page.evaluate(() => window.scrollY), `${label}: スクロールしていない`).toBe(0);
  await expect(visibleBoard(page), `${label}: 盤の全体が画面の中`).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('list', { name: '保存したパターン' }), `${label}: 入力の先頭（保存したパターンの呼び出し）が画面の中`).toBeInViewport({ ratio: 1 });
  await expect(rollButton(page), `${label}: 振る`).toBeInViewport({ ratio: 1 });
  const boxes = await layoutBoxes(page);
  expect(boxes.rail.top, `${label}: 手元は盤の下`).toBeGreaterThanOrEqual(boxes.area.bottom - 0.5);
  expect(boxes.rail.bottom, `${label}: 手元は式と「振る」を含む`).toBeGreaterThanOrEqual(boxes.form.bottom - 0.5);
  return boxes;
}

/**
 * @requirements #725 設計 §12.9 の改定（2026-12-06・積む幅の決め: 盤を入力の上に置き、振った結果をスクロールなしで見せる）・§4.7（盤が 1 つも無いときは空の盤を描く）
 */
test.describe('積む幅では、盤が入力の上にあり、ページの先頭のまま盤・入力の先頭・「振る」が見え、振っても知らせが出ても跳ねない', () => {
  for (const [width, height] of [
    [320, 800],
    [390, 844],
    [768, 1024],
  ] as const) {
    test(`Given ${width}×${height} / When 開いて 2D6 を振る / Then 空の盤が先頭の画面に見え、振った後も先頭のまま盤の中に結果が出て、盤と入力は動かず、知らせが出ても動かない`, async ({ page }) => {
      // Given: 開いた直後（まだ振られていない）。空の盤（床と縁）に文が見え、盤・入力の先頭・「振る」が先頭の画面にある
      await page.setViewportSize({ width, height });
      await createRoomAndOpenDice(page, NAME_A);
      await expectStage3d(page);
      await expectEmptyBoard3d(page);
      const before = await expectFirstScreen(page, '振る前');
      expect(before.board.bottom - before.board.top, '盤の高さが小さすぎない（12rem 以上）').toBeGreaterThanOrEqual(12 * 16 - 1);
      // #769: 盤を大きくする（旧: 画面の半分まで）。式の欄と「振る」が先頭の画面に残る範囲（下の `expectFirstScreen` が見る）で、7 割まで。
      // レビュー 1 回目 6 で下端の帯を 165px → 102px に詰めたので、768×1024 の盤の区画は 6 割（614px）から 65%（664px）になった
      expect(before.board.bottom - before.board.top, '盤の高さが画面の 7 割を越えない').toBeLessThanOrEqual(height * 0.7);
      expect(before.board.right - before.board.left, '盤は列いっぱいの幅').toBeGreaterThanOrEqual(width - 2 * 48);

      // When: 先頭のまま（ページを動かさず）札を 1 回押して振る
      await pressInPlace(page, presetButton(page, '2D6'));
      const reading = await settledEntry(page);

      // Then: 盤の中に結果（3D の canvas と盤の名前。読み上げの数字の盤はログと同じ出目）が出て、空の盤の箱と字は消える
      await expectNumbersValues(page, reading.values);
      await expect(stageNames(page)).toHaveCount(1);
      await expect(stageBoard(page)).not.toHaveClass(/dice-stage3d-board--empty/);
      await expect(page.locator('.dice-stage3d-empty')).toHaveCount(0);
      await expect(stageCanvas(page)).toBeInViewport({ ratio: 1 });
      const after = await expectFirstScreen(page, '振った後');
      // 盤と入力は跳ねない（入力の下端は、振る前の確かめが出て伸びる）
      expectSameBox(after.board, before.board, '盤');
      expectSameBox(after.area, before.area, '盤の区画');
      expectSameBox(after.form, before.form, '入力', 0.5, ['left', 'top', 'right']);

      // 知らせの出入りでも動かない（読めない式を入れて欄を離れると、知らせの置き場に誤りが出る）
      // #769: 読めない式の知らせは、欄を離れたときでなく「振る」を押したときに出る
      await notationInput(page).fill('zzz');
      await rollNow(page);
      await expect(page.getByRole('alert')).toBeVisible();
      await page.evaluate(() => window.scrollTo(0, 0));
      const noticed = await layoutBoxes(page);
      expectSameBox(noticed.board, before.board, '知らせが出た後の盤');
      expectSameBox(noticed.form, before.form, '知らせが出た後の入力', 0.5, ['left', 'top', 'right']);
      await expect(rollButton(page), '知らせが出た後の「振る」').toBeInViewport({ ratio: 1 });
    });
  }
});

/**
 * @requirements #725 設計 §12.9 の改定（2026-12-06・積む幅の決め）・§4.7（数字の盤へ退く）
 */
test.describe('数字の盤でも、積む幅の盤は入力の上にあり、先頭のまま見え、振っても入力は動かない', () => {
  const expectNumbersNarrowStable = async (page: Page, width: number, height: number): Promise<void> => {
    await page.setViewportSize({ width, height });
    await createRoomAndOpenDice(page, NAME_A);
    await expectNumbersOnly(page);
    const before = await expectFirstScreen(page, '振る前');
    // 数字の盤も、3D の盤と同じ最低の高さを持つ（3D の塊が届く前後・数字へ退いた前後で、入力の位置が跳ねない）
    expect(before.board.bottom - before.board.top, '数字の盤の高さが 12rem 以上').toBeGreaterThanOrEqual(12 * 16 - 1);
    // 振る前は、3D の空の盤と同じ床と縁の箱の中に「まだ振られていません」が出る（空白に見えない）
    await expect(visibleBoard(page)).toContainText(STAGE_EMPTY_TEXT);
    const background = await visibleBoard(page).evaluate((element) => getComputedStyle(element).backgroundColor);
    expect(background, '空の数字の盤に床の色がある').not.toBe('rgba(0, 0, 0, 0)');
    await pressInPlace(page, presetButton(page, '2D6'));
    const reading = await settledEntry(page);
    await expectNumbersValues(page, reading.values);
    const after = await expectFirstScreen(page, '振った後');
    expectSameBox(after.board, before.board, '数字の盤');
    expectSameBox(after.area, before.area, '盤の区画');
    expectSameBox(after.form, before.form, '入力', 0.5, ['left', 'top', 'right']);
  };

  test.describe('動きを減らす設定', () => {
    test.use({ reducedMotion: 'reduce' });

    test('Given 動きを減らす設定の 320×800 / When 開いて 2D6 を振る / Then 数字の盤が入力の上で先頭のまま見え、入力は動かない', async ({ page }) => {
      await expectNumbersNarrowStable(page, 320, 800);
    });
  });

  test('Given getContext(webgl2) が null の 390×844 / When 開いて 2D6 を振る / Then 数字の盤が入力の上で先頭のまま見え、入力は動かない', async ({ page }) => {
    await denyWebgl2(page);
    await expectNumbersNarrowStable(page, 390, 844);
  });

  /**
   * @requirements #785（WebGL2 が取れない端末は、3D の舞台が文脈を作れないと分かった後に理由の一言が出る。出る前後で盤の箱は動かない）
   */
  for (const [width, height] of [
    [390, 844],
    [1280, 800],
  ] as const) {
    test(`Given getContext(webgl2) が null の ${width}×${height} / When 開く / Then 理由の一言が出る前後（3D の舞台から数字の盤へ替わる間）で、見える盤の箱と盤の区画の箱は 1 通りのまま`, async ({ page }) => {
      await denyWebgl2(page);
      await page.addInitScript((noteText) => {
        // 毎フレーム、見える盤と盤の区画の箱（と、一言が出ているか）を控える
        const seen = { board: new Set<string>(), area: new Set<string>(), withNote: 0, withoutNote: 0 };
        (window as unknown as { __boxes: typeof seen }).__boxes = seen;
        const box = (el: Element | null): string | null => {
          if (el === null) return null;
          const r = el.getBoundingClientRect();
          return `${String(Math.round(r.width))}×${String(Math.round(r.height))}`;
        };
        const tick = (): void => {
          const area = document.querySelector('.dice-stage-area');
          const board = document.querySelector('.dice-stage-area > .dice-stage3d > .dice-stage3d-board, .dice-stage-area > .dice-stage');
          const a = box(area);
          const b = box(board);
          if (a !== null) seen.area.add(a);
          if (b !== null) seen.board.add(b);
          if (area !== null) {
            // 一言の置き場（盤の中か外か）に依らず、盤の区画の中に字が出ているかで数える
            if ((area.textContent ?? '').includes(noteText)) seen.withNote += 1;
            else seen.withoutNote += 1;
          }
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }, FALLBACK_NOTE.webgl2);
      await page.setViewportSize({ width, height });
      await createRoomAndOpenDice(page, NAME_A);
      await expect(fallbackNote(page, FALLBACK_NOTE.webgl2)).toBeVisible();
      await expectNumbersOnly(page);
      await page.waitForTimeout(500);
      const seen = await page.evaluate(() => {
        const s = (window as unknown as { __boxes: { board: Set<string>; area: Set<string>; withNote: number; withoutNote: number } }).__boxes;
        return { board: [...s.board], area: [...s.area], withNote: s.withNote, withoutNote: s.withoutNote };
      });
      // 一言が出る前（3D の舞台か、読み込み中の数字の盤）の框も、出た後の框も、見ている（比べる相手が無いまま緑にならない）
      expect(seen.withNote, '一言が出た後の框を見ている').toBeGreaterThan(5);
      expect(seen.withoutNote, '一言が出る前の框を見ている').toBeGreaterThan(0);
      expect(seen.area, '盤の区画の箱は 1 通り').toHaveLength(1);
      expect(seen.board, '見える盤の箱は 1 通り（一言が出ても縮まない）').toHaveLength(1);
    });
  }
});

/**
 * @requirements #725 設計 §12.9 の改定（2026-12-06）・§12.3（入力と盤を画面から押し出さない）・§4.7（盤が 1 つも無いときは空の盤を描く）
 */
test.describe('広い幅では、開いた直後も空の盤が見え、2 つのダイスの項（色の選択と「色ちがいで足す」）が切れずに入力の欄に収まる', () => {
  for (const [width, height] of [
    [1280, 800],
    [1024, 768],
  ] as const) {
    test(`Given ${width}×${height} / When 開いて 2D6 を入れる / Then 空の盤が盤の区画に見え、項の色の選択と「色ちがいで足す」は欄の中に全体が見えて、欄はスクロールしない`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await createRoomAndOpenDice(page, NAME_A);
      await expectStage3d(page);
      await expectEmptyBoard3d(page);
      const empty = await layoutBoxes(page);
      expectBoardBesideForm(empty, '開いた直後');
      expect(empty.board.right - empty.board.left, '空の盤の幅').toBeGreaterThanOrEqual(340);
      expect(empty.board.bottom - empty.board.top, '空の盤の高さ').toBeGreaterThanOrEqual(440);

      await notationInput(page).fill('2D6');
      await openPanel(page);
      const select = termColorSelect(page, 1, '2D6');
      const variant = variantButton(page, 1, '2D6');
      // #769: 項の色は式を組む枠の中（枠は中でスクロールする）。寄せれば、どちらも全体が画面の中に見える
      await select.scrollIntoViewIfNeeded();
      await expect(select, '項の色の選択').toBeInViewport({ ratio: 1 });
      await variant.scrollIntoViewIfNeeded();
      await expect(variant, '「色ちがいで足す」').toBeInViewport({ ratio: 1 });
      const preview = page.locator('.dice-preview');
      const [frame, selectBox, variantBox, scroll] = await Promise.all([
        preview.boundingBox(),
        select.boundingBox(),
        variant.boundingBox(),
        preview.evaluate((element) => ({ scrollHeight: element.scrollHeight, clientHeight: element.clientHeight })),
      ]);
      if (frame === null || selectBox === null || variantBox === null) throw new Error('欄・色の選択・ボタンの箱が測れない');
      expect(selectBox.y, '色の選択の上端は欄の中').toBeGreaterThanOrEqual(frame.y);
      expect(variantBox.y + variantBox.height, '「色ちがいで足す」の下端は欄の中（切れない）').toBeLessThanOrEqual(frame.y + frame.height);
      expect(scroll.scrollHeight, '欄の中身は、スクロールせずに収まる').toBeLessThanOrEqual(scroll.clientHeight);
      // 項を入れても、入力の列の高さは盤の区画と同じまま（「振る」が画面の中にある）
      const filled = await layoutBoxes(page);
      expectBoardBesideForm(filled, '2D6 を入れた後');
      await expect(rollButton(page), '振る').toBeInViewport({ ratio: 1 });
    });
  }
});

/**
 * @requirements #725 設計 §4.7（見た目の選びは端末ごと。wire に乗せない）・利用者の決め（2026-12-07: GPU の弱い人は軽く、強い人はきれいに）
 */
test.describe('見た目の選びはその人の端末だけのもので、ほかの人の画面には効かない', () => {
  test('Given A が「クリスタル」・B が軽い表示 / When A が振る / Then A の舞台はクリスタル・B の舞台は軽いのまま。一方が替えても他方は変わらず、開き直しても各自の選びが残る', async ({
    page,
    openPeer,
    consoleWatcher,
  }) => {
    test.setTimeout(120_000);
    // Given: 2 人が同じルームに入り、それぞれ自分の端末で見た目を選ぶ
    const inviteUrl = await createRoomAndOpenDice(page, NAME_A);
    const peer = await openPeer('stage-b');
    await joinRoomAndOpenDice(peer.page, inviteUrl, NAME_B);
    await expectStage3d(page);
    await expectStage3d(peer.page);
    await openPanel(page);
    await openPanel(peer.page);
    await qualityToggle(page).selectOption('crystal');
    await liteToggle(peer.page).check();
    await expect(stageRoot(page)).toHaveAttribute('data-material', 'crystal');
    await expect(stageRoot(peer.page)).toHaveAttribute('data-lite', 'true');

    // When: A が振る（B の画面にも A の盤が出る）。枠は閉じてから
    await closeSheets(page);
    await closeSheets(peer.page);
    await roll(page, '2D6');
    await settledEntry(page);
    await settledEntry(peer.page);
    await expect(stageNames(peer.page)).toHaveCount(1);

    // Then: 振った後も、A はクリスタル・B は軽い（A が振ったことは B の見た目を変えない）
    await openPanel(page);
    await openPanel(peer.page);
    await expect(stageRoot(page)).toHaveAttribute('data-material', 'crystal');
    await expect(qualityToggle(page)).toHaveValue('crystal');
    await expect(stageRoot(peer.page)).toHaveAttribute('data-lite', 'true');
    await expect(liteToggle(peer.page)).toBeChecked();
    await expect(stageRoot(page)).toHaveAttribute('data-lite', 'false');

    // When: B が軽い表示をやめる
    await liteToggle(peer.page).uncheck();
    await expect(stageRoot(peer.page)).toHaveAttribute('data-lite', 'false');

    // Then: A は変わらない
    await expect(stageRoot(page)).toHaveAttribute('data-material', 'crystal');
    await expect(qualityToggle(page)).toHaveValue('crystal');

    // When: 両方を開き直す
    await page.reload();
    await peer.page.reload();
    await expectStage3d(page);
    await expectStage3d(peer.page);
    await openPanel(page);
    await openPanel(peer.page);

    // Then: それぞれの選びが残る
    await expect(qualityToggle(page)).toHaveValue('crystal');
    await expect(stageRoot(page)).toHaveAttribute('data-material', 'crystal');
    await expect(qualityToggle(peer.page)).toHaveValue('standard');
    await expect(liteToggle(peer.page)).not.toBeChecked();
    await expect(stageRoot(peer.page)).toHaveAttribute('data-material', 'standard');
    for (const watcher of [consoleWatcher, peer.console]) {
      expect(watcher.messages.filter((line) => /content security policy|\bcsp\b/i.test(line)), 'CSP の違反').toEqual([]);
      expect(watcher.errors, 'コンソールのエラー').toEqual([]);
    }
  });

  for (const [material, name] of [['crystal', 'クリスタル'], ['gem', '宝石'], ['metal', '金属'], ['stone', '石'], ['wood', '木'], ['bone', '骨']] as const) {
    test(`Given ${name}で開く / When 3D6 を振る / Then 止まるまで描かれ、CSP の違反もコンソールのエラーも無い（透過の描画・自前の環境・差し込んだ式でも本番と同じ CSP のまま）`, async ({ page, consoleWatcher }) => {
      test.setTimeout(120_000);
      await createRoomAndOpenDice(page, NAME_A);
      await expectStage3d(page);
      await openPanel(page);
      await qualityToggle(page).selectOption(material);
      await expect(stageRoot(page)).toHaveAttribute('data-material', material);
      await closeSheets(page);
      const empty = await shootBoard(page);
      // 3 個目は緑。金属では暗い字の格子になり、主スレッドと Worker の鍵の食い違いも拾う
      await roll(page, '3D6');
      await settledEntry(page);
      await expectStage3d(page);
      expect((await shootBoard(page)).equals(empty), '振った後の盤の絵が、空の盤のまま').toBe(false);
      await expect(fallbackNote(page, FALLBACK_NOTE.contextLost)).toHaveCount(0);
      expect(consoleWatcher.messages.filter((line) => /content security policy|\bcsp\b/i.test(line)), 'CSP の違反').toEqual([]);
      expect(consoleWatcher.errors, 'コンソールのエラー').toEqual([]);
    });
  }
});

/**
 * @requirements #898（数字だけの表示になっていることと理由に気づけるようにする）。知らせは本文と同じ大きさで盤の中に出て、閉じられる。
 * 出ている間も閉じた後も盤の箱は同じ（#785）。閉じたことを次の読み込みまで覚えるのは「動きを減らす」の知らせだけ。
 */
test.describe('知らせは盤の箱を変えずに出て、閉じられる', () => {
  /** 知らせの字と本文（`body`）の、字の大きさ・色・透け */
  const lookOfNote = (page: Page) =>
    page.locator('.dice-stage-note-text').evaluate((element) => {
      const note = getComputedStyle(element);
      const body = getComputedStyle(document.body);
      return { note: [note.fontSize, note.color, note.opacity], body: [body.fontSize, body.color, '1'] };
    });

  for (const { name, note, remembered, before } of [
    { name: '動きを減らす設定', note: FALLBACK_NOTE.reducedMotion, remembered: true, before: (page: Page) => page.emulateMedia({ reducedMotion: 'reduce' }) },
    { name: 'WebGL2 が作れない端末', note: FALLBACK_NOTE.webgl2, remembered: false, before: denyWebgl2 },
  ] as const) {
    for (const [width, height] of [
      [320, 800],
      [1280, 800],
    ] as const) {
      test(`Given ${name}の ${width}×${height} / When 開いて 2D6 を振り、知らせを閉じて開き直す / Then 知らせは本文の大きさと色で出て、閉じる前後で盤の箱は同じ。開き直すと${remembered ? '出ない' : 'また出る'}`, async ({ page }) => {
        // Given
        await before(page);
        await page.setViewportSize({ width, height });
        await createRoomAndOpenDice(page, NAME_A);
        await expectNumbersOnly(page);
        await expect(fallbackNote(page, note)).toBeVisible();

        // When: 振る
        await roll(page, '2D6');
        const reading = await settledEntry(page);
        await expectNumbersValues(page, reading.values);
        await closeSheets(page);
        await page.evaluate(() => window.scrollTo(0, 0));

        // Then: 知らせは本文と同じ大きさ・色で、盤を下へ送らなくても最初の札が見える
        const look = await lookOfNote(page);
        expect(look.note, '知らせの字の大きさ・色・透け').toEqual(look.body);
        await expect(numbersValues(page).first(), '知らせが出ていても札が見える').toBeInViewport({ ratio: 1 });
        const hit = await stageNoteClose(page).boundingBox();
        expect(Math.min(hit?.width ?? 0, hit?.height ?? 0), '閉じるボタンの当たり').toBeGreaterThanOrEqual(44);
        const shown = await layoutBoxes(page);

        // When: 閉じる
        await closeStageNote(page);

        // Then: 盤と区画の箱は同じで、フォーカスは盤にある
        const closed = await layoutBoxes(page);
        expectSameBox(closed.board, shown.board, '盤');
        expectSameBox(closed.area, shown.area, '盤の区画');
        await expect(visibleBoard(page)).toBeFocused();

        // When: 開き直す
        await page.reload();
        await settleStageFirstPaint(page);

        // Then
        await expectNumbersOnly(page);
        await expect(stageNote(page)).toHaveCount(remembered ? 0 : 1);
      });
    }
  }

  test.describe('札が多い盤で、知らせを閉じないまま', () => {
    test.use({ reducedMotion: 'reduce' });

    for (const { players, dice, layout, width, height, text200, overflows } of [
      { players: 2, dice: 5, layout: 'pair', width: 1024, height: 560, text200: false, overflows: false },
      { players: 4, dice: 2, layout: 'quad', width: 1280, height: 800, text200: true, overflows: true },
    ] as const) {
      test(`Given 動きを減らす設定の ${players} 人${text200 ? '・文字 200%' : ''} / When ${width}×${height} で ${players} 人が ${dice}D6 を振り、知らせを閉じる / Then 閉じる前後で盤の箱は同じ。出ている間も最後の札まで盤の中で届き、横にはみ出さない`, async ({ page, openPeer }) => {
        // Given: 見る画面（A）の時計だけを止める（札が実時間に頼らず出たまま残る）
        await page.setViewportSize({ width, height });
        await page.clock.install();
        const inviteUrl = await createRoomAndOpenDice(page, NAME_A);
        if (text200) await page.evaluate(() => void (document.documentElement.style.fontSize = '200%'));
        const peers = [];
        for (const [label, name] of ([['stage-b', NAME_B], ['stage-c', NAME_C], ['stage-d', NAME_D]] as const).slice(0, players - 1)) {
          const peer = await openPeer(label);
          await joinRoomAndOpenDice(peer.page, inviteUrl, name);
          peers.push(peer.page);
        }
        await expectNumbersOnly(page);
        await pauseClockNow(page);

        // When
        await notationInput(page).fill(`${dice}D6`);
        await Promise.all([pressUnderFrozenClock(rollButton(page)), ...peers.map((peer) => roll(peer, `${dice}D6`))]);
        await expect(visibleBoard(page)).toHaveAttribute('data-layout', layout);
        await expect(visibleBoard(page).locator('.dice-tray')).toHaveCount(players);
        await expect(stageNote(page)).toHaveCount(1);

        // Then: 盤の中で最後の札まで送れて、横にははみ出さない
        const shown = await layoutBoxes(page);
        expect(shown.board.bottom, '盤の箱が区画の下端を越えない').toBeLessThanOrEqual(shown.area.bottom + 0.5);
        const size = await visibleBoard(page).evaluate((element) => ({ scrollWidth: element.scrollWidth, clientWidth: element.clientWidth, scrollHeight: element.scrollHeight, clientHeight: element.clientHeight }));
        expect(size.scrollWidth, '盤が横にはみ出さない').toBeLessThanOrEqual(size.clientWidth);
        // 溢れない場面では「送って届く」が素通しになるので、どちらの場面かを決めておく
        expect(size.scrollHeight > size.clientHeight, '札が盤から溢れる（送って届くことを見る場面）か').toBe(overflows);
        // スクリプトの `scrollTo` は `overflow: hidden` でも動くので、利用者が送れる箱かも見る
        await expect(visibleBoard(page), '盤は利用者が送れる').toHaveCSS('overflow-y', 'auto');
        await visibleBoard(page).evaluate((element) => element.scrollTo(0, element.scrollHeight));
        await expect(numbersValues(page).last(), '最後の札まで届く').toBeInViewport({ ratio: 1 });

        // When: 先頭へ戻して閉じる
        await visibleBoard(page).evaluate((element) => element.scrollTo(0, 0));
        await pressUnderFrozenClock(stageNoteClose(page));
        await expect(stageNote(page)).toHaveCount(0);

        // Then
        const closed = await layoutBoxes(page);
        expectSameBox(closed.board, shown.board, '盤');
        expectSameBox(closed.area, shown.area, '盤の区画');
      });
    }
  });
});
