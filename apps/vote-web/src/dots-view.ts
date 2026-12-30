/**
 * 持ち票の画面の純粋な判断（#423）。票は候補の添字の繰り返し（`[0, 0, 2]`）で、いつも昇順に持つ（サーバーが持つ形と同じ）。
 */
import type { TallyView } from '@tasuki/vote-core';

/** 候補に入っている票の数 */
export const dotCount = (selected: readonly number[], index: number): number => selected.filter((i) => i === index).length;

/** 1 票足す。持ち票を使い切っていれば同じ並びを返す */
export function addDot(selected: readonly number[], index: number, dots: number): readonly number[] {
  if (selected.length >= dots) return selected;
  return [...selected, index].sort((a, b) => a - b);
}

/** 1 票戻す。入っていなければ同じ並びを返す */
export function removeDot(selected: readonly number[], index: number): readonly number[] {
  const at = selected.indexOf(index);
  return at === -1 ? selected : selected.filter((_, i) => i !== at);
}

/** 候補の順に並べた順位（1 から）。同数は同じ順位で、次はその分だけ飛ぶ */
export function ranksOf(tallies: readonly Pick<TallyView, 'count'>[]): number[] {
  return tallies.map((t) => 1 + tallies.filter((other) => other.count > t.count).length);
}
