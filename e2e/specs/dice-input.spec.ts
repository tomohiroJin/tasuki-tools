/**
 * ダイスの入力（#725 の入力の PR）。**ボタンが主役で、記法は近道**。
 *
 * - `@core` — ボタンだけで色ちがいの 2 つの項を組んで振ると、両方のログに 3 つの色の名前（おまかせの 2 個とエメラルド）が出ること。
 *   **本番にダイスが入った後の `pnpm e2e:prod` が見る前提**（`dice.spec.ts` と同じ。タグは describe の題の先頭）。
 * - タグ無し — 記法との行き来・選ぶだけの組み合わせ・上限で押せなくなる理由・色の組み合わせの記憶・狭い幅の帯・押せる大きさ（`local` 専用）。
 *
 * 凍結した `dice.spec.ts`・`support/dice.ts` は変えず、補助は `support/dice-input.ts`。ルームは `support/dice.ts` で作る。
 * ログの行は止まってから出る（待ちは固定の sleep でなく、行が出るのを待つ）。出目は乱数なので値は見ず、色の名前と式を見る。
 */
import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../fixtures/test';
import { expectFieldsAtLeast16px } from '../support/a11y';
import { expectDockPinned, expectScreen, scanButtons, scrollToBottom } from '../support/buttons';
import { createRoomAndOpenDice, createRoomAndOpenNumbersDice, joinRoomAndOpenDice, logEntries, logRegion, notationInput, rollButton, rollNow, openLog, openPanel, closeSheets, showPatterns } from '../support/dice';
import { SETTLE_TIMEOUT_MS } from '../support/dice-result';
import {
  addDice,
  addDieButton,
  expectTabTargetClearOfDock,
  inputDock,
  modifierUpButton,
  presetButton,
  rollPattern,
  termColorSelect,
  variantButton,
} from '../support/dice-input';
import { pressInPlace, settleStageFirstPaint, visibleBoard } from '../support/dice-stage';

const NAME_A = 'e2e-input-a';
const NAME_B = 'e2e-input-b';


/**
 * @requirements #725 設計 §4.2・§4.9・§12.2（ボタンだけで色ちがいの項を組める）
 */
test.describe('@core ダイスの入力はボタンだけで色ちがいの項を組んで振れる', () => {
  test('Given 2 人が同じルーム / When 片方がボタンだけでおまかせの 2D6 と、色ちがいで足したエメラルドの 2D6 を組んで振る / Then 欄は 2D6+2D6 で、両方のログにルビー・サファイア・エメラルドの 3 つの色の名前が出る', async ({
    page,
    openPeer,
  }) => {
    // Given
    const inviteUrl = await createRoomAndOpenDice(page, NAME_A);
    const peer = await openPeer('dice-input-b');
    await joinRoomAndOpenDice(peer.page, inviteUrl, NAME_B);

    // When: 欄に打たず、ボタンだけで組む（足す 2 回 → 色ちがいで足す → 足す 1 回で、その色ちがいの項が 2 つになる）
    await addDice(page, 6, 2);
    await variantButton(page, 1, '2D6').click();
    await addDice(page, 6, 1);
    await expect(notationInput(page)).toHaveValue('2D6+2D6');
    await rollNow(page);

    // Then: 止まったら両方のログに、4 つのダイスと 3 つの色の名前が出る（おまかせの 2 個がルビーとサファイア・色ちがいの項はエメラルド）
    for (const viewer of [page, peer.page]) {
      await openLog(viewer);
      await expect(logEntries(viewer).first()).toBeVisible({ timeout: SETTLE_TIMEOUT_MS });
      await expect(logEntries(viewer).first().locator('.dice-entry-die')).toHaveCount(4);
      await expect(logRegion(viewer)).toContainText('ルビー');
      await expect(logRegion(viewer)).toContainText('サファイア');
      await expect(logRegion(viewer)).toContainText('エメラルド');
    }
  });
});

/**
 * @requirements #725 設計 §12.11（既定は 1 個ずつ色を変える。色を選べばその項は全部その色）
 */
test.describe('ダイスの色は既定で 1 個ずつ変わり、選べばその項は全部その色になる', () => {
  /** 振る前の札（「これから振るダイス」）の色の並び */
  const tileColors = (page: Page): Promise<(string | null)[]> =>
    page.locator('.dice-preview .dice-tile').evaluateAll((tiles) => tiles.map((tile) => tile.getAttribute('data-color')));

  test('Given 3D6 を選ぶ / When 振る前の札を見て、振る / Then 札は 1 個ずつ違う色で、両方のログにルビー・サファイア・エメラルドが 1 個ずつ出る', async ({ page, openPeer }) => {
    // Given
    const inviteUrl = await createRoomAndOpenDice(page, NAME_A);
    const peer = await openPeer('dice-input-b');
    await joinRoomAndOpenDice(peer.page, inviteUrl, NAME_B);

    // When: 色は選んでいない（「色はおまかせ」のまま）。振る前の札を見るので、札（押すと振る）でなく欄に打つ
    await notationInput(page).fill('3D6');
    await openPanel(page);
    await expect(termColorSelect(page, 1, '3D6')).toHaveValue('auto');
    expect(await tileColors(page), '振る前から 1 個ずつ違う色').toEqual(['ruby', 'sapphire', 'emerald']);
    await rollNow(page);

    // Then
    for (const viewer of [page, peer.page]) {
      await openLog(viewer);
      await expect(logEntries(viewer).first()).toBeVisible({ timeout: SETTLE_TIMEOUT_MS });
      const dice = logEntries(viewer).first().locator('.dice-entry-die');
      await expect(dice).toHaveCount(3);
      await expect(dice.nth(0)).toHaveAttribute('data-color', 'ruby');
      await expect(dice.nth(1)).toHaveAttribute('data-color', 'sapphire');
      await expect(dice.nth(2)).toHaveAttribute('data-color', 'emerald');
    }
  });

  test('Given おまかせの 3D6 / When 色をアンバーにして振る / Then 札も振った 3 個も全部アンバー', async ({ page }) => {
    // Given
    await createRoomAndOpenDice(page, NAME_A);
    await notationInput(page).fill('3D6');
    await openPanel(page);

    // When
    await termColorSelect(page, 1, '3D6').selectOption('amber');
    expect(await tileColors(page)).toEqual(['amber', 'amber', 'amber']);
    await rollNow(page);

    // Then
    await openLog(page);
    await expect(logEntries(page).first()).toBeVisible({ timeout: SETTLE_TIMEOUT_MS });
    await expect(logEntries(page).first().locator('.dice-entry-die[data-color="amber"]')).toHaveCount(3);

    // 「色はおまかせ」に戻すと、また 1 個ずつ違う色になる（枠を開き直す）
    await openPanel(page);
    await termColorSelect(page, 1, '3D6').selectOption('auto');
    expect(await tileColors(page)).toEqual(['ruby', 'sapphire', 'emerald']);
  });
});

