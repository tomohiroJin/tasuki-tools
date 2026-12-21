/**
 * あみだくじの用意の共有と、伏せない回の縦線の下の行き先（#784）。
 *
 * - 用意（行き先の行・回数・割り振る人・伏せる設定）は、サーバーの部屋の状態で、あみだを開いている全員の画面に同じに出る。
 *   後から入った人は最初から見る。来た人・去った人は割り振る人の一覧に反映される
 * - 同時に書き換えたときは、後に届いた用意が全員に出る（片方の変更が消えることがあるのは仕様）。打っている欄の字は消えない。
 *   打っている行をほかの人が消したら、字は足す欄へ移り（自動では送らない）、知らせが出る
 * - 「始める」は、画面に出ていた用意の版（rev）を送る。版違いは拒まれ、用意を見直してからもう一度押せる
 * - 伏せない回は、選ぶ段から各縦線の下に行き先が並び、たどった先と結果の担当が一致する
 * - ルームにいない人（ゲスト）は、用意の段で名前だけで足せて（#786）、ほかの人の画面にも出る。いる人が選び終えると、ゲストの列は自動で決まり、結果にゲストの名前が出る
 *
 * 画面の目印は `apps/amida-web/src/copy.ts` から写した（`support/amida.ts`）。待ちは固定の sleep でなく、画面の変化を待つ。
 */
import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../fixtures/test';
import {
  destinationName,
  emptyDestination,
  fillDestinations,
  guestAddButton,
  guestInput,
  guestRemoveButton,
  hiddenFeet,
  hiddenSwitch,
  joinAmidaTool,
  lineButton,
  memberToggle,
  openAmidaTool,
  readResult,
  readout,
  setupPanel,
  showList,
  startButton,
  tracingNotice,
} from '../support/amida';

const NAME_A = 'e2e-sd-a';
const NAME_B = 'e2e-sd-b';
const NAME_C = 'e2e-sd-c';
const SELF = (name: string): string => `${name}（自分）`;

/** 版違いで拒まれたときの文（`packages/amida-core/src/error-messages.ts`）。オラクルとして手で写す */
const DRAFT_CHANGED_TEXT = '始める前に、いる人か用意が変わりました。確かめてから、もう一度押してください';
/** 打っていた行がほかの人に消されたときの知らせ（`apps/amida-web/src/copy.ts`） */
const MOVED_TEXT = 'この行はほかの人が消しました。入れていた字は下の空の欄に残しています';

const REVEAL_TIMEOUT_MS = 10_000;

/** A がルームを作り、B が入って、2 人とも用意の画面にいるところまで。 */
async function twoOnSetup(page: Page, openPeer: (label: string) => Promise<{ page: Page }>, label: string): Promise<{ b: Page; inviteUrl: string }> {
  const inviteUrl = await openAmidaTool(page, NAME_A);
  const peer = await openPeer(`${label}-b`);
  await joinAmidaTool(peer.page, inviteUrl, NAME_B);
  await expect(memberToggle(page, NAME_B)).toHaveAttribute('aria-pressed', 'true');
  await expect(memberToggle(peer.page, SELF(NAME_B))).toHaveAttribute('aria-pressed', 'true');
  return { b: peer.page, inviteUrl };
}

const countGroup = (page: Page, name: string): Locator => setupPanel(page).getByRole('group', { name: `「${name}」の回数`, exact: true });

/**
 * @requirements #784
 */
