/**
 * 3D の舞台の区画とカメラ（#725 3D の Task 4）。区画の格子は `slotRects` の 1 か所（`stage.css` に書かない）。
 */
import { describe, expect, it } from 'vitest';
import { fitDistance, lengthToPx, slotRects, type SlotRect } from '../src/stage/camera-fit';
import { boardFor, type BoardSize } from '../src/stage/board';
import { BOARD, BOARD_TIERS, CAMERA } from '../src/stage/stage-params';
import { slotCountOf, type StageLayout } from '../src/stage/types';

const overlaps = (a: SlotRect, b: SlotRect): boolean => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

describe('slotRects', () => {
  const base = { width: 800, height: 600, gap: 8 };

  it('Given single / When slotRects / Then slot 0 が全面', () => {
    expect(slotRects({ ...base, layout: 'single' })).toEqual([{ slot: 0, x: 0, y: 0, width: 800, height: 600 }]);
  });

  it('Given pair / When slotRects / Then slot 0 が左・1 が右で、間を空けて並ぶ', () => {
    const [left, right] = slotRects({ ...base, layout: 'pair' }) as [SlotRect, SlotRect];
    expect([left.slot, right.slot]).toEqual([0, 1]);
    expect(left.x).toBe(0);
    expect(right.x).toBe(left.width + 8);
    expect(left.y).toBe(0);
    expect(right.y).toBe(0);
    expect(left.height).toBe(600);
  });

  it('Given quad / When slotRects / Then 0 左上・1 右上・2 左下・3 右下', () => {
    const rects = slotRects({ ...base, layout: 'quad' });
    const at = (slot: number): SlotRect => rects.find((r) => r.slot === slot) as SlotRect;
    expect(rects.map((r) => r.slot)).toEqual([0, 1, 2, 3]);
    expect(at(0).x).toBeLessThan(at(1).x);
    expect(at(0).y).toBe(at(1).y);
    expect(at(2).x).toBe(at(0).x);
    expect(at(3).x).toBe(at(1).x);
    expect(at(2).y).toBeGreaterThan(at(0).y);
    expect(at(3).y).toBe(at(2).y);
  });

  it.each<StageLayout>(['single', 'pair', 'quad'])('Given %s / When slotRects / Then 数は slotCountOf で、重ならず、舞台の中に収まる', (layout) => {
    const rects = slotRects({ ...base, layout });
    expect(rects).toHaveLength(slotCountOf(layout));
    for (const r of rects) {
      expect(r.x).toBeGreaterThanOrEqual(0);
      expect(r.y).toBeGreaterThanOrEqual(0);
      expect(r.x + r.width).toBeLessThanOrEqual(800 + 1e-9);
      expect(r.y + r.height).toBeLessThanOrEqual(600 + 1e-9);
      expect(r.width).toBeGreaterThan(0);
    }
    rects.forEach((a, i) => rects.slice(i + 1).forEach((b) => expect(overlaps(a, b)).toBe(false)));
  });

  it('Given 舞台より間が大きい / When slotRects / Then 負の大きさを作らない', () => {
    for (const r of slotRects({ width: 4, height: 4, gap: 50, layout: 'quad' })) {
      expect(r.width).toBeGreaterThanOrEqual(0);
      expect(r.height).toBeGreaterThanOrEqual(0);
    }
  });
});

describe('lengthToPx', () => {
  it.each([
    ['0.5rem', 16, 8],
    [' 8px ', 16, 8],
    ['1.5rem', 10, 15],
  ])('Given %j（ルートの字 %i px） / When px にする / Then %f', (value, root, expected) => {
    expect(lengthToPx(value, root)).toBe(expected);
  });

  it.each(['', 'auto', '1em', 'calc(1px + 2px)', '8'])('Given %j / When px にする / Then null', (value) => {
    expect(lengthToPx(value, 16)).toBeNull();
  });
});

/** 実装とは別の道で、カメラから見た盤の隅が視錐の中か（行列でなく、角度で見る） */
function cornersInside(distance: number, rect: { width: number; height: number }, y: number, board: BoardSize = boardFor(2)): boolean {
  const tilt = (CAMERA.tiltDeg * Math.PI) / 180;
  const camera = { y: distance * Math.cos(tilt), z: distance * Math.sin(tilt) };
  const tanV = Math.tan((CAMERA.fovDeg * Math.PI) / 360);
  const tanH = tanV * (rect.width / rect.height);
  return [-1, 1].every((sx) =>
    [-1, 1].every((sz) => {
      const dx = sx * (board.width / 2 + BOARD.wallThickness);
      const dy = y - camera.y;
      const dz = sz * (board.depth / 2 + BOARD.wallThickness) - camera.z;
      // カメラの向きへの成分（奥行）と、上向きの成分
      const depth = dy * -Math.cos(tilt) + dz * -Math.sin(tilt);
      const vertical = dy * Math.sin(tilt) + dz * -Math.cos(tilt);
      return depth > 0 && Math.abs(dx) / depth <= tanH + 1e-9 && Math.abs(vertical) / depth <= tanV + 1e-9;
    }),
  );
}