/**
 * @requirements #725 設計 §12.2（記法との行き来・選ぶだけの組み合わせ）
 */
test.describe('ダイスの入力は記法・選ぶだけの組み合わせ・色の選択が同じ 1 つの式を指す', () => {
  test('Given 記法で 2D6+1D4 を打ち、並びで D4 の項の色をアメジストにする / When 振る / Then ログの D4 はアメジスト', async ({ page }) => {
    // Given
    await createRoomAndOpenDice(page, NAME_A);
    await notationInput(page).fill('2D6+1D4');
    await openPanel(page);
    await termColorSelect(page, 2, '1D4').selectOption('amethyst');

    // When
    await rollNow(page);

    // Then
    await openLog(page);
    await expect(logEntries(page).first()).toBeVisible({ timeout: SETTLE_TIMEOUT_MS });
    await expect(logEntries(page).first().locator('.dice-entry-die[data-color="amethyst"] .dice-entry-tile')).toHaveAttribute('aria-label', /D4 アメジスト/);
    await expect(logEntries(page).first().locator('.dice-entry-die')).toHaveCount(3);
  });

  test('Given よく使う式の 2D6 / When 札を 1 回押す / Then 欄が 2D6 になり、両方のログに 2D6 の行が出る', async ({ page, openPeer }) => {
    // Given
    const inviteUrl = await createRoomAndOpenDice(page, NAME_A);
    const peer = await openPeer('dice-input-b');
    await joinRoomAndOpenDice(peer.page, inviteUrl, NAME_B);

    // When
    await rollPattern(page, '2D6');
    await expect(notationInput(page)).toHaveValue('2D6');

    // Then
    for (const viewer of [page, peer.page]) {
      await openLog(viewer);
      await expect(logEntries(viewer).first()).toBeVisible({ timeout: SETTLE_TIMEOUT_MS });
      await expect(logEntries(viewer).first().locator('.dice-entry-expr')).toHaveText('2D6');
    }
  });

  test('Given ボタンで 2D6 と色ちがいの 2D6 を組み、並びで色をアンバーとエメラルドにして振った / When 開き直して、ボタンだけで同じ押し方をする / Then 並びはアンバーの 2D6 とエメラルドの 2D6', async ({
    page,
  }) => {
    // Given: おまかせ（1 個ずつ色を変える）でなく、色を選んで振る
    await createRoomAndOpenDice(page, NAME_A);
    await addDice(page, 6, 2);
    await termColorSelect(page, 1, '2D6').selectOption('amber');
    await variantButton(page, 1, '2D6').click();
    await termColorSelect(page, 2, '1D6').selectOption('emerald');
    await addDice(page, 6, 1);
    await expect(notationInput(page)).toHaveValue('2D6+2D6');
    await rollNow(page);
    await openLog(page);
    await expect(logEntries(page).first()).toBeVisible({ timeout: SETTLE_TIMEOUT_MS });
    await expect(rollButton(page)).toBeEnabled();

    // When: 開き直して、同じ押し方をする（色は選び直さない）
    await page.reload();
    await settleStageFirstPaint(page);
    await expect(rollButton(page)).toBeEnabled({ timeout: SETTLE_TIMEOUT_MS });
    await addDice(page, 6, 2);
    await variantButton(page, 1, '2D6').click();
    await addDice(page, 6, 1);

    // Then: 覚えた色の組み合わせに戻る（1 番の 2D6 と 2 番の 2D6 は名前で 1 つずつに決まる）
    await expect(notationInput(page)).toHaveValue('2D6+2D6');
    await expect(termColorSelect(page, 1, '2D6')).toHaveValue('amber');
    await expect(termColorSelect(page, 2, '2D6')).toHaveValue('emerald');
  });

  test('Given 色ちがいの 2D6+2D6（おまかせとエメラルド） / When 欄を 2D6+2 まで消してから 2D6+2D6 まで 1 字ずつ打ち直す / Then 色はおまかせとエメラルドのまま', async ({
    page,
  }) => {
    // Given
    await createRoomAndOpenDice(page, NAME_A);
    await notationInput(page).fill('2D6+2D6');
    await openPanel(page);
    await termColorSelect(page, 2, '2D6').selectOption('emerald');
    await closeSheets(page);

    // When: 後ろから 1 字ずつ消し（2D6+2 は「2D6 に修正値 +2」と読める）、打ち直す
    await notationInput(page).press('End');
    for (let i = 0; i < 2; i += 1) await notationInput(page).press('Backspace');
    await expect(notationInput(page)).toHaveValue('2D6+2');
    await openPanel(page);
    await expect(termColorSelect(page, 2, '2D6')).toHaveCount(0);
    await closeSheets(page);
    await notationInput(page).press('End');
    await notationInput(page).pressSequentially('D6');

    // Then
    await openPanel(page);
    await expect(notationInput(page)).toHaveValue('2D6+2D6');
    await expect(termColorSelect(page, 1, '2D6')).toHaveValue('auto');
    await expect(termColorSelect(page, 2, '2D6')).toHaveValue('emerald');
  });
});

