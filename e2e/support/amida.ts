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

/** 行き先 n（1 始まり）の回数の欄。 */
export function destinationCount(page: Page, n: number): Locator {
  return page.getByLabel(`行き先 ${n} の回数`, { exact: true });
}

/**
 * 行き先の行を入れる（いまの行を上から使い、足りなければ「行き先を足す」で足す）。
 * 入れる前の行の数が `rows` より多い場合は考えない（呼び出し側は 1 行の初期状態から使う）。
 */
export async function fillDestinations(page: Page, rows: readonly { readonly name: string; readonly count: number }[]): Promise<void> {
  for (const [i, row] of rows.entries()) {
    const n = i + 1;
    if ((await destinationName(page, n).count()) === 0) await page.getByRole('button', { name: '行き先を足す', exact: true }).click();
    await destinationName(page, n).fill(row.name);
    await destinationCount(page, n).fill(String(row.count));
  }
}

/** 割り振る人のチェック（読み上げ名は名前。自分は「名前（自分）」）。 */
export function memberCheckbox(page: Page, name: string): Locator {
  return setupPanel(page).getByRole('checkbox', { name, exact: true });
}

/** 「行き先を伏せる」のチェック。 */
export function hiddenCheckbox(page: Page): Locator {
  return page.getByRole('checkbox', { name: '行き先を伏せる', exact: true });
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

/** n 列目（1 始まり）のボタン。読み上げ名は「n 列目・持ち主・行き先 X」。 */
export function lineButton(page: Page, n: number): Locator {
  return linesList(page).getByRole('button', { name: new RegExp(`^${n} 列目・`) });
}

/** n 列目の読み上げ名の期待（持ち主と行き先の字から組む）。 */
export function lineName(n: number, owner: string, destination: string): string {
  return `${n} 列目・${owner}・行き先 ${destination}`;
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

/** 結果の表の本体の行を、上から読む。 */
export async function readResult(page: Page): Promise<ResultRowText[]> {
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
