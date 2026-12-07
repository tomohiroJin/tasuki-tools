/**
 * 持ち帰りの箱（#741）。道具の画面で「持ち帰りに入れる」を押すと、玄関の区画「持ち帰り」に節として並ぶ。
 *
 * **タグを付けない（`local` 専用）。** 実ルームを作って中身を確かめるもので、本番の煙（`@core`）には要らない。
 * 箱の節は 2 つ（Check-in Cards の匿名の回・Planning Poker の見積もりの記録）。シナリオごとにルームを作り直す。
 */
import { readFile } from 'node:fs/promises';
import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../fixtures/test';
import { chooseMethod, handCard, joinCheckinTool, openCheckinTool } from '../support/checkin';
import { chooseCard, joinRoom, resultsSection, turnRecordingOn } from '../support/poker';

type OpenPeer = (label: string) => Promise<{ page: Page }>;

const PUT = { name: '持ち帰りに入れる', exact: true } as const;
const STORED = '持ち帰りに入れました';
const NAME_A = 'tk-checkin-a';
const NAME_B = 'tk-checkin-b';
const NAME_C = 'tk-poker-c';
const NAME_D = 'tk-hub-d';
const NAME_E = 'tk-hub-e';
const ITEM = 'PROJ-741';

/** 玄関の区画「持ち帰り」。 */
function panel(page: Page): Locator {
  return page.getByRole('region', { name: '持ち帰り', exact: true });
}

/** 区画の節（入れた順）。 */
function items(page: Page): Locator {
  return panel(page).locator('.hub-takeaway-item');
}

/** 区画の全文の欄。 */
function fullText(page: Page): Locator {
  return panel(page).getByRole('textbox', { name: '持ち帰る Markdown' });
}

function pending(page: Page, n: number): Locator {
  // 区画の件数の知らせは役割 `status` でなく `aria-live="polite"`（TakeawayPanel）
  return panel(page).locator('[aria-live="polite"]').filter({ hasText: `まだ持ち帰っていないもの: ${n} 件` });
}

/**
 * 「持ち帰りに入れる」の隣の知らせ。役割 `status` ではなく `aria-live="polite"` の要素（部品が役割を名乗らない）で、
 * 入れた後の文言で引く。
 */
function storedNote(scope: Page | Locator): Locator {
  return scope.locator('[aria-live="polite"]').filter({ hasText: STORED });
}

/** poker の見積もりの記録（1280 の脇）。 */
function pokerLog(page: Page): Locator {
  return page.locator('.room-log--side');
}

/** 「いま見積もっているもの」を入れ直す（題名のボタン → 入力 → Enter）。 */
async function setItem(page: Page, item: string): Promise<void> {
  const title = page.locator('.estimate-item:not(.estimate-item--inline) .estimate-item-title');
  await title.click();
  const input = page.getByRole('textbox', { name: 'いま見積もっているもの' });
  await input.fill(item);
  await input.press('Enter');
  await expect(title).toHaveText(item);
}

/** poker の記録を持ち帰りに入れ、入れた知らせが出るまで待つ。 */
async function putPoker(poker: Page): Promise<void> {
  await pokerLog(poker).getByRole('button', PUT).click();
  await expect(storedNote(pokerLog(poker))).toBeVisible();
}

/** 参加用 URL を玄関で開いて名乗り、選択画面（箱の区画つき）に着く。 */
async function joinHub(page: Page, url: string, name: string): Promise<void> {
  await page.goto(url);
  await page.getByLabel('あなたの名前').fill(name);
  await page.getByRole('button', { name: '参加する' }).click();
  await expect(page.getByRole('list', { name: 'ツール' })).toBeVisible();
}

interface Box {
  readonly inviteUrl: string;
  readonly poker: Page;
  /** 玄関にいる人 */
  readonly hub: Page;
}

/**
 * checkin の匿名の回（ROTI）と poker の見積もりを、この順に持ち帰りへ入れ、玄関の画面を 1 枚返す。
 * `item` を渡すと poker の「いま見積もっているもの」をその名前にしてから入れる。
 */
async function fillBox(page: Page, openPeer: OpenPeer, label: string, item?: string): Promise<Box> {
  // checkin: 2 人が同じ札を出して開き、匿名の回の結果を入れる
  const inviteUrl = await openCheckinTool(page, NAME_A);
  const b = (await openPeer(`${label}-checkin-b`)).page;
  await joinCheckinTool(b, inviteUrl, NAME_B);
  await chooseMethod(page, 'チェックアウト', 'ROTI（時間に見合ったか）');
  await handCard(page, '4').click();
  await handCard(b, '4').click();
  await page.getByRole('button', PUT).click();
  await expect(storedNote(page)).toBeVisible();

  // poker: 1 人で投票して開き、記録を入れる（記録は既定で切れているので入れる）
  const poker = (await openPeer(`${label}-poker-c`)).page;
  await poker.setViewportSize({ width: 1280, height: 900 });
  await joinRoom(poker, inviteUrl, NAME_C);
  await turnRecordingOn(poker);
  await chooseCard(poker, '5');
  await expect(resultsSection(poker)).toBeVisible();
  if (item !== undefined) await setItem(poker, item);
  await putPoker(poker);

  const hub = (await openPeer(`${label}-hub-d`)).page;
  await joinHub(hub, inviteUrl, NAME_D);
  return { inviteUrl, poker, hub };
}

