/**
 * 入室の門（#856）。どの画面を返すか・いつ本体へ進めるか・玄関へ送り返すか。
 * 各画面の中身は `room-gate.test.tsx`、送り返しの細目は `use-hub-redirect.test.tsx` が見る。
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { useRoomGate, type RoomGateOptions, type RoomGateStatus } from '../src/room/index.js';

afterEach(cleanup);

const WAITING: RoomGateStatus<'self' | 'removed'> = {
  gone: false,
  needsHub: false,
  departed: null,
  joined: false,
  retryNotice: null,
  error: null,
  notice: 'none',
};

function setup(sync: Partial<typeof WAITING>, options: Partial<RoomGateOptions<'self' | 'removed'>> = {}) {
  const redirectTo = vi.fn();
  function Page() {
    const gate = useRoomGate({
      sync: { ...WAITING, ...sync },
      hasView: false,
      roomCode: 'R',
      returnTo: 'dice',
      backLabel: '選択画面へ戻る',
      bannerPlacement: 'after-header',
      hubPathFor: (code, departure, from) => `HUB:${code}:${departure ?? '-'}:${from ?? '-'}`,
      redirectTo,
      ...options,
    });
    if (gate !== null) return gate;
    return <p>本体</p>;
  }
  return { ...render(<Page />), redirectTo };
}

describe('useRoomGate', () => {
  it('Given 入った / When 描く / Then 門の画面を出さず、本体へ進む（状態がまだ届いていなくても）', () => {
    const { redirectTo } = setup({ joined: true });
    expect(screen.getByText('本体')).toBeTruthy();
    expect(redirectTo).not.toHaveBeenCalled();
  });

  it('Given まだ入っていない・状態も無い / When 描く / Then 参加中の画面に、戻るリンク・知らせ・失敗を渡す', () => {
    const { container } = setup({ retryNotice: '待っています', error: '失敗しました', notice: 'stale' }, { bannerPlacement: 'before-main' });
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('ルームに参加しています');
    expect(screen.getByRole('link', { name: '選択画面へ戻る' }).getAttribute('href')).toBe('HUB:R:-:-');
    expect(screen.getByText('待っています')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toBe('失敗しました');
    expect(container.firstElementChild?.className).toBe('ui-banner');
  });

  it('Given 状態を受け取った後に切れた / When 描く / Then 本体を保つ', () => {
    setup({ joined: false }, { hasView: true });
    expect(screen.getByText('本体')).toBeTruthy();
  });

  it('Given 名乗りが要る / When 描く / Then 読み込み中を出し、元の道具を運んで玄関へ送る', () => {
    const { redirectTo } = setup({ needsHub: true });
    expect(screen.getByRole('status').textContent).toBe('読み込んでいます…');
    expect(redirectTo.mock.calls).toEqual([['HUB:R:-:dice']]);
  });

  it('Given 状態を受け取った後に外された / When 描く / Then 本体を残さず、理由を運んで玄関へ送る', () => {
    const { redirectTo } = setup({ departed: 'removed' }, { hasView: true });
    expect(screen.queryByText('本体')).toBeNull();
    expect(screen.getByRole('status').textContent).toBe('読み込んでいます…');
    expect(redirectTo.mock.calls).toEqual([['HUB:R:removed:-']]);
  });

  it('Given 消えたルームで、名乗りも要る / When 描く / Then 消えたことを先に伝える', () => {
    setup({ gone: true, needsHub: true }, { hasView: true });
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('ルームが見つかりません');
  });
});
