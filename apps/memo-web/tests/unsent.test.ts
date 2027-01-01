/**
 * 送ったが一覧に載ったと分かっていない 1 件（#956）。返事は通し番号で当てる（届いた中身から推論しない・#784）。
 */
import { describe, expect, it } from 'vitest';
import { memoErrorMessageFor } from '@tasuki/memo-core';
import { acked, failPending, markSlow, sending, shown, without, type Unsent } from '../src/unsent';

const two = sending(sending([], 1, 'a', 'x'), 2, 'b', 'y');

describe('送った 1 件の状態', () => {
  it('Given 送った 2 件 / When 1 件目が足せた / Then 1 件目だけが消える', () => {
    expect(acked(two, 1, 'added').map((u) => u.seq)).toEqual([2]);
  });

  it('Given 送った 2 件 / When 2 件目が断られた / Then その 1 件に理由が付き、字は残る', () => {
    expect(acked(two, 2, 'MEMO_FULL')[1]).toEqual({ seq: 2, keyword: 'b', body: 'y', failure: memoErrorMessageFor('MEMO_FULL'), slow: false, topicId: null });
  });

  it('Given 切断で理由の付いた 1 件 / When 後から足せた返事が届く / Then 消える', () => {
    expect(acked(failPending(two, '切断'), 1, 'added').map((u) => u.seq)).toEqual([2]);
  });

  it('Given 断られた 1 件と送信中の 1 件 / When 切れた / Then 送信中にだけ理由を付け、断られた理由は変えない', () => {
    const list: readonly Unsent[] = acked(two, 1, 'RATE_LIMITED');
    expect(failPending(list, '切断').map((u) => u.failure)).toEqual([memoErrorMessageFor('RATE_LIMITED'), '切断']);
  });

  it('Given 送信中が無い一覧 / When 切れた / Then 同じ参照を返す', () => {
    const list = failPending(two, '切断');
    expect(failPending(list, '切断')).toBe(list);
  });

  it('Given 返事待ちの 2 件 / When 1 件目だけが遅れた / Then 見せるのはその 1 件で、返事が来たら消える', () => {
    expect(shown(two)).toEqual([]);
    const slow = markSlow(two, 1);
    expect(shown(slow).map((u) => u.seq)).toEqual([1]);
    expect(shown(acked(slow, 1, 'added'))).toEqual([]);
  });

  it('Given 理由の付いた 1 件や、もう無い番号 / When 遅れの印を付ける / Then 同じ参照を返す', () => {
    const failed = acked(two, 1, 'RATE_LIMITED');
    expect(markSlow(failed, 1)).toBe(failed);
    expect(markSlow(two, 9)).toBe(two);
  });

  it('Given 2 件 / When 片付ける / Then その番号だけが消える', () => {
    expect(without(two, 1).map((u) => u.seq)).toEqual([2]);
  });
});
