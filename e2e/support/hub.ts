/**
 * 玄関（ハブ）を通る共通の手順と選択子。道具ごとの support はここを呼ぶ（#723）。
 *
 * **入口は玄関の札だけである**（`docs/adr/0018`）。ここが通らなくなったら、手順が古いのではなく
 * 入口が壊れている。
 */
import type { Locator, Page } from '@playwright/test';

/** 選択画面のツールの札。ここから各ツールへ入る（#95 S5a・R1）。 */
export function toolCard(page: Page, name: string): Locator {
  return page.getByRole('list', { name: 'ツール' }).getByRole('link', { name: new RegExp(name) });
}

/**
 * 共通の見出し（`RoomHeader`（`packages/invite-ui`）の `.ui-invite-url`）が画面に出している参加 URL。
 * 招待の欄がたたまれているときは見えない（timer は `revealInvite` で開く）。
 *
 * この要素は素の `<span>` でアクセシブル名を持たないため、
 * **可視テキストの形で掴む**しかない。範囲を狭めるために「`http` で始まる文字列」
 * という形そのものを条件にしている。
 *
 * **`page.url()` で代用してはいけない。** 検証対象は招待パネルが *生成する*
 * 文字列であって、いま自分が居る場所ではない（#76 F-1）。
 */
export function invitedUrlText(page: Page): Locator {
  return page.getByText(/^https?:\/\/\S+$/);
}

/**
 * 玄関でルームを作って札（`card`）の道具を開き、**招待パネルが出している参加用 URL** を返す。
 *
 * 参加用 URL は**札を押す前に**読む。開いたことの確かめ（`expectOpen`）は道具ごとに違う。
 */
export async function openToolFromLanding(
  page: Page,
  name: string,
  card: string,
  expectOpen: (page: Page) => Promise<void>,
): Promise<string> {
  await page.goto('/');
  await page.getByLabel('あなたの名前').fill(name);
  await page.getByRole('button', { name: 'ルームを作る' }).click();
  const inviteUrl = await page.getByLabel('参加用 URL').inputValue();
  await toolCard(page, card).click();
  await expectOpen(page);
  return inviteUrl;
}

/**
 * 渡された参加用 URL を玄関で開いて名乗り、札（`card`）の道具を開く。
 *
 * **呼び出し側は必ず別の `BrowserContext` の page を渡すこと**（同じ文脈だと 1 人目として復帰する）。
 */
export async function joinToolByInvite(
  page: Page,
  url: string,
  name: string,
  card: string,
  expectOpen: (page: Page) => Promise<void>,
): Promise<void> {
  await page.goto(url);
  await page.getByLabel('あなたの名前').fill(name);
  await page.getByRole('button', { name: '参加する' }).click();
  await toolCard(page, card).click();
  await expectOpen(page);
}
