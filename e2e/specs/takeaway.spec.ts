/**
 * 持ち帰りの箱（#741）。道具の画面で「持ち帰りに入れる」を押すと、玄関の入口（受け皿）から開く持ち帰りのページに節として並ぶ（#766 で区画から別のページになった）。
 *
 * **タグを付けない（`local` 専用）。** 実ルームを作って中身を確かめるもので、本番の煙（`@core`）には要らない。
 * 箱の節は 2 つ（Check-in Cards の匿名の回・Planning Poker の見積もりの記録）。シナリオごとにルームを作り直す。
 */
import { readFile } from 'node:fs/promises';
import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../fixtures/test';
import { chooseMethod, handCard, joinCheckinTool, openCheckinTool } from '../support/checkin';
import { chooseCard, createRoom, joinRoom, resultsSection, turnRecordingOn } from '../support/poker';

type OpenPeer = (label: string) => Promise<{ page: Page }>;

const PUT = { name: '持ち帰りに入れる', exact: true } as const;
const STORED = '持ち帰りに入れました';
const NAME_A = 'tk-checkin-a';
const NAME_B = 'tk-checkin-b';
const NAME_C = 'tk-poker-c';
const NAME_D = 'tk-hub-d';
const NAME_E = 'tk-hub-e';
const ITEM = 'PROJ-741';

/** 持ち帰りのページ（玄関の中の別の画面）。 */
function panel(page: Page): Locator {
  return page.locator('main.tk-page');
}

/** 区画の節（入れた順）。 */
function items(page: Page): Locator {
  return panel(page).locator('.tk-slip');
}

/** 区画の全文の欄。 */
function fullText(page: Page): Locator {
  return panel(page).getByRole('textbox', { name: '持ち帰る Markdown' });
}

function pending(page: Page, n: number): Locator {
  // ページの件数の知らせは役割 `status` でなく `aria-live="polite"`（TakeawayPage）
  return panel(page).locator('[aria-live="polite"]').filter({ hasText: `まだ持ち帰っていないもの: ${n} 件` });
}

/**
 * 入れた結果は**ボタンの字**で見える（「持ち帰りに入れました」。数秒後に元の字へ戻る）。幅と高さは変わらない。
 * 見えている字だけが読み上げ名になる（見せない字は `aria-hidden`）ので、名前で引ける。
 */
function storedButton(scope: Page | Locator): Locator {
  return scope.getByRole('button', { name: STORED, exact: true });
}

/**
 * 詳しい案内は、目に見えない `aria-live="polite"` の領域に入る（役割 `status` は名乗らない）。
 * 目に見えない（1px）ので、見えるかどうかではなく中身で確かめる。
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

/**
 * poker の記録を持ち帰りに入れ、入れた結果（ボタンの字）が出るまで待つ。
 * 直前に入れた結果の字が残っていることがあるので、ボタンは名前でなく置き場所（`.estimate-log-takeaway`）で引く。
 * **押す前に、字が元（「持ち帰りに入れる」）へ戻ったのを待つ**。前の「持ち帰りに入れました」が残っていると、
 * 押した後の待ち（同じ字が出る）が押す前に満たされ、入った前に先へ進んでしまう（#741 の 4 回目・V7）。
 */
async function putPoker(poker: Page): Promise<void> {
  const button = pokerLog(poker).locator('.estimate-log-takeaway button');
  await expect(button).toHaveAccessibleName(PUT.name, { timeout: 10_000 });
  await button.click();
  await expect(storedButton(pokerLog(poker))).toBeVisible();
  await expect(storedNote(pokerLog(poker))).toHaveCount(1);
}

/** 持ち帰りの入口（「記録する」の区画の末尾の受け皿）。名前は「持ち帰り」で始まる（件数と案内の文が続く）。 */
function tray(page: Page): Locator {
  return page.getByRole('link', { name: /^持ち帰り/ });
}