test.describe('あみだくじの用意は、あみだを開いている全員の画面に同じに出る', () => {
  test('Given 2 人が用意の画面にいる / When A が行き先・回数・割り振る人・伏せるを変え、C が後から入り、去る / Then B にも同じ内容と「A が変えました」が出て、C は最初から見て割り振る人に入り、去ると一覧から消える', async ({
    page,
    openPeer,
  }) => {
    test.setTimeout(test.info().timeout + 30_000);
    const { b, inviteUrl } = await twoOnSetup(page, openPeer, 'amida-share');
    await expect(readout(b), '誰も変えていないうちは、まだ空と出る').toContainText('まだ空です');

    // When: A が 2 行（朝会 × 2・レビュー）を入れ、B を外し、伏せるを切る
    await fillDestinations(page, [
      { name: '朝会', count: 2 },
      { name: 'レビュー', count: 1 },
    ]);
    await memberToggle(page, NAME_B).click();
    await hiddenSwitch(page).click();

    // Then: B の画面に同じ内容が出る（B 自身は外れている・伏せるは切れている）
    await expect(destinationName(b, 1)).toHaveValue('朝会');
    await expect(countGroup(b, '朝会')).toContainText('× 2');
    await expect(destinationName(b, 2)).toHaveValue('レビュー');
    await expect(memberToggle(b, SELF(NAME_B))).toHaveAttribute('aria-pressed', 'false');
    await expect(memberToggle(b, NAME_A)).toHaveAttribute('aria-pressed', 'true');
    await expect(hiddenSwitch(b)).not.toBeChecked();
    // 最後に変えた人が、B には名前で・A には「あなた」と出る
    await expect(readout(b)).toContainText(`${NAME_A} さんが変えました`);
    await expect(readout(page)).toContainText('あなたが変えました');

    // When: C が後から入る
    const peerC = await openPeer('amida-share-c');
    const c = peerC.page;
    await joinAmidaTool(c, inviteUrl, NAME_C);

    // Then: C は最初から同じ用意を見て、入った状態で一覧に出る（A の画面にも）
    await expect(destinationName(c, 1)).toHaveValue('朝会');
    await expect(destinationName(c, 2)).toHaveValue('レビュー');
    await expect(hiddenSwitch(c)).not.toBeChecked();
    await expect(memberToggle(c, SELF(NAME_C))).toHaveAttribute('aria-pressed', 'true');
    await expect(memberToggle(page, NAME_C)).toHaveAttribute('aria-pressed', 'true');
    await expect(memberToggle(b, NAME_C)).toHaveAttribute('aria-pressed', 'true');
    // 後から入っても、外した人の記録は残っている
    await expect(memberToggle(c, NAME_B)).toHaveAttribute('aria-pressed', 'false');

    // When: C が去る（あみだを閉じる）
    await c.close();

    // Then: 割り振る人の一覧から消える（開いている人だけが並ぶ）
    await expect(memberToggle(page, NAME_C)).toHaveCount(0);
    await expect(memberToggle(b, NAME_C)).toHaveCount(0);
  });

  test('Given 2 人 / When A が伏せるを切り、B が入れ替わりに伏せるを入れる / Then 後に書いた B の用意が両方の画面に出る。同時に別の項目を書き換えても、両方の画面は同じ用意に落ち着く', async ({
    page,
    openPeer,
  }) => {
    test.setTimeout(test.info().timeout + 30_000);
    const { b } = await twoOnSetup(page, openPeer, 'amida-last');

    // 順に書く: 後に書いた人が全体になる
    await hiddenSwitch(page).click();
    await expect(hiddenSwitch(b)).not.toBeChecked();
    await expect(readout(b)).toContainText(`${NAME_A} さんが変えました`);
    await hiddenSwitch(b).click();
    await expect(hiddenSwitch(page)).toBeChecked();
    await expect(readout(page)).toContainText(`${NAME_B} さんが変えました`);
    await expect(readout(b)).toContainText('あなたが変えました');

    // 同時に書く（往復の時間の内）: どちらが残るかは決まらないが、2 つの画面は同じ用意で止まる（黙って食い違ったままにならない）
    await Promise.all([hiddenSwitch(page).click(), memberToggle(b, NAME_A).click()]);
    const snapshot = async (p: Page, aName: string): Promise<string> =>
      `${await hiddenSwitch(p).isChecked()}/${await memberToggle(p, aName).getAttribute('aria-pressed')}`;
    await expect
      .poll(async () => (await snapshot(page, SELF(NAME_A))) === (await snapshot(b, NAME_A)), { message: '2 つの画面が同じ用意に落ち着く', timeout: 8000 })
      .toBe(true);
  });
});