/**
 * @requirements #725 設計 §12.2（上限に達したら押せなくして理由を出す）
 */
test.describe('ダイスの入力は押せないボタンの理由を押す前に出す', () => {
  test('Given 10D6 を組む / When D6 の足すを見る / Then 押せず、理由の一言が見える', async ({ page }) => {
    // Given
    await createRoomAndOpenDice(page, NAME_A);
    await notationInput(page).fill('10D6');
    await openPanel(page);

    // When / Then: 押せず、押す前に読める理由（aria-describedby の先）が個数の上限を言う。上限の数は画面から読む（ここに写さない）
    const add = addDieButton(page, 6);
    // 押せない姿は `disabled` でなく `aria-disabled`（押してもフォーカスが落ちず、理由が読まれる）
    await expect(add).toHaveAttribute('aria-disabled', 'true');
    await expect(add).toHaveAccessibleDescription(/ダイスは 1 回に \d+ 個まで/);
    // 押しても何も起きない（式は 10D6 のまま）・フォーカスも残る
    await add.focus();
    await add.click({ force: true });
    await expect(notationInput(page)).toHaveValue('10D6');
    await expect(add).toBeFocused();
    await expect(page.locator('.dice-reason').filter({ hasText: 'ダイスは 1 回に' }).first()).toBeVisible();
    // 押せない間も、式は読めるままで振れる
    await expect(rollButton(page)).toBeEnabled();
  });

  test('Given 開いた直後 / When 修正値の +1 を見る / Then 押せず、理由の一言が見える', async ({ page }) => {
    // Given / When
    await createRoomAndOpenDice(page, NAME_A);
    await openPanel(page);

    // Then
    const up = modifierUpButton(page);
    await expect(up).toHaveAttribute('aria-disabled', 'true');
    await expect(up).toHaveAccessibleDescription('先にダイスを選んでください');
    await expect(page.locator('.dice-reason').filter({ hasText: '先にダイスを選んでください' }).first()).toBeVisible();
    // 押しても何も起きない（修正値は 0 のまま）
    await up.click({ force: true });
    await expect(page.locator('[data-slot="dice-modifier-value"]')).toHaveText('0');

    // ダイスを選ぶと押せる
    await addDice(page, 6, 1);
    await expect(up).not.toHaveAttribute('aria-disabled', 'true');
  });
});

/**
 * @requirements #769 設計 §2.3（式の欄と「振る」は常に出す。積む幅では下端に留めた帯・押せる大きさ）・#316
 */
test.describe('ダイスの式の欄と「振る」の帯は狭い幅で下端に留まり、押せる操作は大きさを満たす', () => {
  test('Given 320px の低い画面 / When 手元を下へスクロールする / Then 式と「振る」の帯が下端に留まり、最下部で中身を隠さない', async ({ page }) => {
    // Given: 低い画面（手元はスクロールが要る高さ）
    await page.setViewportSize({ width: 320, height: 460 });
    await createRoomAndOpenDice(page, NAME_A);
    const dock = inputDock(page);
    await expect(dock).toBeVisible();

    // Then
    await expectDockPinned(page, dock, 'ダイスの式と「振る」（320）');
    // 帯の外にあって Tab で辿れる操作（保存したパターンの札・「式を組む」）が、帯の下に隠れない
    await expectTabTargetClearOfDock(page, dock, presetButton(page, '1D6'), 'ダイスの式と「振る」（320・パターンの札）');
    await expectTabTargetClearOfDock(page, dock, page.getByRole('button', { name: '式を組む', exact: true }), 'ダイスの式と「振る」（320・式を組む）');
  });

  test('Given 手元と枠 / When 320・768・1280・1920 で測る / Then 押せる操作は 44px 以上で重ならず、欄の字は 16px 以上', async ({ page }) => {
    // Given: 狭い幅の手元（直前の札・ログ・パターンの札の列・式と「振る」）
    await page.setViewportSize({ width: 320, height: 900 });
    await createRoomAndOpenDice(page, NAME_A);
    await scrollToBottom(page);

    // Then: 部品のボタンの契約（素のボタンが無い）と、4 つの幅での当たり・重なり・溢れ
    await expectScreen(page, 'ダイスの手元', 3, { scope: '.dice-rail' });
    await expectFieldsAtLeast16px(page);

    // 枠（式を組む・保存する）の中も同じ
    const panel = await openPanel(page);
    await expectScreen(page, 'ダイスの枠', 20, { scope: 'dialog.dice-panel' });
    await expect(panel).toBeVisible();
  });
});

/**
 * @requirements #769 設計 §2.1（盤を大きく。広い幅は盤｜手元の 2 区画で、盤・手元の札・式の欄・「振る」が 1 画面に収まる）・`docs/adr/0025`（64rem 以上）
 */
