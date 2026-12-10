/**
 * あみだの盤の形（#735・#764）。純粋関数だけを置く（座標と向きを数で返す。描くのは `components/Board.tsx`）。
 *
 * - 横線 `{ row, left }` は、段 `row` で列 `left` と `left + 1` をつなぐ（amida-core の `Rung`）
 * - 道の座標は抽象の値（列の番号 × 段の位置）で持つ。段の位置は 0 = 上端・`rows + 1` = 下端。横線は段の帯の中で少しずつ上下にずらす
 *   （`rungOffset`。同じ段の横線は縦線を共有しないので、道の順は崩れない）
 * - たどった先の列は amida-core の `trace` と一致する（`tests/ladder-geometry.test.ts` が全部の列で確かめる）
 * - **盤は舞台いっぱいに置く。横には送らない**。列が `COLUMN_MIN` 取れる幅では縦の盤、取れなければ横倒しにして行を `ROW_MIN` 以上にし、舞台の中を縦に送る
 * - 札の帯を取ると縦線が下限（`RAIL_V_MIN`・段が多ければ `RUNG_GAP_MIN` × 段の数で `RAIL_V_CAP` まで）を割る低い舞台も横倒しにする。
 *   **向きは 1 回のくじの中で段によらず同じ**（行き先の字は結果の段まで分からないので、細い列では行き先の札の最大の高さで決める）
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
/** 縦の盤の縦線の長さの下限（px）。札の帯を取ると下回るなら、横倒しの盤へ落とす */
export const RAIL_V_MIN = 48;
/** 縦の盤で、横線 1 段あたりの間隔の下限（px）。縦線の長さの下限は `RUNG_GAP_MIN × (段 + 1)`（上限 `RAIL_V_CAP`）。段が多いのに縦線が短いと横線が詰まる */
export const RUNG_GAP_MIN = 8;
/**
 * 段の数から決める縦線の下限の上限（px）。段が多い盤で、横倒しへ落ちすぎない。
 * 普段のノート（舞台の高さ 372px・名前と行き先の札が最大の 4 割ずつ）でも、札の帯を取った縦線がこの値（約 54px）取れるので、縦の盤のままになる
 * （横倒しの盤は舞台より高く、縦に送らないと全員が見えない）。段が非常に多いときの横線の間隔は下限を割る（上下のずらしで最小約 7px）
 */
export const RAIL_V_CAP = 54;
/** 札の間の余白（px）。札の置き場（`.bd-head-item`・`.bd-foot-item`）が内側の余白 1.5px ずつで持ち、札そのものは置き場よりこれだけ小さい */
export const CARD_GAP = 3;
/** 押せる大きさ（px）。札そのもの（置き場から `CARD_GAP` を引いた大きさ）がこれ以上であること */
const TAP = 44;
/** 畳んだ行き先の札の置き場の幅（px）。札そのものが押せる大きさ 44px になる。字は読み上げと知らせが持つ */
export const FOLDED_FOOT = TAP + CARD_GAP;
/** 名前の札で最低限見せる字数。先頭の 2 字と省略の「…」（3 字分）が見えれば、長い名前でも誰かが分かる */
const NAME_GLYPHS = 3;
/** 名前の札で、番号（約 12px）・選んだ印（約 16px）と間の分（と、狭い幅でも残す「自分」の札が角に載る余裕）に取る幅（px・字の大きさ 100%）。名前の字とあわせてこれだけ取れないとき、それらを畳む（`tight`） */
const HEAD_EXTRAS = 76;
/** 名前の札の縁（選んだ自分の札は左の縁 5px と右の縁 3px。狭い幅の所有の印）と置き場の余白の分（px） */
const HEAD_CHROME = 8 + CARD_GAP;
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
  /** 横倒しで名前の札が狭く、番号・「自分」の札・選んだ印を畳んで名前の先頭 2 字以上を見せる（位置と持ち主は読み上げと知らせが持つ） */
  readonly tight: boolean;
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
  /** 横線の段の数。縦線の長さの下限を段に合わせる（省くと `RAIL_V_MIN` だけ） */
  readonly rows?: number;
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

export function layoutBoard({ width, height, count, scale, headLength = 0, footLength = 0, rows = 0 }: LayoutInput): BoardLayout {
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
    // 札の帯を取って縦線が `RAIL_V_MIN` 取れないほど舞台が低いときは、縦線が逆さ・長さ 0 になるので、横倒しの盤へ落とす
    // 段が多いときは、横線の間隔が `RUNG_GAP_MIN` を割らない長さ（上限 `RAIL_V_CAP`）を下限にする
    const railMin = Math.max(RAIL_V_MIN, Math.min(RAIL_V_CAP, RUNG_GAP_MIN * (rows + 1)));
    // **向きは 1 回のくじの中で段によらず同じ**にする。行き先の字は結果の段まで分からない（選ぶ段は伏せた札）ので、細い列では
    // 行き先の札が取りうる最大（`room`）で決める。実際の札は `room` 以下なので、どの段でも縦線は下限を割らない。名前の札は呼び手が
    // 全員の名前から長さを渡す（持ち主が決まっていく間も変わらない）
    const decidingFoot = wide ? foot : room;
    if (height - head - decidingFoot - 20 >= railMin) {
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
        tight: false,
      };
    }
  }
  const colSize = Math.min(ROW_MAX * scale, Math.max(ROW_MIN * scale, height / n));
  const total = Math.max(height, n * colSize);
  let head = Math.min(width * 0.42, clamp(width * 0.27, 96 * scale, 200 * scale));
  let foot = Math.min(width * 0.42, clamp(width * 0.3, 104 * scale, 240 * scale));
  // 線の帯が足りないときは、行き先の札を畳んで名前に回す（行き先の字は読み上げと知らせが持つ）
  const footFolded = width - head - foot - 24 < RAIL_MIN;
  // 名前の札には、先頭の 2 字が見える幅（`headNeed`）を必ず取る（字を拡大した狭い幅でも名前が消えない）。番号・「自分」の札・選んだ印まで
  // 載せる幅（`headFull`）は、線の帯が `RAIL_MIN` を割らない範囲で取る。足りなければ線の帯を詰めて `headNeed` を守り、番号などを畳む（`tight`）
  const headNeed = Math.ceil(NAME_GLYPHS * GLYPH * scale + HEAD_CHROME);
  const headFull = Math.ceil((NAME_GLYPHS * GLYPH + HEAD_EXTRAS) * scale + HEAD_CHROME);
  if (footFolded) foot = FOLDED_FOOT;
  const room = width - foot - 24 - RAIL_MIN;
  head = footFolded ? Math.max(64, headNeed, Math.min(Math.max(head, headFull), room)) : Math.max(head, Math.min(headFull, room));
  const tight = head < headFull;
  const offset = (total - n * colSize) / 2;
  return {
    orient: 'h',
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
    tight,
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
