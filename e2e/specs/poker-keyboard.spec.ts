/**
 * poker のキーボードの近道（#743）。
 *
 * **タグを付けない（`local` 専用）。** 2 つ目の文脈（相手の画面）も開き、隠しモードを含み、本番の枠を使うので、
 * `poker-card-table.spec.ts` と同じく付けない。
 */
import { expect, test } from '../fixtures/test';
import type { Locator, Page } from '@playwright/test';
import { expectReadable, resolveColors, scanContrast } from '../support/a11y';
import { chooseCard, createRoom, joinRoom, resultsSection, seatCard, turnRecordingOn } from '../support/poker';

const table = (page: Page) => page.getByRole('region', { name: 'トランプのポーカー' });
const pickable = (page: Page) => table(page).getByRole('group', { name: 'あなたの手' }).getByRole('button');
const card = (page: Page, label: string) => page.getByRole('button', { name: label, exact: true });
const KEY_BUTTON = 'キーボードの近道';
const KEY_TOGGLE = 'キーで操作する';

/** 札の番号を持つ要素（番号は `data-key` 属性で、CSS の疑似要素が描く。札の textContent には入れない） */
const cardKeys = (page: Page) => page.locator('.card-hand [data-key]');
/** 記録の上の「いま見積もっているもの」の題（記録が入のときだけ出る） */
const currentTitle = (page: Page) => page.locator('.estimate-item:not(.estimate-item--inline) .estimate-item-title');
/** 要素の番号（`data-key`）を前から順に。属性の値を読むだけで、画面に描かれたかは見ない（描画は {@link paintedKeysOf}） */
const keysOf = (locator: Locator) => locator.evaluateAll((els) => els.map((el) => el.getAttribute('data-key')));
/**
 * 要素の `::after` が**実際に描く内容**（計算値の `content`）を前から順に。
 * CSS のセレクタを壊すと `none` か `normal` になる。値の形（引用符つきか）は決め打ちせず、呼び側で見る
 */
const paintedOf = (locator: Locator) => locator.evaluateAll((els) => els.map((el) => getComputedStyle(el, '::after').content));
/** 描かれた内容が「何かを描いている」か（`none`・`normal`・空でない）。番号の字を含むことも見る */
function expectPainted(painted: readonly string[], keys: readonly string[]): void {
  expect(painted).toHaveLength(keys.length);
  painted.forEach((content, i) => {
    expect(['none', 'normal', ''], `::after の content が空: ${content}`).not.toContain(content);
    expect(content, `番号 ${keys[i]} の字が描かれていない`).toContain(keys[i]!);
  });
}

/** 1 人のルームで ☕ → 開く → 再投票 → ☕ → 開くまでをキー（`0`・`v`）で進める（入口・設計 E-2） */
async function enterByKeys(page: Page): Promise<void> {
  await page.keyboard.press('0');
  await expect(page.getByRole('button', { name: '再投票' })).toBeVisible();
  await page.keyboard.press('v');
  await expect(page.getByRole('button', { name: '票を公開する' })).toBeVisible();
  await page.keyboard.press('0');
  await expect(table(page)).toBeVisible();
}

