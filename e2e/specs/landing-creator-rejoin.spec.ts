/**
 * ルームを作った本人の玄関が、接続が切れて繋ぎ直った後に入り直すこと。
 *
 * **タグを付けない（`local` 専用。実ルームを 1 つ作る）。** 作った人の URL は、読み込みの時点では `?room=` を持たない。
 * 切断は `addInitScript` で `WebSocket` を控えておき、ページの中から閉じて作る（`routeWebSocket` は、掛けたページで
 * 後から来た人の知らせを取りこぼすことがあるので使わない。`e2e/README.md`）。
 */
import { expect, test } from '../fixtures/test';
import { createHubRoom, joinHubRoom } from '../support/dice-hub';

type Tracked = Window & { __sockets?: WebSocket[] };

test('Given ルームを作った人の接続が切れて繋ぎ直った / When 別の人が入る / Then 作った人の名簿に、読み込み直さずに出る', async ({ page, openPeer }) => {
  // Given: 張った接続を控える
  await page.addInitScript(() => {
    const sockets: WebSocket[] = [];
    (window as Tracked).__sockets = sockets;
    window.WebSocket = class extends WebSocket {
      constructor(url: string | URL, protocols?: string | string[]) {
        super(url, protocols);
        sockets.push(this);
      }
    };
  });
  const openSockets = () => page.evaluate(() => (window as Tracked).__sockets!.map((s) => s.readyState === WebSocket.OPEN));
  const inviteUrl = await createHubRoom(page, 'rejoin-a');
  const roster = page.getByRole('list', { name: '参加者' });
  await expect(roster).toContainText('rejoin-a');
  expect(await openSockets(), '作るまでの接続は 1 本').toEqual([true]);

  // Given: 切れて、繋ぎ直る
  await page.evaluate(() => (window as Tracked).__sockets![0]!.close());
  await expect.poll(openSockets, { message: '繋ぎ直した接続', timeout: 15_000 }).toEqual([false, true]);

  // When
  const peer = (await openPeer('rejoin-b')).page;
  await joinHubRoom(peer, inviteUrl, 'rejoin-b');

  // Then
  await expect(roster).toContainText('rejoin-b');
  await expect(peer.getByRole('list', { name: '参加者' }).getByText('rejoin-a'), '作った人は同じ人として戻る').toHaveCount(1);

  // Then: 作った人の操作も通る（入り直していないと、保存が弾かれる）
  await page.getByRole('button', { name: 'いまどこを書く' }).click();
  await page.getByRole('textbox', { name: 'いまどこ' }).fill('テストを書いている');
  await page.getByRole('textbox', { name: 'いまどこ' }).press('Enter');
  await expect(peer.locator('.ui-room-note-value'), '別の人にメモが届く').toHaveText('テストを書いている');
});
