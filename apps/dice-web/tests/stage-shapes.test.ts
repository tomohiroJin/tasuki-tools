/**
 * 3D の舞台の形・回転の対称・割った形の印（#725 3D の Task 2）。three の数学の部品だけを使い、WebGL を作らない。
 */
import { DICE_SIDES, type DiceSides } from '@tasuki/dice-core';
import { describe, expect, it } from 'vitest';
import { convexShape, labelAnchors, roundedGeometry, shapeOf, type ShapeKind } from '../src/stage/shapes';
import { rotationsOf } from '../src/stage/symmetry';
import { dot, len, sub, type Vec3 } from '../src/stage/vec3';

const KINDS: readonly ShapeKind[] = ['d4', 'd6', 'd8', 'd10', 'd12', 'd20'];
const EPS = 1e-6;

const near = (a: Vec3, b: Vec3, eps = EPS): boolean => len(sub(a, b)) < eps;

/**
 * @requirements #725 設計 §6.4（形）
 */
describe('shapeOf', () => {
  it.each([
    [4, 'd4'],
    [6, 'd6'],
    [8, 'd8'],
    [10, 'd10'],
    [12, 'd12'],
    [20, 'd20'],
    [100, 'd10'],
  ] as const)('Given 面の数 %i / When shapeOf / Then %s（D100 は d10 を 2 個使うので d10）', (sides: DiceSides, kind) => {
    expect(shapeOf(sides)).toBe(kind);
  });

  it('Given dice-core の全部の面の数 / When shapeOf / Then 全部が形を持つ', () => {
    for (const sides of DICE_SIDES) expect(KINDS).toContain(shapeOf(sides));
  });
});

/**
 * @requirements #725 設計 §6.4（当たり判定に使う凸多面体）
 */
