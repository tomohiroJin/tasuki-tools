/**
 * 持ち帰りに入れる同期の部品（#741）。送る口（`sendIfOpen`・溜めない）と、受け取りの返事（`onReceipt`）・接続が閉じたとき（`onClosed`）で、
 * 枠ごとの状態を動かす。wire の型は読まない（`encode` と返事の形は呼ぶ側が渡す）。
 */
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useTakeawayPut } from '../src/sync/use-takeaway-put.js';

const encode = (slot: string, markdown: string): Record<string, unknown> | null =>
  markdown.length > 10 ? null : { command: 'takeaway.put', slot, markdown };

function setup(open = true) {
  const sendIfOpen = vi.fn((_payload: Record<string, unknown>) => open);
  const send = vi.fn();
  const hook = renderHook(() => useTakeawayPut({ sendIfOpen, encode }));
  return { hook, sendIfOpen, send };
}

describe('useTakeawayPut', () => {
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

  it('Given stored の枠 / When もう一度 put する / Then sending に戻る（入れ直せる）', () => {
    const { hook } = setup();
    act(() => hook.result.current.port.put('a', '1'));
    act(() => hook.result.current.onReceipt({ slot: 'a', result: 'stored' }));

    act(() => hook.result.current.port.put('a', '2'));

    expect(hook.result.current.port.statusOf('a')).toBe('sending');
  });
});
