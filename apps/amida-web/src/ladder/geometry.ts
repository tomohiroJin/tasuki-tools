/**
 * あみだの盤の形（#735・#764）。純粋関数だけを置く（座標と向きを数で返す。描くのは `components/Board.tsx`）。
 *
 * - 横線 `{ row, left }` は、段 `row` で列 `left` と `left + 1` をつなぐ（amida-core の `Rung`）
 * - 道の座標は抽象の値（列の番号 × 段の位置）で持つ。段の位置は 0 = 上端・`rows + 1` = 下端。横線は段の帯の中で少しずつ上下にずらす
 *   （`rungOffset`。同じ段の横線は縦線を共有しないので、道の順は崩れない）
 * - たどった先の列は amida-core の `trace` と一致する（`tests/ladder-geometry.test.ts` が全部の列で確かめる）
 * - **盤は舞台いっぱいに置く。横には送らない**。列が `COLUMN_MIN` 取れる幅では縦の盤、取れなければ横倒しにして行を `ROW_MIN` 以上にし、舞台の中を縦に送る
 */
import type { Rung } from '@tasuki/amida-core';

export type Orientation = 'v' | 'h';

/** 縦の盤の列の最小の幅（px・字の大きさ 100%）。下回るなら横倒しにする */
export const COLUMN_MIN = 47;
/** 列の間の上限（px）。2 列でも間延びしない */
export const COLUMN_MAX = 220;
/** 横倒しの行の高さの範囲（px） */
export const ROW_MIN = 48;
export const ROW_MAX = 88;
/** 列の幅がこれ未満なら、名前と行き先を縦書きにする（px・字の大きさ 100%） */
export const NARROW_COLUMN = 100;
/** 横倒しの線の帯（名前の札と行き先の札の間）の最小の幅（px）。下回るなら行き先の札を畳む */
export const RAIL_MIN = 96;
/** 畳んだ行き先の札の幅（px。押せる大きさ 44px。字は読み上げと知らせが持つ） */
export const FOLDED_FOOT = 44;
/** 縦書きの 1 字の長さ（px・字の大きさ 100%。`--font-size-sm` の最大 0.95rem） */
export const GLYPH = 15.5;

export interface BoardLayout {
  readonly orient: Orientation;
  /** 盤の大きさ（横倒しで行が舞台に収まらないとき、`height` が舞台より大きい） */
  readonly width: number;
  readonly height: number;
  /** 列（行）1 つの幅（px） */
  readonly colSize: number;
  /** 名前の帯・行き先の帯の太さ（px。縦の盤では高さ・横倒しでは幅） */
  readonly head: number;
  readonly foot: number;
  /** 縦線の始まり・終わり（盤の長手方向の位置） */
  readonly railFrom: number;
  readonly railTo: number;
  /** 列 `i` の中心（盤の短手方向の位置） */
  readonly colPos: (column: number) => number;
  /** 列が細く、名前と行き先を縦書きにする */
  readonly narrow: boolean;
  /** 横倒しで線の帯が足りず、行き先の札を畳んだ（札は印だけ・字は読み上げと知らせが持つ） */
  readonly footFolded: boolean;
}

export interface LayoutInput {
  /** 舞台の中の盤を置ける大きさ（px） */
  readonly width: number;
  readonly height: number;
  readonly count: number;
  /** 字の大きさの倍率（ブラウザの字の大きさ ÷ 16px）。札の大きさを字に合わせる */
  readonly scale: number;
  /** 名前・行き先のうち最長のものを縦書きにしたときの長さ（px・字の大きさ 100%。`verticalLength`）。縦の盤の細い列で、札を字に合わせて高くする */
  readonly headLength?: number;
  readonly footLength?: number;
}

/** 縦書きにしたときの長さ（px・字の大きさ 100%）。数字の連なりは縦中横で 1 字分 */
export function verticalLength(text: string): number {
  const glyphs = text.replace(/\d+/g, '0').length;
  return glyphs * GLYPH;
}

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

/** 縦の盤にするか（列が `COLUMN_MIN` 取れるか） */
export function orientationFor(width: number, count: number, scale: number): Orientation {
  return width / Math.max(count, 1) >= COLUMN_MIN * scale ? 'v' : 'h';
}

