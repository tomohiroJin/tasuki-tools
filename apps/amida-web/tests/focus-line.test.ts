/**
 * たどる局面で追う 1 本・結果で最初に選んでおく列（#764）。
 * 自分で押した列があれば、最後に自分で押した列。無ければ（くじの割り振りだけなら）自分の最初の列。
 */
import { describe, expect, it } from 'vitest';
import { defaultFocusLine, pressedAfterClaim, pressedAfterUnclaim } from '../src/ladder/focus';

const lines = (owners: (string | null)[]) => owners.map((owner) => ({ owner }));

describe('追う 1 本', () => {
  it('Given 自分で押した列が無い / When 選ぶ / Then 自分の最初の列', () => {
    expect(defaultFocusLine(lines(['b', 'a', 'a', 'b']), 'a', [])).toBe(1);
  });

  it('Given 自分で押した列が 2 つ（1 → 3 の順） / When 選ぶ / Then 最後に押した列（3）。自分の最初の列（1）ではない', () => {
    expect(defaultFocusLine(lines(['b', 'a', 'b', 'a']), 'a', [1, 3])).toBe(3);
    expect(defaultFocusLine(lines(['b', 'a', 'b', 'a']), 'a', [3, 1])).toBe(1);
  });

  it('Given 押した列がいまは自分の持ち物でない / When 選ぶ / Then 飛ばして、手前に押した自分の列へ', () => {
    expect(defaultFocusLine(lines(['b', 'a', 'b', 'b']), 'a', [1, 3])).toBe(1);
  });

  it('Given 押した列がすべて自分の持ち物でない・自分の列も無い / When 選ぶ / Then 無し', () => {
    expect(defaultFocusLine(lines(['b', 'b']), 'a', [0])).toBeNull();
    expect(defaultFocusLine(lines(['a']), null, [0])).toBeNull();
  });

  it('Given 押した列の記録 / When 押す・外す / Then 後ろに足し（重複は最後へ）・外した列は消える', () => {
    expect(pressedAfterClaim([1, 3], 1)).toEqual([3, 1]);
    expect(pressedAfterClaim([], 2)).toEqual([2]);
    expect(pressedAfterUnclaim([1, 3], 1)).toEqual([3]);
  });
});
