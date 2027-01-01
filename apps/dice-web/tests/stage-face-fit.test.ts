/**
 * 面の字が、丸めた稜を除いた**平らな面**に収まること（#914）。平らな面は、描く形（`roundedGeometry`）の UV から引く
 * （実装の寸法の定数を読まない）。字の測りは、漢字と数字は 1 字 = 字の大きさ（漢字の全角の幅。実際の字の墨はこれより小さい）。
 * ローマ数字は字ごとの幅の差が大きいので、Fraunces 600 の実測の送り幅（I 0.36・V 0.65・X 0.67・L 0.58・C 0.66）と、大文字の高さ（実測 0.70〜0.705 に余裕を見た 0.72）を使う。
 *
 * D4 の角の字のうち、**数字は今の見え方を変えないので対象にしない**（字の箱で見ると、平らな面をはみ出す）。
 */
import { describe, expect, it } from 'vitest';
import { drawAtlas, type AtlasContext, type AtlasStyle } from '../src/stage/face-atlas';
import { addFaceUv, atlasGrid, faceCells } from '../src/stage/face-uv';
import { faceText } from '../src/stage/labeling';
import { roundedGeometry, type ShapeKind } from '../src/stage/shapes';
import { DIE } from '../src/stage/stage-params';
import { fakeContext } from './support/stage-canvas';

const CELL = 1000;
type Point = readonly [number, number];

/** 面 `face` の平らな面の頂点（マスの中の px）。中心まわりの順 */
function flatPolygon(kind: ShapeKind, face: number): Point[] {
  const geometry = roundedGeometry(kind, DIE.roundRadiusRatio);
  addFaceUv(geometry, kind);
  const uv = geometry.getAttribute('uv');
  const cells = faceCells(kind);
  const { cols, rows } = atlasGrid(cells.length);
  const before = cells.slice(0, face).reduce((sum, cell) => sum + (cell.polygon.length - 2) * 3, 0);
  const points: Point[] = [];
  for (let i = before; i < before + (cells[face]!.polygon.length - 2) * 3; i++) {
    const point: Point = [(uv.getX(i) * cols - (face % cols)) * CELL, ((1 - uv.getY(i)) * rows - Math.floor(face / cols)) * CELL];
    if (!points.some((p) => Math.hypot(p[0] - point[0], p[1] - point[1]) < 0.01)) points.push(point);
  }
  return points.sort((a, b) => Math.atan2(a[1] - CELL / 2, a[0] - CELL / 2) - Math.atan2(b[1] - CELL / 2, b[0] - CELL / 2));
}

/** 凸多角形の内（頂点は中心まわりに角度の順）。縁の誤差は 0.5px まで */
function inside(polygon: readonly Point[], [x, y]: Point): boolean {
  return polygon.every((a, i) => {
    const b = polygon[(i + 1) % polygon.length]!;
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / length >= -0.5;
  });
}

interface Drawn {
  readonly text: string;
  /** 字の箱（縁つき）の 4 つの角。格子の px */
  readonly box: readonly Point[];
  readonly size: number;
  readonly anchor: Point;
}

/** Fraunces 600 の大文字の送り幅（字の大きさを 1 とする） */
const ROMAN_ADVANCE: Readonly<Record<string, number>> = { I: 0.36, V: 0.65, X: 0.67, L: 0.58, C: 0.66 };
const isRoman = (text: string): boolean => /^[IVXLC]+$/.test(text);
const emWidth = (text: string): number => (isRoman(text) ? [...text].reduce((sum, ch) => sum + ROMAN_ADVANCE[ch]!, 0) : text.length);

/** 格子を描いて、字ごとの箱と、下線の端点を集める */
function record(kind: ShapeKind, texts: readonly { text: string; underline: boolean }[], plate: boolean): { drawn: Drawn[]; lines: Point[] } {
  const { ctx } = fakeContext();
  const drawn: Drawn[] = [];
  const lines: Point[] = [];
  let origin: Point = [0, 0];
  let angle = 0;
  const size = (): number => Number(/(\d+(?:\.\d+)?)px/.exec(ctx.font)![1]);
  const place = ([x, y]: Point): Point => [origin[0] + x * Math.cos(angle) - y * Math.sin(angle), origin[1] + x * Math.sin(angle) + y * Math.cos(angle)];
  ctx.translate = (x, y) => void (origin = [x, y]);
  ctx.rotate = (a) => void (angle = a);
  ctx.restore = () => {
    origin = [0, 0];
    angle = 0;
  };
  ctx.measureText = (text) => ({ width: emWidth(text) * size() });
  ctx.fillText = (text, x, y) => {
    const w = (emWidth(text) * size()) / 2 + ctx.lineWidth / 2;
    const h = (size() * (isRoman(text) ? 0.72 : 1)) / 2 + ctx.lineWidth / 2;
    drawn.push({ text, size: size(), anchor: place([x, y]), box: ([[-w, -h], [w, -h], [w, h], [-w, h]] as const).map(([dx, dy]) => place([x + dx, y + dy])) });
  };
  let from: Point = [0, 0];
  ctx.moveTo = (x, y) => void (from = place([x, y]));
  ctx.lineTo = (x, y) => void lines.push(from, place([x, y]));
  const style: AtlasStyle = { background: '#000', ink: '#fff', outline: '#111', fontFamily: 'serif', plate };
  drawAtlas(ctx as AtlasContext, kind, texts, CELL, style);
  return { drawn, lines };
}