describe('fitDistance', () => {
  const fit = (rect: { width: number; height: number }, board: BoardSize = boardFor(2)): number =>
    fitDistance({ board, rect, fovDeg: CAMERA.fovDeg, tiltDeg: CAMERA.tiltDeg });

  it.each([
    [800, 600],
    [400, 600],
    [1280, 300],
    [320, 240],
  ])('Given 2 個の盤・矩形 %i×%i / When fitDistance / Then 盤の 4 隅が視錐の中', (width, height) => {
    const distance = fit({ width, height });
    expect(cornersInside(distance, { width, height }, 0)).toBe(true);
  });

  it('Given 縁の高さ / When fitDistance / Then 縁の上の 4 隅も視錐の中', () => {
    expect(cornersInside(fit({ width: 800, height: 600 }), { width: 800, height: 600 }, BOARD.wallHeight)).toBe(true);
  });

  it('Given 800×600 と 400×600 / When fitDistance / Then 400×600 の方が遠い（区画が縦長になっても切れない）', () => {
    expect(fit({ width: 400, height: 600 })).toBeGreaterThan(fit({ width: 800, height: 600 }));
  });

  it('Given 縮めた距離 / When 視錐に当てる / Then 余白を引いたぎりぎりより外れる（収まる最小に近い）', () => {
    const rect = { width: 800, height: 600 };
    expect(cornersInside(fit(rect) / CAMERA.padding - 0.2, rect, BOARD.wallHeight)).toBe(false);
  });
});

/**
 * ダイスの見かけの大きさ（#725 3D の見た目の直し）。盤が広いとダイスが縮んで読めなかった（16×12 の盤で 2D6 が短い辺の約 9%・約 50px）。
 * D6 の辺（1.0）が、盤の床の中心で何 px に写るか（縦の画角から。カメラは盤の中心を見る）を、個数ごとの下限で固定する。
 */
describe('ダイスの見かけの大きさ', () => {
  const tanV = Math.tan((CAMERA.fovDeg * Math.PI) / 360);
  /** 床の中心で、長さ 1 が写る px */
  const unitPx = (rect: { width: number; height: number }, board: BoardSize): number => {
    const distance = fitDistance({ board, rect, fovDeg: CAMERA.fovDeg, tiltDeg: CAMERA.tiltDeg });
    return rect.height / (2 * tanV * distance);
  };
  /** 1280 幅の 1 盤・同じく 4 人の区画の 1 つ・320 幅の 1 盤（区画の矩形。`dice.spec` の画面の実測の大きさに近い値） */
  const RECTS = { single1280: { width: 770, height: 578 }, quadCell1280: { width: 395, height: 296 }, single320: { width: 290, height: 218 } } as const;

  it.each([
    [1, 0.16, 0.2],
    [2, 0.16, 0.2],
    [10, 0.08, 0.1],
  ])('Given %i 個 / When 盤の短い辺に対する辺の長さ / Then %f 以上 %f 以下', (count, min, max) => {
    const ratio = 1 / boardFor(count).depth;
    expect(ratio).toBeGreaterThanOrEqual(min);
    expect(ratio).toBeLessThanOrEqual(max);
  });

  it.each([1, 2, 4, 6, 10])('Given %i 個の 1280 の 1 盤 / When D6 の辺の見かけの幅 / Then 40px 以上（数字が読める下限）', (count) => {
    expect(unitPx(RECTS.single1280, boardFor(count))).toBeGreaterThanOrEqual(40);
  });

  /** 2026-12-15 に「サイコロはもう少し小さくていい」と決めた大きさ（#785。それまでの約 8 割）。上限は、また大きくなる戻りを止める */
  it.each([
    [1, 78, 92],
    [2, 78, 92],
    [6, 52, 60],
    [10, 41, 48],
  ])('Given %i 個の 1280 の 1 盤 / When D6 の辺の見かけの幅 / Then %ipx 以上 %ipx 以下', (count, min, max) => {
    const px = unitPx(RECTS.single1280, boardFor(count));
    expect(px).toBeGreaterThanOrEqual(min);
    expect(px).toBeLessThanOrEqual(max);
  });

  it('Given 2 個 / When 1280 の 1 盤・4 人の区画・320 幅の 1 盤 / Then D6 の辺の見かけの幅は 70px 以上・35px 以上・28px 以上（出目が読める下限）', () => {
    const board = boardFor(2);
    expect(unitPx(RECTS.single1280, board)).toBeGreaterThanOrEqual(70);
    expect(unitPx(RECTS.quadCell1280, board)).toBeGreaterThanOrEqual(35);
    expect(unitPx(RECTS.single320, board)).toBeGreaterThanOrEqual(28);
  });

  it('Given 個数が増える / When 盤の奥行き / Then 増えるだけで減らない（段の表は小さい個数ほど狭い）', () => {
    const depths = Array.from({ length: 24 }, (_, i) => boardFor(i).depth);
    depths.slice(1).forEach((depth, i) => expect(depth).toBeGreaterThanOrEqual(depths[i] as number));
    expect(boardFor(0).depth).toBe(BOARD_TIERS[0]!.depth);
    expect(boardFor(999).depth).toBe(BOARD_TIERS[BOARD_TIERS.length - 1]!.depth);
    expect(boardFor(3).width / boardFor(3).depth).toBeCloseTo(BOARD.aspect, 10);
  });
});
