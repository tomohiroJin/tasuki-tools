/**
 * 面の数字の貼り先（#725 3D の Task 6）。UV は形の純粋な計算なので、WebGL なしで見る。
 */
import { describe, expect, it } from 'vitest';
import { addFaceUv, atlasGrid, faceCells } from '../src/stage/face-uv';
import { convexShape, roundedGeometry, type ShapeKind } from '../src/stage/shapes';
import { DIE } from '../src/stage/stage-params';

const KINDS: readonly ShapeKind[] = ['d4', 'd6', 'd8', 'd10', 'd12', 'd20'];

describe('atlasGrid', () => {
  it.each([
    [4, 2, 2],
    [6, 3, 2],
    [20, 5, 4],
    [1, 1, 1],
  ])('Given 面が %i 枚 / When 格子 / Then %i 列 × %i 行', (count, cols, rows) => {
    expect(atlasGrid(count)).toEqual({ cols, rows });
  });
});

describe('faceCells', () => {
  it.each(KINDS)('Given %s / When 面のマスを見る / Then 面の数だけあり、頂点はマスの中で、内接円は 0 より大きい', (kind) => {
    const cells = faceCells(kind);
    expect(cells).toHaveLength(convexShape(kind).faces.length);
    for (const cell of cells) {
      expect(cell.inradius).toBeGreaterThan(0.1);
      expect(cell.inradius).toBeLessThanOrEqual(0.5);
      for (const [x, y] of cell.polygon) {
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThanOrEqual(1);
        expect(y).toBeGreaterThanOrEqual(0);
        expect(y).toBeLessThanOrEqual(1);
      }
      // 面の頂点の重心がマスの真ん中
      const mx = cell.polygon.reduce((s, p) => s + p[0], 0) / cell.polygon.length;
      const my = cell.polygon.reduce((s, p) => s + p[1], 0) / cell.polygon.length;
      expect(mx).toBeCloseTo(0.5, 6);
      expect(my).toBeCloseTo(0.5, 6);
    }
  });

  it('Given D4 の面 / When 頂点の番号 / Then 面 i は頂点 i を含まない（面 i は頂点 i の向かい）', () => {
    faceCells('d4').forEach((cell, i) => expect(cell.vertexIds).not.toContain(i));
  });
});

describe('addFaceUv', () => {
  it.each(KINDS)('Given %s / When UV を足す / Then 平らな面の頂点は自分の面のマスの中、稜と角は (0, 0)', (kind) => {
    const geometry = roundedGeometry(kind, DIE.roundRadiusRatio);
    addFaceUv(geometry, kind);
    const uv = geometry.getAttribute('uv');
    expect(uv.count).toBe(geometry.getAttribute('position').count);
    const faces = convexShape(kind).faces;
    const { cols, rows } = atlasGrid(faces.length);
    const flatCount = geometry.groups[0]?.count ?? 0;
    let cursor = 0;
    faces.forEach((face, i) => {
      const column = i % cols;
      const row = Math.floor(i / cols);
      for (let k = 0; k < (face.length - 2) * 3; k++, cursor++) {
        const u = uv.getX(cursor);
        const v = uv.getY(cursor);
        expect(u * cols).toBeGreaterThanOrEqual(column - 1e-6);
        expect(u * cols).toBeLessThanOrEqual(column + 1 + 1e-6);
        // 上下は canvas と逆（V = 1 - y）
        expect((1 - v) * rows).toBeGreaterThanOrEqual(row - 1e-6);
        expect((1 - v) * rows).toBeLessThanOrEqual(row + 1 + 1e-6);
      }
    });
    expect(cursor).toBe(flatCount);
    for (let k = flatCount; k < uv.count; k++) {
      expect(uv.getX(k)).toBe(0);
      expect(uv.getY(k)).toBe(0);
    }
  });

  it.each(KINDS)('Given %s / When 平らな面の三角形の UV を見る / Then どれも鏡像にならず（反時計回りのまま）、つぶれていない', (kind) => {
    const geometry = roundedGeometry(kind, DIE.roundRadiusRatio);
    addFaceUv(geometry, kind);
    const uv = geometry.getAttribute('uv');
    const flatCount = geometry.groups[0]?.count ?? 0;
    expect(flatCount).toBeGreaterThan(0);
    for (let t = 0; t < flatCount; t += 3) {
      const ax = uv.getX(t + 1) - uv.getX(t);
      const ay = uv.getY(t + 1) - uv.getY(t);
      const bx = uv.getX(t + 2) - uv.getX(t);
      const by = uv.getY(t + 2) - uv.getY(t);
      expect(ax * by - ay * bx).toBeGreaterThan(0);
    }
  });
});