test.describe('ダイスの画面は広い幅で、スクロールしなくても盤と手元が 1 画面に収まる', () => {
  /** 1024×768 は 64rem ちょうど（手元が盤の脇に入る最小の幅）。 */
  const WIDE_VIEWPORTS = [
    { width: 1280, height: 800 },
    { width: 1920, height: 1080 },
    { width: 1024, height: 768 },
    { width: 1366, height: 650 },
    { width: 1280, height: 640 },
  ] as const;

  /** 直前の札・保存したパターンの札（先頭）・記法の欄・「振る」・盤が、スクロール 0 のまま画面に全部入っている。 */
  const expectRailAndStageInView = async (page: Page, label: string): Promise<void> => {
    expect(await page.evaluate(() => window.scrollY), `${label}: スクロールしていない`).toBe(0);
    await expect(page.getByRole('group', { name: '直前の結果' }), `${label}: 直前の札`).toBeInViewport({ ratio: 1 });
    await expect(presetButton(page, '1D6'), `${label}: パターンの先頭の札`).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole('button', { name: '式を組む・保存', exact: true }), `${label}: 式を組むボタン`).toBeInViewport({ ratio: 1 });
    await expect(notationInput(page), `${label}: 記法の欄`).toBeInViewport({ ratio: 1 });
    await expect(rollButton(page), `${label}: 振る`).toBeInViewport({ ratio: 1 });
    await expect(visibleBoard(page), `${label}: 盤`).toBeInViewport({ ratio: 1 });
  };

  /** 「押すと振る」は、「式を組む・保存」の行の左端（行の内側の余白のぶん内）にそろう。 */
  const expectTapHintAtStart = async (page: Page, label: string): Promise<void> => {
    const gap = await page.locator('.dice-tap-hint').evaluate((hint) => {
      const head = hint.parentElement!;
      return hint.getBoundingClientRect().left - head.getBoundingClientRect().left - parseFloat(getComputedStyle(head).paddingLeft);
    });
    expect(Math.abs(gap), `${label}: 「押すと振る」が行の左端にそろわない`).toBeLessThanOrEqual(0.5);
  };

  /** 手元の押せる操作が 44px 以上（小さいボタンは見た目の箱でなく、押せる範囲で測る）。 */
  const expectTargetsAtLeast44 = async (page: Page, label: string): Promise<void> => {
    const scan = await scanButtons(page, '.dice-rail');
    expect(scan.hits.length, `${label}: 測ったボタンが少ない`).toBeGreaterThanOrEqual(2);
    const small = scan.hits.filter((hit) => hit.rect.height < 43.5).map((hit) => `${hit.name}（${hit.rect.height}）`);
    expect(small, `${label}: 押せる高さが 44px 未満のボタン`).toEqual([]);
    const input = await notationInput(page).boundingBox();
    expect(input?.height ?? 0, `${label}: 記法の欄の高さ`).toBeGreaterThanOrEqual(43.5);
  };

  test('Given 広い幅（1280×800・1920×1080・1024×768・1366×650・1280×640） / When 何もスクロールせずに開く / Then 直前の札・パターンの札・記法の欄・振る・盤が画面の中にあり、押せる大きさは 44px 以上', async ({ page }) => {
    // Given
    await page.setViewportSize({ width: 1280, height: 800 });
    await createRoomAndOpenDice(page, NAME_A);

    // When / Then
    for (const viewport of WIDE_VIEWPORTS) {
      await page.setViewportSize(viewport);
      await expectRailAndStageInView(page, `${viewport.width}×${viewport.height}`);
      await expectTapHintAtStart(page, `${viewport.width}×${viewport.height}`);
      await expectTargetsAtLeast44(page, `${viewport.width}×${viewport.height}`);
    }
  });

  test('Given 低い広い画面 / When 2D6 を振ってログのタブを開く / Then 振った後も、盤の全体・記法の欄・「振る」はスクロールなしで画面の中に残る（ログの行が増えても上の盤と手元は動かない）', async ({ page }) => {
    // Given
    await page.setViewportSize({ width: 1366, height: 650 });
    await createRoomAndOpenDice(page, NAME_A);
    // `boundingBox()` は待たず、盤が出る前だと null を返す（比べる元が null になる）ので、盤が見えてから測る
    await expect(visibleBoard(page)).toBeVisible();
    const before = { board: await visibleBoard(page).boundingBox(), roll: await rollButton(page).boundingBox() };

    // When: 2D6 を振って、止まってログの行が出るまで待つ
    await rollPattern(page, '2D6');
    await openLog(page);
    await expect(logEntries(page).first()).toBeVisible({ timeout: SETTLE_TIMEOUT_MS });

    // Then
    for (const viewport of WIDE_VIEWPORTS) {
      await page.setViewportSize(viewport);
      expect(await page.evaluate(() => window.scrollY), `${viewport.width}: スクロールしていない`).toBe(0);
      await expect(visibleBoard(page), `${viewport.width}: 盤の全体`).toBeInViewport({ ratio: 1 });
      await expect(notationInput(page), `${viewport.width}: 記法の欄`).toBeInViewport({ ratio: 1 });
      await expect(rollButton(page), `${viewport.width}: 振る`).toBeInViewport({ ratio: 1 });
    }
    await page.setViewportSize({ width: 1366, height: 650 });
    expect(await visibleBoard(page).boundingBox(), 'ログを開いても盤の箱は動かない').toEqual(before.board);
    expect(await rollButton(page).boundingBox(), 'ログを開いても「振る」は動かない').toEqual(before.roll);
  });

  test('Given 低い広い画面 / When 知らせが出る（何も選ばずに振る） / Then 「振る」と記法の欄は動かず、知らせは画面の中で入力の下に重ならずに出る', async ({ page }) => {
    // Given
    await page.setViewportSize(WIDE_VIEWPORTS[3]);
    await createRoomAndOpenDice(page, NAME_A);

    for (const viewport of [WIDE_VIEWPORTS[3], WIDE_VIEWPORTS[4], WIDE_VIEWPORTS[0]]) {
      await page.setViewportSize(viewport);
      const label = `${viewport.width}×${viewport.height}`;
      // 前の幅で出した知らせを消してから、出る前の位置を測る（欄を空にすると知らせは消える）
      await notationInput(page).fill('1');
      await notationInput(page).fill('');
      await expect(page.locator('.dice-notice-text'), `${label}: 知らせは消えている`).toHaveCount(0);
      const before = await rollButton(page).boundingBox();
      const inputBefore = await notationInput(page).boundingBox();

      // When: 何も選ばずに振る
      await rollNow(page);
      const notice = page.locator('.dice-notice-text');
      await expect(notice, `${label}: 知らせ`).toBeVisible();

      // Then
      expect(await rollButton(page).boundingBox(), `${label}: 知らせが出ても「振る」の箱が動かない`).toEqual(before);
      expect(await notationInput(page).boundingBox(), `${label}: 知らせが出ても記法の欄が動かない`).toEqual(inputBefore);
      await expect(notice, `${label}: 知らせが画面の中`).toBeInViewport({ ratio: 1 });
      const [noticeBox, inputBox] = await Promise.all([notice.boundingBox(), notationInput(page).boundingBox()]);
      if (noticeBox === null || inputBox === null) throw new Error('知らせか記法の欄の箱が測れない');
      expect(noticeBox.y, `${label}: 知らせは記法の欄の入力の下（重ならない）`).toBeGreaterThanOrEqual(inputBox.y + inputBox.height - 0.5);
      const formBox = await page.locator('.dice-form').boundingBox();
      expect(noticeBox.x + noticeBox.width, `${label}: 知らせは手元の右端を越えない`).toBeLessThanOrEqual((formBox?.x ?? 0) + (formBox?.width ?? 0) + 0.5);
      expect(await page.evaluate(() => window.scrollY), `${label}: スクロールしていない`).toBe(0);
    }
  });

  test('Given 広い幅（1024×800・1280×800） / When 長い知らせ（修正値の上限・前のダイスが止まるまで振れない）が出る / Then 手元の幅に収まり、「振る」は動かない', async ({ page }) => {
    // Given
    await page.setViewportSize(WIDE_VIEWPORTS[0]);
    await createRoomAndOpenDice(page, NAME_A);

    // #769 レビュー 1: 1024 も測る（脇の幅は 19rem で同じだが、盤の幅が違う）
    for (const width of [1024, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await notationInput(page).fill('');
      await expect(page.locator('.dice-notice-text'), `${width}: 知らせは消えている`).toHaveCount(0);
      const rollBefore = await rollButton(page).boundingBox();
      const rail = await page.locator('.dice-rail').boundingBox();

      // When / Then: 修正値の上限（誤りの知らせ）
      await notationInput(page).fill('2D6+5000');
      await rollNow(page);
      const notice = page.locator('.dice-notice-text');
      await expect(notice).toHaveText(/修正値は ±999 までです/);
      const box = await notice.boundingBox();
      expect((box?.x ?? 0) + (box?.width ?? 0), `${width}: 知らせは手元の右端を越えない`).toBeLessThanOrEqual((rail?.x ?? 0) + (rail?.width ?? 0) + 0.5);
      expect(await rollButton(page).boundingBox(), `${width}: 上限の知らせで「振る」が動かない`).toEqual(rollBefore);

      // 前のダイスが止まるまで振れない（振った直後から止まるまで出る）
      await notationInput(page).fill('');
      await rollPattern(page, '2D6');
      await expect(notice).toHaveText(/前のダイスが止まるまで振れません/);
      expect(await rollButton(page).boundingBox(), `${width}: 振っている間の知らせで「振る」が動かない`).toEqual(rollBefore);
      await expect(notice).toHaveCount(0, { timeout: SETTLE_TIMEOUT_MS });
    }
  });
});

