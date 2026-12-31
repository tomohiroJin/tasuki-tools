/**
 * ルームを作った本人の玄関が、接続が切れて繋ぎ直った後に入り直すこと。
 *
 * **タグを付けない（`local` 専用。実ルームを 1 つ作る）。** 作った人の URL は、読み込みの時点では `?room=` を持たない。
 * 接続は `routeWebSocket` で実サーバーへ中継し、途中で両側を閉じて切断を作る。
 */
import type { WebSocketRoute } from '@playwright/test';
import { expect, test } from '../fixtures/test';
import { createHubRoom, joinHubRoom } from '../support/dice-hub';

test('Given ルームを作った人の接続が切れて繋ぎ直った / When 別の人が入る / Then 作った人の名簿に、読み込み直さずに出る', async ({ page, openPeer }) => {
  // Given: 接続を数えながら中継する
  const connections: { ws: WebSocketRoute; server: WebSocketRoute }[] = [];
  await page.routeWebSocket(/\/ws$/, (ws) => {
    connections.push({ ws, server: ws.connectToServer() });
  });
  const inviteUrl = await createHubRoom(page, 'rejoin-a');
  const roster = page.getByRole('list', { name: '参加者' });
  await expect(roster).toContainText('rejoin-a');
  expect(connections, '作るまでの接続').toHaveLength(1);

  // Given: 切れて、繋ぎ直る
  const first = connections[0]!;
  await first.server.close();
  await first.ws.close();
  await expect.poll(() => connections.length, { message: '繋ぎ直した接続', timeout: 15_000 }).toBe(2);

  // When
  const peer = (await openPeer('rejoin-b')).page;
  await joinHubRoom(peer, inviteUrl, 'rejoin-b');

  // Then
  await expect(roster).toContainText('rejoin-b');
  await expect(peer.getByRole('list', { name: '参加者' }), '作った人は同じ人として戻る').toContainText('rejoin-a');
  await expect(peer.getByRole('list', { name: '参加者' }).getByText('rejoin-a')).toHaveCount(1);
});
