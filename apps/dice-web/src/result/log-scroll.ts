/**
 * ログのスクロールの錨（#725・設計 §12.3）。純粋で、DOM を読まない（呼ぶ側が各行の位置を渡す）。
 *
 * 新しい行は上に足されるので、読んでいる行は下へずれる。Safari はスクロールの錨を持たないので、自分で持つ。
 * **錨は「見えている先頭の行の id と位置」で取る**（高さの差で取らない。公開で行の高さが変わる・
 * 件数の頭打ちで下の行が落ちる場面で、差では外れるため）。
 */

/** 行の位置。領域の中身の上端からの距離（px）。スクロール量に依らない */
export interface LogRowBox {
  readonly id: string;
  readonly top: number;
  readonly height: number;
}

/** 見えている先頭の行の id と、領域の上端からその行の上端までの距離（行が上へはみ出していれば負） */
export interface LogAnchor {
  readonly rowId: string;
  readonly offsetPx: number;
}

/**
 * いちばん上を見ているときは null（新しい行が見えるように、錨を持たない）。いちばん上は、**先頭の行の上端まで**。
 * 行の上には件数の知らせが載ることがあり（#896）、その範囲で行を錨にすると、足された新しい行が上に隠れる
 */
export function anchorOf(rows: readonly LogRowBox[], scrollTop: number): LogAnchor | null {
  if (scrollTop <= (rows[0]?.top ?? 0)) return null;
  const last = rows[rows.length - 1];
  if (last === undefined) return null;
  // 下端が見えている範囲の上端より下にある、最初の行。無ければ（末尾を越えて読んでいる）最後の行
  const row = rows.find((candidate) => candidate.top + candidate.height > scrollTop) ?? last;
  return { rowId: row.id, offsetPx: row.top - scrollTop };
}

/**
 * 行が足された・高さが変わった後のスクロール位置。錨が null なら 0（新しい行が見える）。
 * 錨の行が消えていたら（頭打ちで落ちた）最後の行に合わせる。行が無ければ 0
 */
export function restoreScrollTop(anchor: LogAnchor | null, rows: readonly LogRowBox[]): number {
  if (anchor === null) return 0;
  const row = rows.find((candidate) => candidate.id === anchor.rowId);
  if (row === undefined) return Math.max(0, rows[rows.length - 1]?.top ?? 0);
  return Math.max(0, row.top - anchor.offsetPx);
}