/** 2 つの凸な四角が重ならない（どちらかの辺の法線で分かれる） */
function separated(a: readonly Point[], b: readonly Point[]): boolean {
  return [a, b].some((polygon) =>
    polygon.some((p, i) => {
      const q = polygon[(i + 1) % polygon.length]!;
      const [nx, ny] = [q[1] - p[1], p[0] - q[0]];
      const span = (points: readonly Point[]): [number, number] => {
        const values = points.map(([x, y]) => x * nx + y * ny);
        return [Math.min(...values), Math.max(...values)];
      };
      const [aMin, aMax] = span(a);
      const [bMin, bMax] = span(b);
      return aMax <= bMin || bMax <= aMin;
    }),
  );
}

describe.each(['kanji', 'daiji', 'roman'] as const)('D4 の %s の角の字', (numerals) => {
  const texts = [1, 2, 3, 4].map((label) => faceText('d4', label, 'single', numerals));

  it.each([false, true])('Given 札=%s / When 描く / Then 12 個の字の箱は、どれも平らな面の内で、同じ面の 3 つは重ならない', (plate) => {
    const { drawn } = record('d4', texts, plate);
    expect(drawn).toHaveLength(12);
    const { cols } = atlasGrid(4);
    for (let face = 0; face < 4; face++) {
      const origin: Point = [(face % cols) * CELL, Math.floor(face / cols) * CELL];
      const polygon = flatPolygon('d4', face).map(([x, y]): Point => [x + origin[0], y + origin[1]]);
      const own = drawn.slice(face * 3, face * 3 + 3);
      for (const glyph of own) {
        for (const corner of glyph.box) expect(inside(polygon, corner), `面 ${face} の ${glyph.text}`).toBe(true);
        for (const other of own) if (other !== glyph) expect(separated(glyph.box, other.box), `面 ${face} の ${glyph.text} と ${other.text}`).toBe(true);
      }
    }
  });
});

describe('D4 のローマ数字の角の字の大きさ', () => {
  it('Given ローマ数字 / When 描く / Then I は直径の 0.4 倍の大きさ、III は幅が直径の 0.34 倍まで', () => {
    const { drawn } = record('d4', [1, 2, 3, 4].map((label) => faceText('d4', label, 'single', 'roman')), false);
    const diameter = 2 * faceCells('d4')[0]!.inradius * CELL;
    expect(drawn.find((d) => d.text === 'I')!.size).toBeCloseTo(diameter * 0.4, 5);
    expect(drawn.find((d) => d.text === 'III')!.size * 1.08).toBeCloseTo(diameter * 0.34, 5);
  });
});

describe('D4 の数字の角の字', () => {
  it('Given 数字 / When 描く / Then 大きさは内接円の直径の 0.5 倍、位置は中心から角へ 55%（変えない）', () => {
    const { drawn } = record('d4', [1, 2, 3, 4].map((label) => faceText('d4', label, 'single', 'digits')), false);
    const cell = faceCells('d4')[0]!;
    const corner = cell.polygon[0]!;
    const first = drawn[0]!;
    expect(first.size).toBeCloseTo(2 * cell.inradius * CELL * 0.5, 5);
    expect(first.anchor[0]).toBeCloseTo((cell.center[0] + (corner[0] - cell.center[0]) * 0.55) * CELL, 5);
    expect(first.anchor[1]).toBeCloseTo((cell.center[1] + (corner[1] - cell.center[1]) * 0.55) * CELL, 5);
  });
});

describe('下線は平らな面の内', () => {
  it.each([
    ['d6', 'digits', 6],
    ['d12', 'digits', 9],
    ['d20', 'digits', 6],
    ['d20', 'digits', 9],
    ['d10', 'digits', 9],
    ['d10', 'roman', 9],
    ['d12', 'roman', 9],
    ['d12', 'roman', 11],
    ['d20', 'roman', 9],
    ['d20', 'roman', 11],
  ] as const)('Given %s の %s の %i / When 描く / Then 下線の両端が平らな面の内', (kind, numerals, value) => {
    for (const plate of [false, true]) {
      const face = faceText(kind, value, 'single', numerals);
      expect(face.underline).toBe(true);
      const { lines } = record(kind, [face], plate);
      expect(lines.length).toBeGreaterThan(0);
      const polygon = flatPolygon(kind, 0);
      for (const end of lines) expect(inside(polygon, end)).toBe(true);
    }
  });
});