/** 色ちがいで 10 項（1 つずつ 10 個）まで足した状態にする（枠の中。後ろの項から足すので、前の項の番号が動かない）。 */
async function buildTenTerms(page: Page): Promise<void> {
  await openPanel(page);
  for (const sides of [4, 6, 8, 10, 12, 20]) await addDieButton(page, sides).click();
  for (const [nth, sides] of [
    [4, 10],
    [3, 8],
    [2, 6],
    [1, 4],
  ] as const) {
    await variantButton(page, nth, `1D${sides}`).click();
  }
  await expect(page.locator('.dice-preview-term')).toHaveCount(10);
}

/** 横スクロールが出ない。 */
async function expectNoHorizontalScroll(page: Page, label: string): Promise<void> {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, `${label}: 横スクロールが出ない`).toBeLessThanOrEqual(0);
}

/** 面の行が折り返さない（面・個数・へらす・足す が同じ段にあり、行の右端を越えない）。 */
async function expectFaceRowsOnOneLine(page: Page, label: string): Promise<void> {
  const broken = await page.evaluate(() =>
    [...document.querySelectorAll('.dice-face-row')].flatMap((row) => {
      const box = row.getBoundingClientRect();
      const cells = [...row.children].filter((child) => !child.classList.contains('dice-reason')).map((child) => child.getBoundingClientRect());
      const centers = cells.map((cell) => cell.top + cell.height / 2);
      const wrapped = Math.max(...centers) - Math.min(...centers) > 2;
      const over = cells.some((cell) => cell.right > box.right + 0.5);
      return wrapped || over ? [row.getAttribute('data-sides') ?? '?'] : [];
    }),
  );
  expect(broken, `${label}: 折り返す・はみ出す面の行`).toEqual([]);
}

/** 要素の上端（ページの上からの位置。押す・フォーカスでスクロールが動いても比べられる）。 */
async function pageTop(locator: Locator): Promise<number> {
  return locator.evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
}

/** 面ごとの「足す」の上端（ページの上からの位置）。 */
async function faceTops(page: Page): Promise<number[]> {
  const out: number[] = [];
  for (const sides of [4, 6, 8, 10, 12, 20, 100]) out.push(await pageTop(addDieButton(page, sides)));
  return out;
}

/**
 * @requirements #769 設計 §2.4（枠は境の幅でも崩れず、理由の出入りで位置が動かない）・#725 設計 §12.2
 */