test.describe('道具の結果を持ち帰りの箱に入れて、玄関から持ち帰る', () => {
  test('Given 玄関と checkin と poker の 3 枚 / When checkin の匿名の回を開いて入れ poker で見積もって入れる / Then 玄関の区画に 2 件が入れた順に並び、まだ持ち帰っていないものが 2 件と出る', async ({ page, openPeer }) => {
    const { hub } = await fillBox(page, openPeer, 'tk-1');
    await expect(items(hub)).toHaveCount(2);
    await expect(items(hub).nth(0).locator('.hub-takeaway-tool')).toHaveText('Check-in Cards');
    await expect(items(hub).nth(1).locator('.hub-takeaway-tool')).toHaveText('Planning Poker');
    await expect(pending(hub, 2)).toBeVisible();
  });

  test('Given 2 件の箱 / When まとめてコピーする / Then クリップボードの 1 行目が「# 日付 会のまとめ（Tasuki）」で 2 節が続き、ルームのコードも checkin の名前も含まない', async ({ page, openPeer }) => {
    const { hub, inviteUrl } = await fillBox(page, openPeer, 'tk-2');
    await hub.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(hub.url()).origin });
    await hub.evaluate(() => navigator.clipboard.writeText('コピー前'));
    await panel(hub).getByRole('button', { name: 'まとめてコピー', exact: true }).click();
    await expect(pending(hub, 0)).toBeVisible();
    const copied = await hub.evaluate(() => navigator.clipboard.readText());
    const lines = copied.split('\n');
    expect(lines[0]).toMatch(/^# \d{4}-\d{2}-\d{2} 会のまとめ（Tasuki）$/);
    expect(lines.filter((l) => /^## /.test(l)), '節の見出し（2 段目）は 2 つ').toHaveLength(2);
    const code = new URL(inviteUrl).searchParams.get('room');
    expect(code, '参加用 URL にルームのコードがある').toBeTruthy();
    expect(copied).not.toContain(code ?? '');
    expect(copied).not.toContain(NAME_A);
    expect(copied).not.toContain(NAME_B);
    await expect(fullText(hub)).toHaveValue(copied);
  });

  test('Given 2 件の箱 / When .md で保存する / Then ダウンロードの名前が tasuki-takeaway- で始まり .md で終わり、中身がコピーと同じ', async ({ page, openPeer }) => {
    const { hub } = await fillBox(page, openPeer, 'tk-3');
    const [download] = await Promise.all([
      hub.waitForEvent('download'),
      panel(hub).getByRole('button', { name: '.md で保存', exact: true }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/^tasuki-takeaway-.+\.md$/);
    const path = await download.path();
    const saved = await readFile(path, 'utf8');
    expect(saved).toBe(await fullText(hub).inputValue());
  });

  test('Given 2 件の箱 / When poker の節を外す / Then 別の玄関の画面からも 1 件になる', async ({ page, openPeer }) => {
    const { hub, inviteUrl } = await fillBox(page, openPeer, 'tk-4');
    await items(hub).filter({ hasText: 'Planning Poker' }).getByRole('button', { name: '外す', exact: true }).click();
    await expect(items(hub)).toHaveCount(1);
    await expect(items(hub).nth(0).locator('.hub-takeaway-tool')).toHaveText('Check-in Cards');

    const other = (await openPeer('tk-4-hub-e')).page;
    await joinHub(other, inviteUrl, NAME_E);
    await expect(items(other)).toHaveCount(1);
    await expect(items(other).nth(0).locator('.hub-takeaway-tool')).toHaveText('Check-in Cards');
  });

  test('Given poker の節がある / When poker で見積もりを足して入れ直す / Then 位置は 2 番目のまま中身が替わり、まだ持ち帰っていないものが 1 件に戻る', async ({ page, openPeer }) => {
    const { hub, poker } = await fillBox(page, openPeer, 'tk-5');
    const before = await fullText(hub).inputValue();
    await hub.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(hub.url()).origin });
    await panel(hub).getByRole('button', { name: 'まとめてコピー', exact: true }).click();
    await expect(pending(hub, 0)).toBeVisible();

    // poker で名前を付けて入れ直す（中身が替わる）。3 秒の歯止めを越えてから押す
    await setItem(poker, ITEM);
    await poker.waitForTimeout(3_500);
    await putPoker(poker);

    await expect(items(hub)).toHaveCount(2);
    await expect(items(hub).nth(1).locator('.hub-takeaway-tool')).toHaveText('Planning Poker');
    await expect(fullText(hub)).not.toHaveValue(before);
    await expect(fullText(hub)).toHaveValue(/PROJ-741/);
    await expect(pending(hub, 1)).toBeVisible();
  });

  test('Given 節の中に <img src=x onerror=…> を含む poker のアイテム名 / When 入れる / Then 玄関に img 要素が無く、欄に字のまま出る', async ({ page, openPeer }) => {
    const { hub } = await fillBox(page, openPeer, 'tk-6', '<img src=x onerror=alert(1)>');
    await expect(items(hub)).toHaveCount(2);
    await expect(panel(hub).locator('img')).toHaveCount(0);
    await expect(hub.locator('img[src="x"]')).toHaveCount(0);
    await expect(fullText(hub)).toHaveValue(/img src=x onerror=alert\(1\)/);
  });
});