export function layoutBoard({ width, height, count, scale, headLength = 0, footLength = 0 }: LayoutInput): BoardLayout {
  const n = Math.max(count, 1);
  const orient = orientationFor(width, n, scale);
  if (orient === 'v') {
    const col = width / n;
    const colSize = Math.min(col, COLUMN_MAX * scale);
    const offset = (width - n * colSize) / 2;
    const narrow = colSize < NARROW_COLUMN * scale;
    const wide = col >= NARROW_COLUMN * scale;
    // 細い列は縦書き。札を最長の字に合わせて高くする（字が札の外へ溢れて欠けない）。札の上限は盤の高さの 4 割（残りは線の帯）
    const room = Math.max(112 * scale, height * 0.4);
    const head = wide ? Math.min(width * 0.42, 56 * scale) : Math.min(room, Math.max(112 * scale, (headLength + 46) * scale + 14));
    const foot = wide ? Math.min(width * 0.42, 76 * scale) : Math.min(room, Math.max(136 * scale, (footLength + 20) * scale + 14));
    return {
      orient,
      width,
      height,
      colSize,
      head,
      foot,
      railFrom: head + 10,
      railTo: height - foot - 10,
      colPos: (column) => offset + (column + 0.5) * colSize,
      narrow,
      footFolded: false,
    };
  }
  const colSize = Math.min(ROW_MAX * scale, Math.max(ROW_MIN * scale, height / n));
  const total = Math.max(height, n * colSize);
  let head = Math.min(width * 0.42, clamp(width * 0.27, 96 * scale, 200 * scale));
  let foot = Math.min(width * 0.42, clamp(width * 0.3, 104 * scale, 240 * scale));
  // 線の帯が足りないときは、行き先の札を畳んで名前に回す（行き先の字は読み上げと知らせが持つ）
  const footFolded = width - head - foot - 24 < RAIL_MIN;
  if (footFolded) {
    foot = FOLDED_FOOT;
    head = Math.max(64, Math.min(head, width - foot - 24 - RAIL_MIN));
  }
  const offset = (total - n * colSize) / 2;
  return {
    orient,
    width,
    height: total,
    colSize,
    head,
    foot,
    railFrom: head + 12,
    railTo: width - foot - 12,
    colPos: (column) => offset + (column + 0.5) * colSize,
    narrow: false,
    footFolded,
  };
}

/** 道の上の 1 点（列の番号 × 段の位置）。座標への写しは盤の向きが決める */
export type Spot = readonly [column: number, level: number];

/** 横線の上下のずらし（段の帯の中で ±0.25）。同じ (row, left) には同じ値を返す */
export function rungOffset(rung: Rung): number {
  const mixed = (Math.imul(rung.row + 1, 73856093) ^ Math.imul(rung.left + 1, 19349663)) >>> 0;
  return ((mixed % 1000) / 1000 - 0.5) * 0.5;
}

/** 横線の段の位置（0 = 上端・`rows + 1` = 下端の間） */
export const rungLevel = (rung: Rung): number => rung.row + 1 + rungOffset(rung);

export interface TracedLine {
  /** 通る点（列の上端 → 段ごとの曲がり角 → 列の下端） */
  readonly points: readonly Spot[];
  /** 着いた列 */
  readonly end: number;
}

/** 列 `start` から上端より下へたどる。範囲外の横線は無視する（amida-core の `trace` と同じ） */
export function traceLine(rungs: readonly Rung[], rows: number, lineCount: number, start: number): TracedLine {
  let column = start;
  const points: Spot[] = [[column, 0]];
  for (let row = 0; row < rows; row++) {
    const right = rungs.find((r) => r.row === row && r.left === column && column + 1 < lineCount);
    const left = rungs.find((r) => r.row === row && r.left === column - 1 && column - 1 >= 0);
    const rung = right ?? left;
    if (rung === undefined) continue;
    const level = rungLevel(rung);
    points.push([column, level]);
    column = right === undefined ? column - 1 : column + 1;
    points.push([column, level]);
  }
  points.push([column, rows + 1]);
  return { points, end: column };
}

/** 盤の座標（px）へ写す */
export function toPoint(layout: BoardLayout, rows: number, [column, level]: Spot): readonly [number, number] {
  const along = layout.railFrom + (level / (rows + 1)) * (layout.railTo - layout.railFrom);
  const across = layout.colPos(column);
  return layout.orient === 'v' ? [across, along] : [along, across];
}

/** SVG の `d` にする */
export function pathD(layout: BoardLayout, rows: number, points: readonly Spot[]): string {
  return points
    .map((spot, i) => {
      const [x, y] = toPoint(layout, rows, spot);
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(' ');
}

/**
 * 選んだ道の始まりと終わりが舞台の中に見えるよう送る位置（横倒しのときの縦の送り。0 以上）。
 *
 * - 両方が 1 行ずつの余白つきで入るなら、その真ん中へ送る
 * - **入らないときは終わり（◆）を優先して見せる**（始まりは名前の札と知らせの字が持つ）。終わりを、始まりのある側の端から 1 行の余白を置いた所へ寄せ、
 *   始まりを入る限り近づける（始まりが終わりの上なら終わりを下端へ・下なら上端へ）
 */
export function scrollTarget(layout: BoardLayout, viewport: number, startColumn: number, endColumn: number): number {
  if (layout.orient === 'v' || layout.height <= viewport) return 0;
  const a = layout.colPos(startColumn);
  const b = layout.colPos(endColumn);
  const low = Math.min(a, b);
  const high = Math.max(a, b);
  const margin = layout.colSize;
  const max = layout.height - viewport;
  if (high - low + 2 * margin <= viewport) return clamp((low + high) / 2 - viewport / 2, 0, max);
  const endAtBottom = b + margin - viewport;
  const endAtTop = b - margin;
  return clamp(a < b ? endAtBottom : endAtTop, 0, max);
}
