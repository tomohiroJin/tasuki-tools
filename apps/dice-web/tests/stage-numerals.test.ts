/**
 * ダイスの目の表記（#914。数字・漢数字・大字）。期待する字は**この試験に直に書く**（実装の表や関数から作らない）。
 */
import { describe, expect, it } from 'vitest';
import { faceTextsOf, labelsForTray, type TrayLabels } from '../src/stage/face-labels';
import { physicalDiceOf } from '../src/stage/simulate';
import { DICE_NUMERALS, type DiceNumerals, type StageDie } from '../src/stage/types';

const words = (s: string): string[] => s.split(' ');

/** 出目 1 から順の、上の面に出る字（D100 は下の 2 表） */
const UP_TO_20: Readonly<Record<DiceNumerals, readonly string[]>> = {
  digits: words('1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20'),
  kanji: words('一 二 三 四 五 六 七 八 九 十 十一 十二 十三 十四 十五 十六 十七 十八 十九 二十'),
  daiji: words('壱 弐 参 四 五 六 七 八 九 拾 拾壱 拾弐 拾参 拾四 拾五 拾六 拾七 拾八 拾九 弐拾'),
};
/** D10 の出目 10（0 の面） */
const D10_TEN: Readonly<Record<DiceNumerals, string>> = { digits: '0', kanji: '十', daiji: '拾' };
/** D100 の十の位（0〜9 の順） */
const TENS: Readonly<Record<DiceNumerals, readonly string[]>> = {
  digits: words('00 10 20 30 40 50 60 70 80 90'),
  kanji: words('〇〇 一〇 二〇 三〇 四〇 五〇 六〇 七〇 八〇 九〇'),
  daiji: words('零零 壱零 弐零 参零 四零 五零 六零 七零 八零 九零'),
};
/** D100 の一の位（0〜9 の順） */
const ONES: Readonly<Record<DiceNumerals, readonly string[]>> = {
  digits: words('0 1 2 3 4 5 6 7 8 9'),
  kanji: words('〇 一 二 三 四 五 六 七 八 九'),
  daiji: words('零 壱 弐 参 四 五 六 七 八 九'),
};

function textsFor(sides: StageDie['sides'], value: number | null, numerals: DiceNumerals, top: number): TrayLabels {
  const dice: readonly StageDie[] = [{ sides, color: 'ruby', value }];
  const physical = physicalDiceOf(dice);
  return faceTextsOf(labelsForTray({ previous: undefined, dice, physical, topIndices: physical.map(() => top) }), physical, numerals);
}

const topsOf = (labels: TrayLabels, top: number): (string | undefined)[] => (labels.kind === 'labels' ? labels.perDie.map((faces) => faces[top]?.text) : []);

describe('表記の選び', () => {
  it('Given 表記の一覧 / When 見る / Then 数字・漢数字・大字の順', () => {
    expect(DICE_NUMERALS).toEqual(['digits', 'kanji', 'daiji']);
  });
});

describe.each(['digits', 'kanji', 'daiji'] as const)('表記 %s の上の面の字', (numerals) => {
  it.each([4, 6, 8, 12, 20] as const)('Given D%i の全部の出目 / When 字にする / Then 出目の字', (sides) => {
    for (let value = 1; value <= sides; value++) {
      for (const top of [0, 3]) expect(topsOf(textsFor(sides, value, numerals, top), top), `d${sides}=${value}`).toEqual([UP_TO_20[numerals][value - 1]]);
    }
  });

  it('Given D10 の全部の出目 / When 字にする / Then 1〜9 はそのまま・10 は 0 の面の字', () => {
    for (let value = 1; value <= 9; value++) expect(topsOf(textsFor(10, value, numerals, 2), 2)).toEqual([UP_TO_20[numerals][value - 1]]);
    expect(topsOf(textsFor(10, 10, numerals, 2), 2)).toEqual([D10_TEN[numerals]]);
  });

  it('Given D100 の全部の出目 / When 字にする / Then 十の位と一の位の字', () => {
    for (let value = 1; value <= 100; value++) {
      const tens = value === 100 ? 0 : Math.floor(value / 10);
      expect(topsOf(textsFor(100, value, numerals, 1), 1), `d100=${value}`).toEqual([TENS[numerals][tens], ONES[numerals][value % 10]]);
    }
  });

  it.each([4, 6, 8, 10, 12, 20, 100] as const)('Given 伏せた D%i（value が null） / When 字にする / Then 字が無く、公開の後は選んでいる表記の字', (sides) => {
    expect(textsFor(sides, null, numerals, 0)).toEqual({ kind: 'none' });
    const dice: readonly StageDie[] = [{ sides, color: 'ruby', value: null }];
    const physical = physicalDiceOf(dice);
    const topIndices = physical.map(() => 0);
    const hidden = labelsForTray({ previous: undefined, dice, physical, topIndices });
    const revealed = labelsForTray({ previous: hidden, dice: [{ sides, color: 'ruby', value: 3 }], physical, topIndices });
    const expected = sides === 100 ? [TENS[numerals][0], ONES[numerals][3]] : [UP_TO_20[numerals][2]];
    expect(topsOf(faceTextsOf(revealed, physical, numerals), 0)).toEqual(expected);
  });
});

/** 180 度回すと、別の目に見える字。下線はこの字にだけ付ける */
const LOOKS_LIKE_ANOTHER_UPSIDE_DOWN: Readonly<Record<DiceNumerals, readonly string[]>> = {
  digits: ['6', '9'],
  kanji: ['十二', '二十'],
  daiji: [],
};

describe.each(['digits', 'kanji', 'daiji'] as const)('表記 %s の下線', (numerals) => {
  it('Given 全部の形・全部の目・全部の面 / When 字にする / Then 回すと別の目に見える字にだけ下線', () => {
    const marked = new Set<string>();
    const seen = new Set<string>();
    for (const sides of [4, 6, 8, 10, 12, 20, 100] as const) {
      for (let value = 1; value <= sides; value++) {
        const labels = textsFor(sides, value, numerals, 0);
        if (labels.kind !== 'labels') throw new Error('字が無い');
        for (const face of labels.perDie.flat()) {
          seen.add(face.text);
          expect(face.underline, `d${sides} の ${face.text}`).toBe(LOOKS_LIKE_ANOTHER_UPSIDE_DOWN[numerals].includes(face.text));
          if (face.underline) marked.add(face.text);
        }
      }
    }
    expect(seen.size).toBeGreaterThan(19);
    expect([...marked].sort()).toEqual([...LOOKS_LIKE_ANOTHER_UPSIDE_DOWN[numerals]].sort());
  });
});
