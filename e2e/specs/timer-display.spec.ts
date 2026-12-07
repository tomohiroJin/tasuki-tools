/**
 * timer の映す画面（`/timer/?room=CODE&view=display`・#736）。タグ無し（`local` 専用）。
 *
 * 会議室のモニターに映す読むだけの画面。**ここでしか見られないのは、実サーバーを通した同期で
 * 映す画面の札が変わること**（もう一方の参加者の一時停止が届く）と、新しいタブで開いた画面が
 * その端末の同一性でルームに入れること（同じ参加者が複数の接続を持てる・D14）。
 * 描画の細部（各状態の札・押せる部品が 0・送信が 0）は単体テスト（`apps/timer-web/test/ui/Display.test.tsx`・
 * `App.display.test.tsx`）が見る。書き方は `track.spec.ts` の映す画面と同じ。
 */
import { expect, test } from '../fixtures/test';
import { createRoom, joinAsDriver, lobbyRotationRow } from '../support/timer';

const HOST = 'e2e-a';
const GUEST = 'e2e-b';

test.describe('timer の映す画面は読むだけで、ルームの全員の操作を映す', () => {
  test('Given 2 人でセッション中 / When 片方が「映す画面を開く」で開き、もう片方が一時停止する / Then 映す画面に残り時間・ドライバー・状態が出て、押せる部品が 0 で、札が「一時停止中」になる', async ({
    page,
    context,
    openPeer,
  }) => {
    // Given: 2 人でセッションを始める
    const code = await createRoom(page, HOST);
    const guest = await openPeer('timer-display');
    await joinAsDriver(guest.page, code, GUEST);
    await expect(lobbyRotationRow(page, HOST, 1)).toHaveCount(1);
    await expect(lobbyRotationRow(page, GUEST, 2)).toHaveCount(1);
    await page.getByRole('button', { name: 'セッションを開始' }).click();
    await expect(page.getByRole('timer')).toBeVisible();

    // When その1: HOST が「映す画面を開く」で新しいタブを開く（同じ文脈なので、HOST の復帰の組で入る）
    const [display] = await Promise.all([
      context.waitForEvent('page'),
      page.getByRole('link', { name: /映す画面を開く/ }).click(),
    ]);

    // Then その1: 映す画面の URL・残り時間・ドライバー・状態
    await expect.poll(() => new URL(display.url()).searchParams.get('view'), { message: '映す画面の URL' }).toBe('display');
    await expect(display.getByRole('timer')).toBeVisible();
    await expect(display.getByRole('timer')).toHaveText(/\d{2}:\d{2}/);
    await expect(display.getByTestId('display-driver')).toHaveText(HOST);
    await expect(display.getByTestId('display-next')).toHaveText(GUEST);
    await expect(display.getByText('進行中', { exact: true })).toBeVisible();
    // 押せる部品が無い（サイトのフッターも DOM に置かない）
    await expect(display.locator('button, a[href], input, select, textarea')).toHaveCount(0);
    await expect(display.locator('.ui-site-footer')).toHaveCount(0);

    // When その2: もう片方（GUEST）が一時停止する
    await guest.page.getByRole('button', { name: '一時停止', exact: true }).click();

    // Then その2: 映す画面の札が「一時停止中」になる（色だけでなく文字で分かる）
    await expect(display.getByText('一時停止中', { exact: true })).toBeVisible();
    await expect(display.getByText('進行中', { exact: true })).toHaveCount(0);
    await expect(display.locator('button, a[href], input, select, textarea')).toHaveCount(0);
    await display.close();
  });

  test('Given 同一性の無い端末 / When 映す画面の URL を直接開く / Then 玄関へ送られず、先にルームに入る案内と玄関のそのルームへのリンクだけが出る', async ({
    page,
    openPeer,
  }) => {
    // Given: ルームはある（別の端末が作った）
    const code = await createRoom(page, HOST);
    const stranger = await openPeer('timer-display-stranger');

    // When
    await stranger.page.goto(`/timer/?room=${encodeURIComponent(code)}&view=display`);

    // Then
    await expect(stranger.page.getByText('先にこの端末でルームに入ってから', { exact: false })).toBeVisible();
    expect(new URL(stranger.page.url()).pathname, '玄関へ自動で送られた').toBe('/timer/');
    const link = stranger.page.getByRole('link', { name: 'ルームに入る' });
    await expect(link).toHaveAttribute('href', `/?room=${encodeURIComponent(code)}`);
    await expect(stranger.page.locator('button, a[href], input, select, textarea')).toHaveCount(1);
  });
});
