// @vitest-environment jsdom
/**
 * 持ち帰りに入れる同期の部品（#741）。送る口（`sendIfOpen`・溜めない）と、受け取りの返事（`onReceipt`）・接続が閉じたとき（`onClosed`）で、
 * 枠ごとの状態を動かす。wire の型は読まない（`encode` と返事の形は呼ぶ側が渡す）。
 */
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { TAKEAWAY_RECEIPT_TIMEOUT_MS, useTakeawayPut } from '../src/sync/use-takeaway-put.js';

const encode = (slot: string, markdown: string): Record<string, unknown> | null =>
  markdown.length > 10 ? null : { command: 'takeaway.put', slot, markdown };

function setup(open = true) {
  const sendIfOpen = vi.fn((_payload: Record<string, unknown>) => open);
  const send = vi.fn();
  const hook = renderHook(() => useTakeawayPut({ sendIfOpen, encode }));
  return { hook, sendIfOpen, send };
}

describe('useTakeawayPut', () => {
  it('Given roomCode を渡す / When 口を引く / Then 口がルームのコードを持つ（持ち帰りへのリンク用・#766）。渡さなければ持たない', () => {
    const sendIfOpen = vi.fn(() => true);
    const withCode = renderHook(() => useTakeawayPut({ sendIfOpen, encode, roomCode: 'room-1' }));
    expect(withCode.result.current.port.roomCode).toBe('room-1');
    const without = renderHook(() => useTakeawayPut({ sendIfOpen, encode }));
    expect('roomCode' in without.result.current.port).toBe(false);
  });

  it('Given put した枠 / When 入れた中身を引く / Then 枠ごとに最後に入れた中身を返す。入れていない枠は undefined（#766 の 4 回目）', () => {
    const { hook } = setup(true);
    expect(hook.result.current.port.putContentOf?.('log')).toBeUndefined();
    act(() => hook.result.current.port.put('log', 'abc'));
    act(() => hook.result.current.port.put('other', 'xyz'));
    act(() => hook.result.current.port.put('log', 'def'));
    expect(hook.result.current.port.putContentOf?.('log')).toBe('def');
    expect(hook.result.current.port.putContentOf?.('other')).toBe('xyz');
    // 上限の外で入らなかった中身も「入れようとした中身」として持つ（失敗の字も一言と同じく、口が持つこの中身と今の中身を比べ、変わったら戻すため。部品ごとの押した中身では比べない・#766 の 5 回目）
    act(() => hook.result.current.port.put('big', 'x'.repeat(11)));
    expect(hook.result.current.port.putContentOf?.('big')).toBe('x'.repeat(11));
  });

  it('Given 開いた接続 / When put する / Then encode の命令を sendIfOpen で送り sending になる', () => {
    const { hook, sendIfOpen } = setup(true);

    act(() => hook.result.current.port.put('log', 'abc'));

    expect(sendIfOpen).toHaveBeenCalledWith({ command: 'takeaway.put', slot: 'log', markdown: 'abc' });
    expect(hook.result.current.port.statusOf('log')).toBe('sending');
  });

  it('Given まだ何もしていない枠 / When 状態を引く / Then idle', () => {
    const { hook } = setup();
    expect(hook.result.current.port.statusOf('log')).toBe('idle');
  });

  it('Given encode が null / When put する / Then 送らずに too-large になる', () => {
    const { hook, sendIfOpen } = setup(true);

    act(() => hook.result.current.port.put('log', 'x'.repeat(11)));

    expect(sendIfOpen).not.toHaveBeenCalled();
    expect(hook.result.current.port.statusOf('log')).toBe('too-large');
  });

  it('Given sendIfOpen が偽 / When put する / Then failed になり溜めない（再送もしない）', () => {
    const { hook, sendIfOpen } = setup(false);

    act(() => hook.result.current.port.put('log', 'abc'));

    expect(sendIfOpen).toHaveBeenCalledTimes(1);
    expect(hook.result.current.port.statusOf('log')).toBe('failed');
  });

  it('Given sending の枠 / When stored の受け取りが届く / Then その枠だけ stored になる', () => {
    const { hook } = setup();
    act(() => hook.result.current.port.put('a', '1'));
    act(() => hook.result.current.port.put('b', '2'));

    act(() => hook.result.current.onReceipt({ slot: 'a', result: 'stored' }));

    expect(hook.result.current.port.statusOf('a')).toBe('stored');
    expect(hook.result.current.port.statusOf('b')).toBe('sending');
  });

  it.each([
    ['too-large', 'too-large'],
    ['full', 'full'],
    ['too-soon', 'too-soon'],
    ['not-in-room', 'failed'],
    ['invalid', 'failed'],
  ] as const)('Given sending の枠 / When %s の受け取りが届く / Then %s', (result, expected) => {
    const { hook } = setup();
    act(() => hook.result.current.port.put('a', '1'));

    act(() => hook.result.current.onReceipt({ slot: 'a', result }));

    expect(hook.result.current.port.statusOf('a')).toBe(expected);
  });

  it('Given 知らない result の受け取り / When 届く / Then failed（後から値を足しても止まらない）', () => {
    const { hook } = setup();
    act(() => hook.result.current.port.put('a', '1'));

    act(() => hook.result.current.onReceipt({ slot: 'a', result: 'future-value' }));

    expect(hook.result.current.port.statusOf('a')).toBe('failed');
  });

  it('Given 枠の無い受け取り（形の壊れた命令への返事） / When 届く / Then sending の枠はすべて failed になる', () => {
    const { hook } = setup();
    act(() => hook.result.current.port.put('a', '1'));
    act(() => hook.result.current.port.put('b', '2'));
    act(() => hook.result.current.onReceipt({ slot: 'a', result: 'stored' }));

    act(() => hook.result.current.onReceipt({ result: 'invalid' }));

    expect(hook.result.current.port.statusOf('a')).toBe('stored');
    expect(hook.result.current.port.statusOf('b')).toBe('failed');
  });

  it('Given sending でない枠 / When 受け取りが届く / Then 変えない（知らない枠の返事で状態を作らない）', () => {
    const { hook } = setup();

    act(() => hook.result.current.onReceipt({ slot: 'zzz', result: 'stored' }));

    expect(hook.result.current.port.statusOf('zzz')).toBe('idle');
  });

  it('Given sending の枠 / When 接続が閉じる / Then failed になる（返事は来ない）', () => {
    const { hook } = setup();
    act(() => hook.result.current.port.put('a', '1'));
    act(() => hook.result.current.port.put('b', '2'));
    act(() => hook.result.current.onReceipt({ slot: 'b', result: 'stored' }));

    act(() => hook.result.current.onClosed());

    expect(hook.result.current.port.statusOf('a')).toBe('failed');
    expect(hook.result.current.port.statusOf('b')).toBe('stored');
  });

  describe('返事が来ないとき（古い同期サーバーは受け取りを返さない・#741 のレビュー）', () => {
    it('Given sending の枠 / When 時間切れまで返事が来ない / Then failed になり ボタンは押し直せる', () => {
      vi.useFakeTimers();
      try {
        const { hook, sendIfOpen } = setup();
        act(() => hook.result.current.port.put('a', '1'));

        act(() => void vi.advanceTimersByTime(TAKEAWAY_RECEIPT_TIMEOUT_MS - 1));
        expect(hook.result.current.port.statusOf('a')).toBe('sending');
        act(() => void vi.advanceTimersByTime(1));
        expect(hook.result.current.port.statusOf('a')).toBe('failed');

        act(() => hook.result.current.port.put('a', '2'));
        expect(sendIfOpen).toHaveBeenCalledTimes(2);
        expect(hook.result.current.port.statusOf('a')).toBe('sending');
      } finally {
        vi.useRealTimers();
      }
    });

    it('Given 時間を渡した / When その時間が過ぎる / Then 既定でなく渡した時間で failed になる', () => {
      vi.useFakeTimers();
      try {
        const hook = renderHook(() => useTakeawayPut({ sendIfOpen: () => true, encode, receiptTimeoutMs: 500 }));
        act(() => hook.result.current.port.put('a', '1'));

        act(() => void vi.advanceTimersByTime(500));

        expect(hook.result.current.port.statusOf('a')).toBe('failed');
      } finally {
        vi.useRealTimers();
      }
    });

    it('Given 返事が時間内に届いた / When 時間が過ぎる / Then stored のまま（時間切れが結果を上書きしない）', () => {
      vi.useFakeTimers();
      try {
        const { hook } = setup();
        act(() => hook.result.current.port.put('a', '1'));
        act(() => hook.result.current.onReceipt({ slot: 'a', result: 'stored' }));

        act(() => void vi.advanceTimersByTime(TAKEAWAY_RECEIPT_TIMEOUT_MS * 2));

        expect(hook.result.current.port.statusOf('a')).toBe('stored');
      } finally {
        vi.useRealTimers();
      }
    });

    it('Given 入れ直した / When 前の送信の時間切れの時刻が来る / Then 新しい送信はまだ sending（前の予約を外す）', () => {
      vi.useFakeTimers();
      try {
        const { hook } = setup();
        act(() => hook.result.current.port.put('a', '1'));
        act(() => void vi.advanceTimersByTime(TAKEAWAY_RECEIPT_TIMEOUT_MS - 1_000));
        // 返事が来ないまま押し直された（部品の口は、送っている間の押し直しも止めない）
        act(() => hook.result.current.port.put('a', '2'));

        act(() => void vi.advanceTimersByTime(1_000));
        expect(hook.result.current.port.statusOf('a')).toBe('sending');

        act(() => void vi.advanceTimersByTime(TAKEAWAY_RECEIPT_TIMEOUT_MS - 1_000));
        expect(hook.result.current.port.statusOf('a')).toBe('failed');
      } finally {
        vi.useRealTimers();
      }
    });

    it('Given 送れなかった枠 / When 時間が過ぎる / Then 予約は無く failed のまま', () => {
      vi.useFakeTimers();
      try {
        const { hook } = setup(false);
        act(() => hook.result.current.port.put('a', '1'));

        expect(vi.getTimerCount()).toBe(0);
        expect(hook.result.current.port.statusOf('a')).toBe('failed');
      } finally {
        vi.useRealTimers();
      }
    });

    it('Given sending の枠 / When 画面が外れる / Then 予約を残さない', () => {
      vi.useFakeTimers();
      try {
        const { hook } = setup();
        act(() => hook.result.current.port.put('a', '1'));

        hook.unmount();

        expect(vi.getTimerCount()).toBe(0);
      } finally {
        vi.useRealTimers();
      }
    });
  });

  it('Given stored の枠 / When もう一度 put する / Then sending に戻る（入れ直せる）', () => {
    const { hook } = setup();
    act(() => hook.result.current.port.put('a', '1'));
    act(() => hook.result.current.onReceipt({ slot: 'a', result: 'stored' }));

    act(() => hook.result.current.port.put('a', '2'));

    expect(hook.result.current.port.statusOf('a')).toBe('sending');
  });
});
