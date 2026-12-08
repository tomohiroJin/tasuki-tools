import { describe, expect, it } from 'vitest';
import { buildRungs, drawPermutation, trace, type RandomSource } from '@tasuki/amida-core';
import { columnX, ladderBox, pathOf, shortLabel, traceLine } from '../src/ladder/geometry';

/** 決まった並びを返す乱数（amida-core の RandomSource の形） */
function seeded(seed: number): RandomSource {
  let state = seed;
  return {
    randomInt: (maxExclusive) => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return state % maxExclusive;
    },
  };
}

/**
 * @requirements #735 設計 §4.4（たどった結果は、組んだ横線をたどった結果と一致する）
 */
describe('図のたどる線', () => {
  it('Given いろいろな列の数と並べ替え / When 全部の列をたどる / Then 着く列は amida-core の trace と一致する', () => {
    for (const lineCount of [2, 3, 5, 8, 13, 30]) {
      for (let seed = 1; seed <= 5; seed++) {
        const random = seeded(seed * 31 + lineCount);
        const permutation = drawPermutation(lineCount, random)._unsafeUnwrap();
        const ladder = buildRungs(permutation, random)._unsafeUnwrap();
        const expected = trace(ladder.rungs, ladder.rows, lineCount);
        const ends = Array.from({ length: lineCount }, (_, start) => traceLine(ladder.rungs, ladder.rows, lineCount, start).end);
        expect(ends).toEqual(expected);
        expect(ends).toEqual(permutation);
      }
    }
  });

  it('Given 段 0 に 0-1 の横線 / When 列 0 をたどる / Then 上端 → 横線の段で右へ渡り → 列 1 の下端', () => {
    const box = ladderBox(2, 1);
    const line = traceLine([{ row: 0, left: 0 }], 1, 2, 0);
    expect(line.end).toBe(1);
    expect(line.points[0]).toEqual([columnX(0), box.top]);
    expect(line.points.at(-1)).toEqual([columnX(1), box.bottom]);
    expect(pathOf(line.points)).toMatch(/^M\d+ \d+( L\d+ \d+)+$/);
  });

  it('Given 長い名前 / When 図の名前にする / Then 末尾を「…」で切る（短い名前はそのまま）', () => {
    expect(shortLabel('あや')).toBe('あや');
    expect(shortLabel('リファインメント 10')).toBe('リファイン…');
  });
});
