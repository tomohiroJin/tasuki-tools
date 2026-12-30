/** 並びの 1 行の位置と高さ（並びの上端から） */
export interface RowBox {
  readonly top: number;
  readonly height: number;
}

/**
 * 並びが `cap` に収まらない時の窓の高さ（#423）。行の上端から `peek`（1 行目の途中まで）の所で切り、
 * 続きがあると分からせる（ちょうど行の切れ目で切ると、全部見えているように読める）。
 */
export function peekHeight(rows: readonly RowBox[], cap: number, peek: number): number {
  const cuts = rows.map((row) => row.top + peek).filter((y) => y <= cap);
  return cuts.length === 0 ? cap : Math.max(...cuts);
}
