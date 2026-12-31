/** 持ち票の画面の純粋な判断（#423）。順位（同数は同じ順位）・票の足し引き・行の記号 */
import { describe, expect, it } from 'vitest';
import { MAX_DOT_OPTIONS } from '@tasuki/vote-core';
import { addDot, dotCount, ranksOf, removeDot } from '../src/dots-view';
import { indexLetter } from '../src/components/board-parts';
import { isReplyTo, pendingFor } from '../src/pending-reply';
import { openPoll } from './support/vote-states';

const tallies = (...counts: number[]) => counts.map((count) => ({ count }));

describe('順位', () => {
  it('Given 同数を含む票 / When 順位を出す / Then 同数は同じ順位で、次は飛ぶ', () => {
    expect(ranksOf(tallies(3, 5, 3, 0))).toEqual([2, 1, 2, 4]);
  });
});

describe('票の足し引き', () => {
  it('Given 上限まで入れた / When 足す / Then 同じ並びを返す', () => {
    const full = [0, 0, 2];
    expect(addDot(full, 1, 3)).toBe(full);
  });

  it('Given 余りがある / When 足す / Then 昇順で足した並びを返し、元は変えない', () => {
    const selected = [0, 2];
    expect(addDot(selected, 1, 3)).toEqual([0, 1, 2]);
    expect(addDot(selected, 0, 3)).toEqual([0, 0, 2]);
    expect(selected).toEqual([0, 2]);
  });

  it('Given 同じ候補に 2 票 / When 戻す / Then 1 票だけ戻り、入っていない候補は同じ並び', () => {
    const selected = [0, 0, 2];
    expect(removeDot(selected, 0)).toEqual([0, 2]);
    expect(removeDot(selected, 1)).toBe(selected);
  });

  it('Given 並び / When 候補の票を数える / Then 繰り返しの数', () => {
    expect(dotCount([0, 0, 2], 0)).toBe(2);
    expect(dotCount([0, 0, 2], 1)).toBe(0);
  });
});

describe('行の記号', () => {
  it('Given 候補の上限の数 / When 記号を作る / Then どれも英字で、互いに違う', () => {
    const letters = Array.from({ length: MAX_DOT_OPTIONS }, (_, i) => indexLetter(i));
    expect(letters.every((l) => /^[A-Z]+$/.test(l))).toBe(true);
    expect(new Set(letters).size).toBe(MAX_DOT_OPTIONS);
    expect(letters.slice(0, 3)).toEqual(['A', 'B', 'C']);
  });
});

describe('持ち票の返事の見分け', () => {
  it('Given [0,0,2] を送った / When [0,2,2] が届く / Then 返事とみなさず、[0,0,2] は返事', () => {
    const pending = pendingFor({ command: 'cast', seq: 1, choices: [2, 0, 0] }, openPoll({ dots: 3 }));
    expect(isReplyTo(pending, openPoll({ dots: 3, yourChoices: [0, 2, 2] }))).toBe(false);
    expect(isReplyTo(pending, openPoll({ dots: 3, yourChoices: [0, 0, 2] }))).toBe(true);
  });
});