describe('convexShape', () => {
  it.each([
    ['d4', 4, 4],
    ['d6', 8, 6],
    ['d8', 6, 8],
    ['d10', 12, 10],
    ['d12', 20, 12],
    ['d20', 12, 20],
  ] as const)('Given %s / When convexShape / Then 頂点 %i・面 %i', (kind, vertexCount, faceCount) => {
    const shape = convexShape(kind);
    expect(shape.vertices).toHaveLength(vertexCount);
    expect(shape.faces).toHaveLength(faceCount);
    expect(shape.faceNormals).toHaveLength(faceCount);
  });

  it.each(KINDS)('Given %s / When 面を見る / Then 法線は単位ベクトルで外を向き、面の頂点は同じ平面にあり、ほかの頂点は全部その内側', (kind) => {
    const { vertices, faces, faceNormals } = convexShape(kind);
    faces.forEach((face, i) => {
      const n = faceNormals[i] as Vec3;
      expect(len(n)).toBeCloseTo(1, 9);
      const d = dot(n, vertices[face[0] as number] as Vec3);
      expect(d).toBeGreaterThan(0.1); // 原点が内側にあるので外向きなら正
      for (const k of face) expect(dot(n, vertices[k] as Vec3)).toBeCloseTo(d, 9);
      vertices.forEach((v, k) => {
        if (!face.includes(k)) expect(dot(n, v)).toBeLessThan(d - 1e-6);
      });
    });
  });

  it.each(KINDS)('Given %s / When 面の頂点の並びを見る / Then 外から見て反時計回り（隣り合う辺の外積が法線と同じ向き）', (kind) => {
    const { vertices, faces, faceNormals } = convexShape(kind);
    faces.forEach((face, i) => {
      const [a, b, c] = [vertices[face[0] as number], vertices[face[1] as number], vertices[face[2] as number]] as [Vec3, Vec3, Vec3];
      const ab = sub(b, a);
      const bc = sub(c, b);
      const cross: Vec3 = [ab[1] * bc[2] - ab[2] * bc[1], ab[2] * bc[0] - ab[0] * bc[2], ab[0] * bc[1] - ab[1] * bc[0]];
      expect(dot(cross, faceNormals[i] as Vec3)).toBeGreaterThan(0);
    });
  });

  it.each(KINDS)('Given %s / When 体積を測る / Then 1（D6 の辺 1.0 と同じ体積の目安。設計 §6.4）', (kind) => {
    const { vertices, faces } = convexShape(kind);
    let volume = 0;
    for (const face of faces) {
      const a = vertices[face[0] as number] as Vec3;
      for (let k = 1; k + 1 < face.length; k++) {
        const b = vertices[face[k] as number] as Vec3;
        const c = vertices[face[k + 1] as number] as Vec3;
        volume += (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
      }
    }
    expect(volume).toBeCloseTo(1, 6);
  });

  it('Given d6 / When 頂点を見る / Then 辺の長さは 1.0', () => {
    const v = convexShape('d6').vertices;
    const edges = new Set<number>();
    for (let i = 0; i < v.length; i++) for (let j = i + 1; j < v.length; j++) edges.add(Math.round(len(sub(v[i] as Vec3, v[j] as Vec3)) * 1e6));
    expect(Math.min(...edges)).toBe(1_000_000);
  });

  it('Given d4 / When 面と頂点を見る / Then 面 i は頂点 i の向かいにある（上の頂点＝下の面の向かい）', () => {
    const { faces } = convexShape('d4');
    faces.forEach((face, i) => expect(face).not.toContain(i));
  });

  it.each(KINDS)('Given %s / When 原点を見る / Then 頂点の重心は原点', (kind) => {
    const { vertices } = convexShape(kind);
    const sum = vertices.reduce<Vec3>((acc, v) => [acc[0] + v[0], acc[1] + v[1], acc[2] + v[2]], [0, 0, 0]);
    expect(len(sum)).toBeLessThan(1e-9);
  });

  it('Given 同じ形を 2 回呼ぶ / When 比べる / Then 同じ値（決定的）', () => {
    for (const kind of KINDS) expect(convexShape(kind)).toEqual(convexShape(kind));
  });
});

describe('labelAnchors', () => {
  it.each(KINDS)('Given %s / When 数字の置き場の数 / Then d4 は頂点の数・ほかは面の数', (kind) => {
    const shape = convexShape(kind);
    expect(labelAnchors(kind)).toHaveLength(kind === 'd4' ? shape.vertices.length : shape.faces.length);
  });
});

/**
 * @requirements #725 設計 §6.4（回転で写す割り付けのための対称）
 */
describe('rotationsOf', () => {
  it.each([
    ['d4', 12],
    ['d6', 24],
    ['d8', 24],
    ['d10', 10],
    ['d12', 60],
    ['d20', 60],
  ] as const)('Given %s / When rotationsOf / Then 数は %i で、どれも頂点の集合を自分へ写す回転', (kind, count) => {
    const rotations = rotationsOf(kind);
    expect(rotations).toHaveLength(count);
    const { vertices } = convexShape(kind);
    for (const r of rotations) {
      expect(r.determinant()).toBeCloseTo(1, 9);
      for (const v of vertices) {
        const x = [
          r.elements[0]! * v[0] + r.elements[3]! * v[1] + r.elements[6]! * v[2],
          r.elements[1]! * v[0] + r.elements[4]! * v[1] + r.elements[7]! * v[2],
          r.elements[2]! * v[0] + r.elements[5]! * v[1] + r.elements[8]! * v[2],
        ] as unknown as Vec3;
        expect(vertices.some((w) => near(w, x, 1e-6))).toBe(true);
      }
    }
  });

  it.each(KINDS)('Given %s / When 回転どうしを比べる / Then 重ならない（群の元が 1 つずつ）で、最初は恒等', (kind) => {
    const rotations = rotationsOf(kind);
    const identity = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    rotations[0]!.elements.forEach((value, i) => expect(value).toBeCloseTo(identity[i]!, 9));
    const keys = new Set(rotations.map((r) => r.elements.map((e) => Math.round(e * 1e5)).join(',')));
    expect(keys.size).toBe(rotations.length);
  });

  it('Given 同じ形を 2 回呼ぶ / When 比べる / Then 同じ並び（決まった順）', () => {
    for (const kind of KINDS) expect(rotationsOf(kind).map((r) => r.elements)).toEqual(rotationsOf(kind).map((r) => r.elements));
  });
});

/**
 * @requirements #725 設計 §4.7・U5（稜と角の映り込みの差を形の印で持つ）
 */
describe('roundedGeometry', () => {
  const RATIO = 0.08;

  it.each(KINDS)('Given %s / When group を見る / Then 0 = 平らな面・1 = 稜と角の 2 つで、全部の三角形を過不足なく覆う', (kind) => {
    const geometry = roundedGeometry(kind, RATIO);
    const triangles = geometry.getAttribute('position').count;
    expect(geometry.groups).toHaveLength(2);
    const [flat, round] = geometry.groups as [(typeof geometry.groups)[number], (typeof geometry.groups)[number]];
    expect([flat.materialIndex, round.materialIndex]).toEqual([0, 1]);
    expect(flat.start).toBe(0);
    expect(round.start).toBe(flat.count);
    expect(flat.count + round.count).toBe(triangles);
    expect(flat.count % 3).toBe(0);
    expect(round.count % 3).toBe(0);
    expect(flat.count).toBeGreaterThan(0);
    expect(round.count).toBeGreaterThan(0);
  });

  it.each(KINDS)('Given %s / When 平らな面の group の法線を見る / Then 元の面の法線のどれかと一致し、元の面の平面の上にある', (kind) => {
    const { vertices, faces, faceNormals } = convexShape(kind);
    const geometry = roundedGeometry(kind, RATIO);
    const position = geometry.getAttribute('position');
    const normal = geometry.getAttribute('normal');
    const flat = geometry.groups[0]!;
    const used = new Set<number>();
    for (let i = flat.start; i < flat.start + flat.count; i++) {
      const n: Vec3 = [normal.getX(i), normal.getY(i), normal.getZ(i)];
      const index = faceNormals.findIndex((f) => near(f, n, 1e-6));
      expect(index).toBeGreaterThanOrEqual(0);
      used.add(index);
      const p: Vec3 = [position.getX(i), position.getY(i), position.getZ(i)];
      const d = dot(faceNormals[index] as Vec3, vertices[faces[index]![0] as number] as Vec3);
      expect(dot(n, p)).toBeCloseTo(d, 6);
    }
    expect(used.size).toBe(faces.length);
  });

  it.each(KINDS)('Given %s / When 稜と角の group の法線を見る / Then 元の面の法線と一致しないものを含む（平らな面とは別）', (kind) => {
    const { faceNormals } = convexShape(kind);
    const geometry = roundedGeometry(kind, RATIO);
    const normal = geometry.getAttribute('normal');
    const round = geometry.groups[1]!;
    let different = 0;
    for (let i = round.start; i < round.start + round.count; i++) {
      const n: Vec3 = [normal.getX(i), normal.getY(i), normal.getZ(i)];
      if (!faceNormals.some((f) => near(f, n, 1e-6))) different++;
    }
    expect(different).toBeGreaterThan(0);
  });

  it.each(KINDS)('Given %s / When 全部の点を見る / Then 元の凸多面体の外へ出ず、丸めたぶんだけ内側へ入る', (kind) => {
    const { vertices, faces, faceNormals } = convexShape(kind);
    const geometry = roundedGeometry(kind, RATIO);
    const position = geometry.getAttribute('position');
    let maxExcess = -Infinity;
    for (let i = 0; i < position.count; i++) {
      const p: Vec3 = [position.getX(i), position.getY(i), position.getZ(i)];
      faces.forEach((face, f) => {
        const d = dot(faceNormals[f] as Vec3, vertices[face[0] as number] as Vec3);
        maxExcess = Math.max(maxExcess, dot(faceNormals[f] as Vec3, p) - d);
      });
    }
    expect(maxExcess).toBeLessThan(1e-6);
    // 元の頂点そのものは丸めで削られる
    let nearestToVertex = Infinity;
    for (let i = 0; i < position.count; i++) {
      const p: Vec3 = [position.getX(i), position.getY(i), position.getZ(i)];
      for (const v of vertices) nearestToVertex = Math.min(nearestToVertex, len(sub(p, v)));
    }
    expect(nearestToVertex).toBeGreaterThan(RATIO * 0.1);
  });

  it.each(KINDS)('Given %s / When 辺を数える / Then 隙間がない（どの向きつきの辺にも、逆向きの辺がちょうど 1 つ）', (kind) => {
    const geometry = roundedGeometry(kind, RATIO);
    const position = geometry.getAttribute('position');
    const key = (i: number): string => `${position.getX(i).toFixed(5)},${position.getY(i).toFixed(5)},${position.getZ(i).toFixed(5)}`;
    const directed = new Map<string, number>();
    for (let t = 0; t < position.count; t += 3) {
      for (let k = 0; k < 3; k++) {
        const edge = `${key(t + k)}>${key(t + ((k + 1) % 3))}`;
        directed.set(edge, (directed.get(edge) ?? 0) + 1);
      }
    }
    for (const [edge, count] of directed) {
      expect(count).toBe(1);
      const [a, b] = edge.split('>') as [string, string];
      expect(directed.get(`${b}>${a}`)).toBe(1);
    }
  });

  it.each(KINDS)('Given %s / When 三角形の向きを見る / Then どれも外向きで、体積は元より小さい正の値', (kind) => {
    const geometry = roundedGeometry(kind, RATIO);
    const position = geometry.getAttribute('position');
    let volume = 0;
    for (let t = 0; t < position.count; t += 3) {
      const [a, b, c] = [0, 1, 2].map((k): Vec3 => [position.getX(t + k), position.getY(t + k), position.getZ(t + k)]) as [Vec3, Vec3, Vec3];
      volume += (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
    }
    expect(volume).toBeGreaterThan(0.5);
    expect(volume).toBeLessThan(1);
  });
});
