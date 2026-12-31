// @vitest-environment jsdom
/**
 * 「いまどこ」の一行メモ（#941）の同期の部品。送る口（`sendIfOpen`・溜めない）と、知らせ（`onFrame`）・返事（`onReceipt`）・
 * 接続が閉じたとき（`onClosed`）・ルームを離れたとき（`reset`）で状態を動かす。wire の型は読まない。
 */
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ROOM_NOTE_RECEIPT_TIMEOUT_MS, useRoomNoteSync } from '../src/sync/use-room-note.js';

const encode = (note: string): Record<string, unknown> => ({ command: 'room.note.set', note });

function setup(open = true) {
  const sendIfOpen = vi.fn((_payload: Record<string, unknown>) => open);
  const hook = renderHook(() => useRoomNoteSync({ sendIfOpen, encode }));
  return { hook, sendIfOpen, port: () => hook.result.current.port };
}

afterEach(() => vi.useRealTimers());

describe('知らせ', () => {
  it('Given 参加の直後 / When まだ何も届いていない / Then メモは null（まだ分からない）', () => {
    expect(setup().port().note).toBeNull();
  });

  it('Given 最初の 1 通 / When 受ける / Then 置くだけで、ほかの人の変更とは扱わない', () => {
    const h = setup();
    act(() => h.hook.result.current.onFrame({ note: '前からのメモ' }));
    expect(h.port().note).toBe('前からのメモ');
    expect(h.port().remoteChange).toBeNull();
  });

  it('Given 受け取った後 / When ほかの人の変更が届く / Then 通し番号つきで知らせる', () => {
    const h = setup();
    act(() => h.hook.result.current.onFrame({ note: '' }));
    act(() => h.hook.result.current.onFrame({ note: 'a' }));
    expect(h.port().remoteChange).toEqual({ seq: 1, note: 'a' });
    act(() => h.hook.result.current.onFrame({ note: '' }));
    expect(h.port().remoteChange).toEqual({ seq: 2, note: '' });
  });

  it('Given 自分の変更（mine） / When 届く / Then ほかの人の変更にはしない（二重に読み上げない）', () => {
    const h = setup();
    act(() => h.hook.result.current.onFrame({ note: '' }));
    act(() => h.hook.result.current.onFrame({ note: '他の人' }));
    act(() => h.hook.result.current.onFrame({ note: '自分', mine: true }));
    expect(h.port().note).toBe('自分');
    expect(h.port().remoteChange).toBeNull();
  });

  it('Given 中身が同じ 1 通（繋ぎ直し） / When 受ける / Then 知らせを足さない', () => {
    const h = setup();
    act(() => h.hook.result.current.onFrame({ note: 'a' }));
    act(() => h.hook.result.current.onFrame({ note: 'a' }));
    expect(h.port().remoteChange).toBeNull();
  });

  it('Given メモがある / When ルームを離れる / Then まだ分からないに戻る', () => {
    const h = setup();
    act(() => h.hook.result.current.onFrame({ note: 'a' }));
    act(() => h.hook.result.current.reset());
    expect(h.port().note).toBeNull();
  });
});

describe('保存', () => {
  it('Given 保存 / When 送れた / Then sending になり、stored の返事で stored', () => {
    const h = setup();
    act(() => h.port().save('x'));
    expect(h.sendIfOpen).toHaveBeenCalledWith({ command: 'room.note.set', note: 'x' });
    expect(h.port().status).toBe('saving');
    act(() => h.hook.result.current.onReceipt({ result: 'stored' }));
    expect(h.port().status).toBe('stored');
  });

  it('Given 返事を待っている / When もう一度押す / Then 2 通目を送らない', () => {
    const h = setup();
    act(() => h.port().save('x'));
    act(() => h.port().save('y'));
    expect(h.sendIfOpen).toHaveBeenCalledTimes(1);
  });

  it('Given 同じ描画の中で 2 回 / When 押す / Then 2 通目を送らない', () => {
    const h = setup();
    act(() => {
      h.port().save('x');
      h.port().save('x');
    });
    expect(h.sendIfOpen).toHaveBeenCalledTimes(1);
  });

  it('Given 送れない（再接続中） / When 保存 / Then failed で、次は送れる', () => {
    const h = setup(false);
    act(() => h.port().save('x'));
    expect(h.port().status).toBe('failed');
    act(() => h.port().save('x'));
    expect(h.sendIfOpen).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['too-soon', 'too-soon'],
    ['too-long', 'too-long'],
    ['control', 'control'],
    ['not-in-room', 'failed'],
    ['知らない値', 'failed'],
  ])('Given 返事 %s / When 受ける / Then %s', (result, status) => {
    const h = setup();
    act(() => h.port().save('x'));
    act(() => h.hook.result.current.onReceipt({ result }));
    expect(h.port().status).toBe(status);
  });

  it('Given 返事を待っている / When 接続が閉じる / Then failed', () => {
    const h = setup();
    act(() => h.port().save('x'));
    act(() => h.hook.result.current.onClosed());
    expect(h.port().status).toBe('failed');
  });

  it('Given 返事が来ない / When 期限が過ぎる / Then failed', () => {
    vi.useFakeTimers();
    const h = setup();
    act(() => h.port().save('x'));
    act(() => vi.advanceTimersByTime(ROOM_NOTE_RECEIPT_TIMEOUT_MS));
    expect(h.port().status).toBe('failed');
  });

  it('Given 頼んでいない返事 / When 受ける / Then 何も変えない', () => {
    const h = setup();
    act(() => h.hook.result.current.onReceipt({ result: 'too-soon' }));
    expect(h.port().status).toBe('idle');
  });

  it('Given 結果の状態 / When clearStatus / Then idle', () => {
    const h = setup(false);
    act(() => h.port().save('x'));
    act(() => h.port().clearStatus());
    expect(h.port().status).toBe('idle');
  });
});

describe('返事の前に切れて入り直す', () => {
  const lose = () => {
    const h = setup();
    act(() => h.hook.result.current.onFrame({ note: '' }));
    act(() => h.port().save(' 自分の文 '));
    act(() => h.hook.result.current.onClosed());
    act(() => h.hook.result.current.onClosed());
    return h;
  };

  it('Given 入り直しの 1 通が送った文と同じ / When 届く / Then 保存できた扱いで、読み上げない', () => {
    const h = lose();
    act(() => h.hook.result.current.onFrame({ note: '自分の文' }));
    expect(h.port().status).toBe('stored');
    expect(h.port().note).toBe('自分の文');
    expect(h.port().remoteChange).toBeNull();
  });

  it('Given 入り直しの 1 通が違う文 / When 届き、次に同じ文が届く / Then 失敗のままで、ほかの人の変更として扱う', () => {
    const h = lose();
    act(() => h.hook.result.current.onFrame({ note: 'ほかの文' }));
    act(() => h.hook.result.current.onFrame({ note: '自分の文' }));
    expect(h.port().status).toBe('failed');
    expect(h.port().remoteChange).toEqual({ seq: 2, note: '自分の文' });
  });
});
