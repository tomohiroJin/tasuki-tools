/**
 * 区画とカメラの合わせ方（#725 3D の Task 4）。純粋判断。
 *
 * - `slotRects`: 舞台の大きさ・間・割り方から、`slot` ごとの区画の矩形（CSS の px）。**3D の中で区画の格子を決める 1 か所**
 *   （盤の名前の DOM の位置もこの矩形から付ける。`stage.css` に区画の格子を書かない）。位置の約束は `types.ts`
 *   （single は 0・pair は 0 左 1 右・quad は 0 左上 1 右上 2 左下 3 右下）
 * - `fitDistance`: 区画の矩形に、盤（幅・奥行・縁の高さ）が切れずに収まるカメラの距離
 *
 * 狭い幅で single にするのは、割り方（`layout`）を決める側（結果の PR）の役目。ここは渡された `layout` どおりに分ける。
 */
import { BOARD, CAMERA } from './stage-params';
import { slotCountOf, type StageLayout, type StageSlot } from './types';

export interface SlotRect {
  readonly slot: StageSlot;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

const SLOTS: readonly StageSlot[] = [0, 1, 2, 3];

/** CSS の長さ（`0.5rem`・`8px`）を px にする（トークン `--space-2` を実行時に読んで区画の間にする）。読めなければ null */
export function lengthToPx(value: string, rootFontPx: number): number | null {
  const match = /^(-?\d*\.?\d+)(rem|px)$/.exec(value.trim());
  if (match === null) return null;
  const amount = Number(match[1]);
  return match[2] === 'rem' ? amount * rootFontPx : amount;
}

/** 舞台の大きさと割り方から、`slot` ごとの区画の矩形（CSS の px）。間は引数。重ならず、舞台の中に収まる */
export function slotRects(input: { width: number; height: number; gap: number; layout: StageLayout }): readonly SlotRect[] {
  const { width, height, layout } = input;
  const gap = Math.max(0, input.gap);
  const columns = layout === 'single' ? 1 : 2;
  const rows = layout === 'quad' ? 2 : 1;
  const cellWidth = Math.max(0, (width - gap * (columns - 1)) / columns);
  const cellHeight = Math.max(0, (height - gap * (rows - 1)) / rows);
  return SLOTS.slice(0, slotCountOf(layout)).map((slot) => ({
    slot,
    x: (slot % 2 === 0 || columns === 1 ? 0 : 1) * (cellWidth + gap),
    y: (slot >= 2 ? 1 : 0) * (cellHeight + gap),
    width: cellWidth,
    height: cellHeight,
  }));
}

/**
 * 区画の矩形（CSS の px）に、盤が切れずに収まるカメラの距離。カメラは盤の中心を見て、鉛直から `tiltDeg` 手前へ傾ける。
 * 盤の床と縁の外側（厚みまで）の 4 隅と、縁の上の 4 隅が、縦の画角（`fovDeg`）と区画の縦横比から決まる視錐に入る最小の距離（に余白をかけたもの）。
 */
export function fitDistance(input: {
  board: { width: number; depth: number };
  rect: { width: number; height: number };
  fovDeg: number;
  tiltDeg: number;
}): number {
  const { board, rect, fovDeg, tiltDeg } = input;
  const aspect = rect.height > 0 ? rect.width / rect.height : 1;
  const tanV = Math.tan((fovDeg * Math.PI) / 360);
  const tanH = tanV * Math.max(aspect, 1e-6);
  const tilt = (tiltDeg * Math.PI) / 180;
  // カメラの向き f = (0, -cos, -sin)・上 u = (0, sin, -cos)。点 p の奥行は d + p·f、横は p.x、縦は p·u
  const forward = [0, -Math.cos(tilt), -Math.sin(tilt)] as const;
  const up = [0, Math.sin(tilt), -Math.cos(tilt)] as const;
  let distance = 0;
  for (const y of [0, BOARD.wallHeight]) {
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        // 縁の厚み（床の外側）まで入れる
        const p = [sx * (board.width / 2 + BOARD.wallThickness), y, sz * (board.depth / 2 + BOARD.wallThickness)] as const;
        const along = p[1] * forward[1] + p[2] * forward[2];
        const vertical = Math.abs(p[1] * up[1] + p[2] * up[2]);
        distance = Math.max(distance, Math.abs(p[0]) / tanH - along, vertical / tanV - along);
      }
    }
  }
  return distance * CAMERA.padding;
}
