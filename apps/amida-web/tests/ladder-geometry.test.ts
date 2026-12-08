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
    expect(shortLabel('朝会の')).toBe('朝会の');
    expect(shortLabel('リファインメント 10')).toBe('リファ…');
  });

  it('Given 全角と半角 / When 図の名前にする / Then 全角を半角 2 つ分に数え、列の間（COLUMN_GAP）に収まる幅で切る（#735 の実画面で、全角 5 字の行き先が隣と重なった）', () => {
    // 全角 5 字は、小さい字（最大 0.82rem ≒ 13px）で 65px を超え、列の間の 64px に収まらない
    expect(shortLabel('朝会の進行')).toBe('朝会の…');
    expect(shortLabel('scribe12')).toBe('scribe12');
    expect(shortLabel('e2e-amida-a')).toBe('e2e-a…');
    expect(shortLabel('ﾚﾋﾞｭｰ係')).toBe('ﾚﾋﾞｭｰ係');
  });

  it('Given 幅の広いラテン文字（大文字・m・w） / When 図の名前にする / Then 広く数え、64px を超える 8 字はそのまま出さない（#735 の差分レビューの指摘 2。実際の書体で YAMAMOTO は 69px）', () => {
    // M・m・W は 2、ほかの大文字は 1.5、「…」は 2 と数え、8 に収める
    expect(shortLabel('YAMAMOTO')).toBe('YAM…');
    expect(shortLabel('NAKAMURA')).toBe('NAKA…');
    expect(shortLabel('mmmmmmmm')).toBe('mmm…');
    expect(shortLabel('Wakamatsu')).toBe('Waka…');
    expect(shortLabel('scribe12')).toBe('scribe12');
    // 全角の大文字は全角として 2 と数える（大文字の 1.5 にしない。#735 の差分レビュー 2 回目の指摘 4）
    expect(shortLabel('ＡＢＣＤＥ')).toBe('ＡＢＣ…');
  });
});
