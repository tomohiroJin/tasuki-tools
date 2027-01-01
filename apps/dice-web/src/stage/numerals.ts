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

export const NUMERAL_STYLES: Readonly<Record<DiceNumerals, NumeralStyle>> = {
  digits: { single: String, tens: (label) => String(label * 10).padStart(2, '0'), ones: String, underlined: ['6', '9'], font: 'fontDisplay', loadText: undefined },
  // 20 は「二〇」。「二十」と書くと、逆さの「十二」とほぼ同じ形になる
  kanji: kanjiStyle('〇', '一二三四五六七八九', '十', '二〇'),
  daiji: kanjiStyle('零', '壱弐参四五六七八九', '拾', '弐拾'),
};
