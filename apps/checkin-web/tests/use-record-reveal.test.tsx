/**
 * 開いた回を残すフックの戻り値（#671）。残せなかった旨は、**いまの回の**結果だけを返す。
 *
 * @requirements #671（Check-in Cards の記録）
 */
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useRecordReveal, type RevealedRound } from '../src/hooks/use-record-reveal';
import { RECORDS_KEY } from '../src/storage/records';

beforeEach(() => localStorage.clear());

const round = (seq: number): RevealedRound => ({
  seq,
  method: 'weather',
  visibility: 'named',
  piles: [{ card: 'sunny', count: 1, names: ['あや'] }],
});

describe('残せなかった旨は回ごと', () => {
  it('Given 前の回は書けなかった / When 次の回が書ける / Then 次の回の最初の描画から、前の回の旨を返さない', () => {
    const real = Storage.prototype.setItem;
    let writable = false;
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key: string, value: string) {
      if (key === RECORDS_KEY && !writable) throw new DOMException('quota', 'QuotaExceededError');
      real.call(this, key, value);
    });
    try {
      const seen: [number, boolean][] = [];
      const { rerender } = renderHook(
        ({ seq }: { seq: number }) => {
          const failed = useRecordReveal(round(seq), 1_000 + seq, seq);
          seen.push([seq, failed]);
          return failed;
        },
        { initialProps: { seq: 1 } },
      );
      expect(seen.at(-1)).toEqual([1, true]);
      writable = true;
      seen.length = 0;
      rerender({ seq: 2 });
      // 次の回の描画は、保存の結果が出る前も後も false（前の回の true を持ち越さない）
      expect(seen.every(([seq, failed]) => seq === 2 && failed === false)).toBe(true);
      expect(seen.length).toBeGreaterThan(0);
    } finally {
      spy.mockRestore();
    }
  });

  it('Given 開く前から見ていない（liveSeq が回の番号と違う） / When 開いた回を渡す / Then 保存を試みず、残せなかった旨も返さない', () => {
    const { result } = renderHook(() => useRecordReveal(round(1), 1_000, null));
    expect(result.current).toBe(false);
    expect(localStorage.getItem(RECORDS_KEY)).toBeNull();
  });
});