test.describe('あみだくじの用意で、打っている欄の字はほかの人の書き換えで消えない', () => {
  test('Given A が名前を打っている / When その間に B が行を足す / Then A の欄の字は消えず、B の行も A の画面に出る。B の画面にも A の字が届く', async ({ page, openPeer }) => {
    test.setTimeout(test.info().timeout + 30_000);
    const { b } = await twoOnSetup(page, openPeer, 'amida-typing');
    await fillDestinations(page, [{ name: '朝会', count: 1 }]);
    await expect(destinationName(b, 1)).toHaveValue('朝会');

    // When: A が最初の行の後ろへ字を足している最中に、B が 2 行目を足す
    const first = destinationName(page, 1);
    await first.click();
    await first.press('End');
    const typing = first.pressSequentially('の進行です', { delay: 200 });
    await page.waitForTimeout(450);
    await emptyDestination(b).fill('レビュー');
    await emptyDestination(b).press('Enter');
    await expect(destinationName(page, 2)).toHaveValue('レビュー');
    // Then: B の行が届いても、A の欄の字は上書きされない（打った分が残っている）
    expect(await first.inputValue()).toMatch(/^朝会の/);
    await typing;
    await expect(first).toHaveValue('朝会の進行です');
    await expect(destinationName(b, 1)).toHaveValue('朝会の進行です');
    await expect(destinationName(b, 2)).toHaveValue('レビュー');
    await expect(destinationName(page, 2)).toHaveValue('レビュー');
  });

  test('Given A が 2 行目の字を打っている / When B がその行を消す / Then A が打っていた字は足す欄に残り、フォーカスもそこへ移って、知らせが出る。A が確定するまで送らない', async ({ page, openPeer }) => {
    test.setTimeout(test.info().timeout + 30_000);
    const { b } = await twoOnSetup(page, openPeer, 'amida-removed');
    await fillDestinations(page, [
      { name: '朝会', count: 1 },
      { name: 'レビュー', count: 1 },
    ]);
    await expect(destinationName(b, 2)).toHaveValue('レビュー');

    // When: A が 2 行目に字を打ち（まだ送っていない）、B がその行を消す
    const second = destinationName(page, 2);
    await second.fill('レビューの時間');
    await setupPanel(b).locator('.su-row').nth(1).getByRole('button', { name: /を消す$/ }).click();

    // Then: 2 行目は B の画面から消え、A の画面では、打っていた字が足す欄へ残って、そこにフォーカスがある
    await expect(destinationName(b, 2)).toHaveCount(0);
    await expect(readout(page)).toContainText(MOVED_TEXT);
    await expect(emptyDestination(page)).toHaveValue('レビューの時間');
    await expect(emptyDestination(page)).toBeFocused();
    // 自動では行にしない（空きができただけでは送らない）。A が確定する（Enter）と行になって共有され、B の画面にも出る
    await expect(destinationName(b, 2)).toHaveCount(0);
    await emptyDestination(page).press('Enter');
    await expect(destinationName(b, 2)).toHaveValue('レビューの時間');
    await expect(destinationName(page, 2)).toHaveValue('レビューの時間');
    await expect(emptyDestination(page)).toHaveValue('');
  });
});

test.describe('あみだくじの「始める」は、送っていない書き換えがあっても押下を捨てない', () => {
  test('Given 足す欄に字を入れたまま（Enter を押さない） / When 「始める」を 1 回押す / Then 足した行も入って選ぶ段へ進む', async ({ page }) => {
    await openAmidaTool(page, NAME_A);
    await fillDestinations(page, [{ name: '朝会', count: 2 }]);
    await emptyDestination(page).fill('レビュー');
    await startButton(page).click();
    await expect(page.getByRole('button', { name: /^1 列目・/ })).toBeVisible();
  });

  test('Given 1 人で、行き先が 1 つ（2 本に足りない）＋足す欄に字を入れた / When 「始める」を 1 回押す / Then 足す欄の字を数えて押せて、行になって選ぶ段へ進む', async ({ page }) => {
    await openAmidaTool(page, NAME_A);
    await fillDestinations(page, [{ name: '朝会', count: 1 }]);
    await emptyDestination(page).fill('レビュー');
    await expect(startButton(page)).toBeEnabled();
    await startButton(page).click();
    await expect(page.getByRole('button', { name: /^1 列目・/ })).toBeVisible();
  });
});

