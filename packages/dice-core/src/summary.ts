/**
 * 1 回の振りの中の集計（#725・設計 §12.4）。純粋関数で、wire には載せない
 * （全員が同じ出目から同じ値を計算する）。乱数・時計は読まない。
 *
 * **伏せた出目が漏れない**: 値が 1 つでも欠けた入力（他人の伏せた未公開の振り）は空を返す。
 */
import type { DieView } from "./projection.js";
import type { DiceSides } from "./types.js";

export interface SidesSummary {
  readonly sides: DiceSides;
  readonly count: number;
  /** 小数第 1 位で四捨五入した値 */
  readonly mean: number;
  /** 偶数個は中の 2 つの平均（.5 になりうる） */
  readonly median: number;
  readonly max: number;
  readonly min: number;
}

function summaryOf(sides: DiceSides, values: readonly number[]): SidesSummary {
  const sorted = [...values].sort((a, b) => a - b);
  const count = sorted.length;
  const sum = sorted.reduce((a, b) => a + b, 0);
  const mid = count >> 1;
  const median = count % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
  return {
    sides,
    count,
    mean: Math.round((sum * 10) / count) / 10,
    median,
    max: sorted[count - 1]!,
    min: sorted[0]!,
  };
}

/**
 * 面ごとに数える（項ごとではない）。2 個以上の面だけ・式の初出の順。
 * 値が 1 つでも欠けたら `[]`（他人の伏せた振り）。修正値は入れない。D100 は 1 個の値（1〜100）として数える。
 */
export function summarizeBySides(dice: readonly DieView[]): readonly SidesSummary[] {
  const groups = new Map<DiceSides, number[]>();
  for (const die of dice) {
    if (die.value === undefined) return [];
    const values = groups.get(die.sides);
    if (values === undefined) groups.set(die.sides, [die.value]);
    else values.push(die.value);
  }
  return [...groups].filter(([, values]) => values.length >= 2).map(([sides, values]) => summaryOf(sides, values));
}

/** 整数は小数を付けない（"3"）。それ以外は小数第 1 位（"3.5"）。 */
export function formatStat(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}
