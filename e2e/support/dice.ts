/**
 * ダイスの共通手順と選択子（#725）。
 *
 * **ダイスは玄関の札に載っていない**ので、ルームは玄関で作って（または招待 URL で入って）、
 * 同じ文脈のまま `/dice/?room=CODE` を直接開く。名乗りは玄関で済んでいるので、ダイスの画面は名前を聞かない。
 */
import { expect, type Locator, type Page } from '@playwright/test';
import { denyWebgl2, expectNumbersOnly, settleStageFirstPaint } from './dice-stage';
import { startRollTrace } from './roll-trace';

/** ダイスの画面が開いていること（公開パスと見出し）。 */
async function expectDiceOpen(page: Page): Promise<void> {
  await expect.poll(() => new URL(page.url()).pathname, { message: 'ダイスの公開パス' }).toBe('/dice/');
  await expect(page.getByRole('heading', { level: 1, name: 'ダイス', exact: true })).toBeVisible();
}

/** 参加用 URL からルームのコードを読む。 */
function roomCodeOf(inviteUrl: string): string {
  const code = new URL(inviteUrl).searchParams.get('room');
  if (code === null || code === '') throw new Error(`参加用 URL にルームのコードが無い: ${inviteUrl}`);
  return code;
}

/** 玄関でルームを作り、そのルームのダイスを直接開く。**参加用 URL** を返す。 */
export async function createRoomAndOpenDice(page: Page, name: string): Promise<string> {
  // 「振る」が戻らない揺れの記録（落ちたときだけ添付される。`roll-trace.ts`）。開く前に始める
  await startRollTrace(page);
  await page.goto('/');
  await page.getByLabel('あなたの名前').fill(name);
  await page.getByRole('button', { name: 'ルームを作る' }).click();
  const inviteUrl = await page.getByLabel('参加用 URL').inputValue();
  await page.goto(`/dice/?room=${encodeURIComponent(roomCodeOf(inviteUrl))}`);
  await expectDiceOpen(page);
  await settleStageFirstPaint(page);
  return inviteUrl;
}

/**
 * WebGL2 を使えない端末として、ルームを作ってダイスを開く（盤は数字の盤。3D の最初の表示を待たないので速い。#856）。
 *
 * **盤の描き方に依らない所（札の並び・ログ・入力の帯・盤の区画の箱）を見る試験だけで使う。** 枠「式を組む・保存する」を開く試験では使わない
 * （3D の盤の品質の欄が枠から消え、枠の中身の高さが変わる）。
 * 動きを減らす設定で数字の盤にしないのは、ログの行が止まる前から出て、全部の要素に短い遷移が付く（変えた直後に読むと前の値が返る）から。
 *
 * 前提（盤の外の箱と見た目がどちらの描き方でも同じ）は `dice-layout.spec.ts` の「盤の描き方が変わっても」の試験が見張る。
 */
export async function createRoomAndOpenNumbersDice(page: Page, name: string): Promise<string> {
  await denyWebgl2(page);
  const inviteUrl = await createRoomAndOpenDice(page, name);
  await expectNumbersOnly(page);
  return inviteUrl;
}

/**
 * 参加用 URL を玄関で開いて名乗り、同じルームのダイスを直接開く。
 * **呼び出し側は必ず別の `BrowserContext` の page を渡すこと**（同じ文脈だと 1 人目として復帰する）。
 */
export async function joinRoomAndOpenDice(page: Page, inviteUrl: string, name: string): Promise<void> {
  await startRollTrace(page);
  await page.goto(inviteUrl);
  await page.getByLabel('あなたの名前').fill(name);
  await page.getByRole('button', { name: '参加する' }).click();
  await expect(page.getByRole('list', { name: 'ツール' })).toBeVisible();
  await page.goto(`/dice/?room=${encodeURIComponent(roomCodeOf(inviteUrl))}`);
  await expectDiceOpen(page);
  await settleStageFirstPaint(page);
}

