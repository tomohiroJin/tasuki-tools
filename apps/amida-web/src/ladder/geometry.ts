/**
 * あみだの図の形（#735・設計 §4.4）。純粋関数だけを置く（SVG の座標を数で返す。描くのは `components/LadderView.tsx`）。
 *
 * - 横線 `{ row, left }` は、段 `row` で列 `left` と `left + 1` をつなぐ（amida-core の `Rung`）
 * - たどる線は、列の上端から段ごとに下り、その段に横線があれば隣の列へ渡る。たどった先の列は amida-core の `trace` と一致する
 *   （`tests/ladder-geometry.test.ts` が全部の列で確かめる）
 */
import type { Rung } from '@tasuki/amida-core';

/** 列の間隔・段の間隔・上下の名前の欄の高さ（SVG の座標の単位） */
export const COLUMN_GAP = 64;
export const ROW_GAP = 20;
export const LABEL_BAND = 36;
/** 列と段の外側の余白 */
export const SIDE_PAD = COLUMN_GAP / 2;

export interface LadderBox {
  readonly width: number;
  readonly height: number;
  /** 列の線の上端・下端 */
  readonly top: number;
  readonly bottom: number;
}

export function ladderBox(lineCount: number, rows: number): LadderBox {
  const top = LABEL_BAND;
  const bottom = top + (Math.max(rows, 1) + 1) * ROW_GAP;
  return { width: Math.max(lineCount, 1) * COLUMN_GAP, height: bottom + LABEL_BAND, top, bottom };
}

export const columnX = (column: number): number => SIDE_PAD + column * COLUMN_GAP;
export const rowY = (row: number, box: LadderBox): number => box.top + (row + 1) * ROW_GAP;

export interface TracedLine {
  /** 通る点（列の上端 → 段ごとの曲がり角 → 列の下端） */
  readonly points: readonly (readonly [number, number])[];
  /** 着いた列 */
  readonly end: number;
}

/** 列 `start` から上端より下へたどる。範囲外の横線は無視する（amida-core の `trace` と同じ） */
export function traceLine(rungs: readonly Rung[], rows: number, lineCount: number, start: number): TracedLine {
  const box = ladderBox(lineCount, rows);
  let column = start;
  const points: [number, number][] = [[columnX(column), box.top]];
  for (let row = 0; row < rows; row++) {
    const y = rowY(row, box);
    const right = rungs.some((r) => r.row === row && r.left === column && column + 1 < lineCount);
    const left = rungs.some((r) => r.row === row && r.left === column - 1 && column - 1 >= 0);
    if (!right && !left) continue;
    points.push([columnX(column), y]);
    column = right ? column + 1 : column - 1;
    points.push([columnX(column), y]);
  }
  points.push([columnX(column), box.bottom]);
  return { points, end: column };
}

/** SVG の `d` にする */
export function pathOf(points: readonly (readonly [number, number])[]): string {
  return points.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x} ${y}`).join(' ');
}

/** 図に出す名前を短くする（長い名前は末尾を「…」に）。全部の名前は結果の表にある */
export function shortLabel(text: string, max = LABEL_UNITS): string {
  const chars = [...text];
  const total = chars.reduce((sum, ch) => sum + charUnits(ch), 0);
  if (total <= max) return text;
  let used = charUnits(ELLIPSIS);
  let kept = '';
  for (const ch of chars) {
    if (used + charUnits(ch) > max) break;
    used += charUnits(ch);
    kept += ch;
  }
  return `${kept}${ELLIPSIS}`;
}

/**
 * 図の名前の幅の上限（半角 1 字 = 1）。全角 4 字 ≒ 小さい字（最大 0.82rem ≒ 13px）で 52px で、列の間（COLUMN_GAP 64px）に隣と重ならず収まる。
 * 字の数で切ると、全角 5 字（65px 超）で隣の名前と重なる（#735 の実画面）
 */
const LABEL_UNITS = 8;
const ELLIPSIS = '…';

/**
 * 字の幅の目安。全角・「…」は 2、半角（ASCII・ラテン文字・半角カナ）は 1。ただし半角でも幅の広い字は広く数える:
 * m・w・M・W・@・% は 2、ほかの大文字は 1.5（実際の書体の 0.82rem で、YAMAMOTO が 69px・mmmmmmmm が 88px。#735 の差分レビューの指摘 2）
 */
function charUnits(ch: string): number {
  const code = ch.codePointAt(0) ?? 0;
  if (ch === ELLIPSIS) return 2;
  if (WIDE_HALF.has(ch)) return 2;
  if (code >= 0x1100 && !(code >= 0xff61 && code <= 0xff9f)) return 2;
  return ch !== ch.toLowerCase() ? 1.5 : 1;
}
const WIDE_HALF = new Set(['m', 'w', 'M', 'W', '@', '%']);