test.describe('ダイスの枠は境の幅でも崩れず、理由や知らせの出入りで位置が動かない', () => {
  test('Given 境の幅（1920・1280・1024・1023・640・639・430）で枠を開く / When 10 個まで足す / Then 横スクロールが出ず、面の行が折り返さない', async ({ page }) => {
    // Given
    await createRoomAndOpenDice(page, NAME_A);
    await addDice(page, 6, 10);
    await expect(addDieButton(page, 4)).toHaveAccessibleDescription(/ダイスは 1 回に \d+ 個まで/);

    // When / Then
    for (const [width, height] of [
      [1920, 1080],
      [1280, 800],
      [1024, 768],
      [1023, 768],
      [640, 800],
      [639, 800],
      [430, 800],
    ] as const) {
      await page.setViewportSize({ width, height });
      await expectNoHorizontalScroll(page, `${width}`);
      await expectFaceRowsOnOneLine(page, `${width}`);
    }
  });

  test('Given 9D6 / When 10D6 にして上限の理由が出る / Then 面のボタン・足し引き・枠の下端の操作の位置が動かない（430・1280）', async ({ page }) => {
    // Given
    await createRoomAndOpenDice(page, NAME_A);
    for (const width of [430, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await addDice(page, 6, 9);
      await expect(addDieButton(page, 6)).not.toHaveAttribute('aria-disabled', 'true');
      const before = await faceTops(page);
      // 理由は面の一覧の下に 1 つ。出入りで、その下の足し引き・枠の下端の操作も動かない
      const modifierBefore = await pageTop(modifierUpButton(page));
      const saveBefore = await pageTop(page.getByRole('button', { name: 'この式を保存', exact: true }));

      // When
      await addDieButton(page, 6).click();
      await expect(addDieButton(page, 6)).toHaveAccessibleDescription(/ダイスは 1 回に \d+ 個まで/);

      // Then
      const after = await faceTops(page);
      after.forEach((top, index) => expect(top, `${width}: ${index + 1} 番目の面が理由の出入りで動かない`).toBeCloseTo(before[index] ?? Number.NaN, 0));
      expect(await pageTop(modifierUpButton(page)), `${width}: 足し引きが理由の出入りで動かない`).toBeCloseTo(modifierBefore, 0);
      expect(await pageTop(page.getByRole('button', { name: 'この式を保存', exact: true })), `${width}: 保存ボタンが動かない`).toBeCloseTo(saveBefore, 0);
      // 次の幅の前に、式と枠を空に戻す
      await page.getByRole('button', { name: 'やり直す', exact: true }).click();
    }
  });

  test('Given 10 項 / When 最後の項の色の選択と「色ちがいで足す」へ Tab で進む / Then 部品と輪が枠の本文の中に全部見える', async ({ page }) => {
    // Given
    await page.setViewportSize({ width: 1280, height: 800 });
    await createRoomAndOpenDice(page, NAME_A);
    await buildTenTerms(page);

    // When / Then: 輪（2px＋離れ 3px）と小さいボタンの押せる範囲の広げ（5px）を足した範囲が、枠の本文（スクロールする箱）の中に収まる
    const select = termColorSelect(page, 10, '1D20');
    await select.focus();
    for (const target of [select, variantButton(page, 10, '1D20')]) {
      if (target !== select) await page.keyboard.press('Tab');
      await expect(target).toBeFocused();
      const clearance = await target.evaluate((el) => {
        const scroller = el.closest('.ui-drawer-body');
        if (scroller === null) throw new Error('.ui-drawer-body が無い');
        const box = el.getBoundingClientRect();
        const frame = scroller.getBoundingClientRect();
        return { top: box.top - frame.top, bottom: frame.bottom - box.bottom };
      });
      expect(clearance.top, '上に輪の分の余白').toBeGreaterThanOrEqual(5);
      expect(clearance.bottom, '下に輪の分の余白').toBeGreaterThanOrEqual(5);
    }
  });
});

/** 文字を 200% にする */
const enlargeText = (page: Page) => page.evaluate(() => (document.documentElement.style.fontSize = '200%'));

/** 「ログ N」（広い幅はタブ・積む幅はボタン）。止まった振りの数で増える */
const logCount = (page: Page, n: number): Locator =>
  page.getByRole('tab', { name: `ログ ${n}`, exact: true }).or(page.getByRole('button', { name: `ログ ${n}`, exact: true }));

/**
 * @requirements #897（保存したパターンは、幅 320〜1920 のどの幅でも 1 回押すだけで振れる。盤と「振る」はスクロールなしで見える）
 */
test.describe('保存したパターンは 1 回押すだけで振れる', () => {
  const VIEWPORTS = [
    { width: 320, height: 640 },
    { width: 390, height: 844 },
    { width: 768, height: 1024 },
    { width: 1023, height: 768 },
    { width: 1024, height: 768 },
    { width: 1280, height: 800 },
    { width: 1920, height: 1080 },
  ] as const;

  test('Given 7 つの幅 / When 欄に別の式を入れて 2D6 の札を 1 回押す / Then 2D6 で 1 回振り、横にはみ出さず、盤と「振る」はスクロールなしで見える', async ({ page }) => {
    // Given
    test.setTimeout(180_000);
    await createRoomAndOpenNumbersDice(page, NAME_A);
    let rolled = 0;
    // When / Then: 幅ごとに、押す前の見え方を確かめてから 1 回押す
    for (const viewport of VIEWPORTS) {
      const label = `${viewport.width}×${viewport.height}`;
      await page.setViewportSize(viewport);
      await showPatterns(page);
      await notationInput(page).fill('1D20+4');
      await page.evaluate(() => window.scrollTo(0, 0));
      await expectNoHorizontalScroll(page, label);
      await expect(visibleBoard(page), `${label}: 盤`).toBeInViewport({ ratio: 1 });
      await expect(rollButton(page), `${label}: 振る`).toBeInViewport({ ratio: 1 });
      await expect(presetButton(page, '2D6'), `${label}: 2D6 の札`).toBeInViewport({ ratio: 1 });

      await pressInPlace(page, presetButton(page, '2D6'));
      rolled += 1;

      await expect(notationInput(page), `${label}: 欄は 2D6`).toHaveValue('2D6');
      await expect(logCount(page, rolled), `${label}: 1 回だけ振れた`).toBeVisible({ timeout: SETTLE_TIMEOUT_MS });
      await expect(rollButton(page)).toBeEnabled({ timeout: SETTLE_TIMEOUT_MS });
    }
    // Then: ログの式は、押した回数ぶんすべて札の式
    await openLog(page);
    await expect(logEntries(page).locator('.dice-entry-expr')).toHaveText(VIEWPORTS.map(() => '2D6'));
  });
});

/**
 * @requirements #897（積む幅の札の 1 列は、キーボードだけで全部の札へ届き、届いた札は列の見える範囲に入る。続けて押しても二重に振らず、フォーカスは札に残る）
 */
test.describe('狭い幅のパターンの札の列は、キーボードで振れる', () => {
  const ITEMS = Array.from({ length: 20 }, (_, i) => ({
    id: `k${i}`,
    name: i === 0 ? 'あいうえおかきくけこさしすせそたちつてと' : `札${i}`,
    spec: { terms: [{ count: 2, sides: 6, color: 'auto' }], modifier: i },
  }));

  for (const width of [320, 390, 768] as const) {
    test(`Given ${width}px で保存したパターンが 20 件 / When 「式を組む」から Tab で進む / Then 各札が列の見える範囲に入り、ページは横にはみ出さない`, async ({ page }) => {
      // Given
      await page.setViewportSize({ width, height: 844 });
      await createRoomAndOpenNumbersDice(page, NAME_A);
      await page.evaluate((items) => localStorage.setItem('tasuki.dice.patterns', JSON.stringify({ version: 1, items })), ITEMS);
      await page.reload();
      await settleStageFirstPaint(page);
      const cards = page.locator('.dice-pattern-card');
      await cards.nth(19).waitFor();
      await page.getByRole('button', { name: '式を組む', exact: true }).focus();
      // When / Then: Tab で 1 枚ずつ進むたびに測る
      for (let i = 0; i < 20; i += 1) {
        await page.keyboard.press('Tab');
        await expect(cards.nth(i)).toBeFocused();
        const gap = await cards.nth(i).evaluate((card) => {
          const list = card.closest('.dice-pattern-cards')!.getBoundingClientRect();
          const box = card.getBoundingClientRect();
          // 右端の薄い消え（`--dice-row-fade` の 1.5rem）の内側に入る
          const fade = 1.5 * parseFloat(getComputedStyle(document.documentElement).fontSize);
          return { left: box.left - list.left, right: list.right - fade - box.right };
        });
        expect(gap.left, `${i + 1} 番目の札の左端`).toBeGreaterThanOrEqual(-0.5);
        expect(gap.right, `${i + 1} 番目の札の右端`).toBeGreaterThanOrEqual(-0.5);
      }
      await expectNoHorizontalScroll(page, `${width}`);
    });
  }

  for (const enlarged of [false, true]) {
    test(`Given 320px・文字 ${enlarged ? 200 : 100}% で「戦闘の命中 2D6+1」を保存 / When 札を見る / Then 名前も式も省略されない（何を振るか読めないまま押させない）`, async ({ page }) => {
      // Given
      await page.setViewportSize({ width: 320, height: 640 });
      await createRoomAndOpenNumbersDice(page, NAME_A);
      const items = [{ id: 'a', name: '戦闘の命中', spec: { terms: [{ count: 2, sides: 6, color: 'auto' }], modifier: 1 } }];
      await page.evaluate((saved) => localStorage.setItem('tasuki.dice.patterns', JSON.stringify({ version: 1, items: saved })), items);
      await page.reload();
      await settleStageFirstPaint(page);
      if (enlarged) await enlargeText(page);

      // When
      const cut = await page
        .locator('.dice-pattern-card')
        .evaluate((card) => [...card.children].filter((el) => el.scrollWidth > el.clientWidth).map((el) => el.textContent));

      // Then
      expect(cut, '省略された字').toEqual([]);
    });
  }

  test('Given 390px で札にフォーカス / When Enter を 2 回続けて押す / Then 1 回だけ振り、フォーカスは札に残る', async ({ page }) => {
    // Given
    await page.setViewportSize({ width: 390, height: 844 });
    await createRoomAndOpenNumbersDice(page, NAME_A);
    const card = presetButton(page, '2D6');
    await card.focus();

    // When: 押せなくなったことを見てから 2 回目を押す
    await page.keyboard.press('Enter');
    await expect(card).toHaveAttribute('aria-disabled', 'true');
    await page.keyboard.press('Enter');

    // Then
    await expect(card).toBeFocused();
    await expect(logCount(page, 1)).toBeVisible({ timeout: SETTLE_TIMEOUT_MS });
    await expect(card).not.toHaveAttribute('aria-disabled', 'true', { timeout: SETTLE_TIMEOUT_MS });
    await expect(logCount(page, 1)).toBeVisible();
  });
});

/**
 * @requirements #897（札の Enter を押し続けても、止まるたびに振り直さない）
 */
test.describe('パターンの札の Enter を押し続けても、振るのは 1 回', () => {
  test.use({ reducedMotion: 'reduce' });

  test('Given 札にフォーカス / When 振りが止まった後まで Enter を押し続ける / Then ログは 1 件のまま', async ({ page }) => {
    // Given
    await createRoomAndOpenNumbersDice(page, NAME_A);
    const card = presetButton(page, '2D6');
    await card.focus();

    // When: 2 回目からの keydown は repeat になる。転がる時間をまたぐ長さ（3 秒）押し続ける
    const until = Date.now() + 3_000;
    while (Date.now() < until) {
      await page.keyboard.down('Enter');
      await page.waitForTimeout(50);
    }

    // Then: 押している間に止まっていて、振り直していない
    await expect(card).not.toHaveAttribute('aria-disabled', 'true');
    await expect(logCount(page, 1)).toBeVisible();
    await page.keyboard.up('Enter');
  });
});

/**
 * @requirements #897（積む幅の知らせは、押せる操作を覆わない。出ても盤・札・「振る」は動かない）
 */
test.describe('狭い幅の式の誤りの知らせは、押せる操作を覆わない', () => {
  for (const viewport of [
    { width: 320, height: 640 },
    { width: 390, height: 844 },
    { width: 768, height: 1024 },
  ] as const) {
    test(`Given ${viewport.width}×${viewport.height} / When 読める範囲を超えた修正値で「振る」 / Then 知らせは 1 行で画面の中に出て、札・「式を組む」・ログ・伏せて振る・振ると重ならず、盤・札・「振る」は動かない`, async ({ page }) => {
      // Given
      await page.setViewportSize(viewport);
      await createRoomAndOpenNumbersDice(page, NAME_A);
      const targets = [
        page.locator('.dice-pattern-card'),
        page.getByRole('button', { name: '式を組む', exact: true }),
        page.locator('.dice-log-button'),
        page.locator('.dice-secret'),
        rollButton(page),
      ];
      const still = [visibleBoard(page), page.locator('.dice-pattern-card').first(), rollButton(page)];
      // ページの中の位置で比べる（欄や「振る」にフォーカスすると、ブラウザがページを送るので、画面の中の位置は動く）
      const places = () =>
        Promise.all(
          still.map((locator) =>
            locator.evaluate((el) => {
              const { x, y, width, height } = el.getBoundingClientRect();
              return { x, y: Math.round(y + window.scrollY), width, height };
            }),
          ),
        );
      const before = await places();

      // When
      await notationInput(page).fill('2D6+5000');
      await rollNow(page);

      // Then
      const notice = page.locator('.dice-notice-text');
      await expect(notice).toBeInViewport({ ratio: 1 });
      const box = (await notice.boundingBox())!;
      const lineHeight = await notice.evaluate((el) => parseFloat(getComputedStyle(el).lineHeight));
      expect(box.height, '知らせは 1 行').toBeLessThan(lineHeight * 1.5);
      for (const target of targets) {
        const elements = await target.all();
        expect(elements.length, '重なりを測る相手がある').toBeGreaterThan(0);
        for (const element of elements) {
          const other = await element.boundingBox();
          if (other === null) continue;
          const x = Math.min(box.x + box.width, other.x + other.width) - Math.max(box.x, other.x);
          const y = Math.min(box.y + box.height, other.y + other.height) - Math.max(box.y, other.y);
          expect(x > 0.5 && y > 0.5, `知らせが ${await element.innerText()} に重なる`).toBe(false);
        }
      }
      expect(await places(), '盤・札・「振る」は動かない').toEqual(before);
    });
  }
});

/**
 * @requirements #897（文字を大きくした電話でも、誤りの知らせは見え、打ったまま札を押して振れる）
 */
test.describe('文字 200% の電話の、式の誤りの知らせ', () => {
  for (const viewport of [
    { width: 320, height: 640 },
    { width: 390, height: 844 },
  ] as const) {
    test(`Given ${viewport.width}×${viewport.height}・文字 200% / When 読める範囲を超えた修正値を入れて Enter / Then 知らせの中心は何にも覆われない`, async ({ page }) => {
      // Given
      await page.setViewportSize(viewport);
      await createRoomAndOpenNumbersDice(page, NAME_A);
      await enlargeText(page);
      await notationInput(page).fill('2D6+5000');

      // When: Enter で送る（「振る」のクリックは、ブラウザがフォーカスのためにページを送り、知らせがたまたま見える）
      await notationInput(page).press('Enter');

      // Then
      const notice = page.locator('.dice-notice-text');
      await expect(notice).toBeVisible();
      await expect
        .poll(() =>
          notice.evaluate((el) => {
            const { left, top, width, height } = el.getBoundingClientRect();
            return el.contains(document.elementFromPoint(left + width / 2, top + height / 2));
          }),
        )
        .toBe(true);
    });
  }

  test('Given 320×640・文字 200% で読めない式を打ったまま / When 2D6 の札の上寄りを押す / Then 1 回振る', async ({ page }) => {
    // Given
    await page.setViewportSize({ width: 320, height: 640 });
    await createRoomAndOpenNumbersDice(page, NAME_A);
    await enlargeText(page);
    await notationInput(page).fill('zzz');
    const card = presetButton(page, '2D6');
    await card.evaluate((el) => el.scrollIntoView({ block: 'center', inline: 'nearest' }));
    const box = (await card.boundingBox())!;
    const point = { x: box.x + box.width / 2, y: box.y + box.height * 0.2 };
    const ready = await card.evaluate(
      (el, { x, y }) => document.activeElement?.matches('.dice-form input') === true && el.contains(document.elementFromPoint(x, y)),
      point,
    );
    if (!ready) throw new Error('前提が作れていない: 式の欄にフォーカスがあり、押す位置に札がある');

    // When: 実際のマウスで押す（押し下げで欄を離れて知らせが出ても、札が動かない）
    await page.mouse.click(point.x, point.y);

    // Then
    await expect(logCount(page, 1)).toBeVisible({ timeout: SETTLE_TIMEOUT_MS });
  });
});
