/**
 * あみだくじの共通手順と選択子（#735）。`support/checkin.ts` と同じ作り。
 *
 * **入口は玄関の札だけである**（`docs/adr/0018`）。札の名前は `Amida`（`apps/landing/src/tools.ts`）。
 * 画面の目印（ボタン名・見出し・読み上げ名）は `apps/amida-web/src/copy.ts` から写した。ここが通らなくなったら、
 * 手順が古いのではなく画面の文言か入口が変わっている。
 */
import { expect, type Locator, type Page } from '@playwright/test';
import { joinToolByInvite, openToolFromLanding } from './hub';

/** あみだくじの画面が開いていること（公開パスと見出し）。 */
async function expectAmidaOpen(page: Page): Promise<void> {
  await expect.poll(() => new URL(page.url()).pathname, { message: 'あみだくじの公開パス' }).toBe('/amida/');
  await expect(page.getByRole('heading', { level: 1, name: 'あみだくじ', exact: true })).toBeVisible();
}

/** 玄関でルームを作ってあみだくじを開き、**招待パネルが出している参加用 URL** を返す。 */
export async function openAmidaTool(page: Page, name: string): Promise<string> {
  return openToolFromLanding(page, name, 'Amida', expectAmidaOpen);
}

/**
 * 渡された参加用 URL を玄関で開いて名乗り、あみだくじを開く。
 *
 * **呼び出し側は必ず別の `BrowserContext` の page を渡すこと**（同じ文脈だと 1 人目として復帰する）。
 */
export async function joinAmidaTool(page: Page, url: string, name: string): Promise<void> {
  await joinToolByInvite(page, url, name, 'Amida', expectAmidaOpen);
}

// ── 用意 ─────────────────────────────────────────────────────

/** 用意の区画（見出し「あみだを用意する」）。 */
export function setupPanel(page: Page): Locator {
  return page.getByRole('region', { name: 'あみだを用意する', exact: true });
}

/** 行き先 n（1 始まり）の名前の欄。 */
export function destinationName(page: Page, n: number): Locator {
  return page.getByLabel(`行き先 ${n} の名前`, { exact: true });
}

/** 行き先を足す欄（最後の 1 つ。上限のときも出る固定の欄で、Enter・欄を離れると行になる。手が止まっただけでは行にならない。読み上げ名は「行き先を足す」）。 */
export function emptyDestination(page: Page): Locator {
  return page.getByLabel('行き先を足す', { exact: true });
}

/**
 * 行き先の行を入れる（足す欄に入れて Enter で行にする。回数は「＋」で増やす）。
 * 入れる前の行は足す欄だけの初期状態から使う。
 */
export async function fillDestinations(page: Page, rows: readonly { readonly name: string; readonly count: number }[]): Promise<void> {
  for (const row of rows) {
    await emptyDestination(page).fill(row.name);
    await emptyDestination(page).press('Enter');
    for (let k = 1; k < row.count; k++) await page.getByRole('button', { name: `「${row.name}」の回数を 1 つ多く`, exact: true }).click();
  }
}

/** 割り振る人の札（読み上げ名は名前。自分は「名前（自分）」。押して入・切し、状態は aria-pressed）。 */
export function memberToggle(page: Page, name: string): Locator {
  return setupPanel(page).getByRole('button', { name, exact: true });
}

/** ゲスト（ルームにいない人）の名前の欄・足すボタン・足したゲストの札を消すボタン（#786）。 */
export function guestInput(page: Page): Locator {
  return setupPanel(page).getByRole('textbox', { name: 'ゲストの名前', exact: true });
}
export function guestAddButton(page: Page): Locator {
  return setupPanel(page).getByRole('button', { name: '足す', exact: true });
}
export function guestRemoveButton(page: Page, name: string): Locator {
  return setupPanel(page).getByRole('button', { name: `ゲスト「${name}」を消す`, exact: true });
}

/** 「行き先を開くまで伏せる」のスイッチ。 */
export function hiddenSwitch(page: Page): Locator {
  return page.getByRole('switch', { name: '行き先を開くまで伏せる', exact: true });
}

/** 「テンプレート」の札（押すと保存の欄が開く）。 */
export function templateToggle(page: Page): Locator {
  return page.getByRole('button', { name: 'テンプレート', exact: true });
}

/** 「始める」のボタン。 */
export function startButton(page: Page): Locator {
  return page.getByRole('button', { name: '始める', exact: true });
}

// ── 選ぶ ─────────────────────────────────────────────────────

/** くじの列の並び（読み上げ名「くじの列」）。 */
export function linesList(page: Page): Locator {
  return page.getByRole('list', { name: 'くじの列', exact: true });
}

/** n 列目（1 始まり）の名前の札。読み上げ名は「n 列目・持ち主」。 */
export function lineButton(page: Page, n: number): Locator {
  return linesList(page).getByRole('button', { name: new RegExp(`^${n} 列目・`) });
}

/** n 列目の読み上げ名の期待（持ち主の字から組む）。下の行き先は開くまで伏せた札で、名前の札には含めない。 */
export function lineName(n: number, owner: string): string {
  return `${n} 列目・${owner}`;
}