test.describe('あみだくじの「始める」は、画面に出ていた用意の版で始め、版違いは拒んで見直させる', () => {
  test('Given A の画面が B の書き換えを受けていない（版が古い） / When A が始めるを押す / Then 拒まれて文が出て、B の行が見え、もう一度押すと B の行も入れて始まる', async ({ page, openPeer }) => {
    test.setTimeout(test.info().timeout + 30_000);
    // A の画面への受信を、止めたり流したりできるようにする（B の書き換えが届かないまま、A が押す状況を作る）
    let holding = false;
    const held: (string | Buffer)[] = [];
    let release: () => void = () => undefined;
    await page.routeWebSocket(/\/ws\?.*\btool=amida\b/, (ws) => {
      const server = ws.connectToServer();
      ws.onMessage((message) => server.send(message));
      server.onMessage((message) => {
        if (holding) held.push(message);
        else ws.send(message);
      });
      release = () => {
        holding = false;
        for (const message of held.splice(0)) ws.send(message);
      };
    });
    const { b } = await twoOnSetup(page, openPeer, 'amida-stale');
    await fillDestinations(page, [
      { name: '朝会', count: 1 },
      { name: 'レビュー', count: 1 },
    ]);
    await expect(destinationName(b, 2)).toHaveValue('レビュー');
    // 「始める」は送っていない書き換えがあっても押せる（押下は保留する）ので、自分の書き換えの返事が届いたことを字で待つ
    await expect(readout(page)).toContainText('あなたが変えました');
    await expect(startButton(page)).toBeEnabled();

    // When: A への受信を止め、B が 3 行目を足し、A（古い版）が始めるを押す
    holding = true;
    await emptyDestination(b).fill('振り返り');
    await emptyDestination(b).press('Enter');
    await expect(destinationName(b, 3)).toHaveValue('振り返り');
    // B の書き換えがサーバーに届くのを待つ（B の画面に「あなたが変えました」が出る = サーバーが版を進めた）
    await expect(readout(b)).toContainText('あなたが変えました');
    await startButton(page).click();
    await expect.poll(() => held.length, { message: 'A への返事が止まっている' }).toBeGreaterThan(0);
    release();

    // Then: 拒まれた文が出て、A の画面に B の行が見える。回は始まっていない
    await expect(page.getByRole('alert')).toContainText(DRAFT_CHANGED_TEXT);
    await expect(destinationName(page, 3)).toHaveValue('振り返り');
    await expect(lineButton(page, 1)).toHaveCount(0);

    // When: 見直して、もう一度押す
    await startButton(page).click();

    // Then: 3 行目も入って始まる（行き先 3 つ = 3 列）
    await expect(lineButton(page, 3)).toBeVisible();
    await expect(lineButton(b, 3)).toBeVisible();
    await expect(lineButton(page, 4)).toHaveCount(0);
  });
});

test.describe('あみだくじの伏せない回は、選ぶ段から各縦線の下に行き先が並び、結果の担当がたどった先と一致する', () => {
  test('Given 伏せないで始めた / When 下の札を押して道をたどり、2 人が列を選ぶ / Then 縦線の下に行き先が出ていて（「？」は無い）、開いた後の担当は、たどった先の列を選んだ人になる', async ({ page, openPeer }) => {
    test.setTimeout(test.info().timeout + 30_000);
    const { b } = await twoOnSetup(page, openPeer, 'amida-open');
    await fillDestinations(page, [
      { name: '朝会', count: 1 },
      { name: 'レビュー', count: 1 },
    ]);
    await hiddenSwitch(page).click();
    await expect(hiddenSwitch(b)).not.toBeChecked();
    await startButton(page).click();
    await expect(lineButton(page, 1)).toBeVisible();
    await expect(lineButton(b, 1)).toBeVisible();

    // Then: 縦線の下に行き先が並び、伏せた札（「？」）は無い。両方の画面に同じ
    for (const p of [page, b]) {
      await expect(hiddenFeet(p)).toHaveCount(0);
      const feet = p.getByRole('list', { name: '行き先', exact: true }).getByRole('button');
      await expect(feet).toHaveCount(2);
      expect((await feet.allTextContents()).map((t) => t.replace(/[◆◇]/g, '').trim()).sort()).toEqual(['レビュー', '朝会'].sort());
    }

    // When: 下の札を押して、どの列がどの行き先に着くかをたどる（知らせに「名前（N 列目）→ 行き先」と出る）
    const reached: Record<string, number> = {};
    for (const destination of ['朝会', 'レビュー']) {
      await page.getByRole('button', { name: `${destination} に着いた道をたどる`, exact: true }).click();
      await expect(readout(page)).toContainText(`→ ${destination}`);
      const text = (await readout(page).textContent()) ?? '';
      const column = text.match(/（(\d+) 列目）→/)?.[1];
      if (column === undefined) throw new Error(`たどった先の列が読めない: ${text}`);
      reached[destination] = Number(column);
    }
    expect(new Set(Object.values(reached)).size, '2 つの行き先に、別々の列が着く').toBe(2);

    // When: A が「朝会」に着く列を、B が「レビュー」に着く列を選ぶ（全部が埋まると開く）
    await lineButton(page, reached['朝会']!).click();
    await lineButton(b, reached['レビュー']!).click();

    // Then: 全部が埋まったあとも、たどる演出を経て結果が出る（下の札は伏せられていない）
    await expect(tracingNotice(page)).toBeVisible();
    await expect(hiddenFeet(page)).toHaveCount(0);
    await showList(page, REVEAL_TIMEOUT_MS);
    await showList(b, REVEAL_TIMEOUT_MS);
    const rows = await readResult(page);
    expect(rows.find((row) => row.destination === '朝会')?.member, 'たどった先の列を選んだ人が担当').toBe(NAME_A);
    expect(rows.find((row) => row.destination === 'レビュー')?.member, 'たどった先の列を選んだ人が担当').toBe(NAME_B);
    expect(await readResult(b)).toEqual(rows);
  });
});

