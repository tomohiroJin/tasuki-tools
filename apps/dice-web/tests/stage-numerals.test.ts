/**
 * ダイスの目の表記（#914。数字・漢数字・大字・ローマ数字）。期待する字は**この試験に直に書く**（実装の表や関数から作らない）。
 */
import { describe, expect, it } from 'vitest';
import { faceTextsOf, labelsForTray, type TrayLabels } from '../src/stage/face-labels';
import { physicalDiceOf } from '../src/stage/simulate';
import { DICE_NUMERALS, type DiceNumerals, type StageDie } from '../src/stage/types';

const words = (s: string): string[] => s.split(' ');

/** 出目 1 から順の、上の面に出る字（D100 は下の 2 表） */
const UP_TO_20: Readonly<Record<DiceNumerals, readonly string[]>> = {
  digits: words('1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20'),
  kanji: words('一 二 三 四 五 六 七 八 九 十 十一 十二 十三 十四 十五 十六 十七 十八 十九 二〇'),
  daiji: words('壱 弐 参 四 五 六 七 八 九 拾 拾壱 拾弐 拾参 拾四 拾五 拾六 拾七 拾八 拾九 弐拾'),
  roman: words('I II III IV V VI VII VIII IX X XI XII XIII XIV XV XVI XVII XVIII XIX XX'),
};
/** D10 の出目 10（0 の面） */
const D10_TEN: Readonly<Record<DiceNumerals, string>> = { digits: '0', kanji: '十', daiji: '拾', roman: 'X' };
/** D100 の十の位（0〜9 の順） */
const TENS: Readonly<Record<DiceNumerals, readonly string[]>> = {
  digits: words('00 10 20 30 40 50 60 70 80 90'),
  kanji: words('〇〇 一〇 二〇 三〇 四〇 五〇 六〇 七〇 八〇 九〇'),
  daiji: words('零零 壱零 弐零 参零 四零 五零 六零 七零 八零 九零'),
  // ローマ数字に 0 は無いので、00 は数字のまま
  roman: words('00 X XX XXX XL L LX LXX LXXX XC'),
};
/** D100 の一の位（0〜9 の順） */
const ONES: Readonly<Record<DiceNumerals, readonly string[]>> = {
  digits: words('0 1 2 3 4 5 6 7 8 9'),
  kanji: words('〇 一 二 三 四 五 六 七 八 九'),
  daiji: words('零 壱 弐 参 四 五 六 七 八 九'),
  roman: words('0 I II III IV V VI VII VIII IX'),
};

function textsFor(sides: StageDie['sides'], value: number | null, numerals: DiceNumerals, top: number): TrayLabels {
  const dice: readonly StageDie[] = [{ sides, color: 'ruby', value }];
  const physical = physicalDiceOf(dice);
  return faceTextsOf(labelsForTray({ previous: undefined, dice, physical, topIndices: physical.map(() => top) }), physical, numerals);
}

const topsOf = (labels: TrayLabels, top: number): (string | undefined)[] => (labels.kind === 'labels' ? labels.perDie.map((faces) => faces[top]?.text) : []);

describe('表記の選び', () => {
  it('Given 表記の一覧 / When 見る / Then 数字・漢数字・大字・ローマ数字の順', () => {
    expect(DICE_NUMERALS).toEqual(['digits', 'kanji', 'daiji', 'roman']);
  });
});

describe.each(['digits', 'kanji', 'daiji', 'roman'] as const)('表記 %s の上の面の字', (numerals) => {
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

/** 180 度回すと別の字に見える字の対。同じダイスに両方があるなら、どちらにも下線が要る */
const ROTATION_PAIRS: Readonly<Record<DiceNumerals, readonly (readonly [string, string])[]>> = {
  digits: [['6', '9']],
  kanji: [['十二', '二十']],
  // 大字の「拾弐」「弐拾」は、字の形が違い、回しても取り違えない
  daiji: [],
  // IX は逆さにすると XI に見える
  roman: [['IX', 'XI']],
};
/** 下線を付ける字 */
const UNDERLINED: Readonly<Record<DiceNumerals, readonly string[]>> = { digits: ['6', '9'], kanji: [], daiji: [], roman: ['IX', 'XI'] };

const SHAPES = [4, 6, 8, 10, 12, 20, 100] as const;

/** ダイス 1 個（D100 は 2 個）ごとの、全部の出目を通して面に出る字と下線 */
function facesByDie(sides: StageDie['sides'], numerals: DiceNumerals): Map<string, boolean>[] {
  const dice: Map<string, boolean>[] = [];
  for (let value = 1; value <= sides; value++) {
    const labels = textsFor(sides, value, numerals, 0);
    if (labels.kind !== 'labels') throw new Error('字が無い');
    labels.perDie.forEach((faces, i) => {
      dice[i] ??= new Map();
      for (const face of faces) dice[i]!.set(face.text, face.underline);
    });
  }
  return dice;
}

describe.each(['digits', 'kanji', 'daiji', 'roman'] as const)('表記 %s の下線', (numerals) => {
  it.each(SHAPES)('Given D%i / When 面の字を並べる / Then 回すと別の字に見える対が両方あるなら、どちらにも下線がある', (sides) => {
    for (const faces of facesByDie(sides, numerals)) {
      for (const [a, b] of ROTATION_PAIRS[numerals]) {
        if (faces.has(a) && faces.has(b)) expect([faces.get(a), faces.get(b)], `${a} と ${b}`).toEqual([true, true]);
      }
    }
  });

  it('Given 全部の形・全部の目・全部の面 / When 字にする / Then 下線は決めた字にだけ付く', () => {
    const marked = new Set(SHAPES.flatMap((sides) => facesByDie(sides, numerals)).flatMap((faces) => [...faces].filter(([, underline]) => underline).map(([text]) => text)));
    expect([...marked].sort()).toEqual([...UNDERLINED[numerals]].sort());
  });
});

describe('20 の字', () => {
  it('Given 漢数字の D20 / When 面の字を並べる / Then 「二〇」があり「二十」は無い', () => {
    const [faces] = facesByDie(20, 'kanji');
    expect(faces!.has('二〇')).toBe(true);
    expect(faces!.has('二十')).toBe(false);
  });
});
