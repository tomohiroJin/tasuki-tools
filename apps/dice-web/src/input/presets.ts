/**
 * 選ぶだけの組み合わせ（#725 設計 §12.2）。押すと式を置き換える（足し込まない）。
 */
import type { DiceSides } from '@tasuki/dice-core';
import { DEFAULT_TERM_COLOR, type Draft } from './draft';

export interface Preset {
  readonly count: number;
  readonly sides: DiceSides;
}

/** 出発点の 6 つ（面の小さい順・同じ面は個数の順）。使われ方を見て入れ替える */
export const PRESETS: readonly Preset[] = [
  { count: 1, sides: 6 },
  { count: 2, sides: 6 },
  { count: 3, sides: 6 },
  { count: 1, sides: 10 },
  { count: 1, sides: 20 },
  { count: 1, sides: 100 },
];

/** 式をこの組み合わせ 1 項に置き換える（修正値は 0）。色はその面の覚えた並びの 1 つ目、無ければおまかせ。この画面で使った色の控えは残す */
export function applyPreset(draft: Draft, preset: Preset): Draft {
  const color = draft.faceColors[preset.sides]?.[0] ?? DEFAULT_TERM_COLOR;
  return {
    spec: { terms: [{ count: preset.count, sides: preset.sides, color }], modifier: 0 },
    faceColors: draft.faceColors,
    usedColors: draft.usedColors,
  };
}
