/**
 * timer のエージェント待ち（#938）。タグは付けない。
 *
 * 片方が待ちに入ると両方の画面で時計が止まって経過が出て、終えると残りの続きから進み、
 * 完成のまとめに回数と合計が出る。
 */
import { expect, test } from '../fixtures/test';
import { createRoom, joinAsDriver, lobbyRotationRow, screens } from '../support/timer';

const HOST = 'e2e-a';
const GUEST = 'e2e-b';

/** 「残り時間 m:ss」を秒にする。 */
function secondsOf(label: string | null): number {
  const match = /(\d+):(\d{2})/.exec(label ?? '');
  expect(match, `残り時間の aria-label を読めない（${label}）`).not.toBeNull();
  return Number(match![1]) * 60 + Number(match![2]);
}

test.describe('timer のエージェント待ち', () => {
  test('Given 2 人のセッション / When 一人が待ちに入って終え、完成する / Then 両方で時計が止まって続きから進み、まとめに回数と合計が出る', async ({
    page,
    openPeer,
  }) => {
    // Given
    const code = await createRoom(page, HOST);
    const guest = await openPeer('timer-guest');
    await joinAsDriver(guest.page, code, GUEST);
    await expect(lobbyRotationRow(page, GUEST, 2)).toHaveCount(1);
    await page.getByRole('button', { name: 'セッションを開始' }).click();
    await expect(guest.page.getByRole('timer')).toBeVisible();

    // When: 待ちに入る
    await page.getByRole('button', { name: 'エージェント待ち' }).click();

    // Then: 両方に経過の区画が出て、残り時間は進まない
    for (const [label, target] of screens(page, guest.page)) {
      await expect(target.getByRole('region', { name: 'エージェント待ち' }), `${label}の画面`).toBeVisible();
      await expect(target.getByRole('button', { name: '待ちを終える' }), `${label}の画面`).toBeVisible();
    }
    const remaining = () => guest.page.getByRole('timer', { name: /残り時間/ }).getAttribute('aria-label');
    const before = secondsOf(await remaining());
    // 待ちの代わりではなく、**待ちの間に時間が経っても残りが減らない**ことを見るための待ち
    await page.waitForTimeout(3500);
    expect(secondsOf(await remaining())).toBe(before);
    await expect(guest.page.getByRole('region', { name: 'エージェント待ち' })).toContainText(/00:0[3-9]/);

    // When: もう一人が終える
    await guest.page.getByRole('button', { name: '待ちを終える' }).click();

    // Then: 区画が消え、止めた残りの続きから進む
    for (const [label, target] of screens(page, guest.page)) {
      await expect(target.getByRole('region', { name: 'エージェント待ち' }), `${label}の画面`).toHaveCount(0);
    }
    expect(before - secondsOf(await remaining())).toBeLessThanOrEqual(1);
    await expect.poll(async () => secondsOf(await remaining())).toBeLessThan(before);

    // When: 完成する
    await page.getByRole('button', { name: '完成!', exact: true }).click();
    await page.getByRole('button', { name: '完成として記録する' }).click();

    // Then
    await expect(page.getByText(/エージェント待ち：1回（合計0分0[3-9]秒）/)).toBeVisible();
  });
});
