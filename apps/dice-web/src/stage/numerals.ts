/**
 * ダイスの目の表記（#914）ごとの、字の作り方と書体。純粋判断。表記を足すときは、`DICE_NUMERALS` に名前を、この表に 1 行を足す。
 */
import type { StageTokens } from './stage-colors';
import type { DiceNumerals } from './types';

export interface NumeralStyle {
  /** 単独のダイスの面の字（`label` は面の数字 0〜20。0 は D10 の 10 の面） */
  readonly single: (label: number) => string;
  /** D100 の十の位（`label` は 0〜9） */
  readonly tens: (label: number) => string;
  /** D100 の一の位（`label` は 0〜9） */
  readonly ones: (label: number) => string;
  /** 下線を付ける字（180 度回すと別の目に見えるもの。上下を取り違えないため） */
  readonly underlined: readonly string[];
  /** 描く書体のトークン */
  readonly font: keyof Pick<StageTokens, 'fontDisplay' | 'fontBody'>;
  /** 書体の読み込みに渡す字（読み込む面を選ぶため）。`undefined` は指定しない（ブラウザの既定の字） */
  readonly loadText: string | undefined;
}

/** 漢字の表記。`digits` は 1〜9 の字、`ten` は十、`twenty` は 20 の字。11〜19 は 十 + 一。D100 は桁を並べる（七〇） */
function kanjiStyle(zero: string, digits: string, ten: string, twenty: string): NumeralStyle {
  const digit = (n: number): string => digits[n - 1] as string;
  const ones = (label: number): string => (label === 0 ? zero : digit(label));
  return {
    single: (label) => {
      if (label === 0 || label === 10) return ten;
      if (label < 10) return digit(label);
      return label < 20 ? ten + digit(label - 10) : twenty;
    },
    tens: (label) => ones(label) + zero,
    ones,
    underlined: [],
    font: 'fontBody',
    loadText: zero + digits + ten,
  };
}

/** ローマ数字の組（大きい順）。面の数は 90 まで */
const ROMAN = [[90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']] as const;

function roman(n: number): string {
  let rest = n;
  let text = '';
  for (const [value, letters] of ROMAN) {
    for (; rest >= value; rest -= value) text += letters;
  }
  return text;
}

export const NUMERAL_STYLES: Readonly<Record<DiceNumerals, NumeralStyle>> = {
  digits: { single: String, tens: (label) => String(label * 10).padStart(2, '0'), ones: String, underlined: ['6', '9'], font: 'fontDisplay', loadText: undefined },
  // 20 は「二〇」。「二十」と書くと、逆さの「十二」とほぼ同じ形になる
  kanji: kanjiStyle('〇', '一二三四五六七八九', '十', '二〇'),
  daiji: kanjiStyle('零', '壱弐参四五六七八九', '拾', '弐拾'),
  // ローマ数字に 0 は無いので、D100 の 00 と 0 は数字のまま。IX と XI は 180 度回すと互いに入れ替わって見える。
  // 字は ASCII の I・V・X・L・C で、数字と同じ面が持つ。読み込みに渡す字を省くと、ブラウザは空白（U+0020）の面を読み、それが同じ面
  roman: {
    single: (label) => roman(label === 0 ? 10 : label),
    tens: (label) => (label === 0 ? '00' : roman(label * 10)),
    ones: (label) => (label === 0 ? '0' : roman(label)),
    underlined: ['IX', 'XI'],
    font: 'fontDisplay',
    loadText: undefined,
  },
};
