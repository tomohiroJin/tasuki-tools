/**
 * メモ（#956）の共通手順と選択子。`support/vote.ts` と同じ作り。
 *
 * **入口は玄関の札 `Memo` である**（`docs/adr/0018`）。選択子は画面の文言（`apps/memo-web/src/copy.ts`）に合わせる。
 */
import { expect, type Locator, type Page } from '@playwright/test';
import { joinToolByInvite, openToolFromLanding } from './hub';

const CARD_NAME = 'Memo';

async function expectMemoOpen(page: Page): Promise<void> {
  await expect.poll(() => new URL(page.url()).pathname, { message: 'メモの公開パス' }).toBe('/memo/');
  await expect(page.getByRole('heading', { level: 1, name: 'メモ', exact: true })).toBeVisible();
  await expect(addButton(page)).toBeVisible();
}

/** 玄関でルームを作ってメモを開き、招待パネルが出している参加用 URL を返す。 */
export async function openMemoTool(page: Page, name: string): Promise<string> {
  return openToolFromLanding(page, name, CARD_NAME, expectMemoOpen);
}

/** 参加用 URL を玄関で開いて名乗り、メモを開く。**別の `BrowserContext` の page を渡すこと。** */
export async function joinMemoTool(page: Page, url: string, name: string): Promise<void> {
  await joinToolByInvite(page, url, name, CARD_NAME, expectMemoOpen);
}

export function keywordField(page: Page): Locator {
  return page.getByRole('textbox', { name: 'キーワード', exact: true });
}

export function bodyField(page: Page): Locator {
  return page.getByRole('textbox', { name: '内容', exact: true });
}

export function addButton(page: Page): Locator {
  return page.getByRole('button', { name: '足す', exact: true });
}

/** 一覧（ここだけが送れる領域） */
export function memoRegion(page: Page): Locator {
  return page.getByRole('region', { name: 'メモの一覧', exact: true });
}

/** 1 件ずつの行。親の listitem は子の字も含むので、行の箱（`.memo-item`）で数える */
export function memoRows(page: Page): Locator {
  return memoRegion(page).locator('.memo-item');
}

/** キーワードと内容を書いて足し、欄が空になるまで待つ */
export async function addMemo(page: Page, keyword: string, body: string): Promise<void> {
  await keywordField(page).fill(keyword);
  await bodyField(page).fill(body);
  await bodyField(page).press('Enter');
  await expect(bodyField(page)).toHaveValue('');
}

/** その字を含む行 */
export function memoRow(page: Page, text: string): Locator {
  return memoRows(page).filter({ hasText: text });
}

/** その行の「直す」（読み上げ名は「…」を直す） */
export function editButton(page: Page, text: string): Locator {
  return memoRow(page, text).getByRole('button', { name: /を直す$/ });
}