/** 参加用 URL を玄関で開いて名乗り、選択画面に着いて、入口から持ち帰りのページを開く。 */
async function joinHub(page: Page, url: string, name: string): Promise<void> {
  await page.goto(url);
  await page.getByLabel('あなたの名前').fill(name);
  await page.getByRole('button', { name: '参加する' }).click();
  await expect(page.getByRole('list', { name: 'ツール' })).toBeVisible();
  await tray(page).click();
  await expect(page.getByRole('heading', { level: 1, name: '持ち帰り', exact: true })).toBeVisible();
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
  await expect(storedButton(page)).toBeVisible();
  await expect(storedNote(page)).toContainText('選択画面の「持ち帰り」で見られます');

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
    await expect(items(hub).nth(0).locator('.tk-slip-tool')).toHaveText('Check-in Cards');
    await expect(items(hub).nth(1).locator('.tk-slip-tool')).toHaveText('Planning Poker');
    await expect(pending(hub, 2)).toBeVisible();
  });

  // 題は `App` が持つ。持ち帰りのページは選択画面へ戻ると外れるので、ページの中の状態だと題が消えて「会のまとめ」に戻った（#766 の 12 回目）
  test('Given 持ち帰りのページで題を入れた / When 戻るリンクとブラウザの戻るで選択画面へ戻り、また開く / Then 題が残る', async ({ page, openPeer }) => {
    const { hub } = await fillBox(page, openPeer, 'tk-title');
    const title = hub.getByLabel('題（なくてもよい）');
    await title.fill('朝会のまとめ');
    // 道 1: 「選択画面へ戻る」
    await hub.getByRole('link', { name: '選択画面へ戻る' }).click();
    await expect(hub.getByRole('list', { name: 'ツール' })).toBeVisible();
    await tray(hub).click();
    await expect(title).toHaveValue('朝会のまとめ');
    await expect(hub.locator('textarea')).toHaveValue(/朝会のまとめ/);
    // 道 2: ブラウザの戻る
    await hub.goBack();
    await expect(hub.getByRole('list', { name: 'ツール' })).toBeVisible();
    await tray(hub).click();
    await expect(title).toHaveValue('朝会のまとめ');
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

  test('Given 2 件の箱（幅 390・1280） / When まとめてコピーする / Then ボタンのすぐ下に「コピーしました。」が出て、ボタンも全文の欄も動かない', async ({ page, openPeer }) => {
    const { hub } = await fillBox(page, openPeer, 'tk-copied');
    await hub.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(hub.url()).origin });
    const button = panel(hub).getByRole('button', { name: 'まとめてコピー', exact: true });
    const line = panel(hub).locator('.tk-copied');

    for (const width of [390, 1280]) {
      await hub.setViewportSize({ width, height: 900 });
      // 前の回の「コピーしました。」が消えるのを待つ
      await expect(line).toHaveText('');
      await button.scrollIntoViewIfNeeded();
      const before = { button: await button.boundingBox(), area: await fullText(hub).boundingBox() };
      await button.click();
      await expect(line).toHaveText('コピーしました。');
      const shown = { button: await button.boundingBox(), area: await fullText(hub).boundingBox(), line: await line.boundingBox() };
      expect(shown.button!.y, `幅 ${width}: ボタンが動かない`).toBeCloseTo(before.button!.y, 0);
      expect(shown.area!.y, `幅 ${width}: 全文の欄が動かない`).toBeCloseTo(before.area!.y, 0);
      const below = shown.line!.y - (shown.button!.y + shown.button!.height);
      expect(below, `幅 ${width}: 字はボタンより下`).toBeGreaterThanOrEqual(0);
      expect(below, `幅 ${width}: 字はボタンのすぐ下`).toBeLessThanOrEqual(24);
    }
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

  test('Given 2 件の箱と、すでに開いている別の玄関の画面 / When 一方の玄関で poker の節を外す / Then 開いたままの別の玄関の画面にも 1 件に減って届く', async ({ page, openPeer }) => {
    const { hub, inviteUrl } = await fillBox(page, openPeer, 'tk-4');
    // 外す前から開いている別の玄関（読み込み直さない）。外した箱が配られて届くことを見る
    const other = (await openPeer('tk-4-hub-e')).page;
    await joinHub(other, inviteUrl, NAME_E);
    await expect(items(other)).toHaveCount(2);

    // 「外す」の読み上げ名は節ごとに分かれる（見えている字は「外す」のまま）
    const remove = items(hub).filter({ hasText: 'Planning Poker' }).getByRole('button', { name: /^Planning Pokerの.+を外す$/ });
    await expect(remove).toHaveText('外す');
    await remove.click();
    await expect(items(hub)).toHaveCount(1);
    await expect(items(hub).nth(0).locator('.tk-slip-tool')).toHaveText('Check-in Cards');

    await expect(items(other)).toHaveCount(1);
    await expect(items(other).nth(0).locator('.tk-slip-tool')).toHaveText('Check-in Cards');
  });

  test('Given poker の節がある / When poker で見積もりを足して入れ直す / Then 位置は 2 番目のまま中身が替わり、まだ持ち帰っていないものが 1 件に戻る', async ({ page, openPeer }) => {
    const { hub, poker } = await fillBox(page, openPeer, 'tk-5');
    const before = await fullText(hub).inputValue();
    await hub.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(hub.url()).origin });
    await panel(hub).getByRole('button', { name: 'まとめてコピー', exact: true }).click();
    await expect(pending(hub, 0)).toBeVisible();

    // poker で名前を付けて入れ直す（中身が替わる）。同じ枠への入れ直しは続けて押せる（流量の容量は 10 なので待たない）
    await setItem(poker, ITEM);
    await putPoker(poker);

    await expect(items(hub)).toHaveCount(2);
    await expect(items(hub).nth(1).locator('.tk-slip-tool')).toHaveText('Planning Poker');
    await expect(fullText(hub)).not.toHaveValue(before);
    await expect(fullText(hub)).toHaveValue(/PROJ-741/);
    await expect(pending(hub, 1)).toBeVisible();
  });

  test('Given 幅 390（64rem 未満）で poker の記録が 1 件 / When 足の記録の「持ち帰りに入れる」を押す / Then 入れる口は足の 1 つで、玄関の別の画面に 1 件並ぶ', async ({ page, openPeer }) => {
    // 脇（64rem 以上）は出ず、シートは 4 件以上でしか出ない。記録が 1〜3 件のとき、足にしか入口が無い（#741 の 3 回目の直し）
    await page.setViewportSize({ width: 390, height: 844 });
    const inviteUrl = await createRoom(page, NAME_C);
    await turnRecordingOn(page);
    await chooseCard(page, '5');
    await expect(resultsSection(page)).toBeVisible();

    const foot = page.locator('.room-log--foot');
    await expect(foot.locator('.estimate-group')).toHaveCount(1);
    await expect(pokerLog(page)).toBeHidden();
    await expect(page.getByRole('button', { name: '記録をすべて見る' })).toHaveCount(0);
    await expect(page.getByRole('button', PUT)).toHaveCount(1);
    const put = foot.getByRole('button', PUT);
    await expect(put).toBeVisible();
    await put.click();
    await expect(storedButton(foot)).toBeVisible();

    const hub = (await openPeer('tk-7-hub')).page;
    await joinHub(hub, inviteUrl, NAME_D);
    await expect(items(hub)).toHaveCount(1);
    await expect(items(hub).nth(0).locator('.tk-slip-tool')).toHaveText('Planning Poker');
  });

  test('Given 幅 390 の poker の足の「持ち帰りに入れる」にフォーカス / When Enter で 2 回続けて押す / Then フォーカスはボタンに残り、2 回とも結果の字が出る（#741 の 4 回目・V2）', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await createRoom(page, NAME_C);
    await turnRecordingOn(page);
    await chooseCard(page, '5');
    await expect(resultsSection(page)).toBeVisible();

    const foot = page.locator('.room-log--foot');
    const put = foot.locator('.estimate-log-takeaway button');
    await put.focus();
    await expect(put).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(storedButton(foot)).toBeVisible();
    await expect(put).toBeFocused();
    // 結果の字が出ている間に、続けて Enter（送信中の間も、結果の後も、フォーカスは外れない）
    await page.keyboard.press('Enter');
    await expect(storedButton(foot)).toBeVisible();
    await expect(put).toBeFocused();
    expect(await page.evaluate(() => document.activeElement?.tagName)).toBe('BUTTON');
  });

  test('Given 8 件が並ぶ一覧 / When 幅 320〜1280 の 7 通りで測る / Then 見出しの箱は 120px 以上で 1 件の高さは 220px 以下・「外す」の左端が揃い・横にはみ出さない（#741 の 4 回目・V1）', async ({ page, openPeer }) => {
    const { hub } = await fillBox(page, openPeer, 'tk-8');
    await expect(items(hub)).toHaveCount(2);
    // 実在の 2 件を写して 8 件にする（節を 8 つ入れるには 8 つの道具の操作が要る。測るのは並び方なので、写しで足りる）。
    // 見出しは、実際に出うる長さの上のほう（30 字）にして、折り返しを含めて測る
    await hub.evaluate(() => {
      const list = document.querySelector('.tk-slips');
      const first = list?.querySelector('.tk-slip');
      if (!list || !first) throw new Error('一覧が無い');
      for (let i = 0; i < 6; i += 1) {
        const copy = first.cloneNode(true) as HTMLElement;
        const label = copy.querySelector('.tk-slip-label');
        if (label) label.textContent = `長い見出しの試験${i}・あいうえおかきくけこさしすせそたちつてと`;
        list.appendChild(copy);
      }
    });
    await expect(items(hub)).toHaveCount(8);

    for (const width of [320, 390, 640, 768, 900, 1023, 1280]) {
      await hub.setViewportSize({ width, height: 900 });
      const m = await hub.evaluate(() =>
        [...document.querySelectorAll('.tk-slip')].map((li) => {
          const label = li.querySelector('.tk-slip-label')!.getBoundingClientRect();
          const remove = li.querySelector('button')!.getBoundingClientRect();
          return { label: label.width, height: li.getBoundingClientRect().height, removeLeft: remove.left, overRight: remove.right - li.getBoundingClientRect().right };
        }),
      );
      const overflow = await hub.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      const lefts = m.map((r) => r.removeLeft);
      expect(Math.min(...m.map((r) => r.label)), `幅 ${width}: 見出しの箱の幅`).toBeGreaterThanOrEqual(120);
      expect(Math.max(...m.map((r) => r.height)), `幅 ${width}: 1 件の高さ`).toBeLessThanOrEqual(220);
      expect(Math.max(...lefts) - Math.min(...lefts), `幅 ${width}: 「外す」の左端の揃い`).toBeLessThanOrEqual(1);
      expect(Math.max(...m.map((r) => r.overRight)), `幅 ${width}: 「外す」が項目の右に出ない`).toBeLessThanOrEqual(1);
      expect(overflow, `幅 ${width}: 横のはみ出し`).toBeLessThanOrEqual(0);
    }
  });

  test('Given 節の中に <img src=x onerror=…> を含む poker のアイテム名 / When 入れる / Then 玄関に img 要素が無く、欄に字のまま出る', async ({ page, openPeer }) => {
    const { hub } = await fillBox(page, openPeer, 'tk-6', '<img src=x onerror=alert(1)>');
    await expect(items(hub)).toHaveCount(2);
    await expect(panel(hub).locator('img')).toHaveCount(0);
    await expect(hub.locator('img[src="x"]')).toHaveCount(0);
    await expect(fullText(hub)).toHaveValue(/img src=x onerror=alert\(1\)/);
  });

  test('Given poker の記録 / When 入れる前と後を見る / Then 押す前から添え書きがありボタンに結ばれ、入れた後に「持ち帰りを開く（新しいタブ）」が出て、ボタンも添え書きも動かない（#766）', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await createRoom(page, NAME_C);
    await turnRecordingOn(page);
    await chooseCard(page, '5');
    await expect(resultsSection(page)).toBeVisible();

    const log = pokerLog(page);
    const button = log.locator('.estimate-log-takeaway button');
    const note = log.getByText('ルームの「持ち帰り」に入れます。ほかの道具の結果とまとめてコピー・保存できます。ルームが消えると、持ち帰りも消えます。');
    await expect(note).toBeVisible();
    await expect(button).toHaveAttribute('aria-describedby', (await note.getAttribute('id')) ?? '');
    const link = log.getByRole('link', { name: '持ち帰りを開く（新しいタブ）' });
    await expect(link, '入れる前は見えない（幅だけ取る）').toHaveCount(0);
    const before = { button: await button.boundingBox(), note: await note.boundingBox() };

    await button.click();
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute('target', '_blank');
    const code = new URL(page.url()).searchParams.get('room');
    await expect(link).toHaveAttribute('href', `/?room=${encodeURIComponent(code ?? '')}&view=takeaway`);
    const after = { button: await button.boundingBox(), note: await note.boundingBox() };
    expect(after.button!.y, 'ボタンが動かない').toBeCloseTo(before.button!.y, 0);
    expect(after.button!.width, 'ボタンの幅が変わらない').toBeCloseTo(before.button!.width, 0);
    expect(after.note!.y, '添え書きが動かない').toBeCloseTo(before.note!.y, 0);
  });
});