/** 下の伏せた札（開くまで「？」）。 */
export function hiddenFeet(page: Page): Locator {
  return page.getByRole('img', { name: '伏せた行き先', exact: true });
}

/** 「のこりをランダムに決める」のボタン。 */
export function fillButton(page: Page): Locator {
  return page.getByRole('button', { name: 'のこりをランダムに決める', exact: true });
}

// ── 開いた ───────────────────────────────────────────────────

/** 結果の表（読み上げ名「あみだくじの結果」）。 */
export function resultTable(page: Page): Locator {
  return page.getByRole('table', { name: 'あみだくじの結果', exact: true });
}

/** 結果の名前の札（押すとその人の道をたどる。読み上げ名は「名前 の道をたどる」）。 */
export function traceByName(page: Page, name: string): Locator {
  return page.getByRole('button', { name: `${name} の道をたどる`, exact: true });
}

/** 結果の知らせ（選んだ人 → 行き先の字）。 */
export function readout(page: Page): Locator {
  return page.locator('.amida-readout');
}

/** たどっている間の知らせ。 */
export function tracingNotice(page: Page): Locator {
  return page.getByRole('status').filter({ hasText: /^たどっています…$/ });
}

/** 結果の表の 1 行（行き先・メンバー・手直しの字）。 */
export interface ResultRowText {
  readonly destination: string;
  readonly member: string;
  readonly adjusted: string;
}

/** 結果の「誰がどれか」へ切り替える（結果の既定は「あみだ」。切り替えは演出の後に出る）。 */
export async function showList(page: Page, timeout?: number): Promise<void> {
  const tab = page.getByRole('tab', { name: '誰がどれか', exact: true });
  await expect(tab).toBeVisible(timeout === undefined ? undefined : { timeout });
  if ((await tab.getAttribute('aria-selected')) !== 'true') await tab.click();
}

/**
 * 画面の大きさを替えた後、**画面と盤が新しい大きさに追いついた**か。落ち着いた（同じ測りが続く）だけでは、追いつく前の古い配置も「落ち着いて」見える。
 *
 * 追いつくのは次の 2 つ（どちらも `setViewportSize` の後に遅れる。#784 の直し 1 の調査・負荷の中で 100 回に 2〜3 回、300ms 以上遅れた）。
 * - 画面の高さの単位 `100dvh` が `innerHeight` に追いつく（`innerHeight` は先に変わるが、`dvh` で組む舞台の高さは遅れて変わる）
 * - 盤（`.bd`）の大きさが、置き場（`.amida-board-host`）の測り直し（ResizeObserver → React の描き直し）に追いつく。盤の幅は置き場の幅と同じ（縦の盤は高さも同じ）
 * 盤が無い画面（用意の段・一覧）は、前者だけを見る。
 */
export async function boardCaughtUp(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;visibility:hidden;inline-size:1px;block-size:100dvh;inset-block-start:0';
    document.body.appendChild(probe);
    const dvh = probe.clientHeight;
    probe.remove();
    if (dvh !== window.innerHeight) return false;
    const host = document.querySelector<HTMLElement>('.amida-board-host');
    const board = host?.querySelector<HTMLElement>('.bd');
    if (host === null || host === undefined || board === null || board === undefined) return true;
    if (board.clientWidth !== host.clientWidth) return false;
    return board.classList.contains('bd--v') ? board.clientHeight === host.clientHeight : board.clientHeight >= host.clientHeight;
  });
}

/** 画面と盤が追いつくまで待つ（`boardCaughtUp`）。落ちるのは 8 秒たっても追いつかないときだけ。 */
export async function waitForBoardCaughtUp(page: Page): Promise<void> {
  await expect.poll(() => boardCaughtUp(page), { message: '画面と盤が新しい大きさに追いつかない', timeout: 8000, intervals: [50] }).toBe(true);
}

/** 結果の表の本体の行を、上から読む（「誰がどれか」へ切り替えてから）。 */
export async function readResult(page: Page): Promise<ResultRowText[]> {
  await showList(page);
  const rows = resultTable(page).locator('tbody tr');
  const out: ResultRowText[] = [];
  for (let i = 0; i < (await rows.count()); i++) {
    const row = rows.nth(i);
    const cells = row.locator('td');
    out.push({
      destination: ((await row.locator('th').textContent()) ?? '').trim(),
      member: ((await cells.nth(0).textContent()) ?? '').trim(),
      adjusted: ((await cells.nth(1).textContent()) ?? '').trim(),
    });
  }
  return out;
}

/** 行き先 `destination` の行の「入れ替える」ボタン。 */
export function swapButton(page: Page, destination: string): Locator {
  return page.getByRole('button', { name: `「${destination}」のメンバーを入れ替える`, exact: true });
}

/** 「Markdown でコピー」のボタン。 */
export function copyMarkdownButton(page: Page): Locator {
  return page.getByRole('button', { name: 'Markdown でコピー', exact: true });
}

/** 「CSV で保存」のボタン。 */
export function csvButton(page: Page): Locator {
  return page.getByRole('button', { name: 'CSV で保存', exact: true });
}