/** 式の入力欄。 */
export function notationInput(page: Page): Locator {
  return page.getByLabel('式', { exact: true });
}

/** 「振る」のボタン。 */
export function rollButton(page: Page): Locator {
  return page.getByRole('button', { name: '振る', exact: true });
}

/** 「振る」を押す（開いている下からのシートを先に閉じる。#769）。 */
export async function rollNow(page: Page): Promise<void> {
  await closeSheets(page);
  await rollButton(page).click();
}

/**
 * 画面を送った直後の押下は、長押しにならない（送りを指で止めただけで振らないため・#907）。
 * 画面を送る操作（`scrollIntoViewIfNeeded`・押せるまで待つ `click`）の後に長押しするときは、送りの直後とみなす時間（150ms）より長く待つ。
 */
export async function settleScroll(page: Page): Promise<void> {
  await page.waitForTimeout(300);
}

/** 「伏せて振る」のチェック。 */
export function secretCheckbox(page: Page): Locator {
  return page.getByLabel('伏せて振る', { exact: true });
}

/** 式を入れて振る。開いたままの下からのシート（積む幅のログ・枠）は後ろを操作できなくするので、先に閉じる。 */
export async function roll(page: Page, notation: string, options: { secret?: boolean } = {}): Promise<void> {
  await closeSheets(page);
  await notationInput(page).fill(notation);
  if (options.secret === true) await secretCheckbox(page).check();
  await rollButton(page).click();
}

/** 開いている下からのシート（`<dialog>`）を Esc で閉じる（広い幅のタブは閉じるものが無い）。 */
export async function closeSheets(page: Page): Promise<void> {
  const open = page.locator('dialog[open]');
  for (let before = await open.count(); before > 0; before = await open.count()) {
    await page.keyboard.press('Escape');
    await expect.poll(() => open.count(), { message: '下からのシートが閉じる' }).toBeLessThan(before);
    // `<dialog>` の `close` イベントは `open` 属性が外れた後に（別のタスクで）届き、そこで「開いた状態」を閉じに戻してフォーカスを開いたボタンへ戻す。
    // 戻る前に次の操作（欄を打つなど）を始めると、途中でフォーカスを奪われて打鍵が落ちる（#769 レビュー 3 回目で揺れた）。
    // シートの中身（`.ui-drawer-body`）は開いている間だけ描かれる（`use-sheet.ts`）ので、無くなったことで「閉じる処理が終わった」を待つ。
    // `close` イベントは画面のフレームの中で届く。Worker で描く（ADR 0044）ので主スレッドのタイマーは止まらないが、開いた直後の最初の表示の間は
    // フレームが 4〜6.5 秒出ないことがあり、その間は `open` 属性が外れても中身が残る（#849）。だから、開いた側（`createRoomAndOpenDice`・
    // `joinRoomAndOpenDice`・再読み込みの後）で最初の表示が終わる（描き終え）のを待ってから操作する。ここの待ちは設定の既定のまま
    await expect(page.locator('.ui-drawer-body'), 'シートの閉じる処理が終わる（中身が外れ、フォーカスが戻る）').toHaveCount(0);
  }
}

/**
 * 幅を替えた直後の画面が、今の幅の作り（広い幅のタブ・積む幅のシート）に描き変わるのを待つ。
 *
 * 幅の判定（`useWideRail`）は `matchMedia` の `change` イベントで React へ届き、このイベントは**描画の 1 フレームの中で**配られる（#849）。
 * フレームが出ない間（最初の表示の 4〜6.5 秒。`settleStageFirstPaint`）は、`matchMedia(...).matches` が新しい幅でも React は古い作りのまま。
 * 最初の表示が終わってから操作するので、この待ちは設定の既定のまま、古い作りが今の作りへ追いつくまでを見る。
 * フレームを自分で進める手（`requestAnimationFrame` を待つ）は、時計を止めた画面（`pauseClockNow`）で固まるので使わない。
 * 固定の時間は待たず、CSS の境目（64rem）が今どちらかを読み、その作りの部品が描かれるのを待つ（ページの時計は使わない）。
 */