test.describe('poker のキーボードの近道（#743）', () => {
  test('Given 2 人のルーム / When 数字・R・V・N をキーで押す / Then 札が出て、公開・再投票・次のアイテムへが進む', async ({ page, openPeer }) => {
    const roomUrl = await createRoom(page, 'kb-a');
    const peer = (await openPeer('kb-b')).page;
    await joinRoom(peer, roomUrl, 'kb-b');
    await expect(page.getByRole('heading', { name: '参加者（2人）' })).toBeVisible();
    // 記録を入にする。いま見積もっているものの題（見積もり N）で、再投票（v）と次のアイテムへ（n）を見分ける
    await turnRecordingOn(page);
    await expect(currentTitle(page)).toHaveText('見積もり 1');
    await expect(currentTitle(peer)).toHaveText('見積もり 1');

    // 札に位置の番号が付く（1〜9・0）。さらに、CSS の `::after` が番号を実際に描いている（属性だけでは描画を保証しない）
    const estimateKeys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];
    await expect.poll(() => keysOf(cardKeys(page))).toEqual(estimateKeys);
    expectPainted(await paintedOf(cardKeys(page)), estimateKeys);

    // 5 → 5 番目の札（5）が選ばれる。もう 1 人は投票していないので開票されない
    await page.keyboard.press('5');
    await expect(card(page, '5')).toHaveAttribute('aria-pressed', 'true');

    // r → 公開（結果の区画）
    await page.keyboard.press('r');
    await expect(resultsSection(page)).toBeVisible();
    await expect(resultsSection(peer)).toBeVisible();

    // v → 投票中に戻る。再投票なので、アイテムは同じ「見積もり 1」のまま
    await page.keyboard.press('v');
    await expect(page.getByRole('button', { name: '票を公開する' })).toBeVisible();
    await expect(resultsSection(page)).toHaveCount(0);
    await expect(currentTitle(page)).toHaveText('見積もり 1');

    // もう一度 5・r の後に n → 次のアイテム（投票中）。アイテムが「見積もり 2」へ進む（v では進まない）
    await page.keyboard.press('5');
    await page.keyboard.press('r');
    await expect(resultsSection(page)).toBeVisible();
    await page.keyboard.press('n');
    await expect(page.getByRole('button', { name: '票を公開する' })).toBeVisible();
    await expect(resultsSection(page)).toHaveCount(0);
    await expect(currentTitle(page)).toHaveText('見積もり 2');
    await expect(currentTitle(peer)).toHaveText('見積もり 2');
  });

  test('Given 記録が入でアイテム名を入力中 / When r を打つ / Then 公開されず、欄に r が入る', async ({ page }) => {
    await createRoom(page, 'kb-field');
    await turnRecordingOn(page);
    await page.locator('.estimate-item:not(.estimate-item--inline) .estimate-item-title').click();
    const input = page.getByRole('textbox', { name: 'いま見積もっているもの' });
    await input.fill('');
    await page.keyboard.press('r');
    await expect(input).toHaveValue('r');
    await expect(page.getByRole('button', { name: '票を公開する' })).toBeVisible();
    await expect(resultsSection(page)).toHaveCount(0);
  });

  test('Given 一覧で切った / When 5 を押して、再読み込みしてもう一度押す / Then どちらも札は出ず、番号も無い', async ({ page }) => {
    await createRoom(page, 'kb-off');
    await page.getByRole('button', { name: KEY_BUTTON }).click();
    const toggle = page.getByRole('button', { name: KEY_TOGGLE });
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await expect(cardKeys(page)).toHaveCount(0);
    // 切のときは札の `::after` も何も描かない（10 枚とも `none`）
    const offPainted = await paintedOf(page.locator('.card-hand .card-face'));
    expect(offPainted).toHaveLength(10);
    expect(offPainted.every((content) => content === 'none')).toBe(true);

    // フォーカスをボタンから外して 5 を押す。続けてボタンで 8 を出す（1 人なので出た札で開票される）。
    // 5 が効いていたら、先に 5 で開票されて 8 のボタンは押せない。効かなければ 8 だけが出る
    await page.locator('body').click({ position: { x: 0, y: 0 } });
    await page.keyboard.press('5');
    await chooseCard(page, '8');
    await expect(resultsSection(page)).toBeVisible();
    await expect(seatCard(page, 'kb-off')).toHaveAccessibleName('8');

    // 再投票（ボタン）して再読み込み。切のまま（番号も無い）。同じく 5 を押してからボタンで 13 を出す
    await page.getByRole('button', { name: '再投票' }).click();
    await expect(page.getByRole('button', { name: '票を公開する' })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('heading', { name: 'プランニングポーカー' })).toBeVisible();
    await expect(cardKeys(page)).toHaveCount(0);
    await page.keyboard.press('5');
    await chooseCard(page, '13');
    await expect(resultsSection(page)).toBeVisible();
    await expect(seatCard(page, 'kb-off')).toHaveAccessibleName('13');
  });

  test('Given ☕ で隠しモードに入る / When 1・4・Enter・A をキーで押す / Then チェンジ・もう一度が進み、Escape を押しても閉じない', async ({ page }) => {
    await createRoom(page, 'kb-table');
    await enterByKeys(page);
    await expect(pickable(page)).toHaveCount(5);
    // 手のカードに番号が付き、`::after` が実際に描いている
    const handKeys = ['1', '2', '3', '4', '5'];
    await expect.poll(() => keysOf(table(page).locator('[data-key]'))).toEqual(handKeys);
    expectPainted(await paintedOf(table(page).locator('[data-key]')), handKeys);

    // 1 と 4 を選び（キー）、Enter でチェンジ。1 人なので全員の手がすぐ開く
    await page.keyboard.press('1');
    await page.keyboard.press('4');
    await expect(pickable(page).nth(0)).toHaveAttribute('aria-pressed', 'true');
    await expect(pickable(page).nth(3)).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Enter');
    await expect(table(page).getByText('全員の手が開きました')).toBeVisible();

    // A でもう一度（配り直し）
    await page.keyboard.press('a');
    await expect(table(page).getByText('全員の手が開きました')).toHaveCount(0);
    await expect(pickable(page)).toHaveCount(5);

    // Escape では見積もりに戻らない（閉じるのはボタンだけ）。先に数字が効くことを取り、
    // Escape の後にも数字が効き（テーブルが残っている）、先の選びも残っていることを見る
    await page.keyboard.press('2');
    await expect(pickable(page).nth(1)).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Escape');
    await page.keyboard.press('3');
    await expect(pickable(page).nth(2)).toHaveAttribute('aria-pressed', 'true');
    await expect(pickable(page).nth(1)).toHaveAttribute('aria-pressed', 'true');
    await expect(table(page)).toBeVisible();
  });

  test('Given 一覧を開いた / When 見積もりと隠しモードの両方で字の色を測る / Then 注記を含め AA を満たす', async ({ page }) => {
    await createRoom(page, 'kb-contrast');
    const [ivoryDim] = await resolveColors(page, ['--ivory-dim']);
    // 一覧の注記は羅紗（暗い面）の上の弱い字。`--coal-soft` では 2.14:1 だった（羅紗の重なりの先頭は body の `::after`）
    const noteOnFelt = `${ivoryDim!} on ::after`;

    // 見積もり
    await page.getByRole('button', { name: KEY_BUTTON }).click();
    await expect(page.locator('.key-panel-note')).toBeVisible();
    const estimate = await scanContrast(page, 10);
    expectReadable(estimate, 8, []);
    expect([...estimate.pairs].some((p) => p.startsWith(noteOnFelt)), `一覧の注記（${noteOnFelt}）を測っていない`).toBe(true);

    // 隠しモード（一覧を閉じた状態で入り、隠しモード側の一覧を開く）
    await page.getByRole('button', { name: KEY_BUTTON }).click();
    // ボタンにフォーカスがあるとキーは効かない。外してから ☕ のキーで入る
    await page.locator('body').click({ position: { x: 0, y: 0 } });
    await enterByKeys(page);
    await page.getByRole('button', { name: KEY_BUTTON }).click();
    await expect(table(page).locator('.key-panel-note')).toBeVisible();
    const hidden = await scanContrast(page, 10);
    expectReadable(hidden, 8, []);
    expect([...hidden.pairs].some((p) => p.startsWith(noteOnFelt)), `隠しモードの一覧の注記（${noteOnFelt}）を測っていない`).toBe(true);
  });

  test('Given ルームに入った直後 / When 隠しモードに入る前 / Then CardTable の塊を取りに行っていない（入った後は取りに行く）', async ({ page }) => {
    const requested: string[] = [];
    page.on('request', (request) => requested.push(request.url()));
    await createRoom(page, 'kb-chunk');
    await expect(cardKeys(page)).toHaveCount(10);
    expect(requested.filter((url) => /CardTable-[^/]*\.js/.test(url))).toEqual([]);

    // 対照: 隠しモードに入ると取りに行く
    await enterByKeys(page);
    await expect.poll(() => requested.some((url) => /CardTable-[^/]*\.js/.test(url))).toBe(true);
  });
});