const GUEST = 'e2e-sd-guest';

/**
 * @requirements #786
 */
test.describe('あみだくじのゲスト（ルームにいない人）は、名前だけで割り振る人に足せて、列は自動で決まる', () => {
  test('Given 2 人が用意の画面にいる / When A がゲストを足し、B の画面にも出て、始めて、2 人が列を選ぶ / Then ゲストの列は自動で埋まって回が開き、結果にゲストの名前が（印なしで）出る。足し直した同名は拒まれ、消すと B の画面からも消える', async ({ page, openPeer }) => {
    test.setTimeout(test.info().timeout + 30_000);
    const { b } = await twoOnSetup(page, openPeer, 'amida-guest');

    // When: A が行き先 3 つを入れ、ゲストを足す
    await fillDestinations(page, [
      { name: '朝会', count: 1 },
      { name: 'レビュー', count: 1 },
      { name: '振り返り', count: 1 },
    ]);
    await guestInput(page).fill(GUEST);
    await guestAddButton(page).click();

    // Then: A にも B にもゲストの札が出る。同じ名前は足せない
    await expect(guestRemoveButton(page, GUEST)).toBeVisible();
    await expect(guestRemoveButton(b, GUEST)).toBeVisible();
    await guestInput(b).fill(GUEST);
    await guestAddButton(b).click();
    await expect(b.getByRole('alert')).toContainText('同じ名前の人がいます');
    await expect(guestRemoveButton(b, GUEST)).toHaveCount(1);

    // When: ゲストを消して足し直しても、B の画面に追いつく（消すと B からも消える）
    await guestRemoveButton(page, GUEST).click();
    await expect(guestRemoveButton(b, GUEST)).toHaveCount(0);
    await guestInput(page).fill(GUEST);
    await guestAddButton(page).click();
    await expect(guestRemoveButton(b, GUEST)).toBeVisible();

    // When: 始める（いる 2 人＋ゲスト 1 人 = 3 列）。A と B が 1 列ずつ選ぶ
    await hiddenSwitch(page).click();
    await expect(hiddenSwitch(b)).not.toBeChecked();
    await startButton(page).click();
    await expect(lineButton(page, 1)).toBeVisible();
    await expect(lineButton(b, 1)).toBeVisible();
    await lineButton(page, 1).click();
    await lineButton(b, 2).click();

    // Then: ゲストの 3 列目はサーバーが埋め、全部が埋まって結果が出る。結果にゲストの名前が、印なしで出る
    await expect(tracingNotice(page)).toBeVisible({ timeout: REVEAL_TIMEOUT_MS });
    await showList(page, REVEAL_TIMEOUT_MS);
    await showList(b, REVEAL_TIMEOUT_MS);
    const rows = await readResult(page);
    expect(rows.map((row) => row.member).sort(), '3 つの行き先が、A・B・ゲストに 1 つずつ').toEqual([NAME_A, NAME_B, GUEST].sort());
    expect(await readResult(b)).toEqual(rows);
  });
});