export async function settleRailLayout(page: Page): Promise<void> {
  const wide = await page.evaluate(() => window.matchMedia('(width >= 64rem)').matches);
  // 積む幅では、広い幅の作り（タブ）が無くなったことを待つ（開いたシートの後ろのボタンは操作の対象外なので、ボタンは待たない）
  if (wide) await expect(page.getByRole('tablist')).toBeVisible();
  else await expect(page.locator('.dice-tabs')).toHaveCount(0);
}

/** ログを開く（#769。ログは既定で閉じている）。広い幅は脇のタブ「ログ N」を、積む幅はボタン「ログ N」（下からのシート）を押す。開いていれば何もしない。 */
export async function openLog(page: Page): Promise<void> {
  // 幅を替えた直後は、React が幅の判定を描き直すまでの間、古い作りのまま（`settleRailLayout`）
  await settleRailLayout(page);
  if (await logRegion(page).isVisible()) return;
  // 広い幅はタブ・積む幅はボタン（描かれるまで待つ。どちらも名前は「ログ N」）
  await page.getByRole('tab', { name: /^ログ/ }).or(page.getByRole('button', { name: /^ログ/ })).first().click();
  await expect(logRegion(page)).toBeVisible();
}

/** 脇のタブ「パターン」を選ぶ（広い幅。積む幅は札の 1 列が常にあるので何もしない）。 */
export async function showPatterns(page: Page): Promise<void> {
  // 幅を替えた直後は、React が描き直すまで古い作りのまま（広い幅のタブが残っていて、数えた後に消える。`settleRailLayout`）
  await settleRailLayout(page);
  const tab = page.getByRole('tab', { name: 'パターン', exact: true });
  if ((await tab.count()) > 0 && (await tab.getAttribute('aria-selected')) !== 'true') await tab.click();
}

/** 「式を組む・保存する」の枠を開く（広い幅は「式を組む・保存」、積む幅は「式を組む」のボタン）。 */
export async function openPanel(page: Page): Promise<Locator> {
  const panel = page.getByRole('dialog', { name: '式を組む・保存する' });
  if (await panel.isVisible()) return panel;
  await showPatterns(page);
  // 広い幅は「式を組む・保存」・積む幅は「式を組む」（読み込み直した直後は、どちらかが描かれるまで待つ）
  await page
    .getByRole('button', { name: '式を組む・保存', exact: true })
    .or(page.getByRole('button', { name: '式を組む', exact: true }))
    .click();
  await expect(panel).toBeVisible();
  return panel;
}

/** ログの区画（見出し「ログ」）。 */
export function logRegion(page: Page): Locator {
  return page.getByRole('region', { name: 'ログ', exact: true });
}

/** ログの行（新しい順）。 */
export function logEntries(page: Page): Locator {
  return logRegion(page).locator('.dice-entry');
}

/** ログの 1 行から読んだ値。 */
export interface EntryReading {
  readonly values: readonly number[];
  readonly modifier: number;
  readonly total: number;
}

/** ログの行から、出目・修正値・合計を読む（修正値の表記が無ければ 0）。 */
export async function readEntry(entry: Locator): Promise<EntryReading> {
  const values = (await entry.locator('.dice-entry-value').allTextContents()).map(Number);
  const totalText = (await entry.locator('.dice-entry-total').textContent()) ?? '';
  const total = /合計\s*(-?\d+)/.exec(totalText);
  if (total === null) throw new Error(`合計が読めない: ${totalText}`);
  // 修正値は出目の札の行の中（合計の要素の外。#769 レビュー 1 回目 8）
  const mod = entry.locator('.dice-entry-mod');
  const modifier = /^\s*([+-]\d+)/.exec((await mod.count()) > 0 ? ((await mod.first().textContent()) ?? '') : '');
  return { values, modifier: modifier === null ? 0 : Number(modifier[1]), total: Number(total[1]) };
}
