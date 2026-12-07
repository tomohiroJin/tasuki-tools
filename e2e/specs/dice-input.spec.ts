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
import { createRoomAndOpenDice, joinRoomAndOpenDice, logEntries, logRegion, notationInput, rollButton, secretCheckbox } from '../support/dice';
import {
  addDice,
  addDieButton,
  expectTabTargetClearOfDock,
  inputDock,
  modifierUpButton,
  presetButton,
  termColorSelect,
  variantButton,
} from '../support/dice-input';
import { visibleBoard } from '../support/dice-stage';

const NAME_A = 'e2e-input-a';
const NAME_B = 'e2e-input-b';

/** 転がりが止まるまでの余裕を含めた待ち。 */
const SETTLE_TIMEOUT_MS = 10_000;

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
    await rollButton(page).click();

    // Then: 止まったら両方のログに、4 つのダイスと 3 つの色の名前が出る（おまかせの 2 個がルビーとサファイア・色ちがいの項はエメラルド）
    for (const viewer of [page, peer.page]) {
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

    // When: 色は選んでいない（「色はおまかせ」のまま）
    await presetButton(page, '3D6').click();
    await expect(termColorSelect(page, 1, '3D6')).toHaveValue('auto');
    expect(await tileColors(page), '振る前から 1 個ずつ違う色').toEqual(['ruby', 'sapphire', 'emerald']);
    await rollButton(page).click();

    // Then
    for (const viewer of [page, peer.page]) {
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
    await presetButton(page, '3D6').click();

    // When
    await termColorSelect(page, 1, '3D6').selectOption('amber');
    expect(await tileColors(page)).toEqual(['amber', 'amber', 'amber']);
    await rollButton(page).click();

    // Then
    await expect(logEntries(page).first()).toBeVisible({ timeout: SETTLE_TIMEOUT_MS });
    await expect(logEntries(page).first().locator('.dice-entry-die[data-color="amber"]')).toHaveCount(3);

    // 「色はおまかせ」に戻すと、また 1 個ずつ違う色になる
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
    await termColorSelect(page, 2, '1D4').selectOption('amethyst');

    // When
    await rollButton(page).click();

    // Then
    await expect(logEntries(page).first()).toBeVisible({ timeout: SETTLE_TIMEOUT_MS });
    await expect(logEntries(page).first().locator('.dice-entry-die[data-color="amethyst"]')).toContainText('D4 アメジスト');
    await expect(logEntries(page).first().locator('.dice-entry-die')).toHaveCount(3);
  });

  test('Given よく使う式の 2D6 / When 押してそのまま振る / Then 両方のログに 2D6 の行が出る', async ({ page, openPeer }) => {
    // Given
    const inviteUrl = await createRoomAndOpenDice(page, NAME_A);
    const peer = await openPeer('dice-input-b');
    await joinRoomAndOpenDice(peer.page, inviteUrl, NAME_B);

    // When
    await presetButton(page, '2D6').click();
    await expect(notationInput(page)).toHaveValue('2D6');
    await rollButton(page).click();

    // Then
    for (const viewer of [page, peer.page]) {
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
    await rollButton(page).click();
    await expect(logEntries(page).first()).toBeVisible({ timeout: SETTLE_TIMEOUT_MS });
    await expect(rollButton(page)).toBeEnabled();

    // When: 開き直して、同じ押し方をする（色は選び直さない）
    await page.reload();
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
    await termColorSelect(page, 2, '2D6').selectOption('emerald');

    // When: 後ろから 1 字ずつ消し（2D6+2 は「2D6 に修正値 +2」と読める）、打ち直す
    await notationInput(page).press('End');
    for (let i = 0; i < 2; i += 1) await notationInput(page).press('Backspace');
    await expect(notationInput(page)).toHaveValue('2D6+2');
    await expect(termColorSelect(page, 2, '2D6')).toHaveCount(0);
    await notationInput(page).pressSequentially('D6');

    // Then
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
 * @requirements #725 設計 §12.2（「振る」を目立たせ、狭い幅では帯を下端に留める）・#316（押せる大きさ）
 */
test.describe('ダイスの入力の帯は狭い幅で下端に留まり、押せる操作は大きさを満たす', () => {
  test('Given 320px / When 入力の区画を下へスクロールする / Then 帯が下端に留まり、最下部で中身を隠さない', async ({ page }) => {
    // Given: 低い画面（入力の区画はスクロールが要る高さ）
    await page.setViewportSize({ width: 320, height: 460 });
    await createRoomAndOpenDice(page, NAME_A);
    await addDice(page, 6, 1);
    const dock = inputDock(page);
    await expect(dock).toBeVisible();

    // Then
    await expectDockPinned(page, dock, 'ダイスの入力（320）', page.locator('.dice-form'));
    await expectTabTargetClearOfDock(page, dock, secretCheckbox(page), 'ダイスの入力（320）');
  });

  test('Given 入力の区画 / When 320・768・1280・1920 で測る / Then 押せる操作は 44px 以上で重ならず、欄の字は 16px 以上', async ({ page }) => {
    // Given: 項が 1 つある状態（色の選択まで描かれる）で測る
    await createRoomAndOpenDice(page, NAME_A);
    await presetButton(page, '2D6').click();
    await expect(termColorSelect(page, 1, '2D6')).toBeVisible();
    // 狭い幅の帯は画面の下端に留まり、先頭の位置では帯の下に潜る操作（足し引きの行など）と箱が重なって見える。
    // 帯が中身を隠さない最下部（`expectDockPinned` が見る状態）へ送ってから測る。幅・対象・下限は緩めない
    await page.setViewportSize({ width: 320, height: 900 });
    await scrollToBottom(page);

    // Then: 部品のボタンの契約（素のボタンが無い・主は帯の最後）と、4 つの幅での当たり・重なり・溢れ
    await expectScreen(page, 'ダイスの入力', 20, { scope: '.dice-form' });
    await expectFieldsAtLeast16px(page);
  });
});

/**
 * @requirements #725 設計 §12.3（入力と盤を画面から押し出さない）・§12.2 の改定（2026-12-06: 広い幅は盤を左・入力を右の列・ログを下に置き、盤と入力を 1 画面に収める）・`docs/adr/0025`（64rem 以上）
 */
test.describe('ダイスの入力は広い幅で、スクロールしなくても盤まで 1 画面に収まる', () => {
  /** 1024×768 は 64rem ちょうど（入力が右の列に入る最小の幅）。 */
  const WIDE_VIEWPORTS = [
    { width: 1280, height: 800 },
    { width: 1920, height: 1080 },
    { width: 1024, height: 768 },
  ] as const;

  /** 入力の部品（よく使う式・7 種の面・足し引き・記法の欄・振る）と盤が、スクロール 0 のまま画面に全部入っている。 */
  const expectInputAndStageInView = async (page: Page, label: string): Promise<void> => {
    expect(await page.evaluate(() => window.scrollY), `${label}: スクロールしていない`).toBe(0);
    await expect(presetButton(page, '2D6'), `${label}: よく使う式`).toBeInViewport({ ratio: 1 });
    for (const sides of [4, 6, 8, 10, 12, 20, 100]) {
      await expect(addDieButton(page, sides), `${label}: D${sides} の足す`).toBeInViewport({ ratio: 1 });
    }
    await expect(modifierUpButton(page), `${label}: 足し引き`).toBeInViewport({ ratio: 1 });
    await expect(notationInput(page), `${label}: 記法の欄`).toBeInViewport({ ratio: 1 });
    await expect(rollButton(page), `${label}: 振る`).toBeInViewport({ ratio: 1 });
    await expect(visibleBoard(page), `${label}: 盤`).toBeInViewport({ ratio: 1 });
  };

  test('Given 広い幅（1280×800・1920×1080・1024×768） / When 何もスクロールせずに開く / Then よく使う式・面のボタン 7 種・足し引き・記法の欄・振る・盤が画面の中にある', async ({ page }) => {
    // Given
    await page.setViewportSize({ width: 1280, height: 800 });
    await createRoomAndOpenDice(page, NAME_A);

    // When / Then
    for (const viewport of WIDE_VIEWPORTS) {
      await page.setViewportSize(viewport);
      await expectInputAndStageInView(page, `${viewport.width}×${viewport.height}`);
    }
  });

  test('Given ダイスを 10 個まで足して「これから振るダイス」が 10 項になる / When 見る / Then 記法の欄・振る・盤は画面の中に残る（項の並びは中でスクロールする）', async ({ page }) => {
    // Given
    await page.setViewportSize({ width: 1280, height: 800 });
    await createRoomAndOpenDice(page, NAME_A);
    await buildTenTerms(page);

    // When / Then
    for (const viewport of WIDE_VIEWPORTS) {
      await page.setViewportSize(viewport);
      expect(await page.evaluate(() => window.scrollY), 'スクロールしていない').toBe(0);
      await expect(notationInput(page), `${viewport.width}: 記法の欄`).toBeInViewport({ ratio: 1 });
      await expect(rollButton(page), `${viewport.width}: 振る`).toBeInViewport({ ratio: 1 });
      await expect(visibleBoard(page), `${viewport.width}: 盤`).toBeInViewport({ ratio: 1 });
    }
  });

  test('Given 10D6 を組んで押せない理由が出る / When 見る / Then 入力の部品と盤は画面の中にある', async ({ page }) => {
    // Given
    await page.setViewportSize({ width: 1280, height: 800 });
    await createRoomAndOpenDice(page, NAME_A);
    await notationInput(page).fill('10D6');
    await expect(addDieButton(page, 4)).toHaveAccessibleDescription(/ダイスは 1 回に \d+ 個まで/);
    await expect(page.locator('.dice-reason').filter({ hasText: 'ダイスは 1 回に' }).first()).toBeVisible();

    // When / Then
    for (const viewport of WIDE_VIEWPORTS) {
      await page.setViewportSize(viewport);
      await expectInputAndStageInView(page, `理由あり ${viewport.width}×${viewport.height}`);
    }
  });
});

/**
 * @requirements #725 設計 §12.9（低い画面の決め: 広い幅で高さ 640px 以上なら、盤と「振る」がスクロールなしで見える）・§12.2（知らせの出入りで位置が動かない）
 */
test.describe('ダイスの入力は広い幅で高さが 640px 以上あれば、ノート PC の低いブラウザでも盤と「振る」がスクロールなしで見える', () => {
  /** 守る高さの下限（640）と、よくあるノート PC のブラウザの高さ（650 前後）。 */
  const LOW_VIEWPORTS = [
    { width: 1366, height: 650 },
    { width: 1280, height: 650 },
    { width: 1440, height: 700 },
    { width: 1280, height: 720 },
    { width: 1280, height: 640 },
  ] as const;

  /** よく使う式・7 種の面・足し引き・記法の欄・振る・盤が、スクロール 0 のまま画面に全部入っている（スクロールで動かさずに測る）。 */
  const expectAllInView = async (page: Page, label: string): Promise<void> => {
    expect(await page.evaluate(() => window.scrollY), `${label}: スクロールしていない`).toBe(0);
    await expect(presetButton(page, '2D6'), `${label}: よく使う式`).toBeInViewport({ ratio: 1 });
    for (const sides of [4, 6, 8, 10, 12, 20, 100]) {
      await expect(addDieButton(page, sides), `${label}: D${sides} の足す`).toBeInViewport({ ratio: 1 });
    }
    await expect(modifierUpButton(page), `${label}: 足し引き`).toBeInViewport({ ratio: 1 });
    await expect(notationInput(page), `${label}: 記法の欄`).toBeInViewport({ ratio: 1 });
    await expect(rollButton(page), `${label}: 振る`).toBeInViewport({ ratio: 1 });
    await expect(visibleBoard(page), `${label}: 盤の全体`).toBeInViewport({ ratio: 1 });
  };

  /** 入力の列の押せる操作が 44px 以上（小さいボタンは見た目の箱でなく、押せる範囲で測る）。 */
  const expectTargetsAtLeast44 = async (page: Page, label: string): Promise<void> => {
    const scan = await scanButtons(page, '.dice-form');
    expect(scan.hits.length, `${label}: 測ったボタンが少ない`).toBeGreaterThanOrEqual(20);
    const small = scan.hits.filter((hit) => hit.rect.height < 43.5).map((hit) => `${hit.name}（${hit.rect.height}）`);
    expect(small, `${label}: 押せる高さが 44px 未満のボタン`).toEqual([]);
    const input = await notationInput(page).boundingBox();
    expect(input?.height ?? 0, `${label}: 記法の欄の高さ`).toBeGreaterThanOrEqual(43.5);
  };

  test('Given 低い広い画面（1366×650・1280×650・1440×700・1280×720・1280×640） / When 開いて、2D6 を振る / Then 開いた直後も振った後も、スクロールなしで面のボタン・記法の欄・「振る」・盤の全体が画面の中にあり、押せる大きさは 44px 以上', async ({ page }) => {
    // Given
    await page.setViewportSize(LOW_VIEWPORTS[0]);
    await createRoomAndOpenDice(page, NAME_A);

    // When / Then: 開いた直後
    for (const viewport of LOW_VIEWPORTS) {
      await page.setViewportSize(viewport);
      await expectAllInView(page, `開いた直後 ${viewport.width}×${viewport.height}`);
      await expectTargetsAtLeast44(page, `開いた直後 ${viewport.width}×${viewport.height}`);
    }

    // When: 2D6 を振って、止まってログの行が出るまで待つ
    await presetButton(page, '2D6').click();
    await rollButton(page).click();
    await expect(logEntries(page).first()).toBeVisible({ timeout: SETTLE_TIMEOUT_MS });

    // Then: 振った後（ログの行が増えても、上の盤と入力は動かない）
    for (const viewport of LOW_VIEWPORTS) {
      await page.setViewportSize(viewport);
      await expectAllInView(page, `振った後 ${viewport.width}×${viewport.height}`);
      await expectTargetsAtLeast44(page, `振った後 ${viewport.width}×${viewport.height}`);
    }
  });

  test('Given 低い広い画面 / When ダイスを 10 個まで足して上限の理由が出る / Then 理由も画面の中にあり、盤・記法の欄・「振る」はスクロールなしで画面の中に残る', async ({ page }) => {
    // Given
    await page.setViewportSize(LOW_VIEWPORTS[0]);
    await createRoomAndOpenDice(page, NAME_A);
    await notationInput(page).fill('10D6');
    await expect(addDieButton(page, 4)).toHaveAccessibleDescription(/ダイスは 1 回に \d+ 個まで/);
    const reason = page.locator('.dice-reason').filter({ hasText: 'ダイスは 1 回に' }).first();
    await expect(reason).toBeVisible();

    // When / Then
    for (const viewport of LOW_VIEWPORTS) {
      await page.setViewportSize(viewport);
      const label = `理由あり ${viewport.width}×${viewport.height}`;
      await expectAllInView(page, label);
      await expect(reason, `${label}: 理由`).toBeInViewport({ ratio: 1 });
      await expectTargetsAtLeast44(page, label);
    }
  });

  test('Given 低い広い画面 / When 知らせが出る（何も選ばずに振る） / Then 「振る」は動かず、知らせは画面の中で記法の欄の入力に重ならない', async ({ page }) => {
    // Given
    await page.setViewportSize(LOW_VIEWPORTS[0]);
    await createRoomAndOpenDice(page, NAME_A);

    for (const viewport of LOW_VIEWPORTS) {
      await page.setViewportSize(viewport);
      const label = `${viewport.width}×${viewport.height}`;
      // 前の幅で出した知らせを消してから、出る前の位置を測る（「やり直す」は式と知らせを空に戻す）
      await page.getByRole('button', { name: 'やり直す', exact: true }).click();
      await expect(page.locator('.dice-notice-text'), `${label}: 知らせは消えている`).toHaveCount(0);
      const before = await rollButton(page).boundingBox();
      const inputBefore = await notationInput(page).boundingBox();

      // When: 何も選ばずに振る（知らせは式の欄の見出しの行に出る）
      await rollButton(page).click();
      const notice = page.locator('.dice-notice-text');
      await expect(notice, `${label}: 知らせ`).toBeVisible();

      // Then
      expect(await rollButton(page).boundingBox(), `${label}: 知らせが出ても「振る」の箱が動かない`).toEqual(before);
      expect(await notationInput(page).boundingBox(), `${label}: 知らせが出ても記法の欄が動かない`).toEqual(inputBefore);
      await expect(notice, `${label}: 知らせが画面の中`).toBeInViewport({ ratio: 1 });
      const [noticeBox, inputBox] = await Promise.all([notice.boundingBox(), notationInput(page).boundingBox()]);
      if (noticeBox === null || inputBox === null) throw new Error('知らせか記法の欄の箱が測れない');
      expect(noticeBox.y + noticeBox.height, `${label}: 知らせは記法の欄の入力の上（重ならない）`).toBeLessThanOrEqual(inputBox.y + 0.5);
      expect(noticeBox.x + noticeBox.width, `${label}: 知らせは列の右端を越えない`).toBeLessThanOrEqual(inputBox.x + inputBox.width + 0.5);
      expect(await page.evaluate(() => window.scrollY), `${label}: スクロールしていない`).toBe(0);
    }
  });

  /** 知らせの文の箱と、重ならないはずの式の欄の入力・見出しの字を、1 度の評価で（ずれずに）測る。 */
  const probeNotice = (page: Page) =>
    page.evaluate(() => {
      const text = document.querySelector('.dice-notice-text');
      const input = document.querySelector('.dice-field .ui-input');
      const label = document.querySelector('.dice-field label');
      if (text === null || input === null || label === null) return null;
      const lineRects = (element: Element): number => {
        const range = document.createRange();
        range.selectNodeContents(element);
        return range.getClientRects().length;
      };
      const labelRange = document.createRange();
      labelRange.selectNodeContents(label);
      const box = (rect: DOMRect) => ({ x: rect.x, y: rect.y, width: rect.width, height: rect.height });
      return {
        text: text.textContent ?? '',
        lines: lineRects(text),
        overflow: text.scrollWidth - text.clientWidth,
        notice: box(text.getBoundingClientRect()),
        input: box(input.getBoundingClientRect()),
        labelText: box(labelRange.getBoundingClientRect()),
      };
    });

  /** 知らせが 1 行に収まり（折り返さず・省略せず）、式の欄の入力と見出しの字に重ならず、画面の中にある。 */
  const expectNoticeFits = async (page: Page, label: string, expected: RegExp): Promise<void> => {
    const probe = await probeNotice(page);
    if (probe === null) throw new Error(`${label}: 知らせか式の欄が見つからない`);
    expect(probe.text, `${label}: 知らせの文`).toMatch(expected);
    expect(probe.lines, `${label}: 知らせは 1 行（折り返さない）`).toBe(1);
    expect(probe.overflow, `${label}: 知らせは省略されない`).toBeLessThanOrEqual(1);
    expect(probe.notice.y + probe.notice.height, `${label}: 知らせは入力の上（重ならない）`).toBeLessThanOrEqual(probe.input.y + 0.5);
    expect(probe.notice.x, `${label}: 知らせは見出しの字の右（重ならない）`).toBeGreaterThanOrEqual(probe.labelText.x + probe.labelText.width - 0.5);
    expect(probe.notice.x + probe.notice.width, `${label}: 知らせは列の右端を越えない`).toBeLessThanOrEqual(probe.input.x + probe.input.width + 0.5);
    await expect(page.locator('.dice-notice-text'), `${label}: 知らせが画面の中`).toBeInViewport({ ratio: 1 });
  };

  test('Given 低い広い画面（1366×650・1280×650） / When 長い知らせ（修正値の上限・前のダイスが止まるまで振れない）が出る / Then 1 行に収まり、式の入力・見出しの字に重ならず、「振る」は動かない', async ({ page }) => {
    // Given
    await page.setViewportSize(LOW_VIEWPORTS[0]);
    await createRoomAndOpenDice(page, NAME_A);

    for (const viewport of [LOW_VIEWPORTS[0], LOW_VIEWPORTS[1]]) {
      await page.setViewportSize(viewport);
      const label = `${viewport.width}×${viewport.height}`;
      await page.getByRole('button', { name: 'やり直す', exact: true }).click();
      await expect(page.locator('.dice-notice-text'), `${label}: 知らせは消えている`).toHaveCount(0);
      const rollBefore = await rollButton(page).boundingBox();

      // When / Then: 修正値の上限（誤りの知らせ。いちばん長いのは下の「前のダイスが止まるまで振れません」16 字）
      await notationInput(page).fill('2D6+5000');
      await rollButton(page).click();
      await expect(page.locator('.dice-notice-text'), `${label}: 上限の知らせ`).toBeVisible();
      await expectNoticeFits(page, `${label} 上限`, /修正値は ±999 までです/);
      expect(await rollButton(page).boundingBox(), `${label}: 上限の知らせで「振る」が動かない`).toEqual(rollBefore);

      // When / Then: 前のダイスが止まるまで振れない（振った直後から止まるまで出る。16 字）
      await page.getByRole('button', { name: 'やり直す', exact: true }).click();
      await presetButton(page, '2D6').click();
      await rollButton(page).click();
      await expect(page.locator('.dice-notice-text'), `${label}: 振っている間の知らせ`).toBeVisible();
      await expectNoticeFits(page, `${label} 振っている間`, /前のダイスが止まるまで振れません/);
      expect(await rollButton(page).boundingBox(), `${label}: 振っている間の知らせで「振る」が動かない`).toEqual(rollBefore);
      // 止まって知らせが消えてから、次の幅へ
      await expect(page.locator('.dice-notice-text'), `${label}: 止まったら知らせは消える`).toHaveCount(0, { timeout: SETTLE_TIMEOUT_MS });
    }
  });
});

/** 色ちがいで 10 項（1 つずつ 10 個）まで足した状態にする（後ろの項から足すので、前の項の番号が動かない）。 */
async function buildTenTerms(page: Page): Promise<void> {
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
 * @requirements #725 まとめ役の決め（2026-12-06: 広い幅で入力と盤を 1 画面に収める）・設計 §12.2（知らせの出入りで位置が動かない）
 */
test.describe('ダイスの入力は境の幅でも崩れず、理由や知らせの出入りで位置が動かない', () => {
  test('Given 境の幅（1920・1280・1024・1023・640・639・430） / When 開く / Then 横スクロールが出ず、面の行が折り返さない', async ({ page }) => {
    // Given
    await createRoomAndOpenDice(page, NAME_A);
    await notationInput(page).fill('10D6');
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

  test('Given 9D6 / When 10D6 にして上限の理由が出る / Then 面のボタンと「振る」の位置が動かない（430・1280）', async ({ page }) => {
    // Given
    await createRoomAndOpenDice(page, NAME_A);
    for (const width of [430, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await notationInput(page).fill('9D6');
      await expect(addDieButton(page, 6)).not.toHaveAttribute('aria-disabled', 'true');
      const before = await faceTops(page);
      // 理由は面の一覧の下に 1 つ。出入りで、その下の足し引き・記法の欄も動かない
      const modifierBefore = await pageTop(modifierUpButton(page));
      const notationBefore = await pageTop(notationInput(page));
      // 「振る」は狭い幅では下端に留まる帯なので、位置を比べるのは入力が右の列に入る幅（帯が留まらない）だけ
      const rollBefore = await pageTop(rollButton(page));

      // When
      await notationInput(page).fill('10D6');
      await expect(addDieButton(page, 6)).toHaveAccessibleDescription(/ダイスは 1 回に \d+ 個まで/);

      // Then
      const after = await faceTops(page);
      after.forEach((top, index) => expect(top, `${width}: ${index + 1} 番目の面が理由の出入りで動かない`).toBeCloseTo(before[index] ?? Number.NaN, 0));
      expect(await pageTop(modifierUpButton(page)), `${width}: 足し引きが理由の出入りで動かない`).toBeCloseTo(modifierBefore, 0);
      expect(await pageTop(notationInput(page)), `${width}: 記法の欄が理由の出入りで動かない`).toBeCloseTo(notationBefore, 0);
      if (width >= 1024) expect(await pageTop(rollButton(page)), `${width}: 「振る」が動かない`).toBeCloseTo(rollBefore, 0);
    }
  });

  test('Given 広い幅（1024・1280） / When 知らせが出る / Then 「振る」の位置が動かず、いちばん長い知らせも欄に収まる', async ({ page }) => {
    // Given
    await createRoomAndOpenDice(page, NAME_A);
    for (const width of [1024, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      const before = await pageTop(rollButton(page));

      // When: 何も選ばずに振って、「振るダイスを選んでください」を出す
      await rollButton(page).click();
      const text = page.locator('.dice-notice-text');
      await expect(text).toBeVisible();

      // Then: 位置が動かない。この欄に出うる文のうち最長のもの（`error-messages.ts` の DICE_INVALID_MODIFIER と、`copy-input.ts` の ROLLING_HINT。
      // 字数は 14 字と 16 字）を同じ要素に当てても動かない（サーバーの応答の DICE_INVALID_RANDOM などは、この欄には出ない）
      expect(await pageTop(rollButton(page)), `${width}: 知らせが出ても動かない`).toBeCloseTo(before, 0);
      for (const longest of ['修正値は ±999 までです', '前のダイスが止まるまで振れません']) {
        await text.evaluate((el, message) => {
          el.textContent = message;
        }, longest);
        expect(await pageTop(rollButton(page)), `${width}: 「${longest}」でも動かない`).toBeCloseTo(before, 0);
      }
    }
  });

  test('Given 10 項 / When 最後の項の色の選択と「色ちがいで足す」へ Tab で進む / Then 部品と輪が欄の中に全部見える', async ({ page }) => {
    // Given
    await page.setViewportSize({ width: 1280, height: 800 });
    await createRoomAndOpenDice(page, NAME_A);
    await buildTenTerms(page);

    // When / Then: 輪（2px＋離れ 3px）と小さいボタンの押せる範囲の広げ（5px）を足した範囲が、欄の中に収まる
    const select = termColorSelect(page, 10, '1D20');
    await select.focus();
    for (const target of [select, variantButton(page, 10, '1D20')]) {
      if (target !== select) await page.keyboard.press('Tab');
      await expect(target).toBeFocused();
      const clearance = await target.evaluate((el) => {
        const scroller = el.closest('.dice-preview');
        if (scroller === null) throw new Error('.dice-preview が無い');
        const box = el.getBoundingClientRect();
        const frame = scroller.getBoundingClientRect();
        return { top: box.top - frame.top, bottom: frame.bottom - box.bottom };
      });
      expect(clearance.top, '上に輪の分の余白').toBeGreaterThanOrEqual(5);
      expect(clearance.bottom, '下に輪の分の余白').toBeGreaterThanOrEqual(5);
    }
  });
});

