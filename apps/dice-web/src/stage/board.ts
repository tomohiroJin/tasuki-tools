/**
 * 盤の広さ（#725 3D の見た目の直し）。純粋判断。
 *
 * **盤の床の広さ（物理の箱）は、物理のダイスの個数で決める。** 広い盤に少しのダイスを転がすと、ダイスが盤の数％に縮んで読めない
 * （実測: 16×12 の盤で 2D6 の見かけの幅が短い辺の約 9%）。個数ごとの段（`BOARD_TIERS`）の奥行きに、縦横比 4:3 の幅を合わせる。
 * 区画の大きさが変わっても、同じ個数の盤の世界の広さは変えない（カメラだけを合わせる。設計 §12.7）。
 * 転がりの計算（`simulate`）・置いた状態（`placedPose`）・描画（`stage-scene`）が、同じ関数を読む。
 */
import { BOARD, BOARD_TIERS, THROW } from './stage-params';

export interface BoardSize {
  /** 床の幅（x）と奥行き（z）。世界の単位 */
  readonly width: number;
  readonly depth: number;
}

/** 物理のダイスの個数から、盤の床の広さ。0 個以下は最小の段、段の上限を超える個数は最大の段 */
export function boardFor(physicalCount: number): BoardSize {
  const tier = BOARD_TIERS.find((candidate) => physicalCount <= candidate.maxDice) ?? BOARD_TIERS[BOARD_TIERS.length - 1];
  const depth = (tier as (typeof BOARD_TIERS)[number]).depth;
  return { width: depth * BOARD.aspect, depth };
}

/** 投げ込みの 1 列に並べる個数。幅に収まる数（壁から `THROW.sideMargin` を空ける）で、1 以上 */
export function throwPerRow(board: BoardSize): number {
  return Math.max(1, Math.floor((board.width - 2 * THROW.sideMargin) / THROW.spacing) + 1);
}
