/**
 * 1 回の振りの中の集計（面ごとの平均・中央値・最大・最小。設計 §12.4）。
 *
 * **出目が見えている振りにだけ渡すこと**（呼ぶ側が `isHiddenRoll` で選ぶ）。ここでも、値が欠けたダイスがあれば
 * `summarizeBySides` が空を返すので、他人の伏せた振りには何も描かない（二重の守り）。
 * 合計の要素（`.dice-entry-total`）とは別の要素に出し、出目の読み取りを崩さない。
 */
import { formatStat, summarizeBySides } from '@tasuki/dice-core';
import type { DieView } from '@tasuki/dice-core';
import { statsText } from '../../copy-result';

export function RollStats({ dice }: { dice: readonly DieView[] }) {
  const rows = summarizeBySides(dice);
  if (rows.length === 0) return null;
  return (
    <ul className="dice-entry-stats">
      {rows.map((row) => (
        <li key={row.sides}>{statsText(row.sides, row.count, formatStat(row.mean), formatStat(row.median), row.max, row.min)}</li>
      ))}
    </ul>
  );
}
