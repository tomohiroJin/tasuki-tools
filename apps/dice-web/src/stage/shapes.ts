/**
 * ダイスの形（#725 3D の Task 2）。three の形（`BufferGeometry`）だけを読み、WebGL を作らない（純粋判断）。
 *
 * - `convexShape`: 当たり判定に使う、丸める前の凸多面体。頂点は原点を重心に置き、体積 1（D6 の辺 1.0）に合わせる
 * - `roundedGeometry`: 描く形。面を内へ寄せた多面体に球を足して丸める。平らな面と稜・角を group で分ける（U5 の映り込みの差）
 * - D100 は d10 を 2 個（十の位・一の位）使う。D10 は五角ねじれ双角錐（設計 §6.4）
 *
 * 面は凸包を頂点から機械的に求める（手で面を並べない）。順は頂点の並びから決まり、呼ぶたびに同じ。
 */
import type { DiceSides } from '@tasuki/dice-core';
import { BufferGeometry, Float32BufferAttribute } from 'three';
import { add, cross, dot, len, normalize, scale, sub, type Vec3 } from './vec3';

export type ShapeKind = 'd4' | 'd6' | 'd8' | 'd10' | 'd12' | 'd20';

/** 物理のダイス 1 個の形。D100 は d10 を 2 個（十の位・一の位）にする */
export function shapeOf(sides: DiceSides): ShapeKind {
  switch (sides) {
    case 4:
      return 'd4';
    case 6:
      return 'd6';
    case 8:
      return 'd8';
    case 10:
    case 100:
      return 'd10';
    case 12:
      return 'd12';
    case 20:
      return 'd20';
  }
}

export interface ConvexShape {
  readonly vertices: readonly Vec3[];
  /** 面ごとの頂点の番号。外から見て反時計回り */
  readonly faces: readonly (readonly number[])[];
  /** 面の単位法線（外向き） */
  readonly faceNormals: readonly Vec3[];
}

const PHI = (1 + Math.sqrt(5)) / 2;
const HULL_EPS = 1e-7;

/** 丸める前の頂点（原点が重心。大きさは後で体積 1 に合わせる） */
function rawVertices(kind: ShapeKind): Vec3[] {
  switch (kind) {
    case 'd4':
      return [
        [1, 1, 1],
        [1, -1, -1],
        [-1, 1, -1],
        [-1, -1, 1],
      ];
    case 'd6': {
      const out: Vec3[] = [];
      for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) out.push([x, y, z]);
      return out;
    }
    case 'd8':
      return [
        [1, 0, 0],
        [-1, 0, 0],
        [0, 1, 0],
        [0, -1, 0],
        [0, 0, 1],
        [0, 0, -1],
      ];
    case 'd10': {
      // 五角ねじれ双角錐。上下の頂点と、上の輪（y = +h）・下の輪（y = -h）の 5 点ずつ。
      // 凧形の面が平らになる高さは H = h (1 + cos36°) / (1 - cos36°)（中心の断面で T・b・a の弦が 1 直線になる条件）
      const c = Math.cos(Math.PI / 5);
      const h = 0.105;
      const apex = (h * (1 + c)) / (1 - c);
      const out: Vec3[] = [
        [0, apex, 0],
        [0, -apex, 0],
      ];
      for (let k = 0; k < 5; k++) {
        const angle = (k * 2 * Math.PI) / 5;
        out.push([Math.cos(angle), h, Math.sin(angle)]);
      }
      for (let k = 0; k < 5; k++) {
        const angle = (k * 2 * Math.PI) / 5 + Math.PI / 5;
        out.push([Math.cos(angle), -h, Math.sin(angle)]);
      }
      return out;
    }
    case 'd12': {
      const out: Vec3[] = [];
      const inv = 1 / PHI;
      for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) out.push([x, y, z]);
      for (const a of [-1, 1]) for (const b of [-1, 1]) out.push([0, a * inv, b * PHI]);
      for (const a of [-1, 1]) for (const b of [-1, 1]) out.push([a * inv, b * PHI, 0]);
      for (const a of [-1, 1]) for (const b of [-1, 1]) out.push([a * PHI, 0, b * inv]);
      return out;
    }
    case 'd20': {
      const out: Vec3[] = [];
      for (const a of [-1, 1]) for (const b of [-1, 1]) out.push([0, a, b * PHI]);
      for (const a of [-1, 1]) for (const b of [-1, 1]) out.push([a, b * PHI, 0]);
      for (const a of [-1, 1]) for (const b of [-1, 1]) out.push([a * PHI, 0, b]);
      return out;
    }
  }
}

/** 凸包の面を、頂点から機械的に求める（支える平面を全部の三角の組で探し、同じ平面を 1 つにまとめる） */
function hullFaces(vertices: readonly Vec3[]): { faces: number[][]; normals: Vec3[] } {
  const faces: number[][] = [];
  const normals: Vec3[] = [];
  const n = vertices.length;
  for (let a = 0; a < n; a++) {
    for (let b = a + 1; b < n; b++) {
      for (let c = b + 1; c < n; c++) {
        const va = vertices[a] as Vec3;
        let normal = cross(sub(vertices[b] as Vec3, va), sub(vertices[c] as Vec3, va));
        if (len(normal) < HULL_EPS) continue;
        normal = normalize(normal);
        let d = dot(normal, va);
        if (d < 0) {
          normal = scale(normal, -1);
          d = -d;
        }
        if (vertices.some((v) => dot(normal, v) > d + HULL_EPS)) continue;
        if (normals.some((m) => dot(m, normal) > 1 - 1e-9)) continue;
        const members = vertices.flatMap((v, i) => (Math.abs(dot(normal, v) - d) < HULL_EPS ? [i] : []));
        faces.push(sortCounterClockwise(vertices, members, normal));
        normals.push(normal);
      }
    }
  }
  return { faces, normals };
}

/** 面の頂点を、法線の方から見て反時計回りに並べる */
function sortCounterClockwise(vertices: readonly Vec3[], members: readonly number[], normal: Vec3): number[] {
  const center = scale(
    members.reduce<Vec3>((acc, i) => add(acc, vertices[i] as Vec3), [0, 0, 0]),
    1 / members.length,
  );
  const u = normalize(sub(vertices[members[0] as number] as Vec3, center));
  const w = cross(normal, u);
  const angle = (i: number): number => {
    const p = sub(vertices[i] as Vec3, center);
    return Math.atan2(dot(p, w), dot(p, u));
  };
  return [...members].sort((p, q) => angle(p) - angle(q));
}

/** 原点を内側に持つ凸多面体の体積（面を扇に割って、原点からの四面体を足す） */
function volumeOf(vertices: readonly Vec3[], faces: readonly (readonly number[])[]): number {
  let volume = 0;
  for (const face of faces) {
    const a = vertices[face[0] as number] as Vec3;
    for (let k = 1; k + 1 < face.length; k++) {
      volume += dot(a, cross(vertices[face[k] as number] as Vec3, vertices[face[k + 1] as number] as Vec3)) / 6;
    }
  }
  return volume;
}

function buildShape(kind: ShapeKind): ConvexShape {
  const raw = rawVertices(kind);
  const hull = hullFaces(raw);
  // 体積 1 に合わせる（D6 の辺 1.0。ほかの形は同じ体積の目安）
  const factor = 1 / Math.cbrt(volumeOf(raw, hull.faces));
  const vertices = raw.map((v) => scale(v, factor));
  let faces = hull.faces;
  let faceNormals = hull.normals;
  if (kind === 'd4') {
    // 面 i が頂点 i の向かいに来るように並べる（上の頂点 ＝ 下の面の向かい）
    const order = vertices.map((_, i) => faces.findIndex((face) => !face.includes(i)));
    faces = order.map((o) => faces[o] as number[]);
    faceNormals = order.map((o) => faceNormals[o] as Vec3);
  }
  return { vertices, faces, faceNormals };
}

const SHAPES: Readonly<Record<ShapeKind, ConvexShape>> = {
  d4: buildShape('d4'),
  d6: buildShape('d6'),
  d8: buildShape('d8'),
  d10: buildShape('d10'),
  d12: buildShape('d12'),
  d20: buildShape('d20'),
};

const ANCHORS: Readonly<Record<ShapeKind, readonly Vec3[]>> = {
  d4: SHAPES.d4.vertices.map((v) => normalize(v)),
  d6: SHAPES.d6.faceNormals,
  d8: SHAPES.d8.faceNormals,
  d10: SHAPES.d10.faceNormals,
  d12: SHAPES.d12.faceNormals,
  d20: SHAPES.d20.faceNormals,
};

/** 当たり判定に使う、丸める前の凸多面体 */
export function convexShape(kind: ShapeKind): ConvexShape {
  return SHAPES[kind];
}

/**
 * 数字の置き場の向き（単位ベクトル）。D4 は頂点（上を向く頂点の数字で読む）、ほかは面の法線。
 * 並びは `convexShape` の頂点・面の並びと同じ（D4 の頂点 i は面 i の向かい）。
 */
export function labelAnchors(kind: ShapeKind): readonly Vec3[] {
  return ANCHORS[kind];
}

/** 稜と角をなめらかにつなぐ弧の分割数。稜の帯と角の球面の継ぎ目が同じ点で合うよう、両方が同じ値を使う */
const ARC_SEGMENTS = 4;

interface MeshBuilder {
  readonly positions: number[];
  readonly normals: number[];
}

/** 三角形を足す。向きは `outward` の側が表になるよう、必要なら頂点の順を入れ替える */
function pushTriangle(mesh: MeshBuilder, points: readonly [Vec3, Vec3, Vec3], normals: readonly [Vec3, Vec3, Vec3], outward: Vec3): void {
  const faceDirection = cross(sub(points[1], points[0]), sub(points[2], points[0]));
  const order = dot(faceDirection, outward) < 0 ? [0, 2, 1] : [0, 1, 2];
  for (const k of order) {
    const p = points[k] as Vec3;
    const n = normals[k] as Vec3;
    mesh.positions.push(p[0], p[1], p[2]);
    mesh.normals.push(n[0], n[1], n[2]);
  }
}

/** 3 つの平面の交点（`n_i · x = b_i`） */
function intersect(n1: Vec3, n2: Vec3, n3: Vec3, b1: number, b2: number, b3: number): Vec3 | null {
  const det = dot(n1, cross(n2, n3));
  if (Math.abs(det) < 1e-9) return null;
  const sum = add(add(scale(cross(n2, n3), b1), scale(cross(n3, n1), b2)), scale(cross(n1, n2), b3));
  return scale(sum, 1 / det);
}

/** 弧の上の向き（a から b へ。a・b を直線で補って正規化。継ぎ目で両側が同じ式を使う） */
const arcDirection = (a: Vec3, b: Vec3, t: number): Vec3 => normalize(add(scale(a, 1 - t), scale(b, t)));

/** 点 `p` から向き `d` へ半径 `r` だけ離れた点 */
const offsetPoint = (p: Vec3, d: Vec3, r: number): Vec3 => add(p, scale(d, r));

/**
 * 描く形。面を内へ `r` 寄せた多面体に半径 `r` の球を足して丸める（`r = radiusRatio × 大きさ`。大きさは体積 1 の 1.0）。
 *
 * - group 0（materialIndex 0）= 平らな面。法線は元の面の法線と一致し、元の面の平面の上にある
 * - group 1（materialIndex 1）= 稜（円柱の帯）と角（球面）。法線は球面・円柱の向きでなめらか
 * - 面は元の面の並びで、平らな面の三角形は面ごとに扇（面の頂点の並びの先頭から）で並ぶ
 * - 向きつきの辺に隙間がない（どの辺にも逆向きの辺が 1 つ）
 */
export function roundedGeometry(kind: ShapeKind, radiusRatio: number): BufferGeometry {
  const { vertices, faces, faceNormals } = SHAPES[kind];
  const r = radiusRatio;
  const flat: MeshBuilder = { positions: [], normals: [] };
  const round: MeshBuilder = { positions: [], normals: [] };

  // 面ごとの平面の定数（原点から面までの距離）。内へ r 寄せた平面は n · x = d - r
  const planeDistance = faces.map((face, i) => dot(faceNormals[i] as Vec3, vertices[face[0] as number] as Vec3));

  // 頂点ごとに、その頂点に集まる面（頂点の外から見て反時計回りの順）と、内へ寄せた頂点の位置
  const insetVertices: Vec3[] = [];
  const facesAround: number[][] = [];
  vertices.forEach((vertex, k) => {
    const around = faces.flatMap((face, i) => (face.includes(k) ? [i] : []));
    const axis = normalize(vertex);
    const helper: Vec3 = Math.abs(axis[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    const e1 = normalize(cross(axis, helper));
    const e2 = cross(axis, e1);
    around.sort((p, q) => {
      const np = faceNormals[p] as Vec3;
      const nq = faceNormals[q] as Vec3;
      return Math.atan2(dot(np, e2), dot(np, e1)) - Math.atan2(dot(nq, e2), dot(nq, e1));
    });
    facesAround.push(around);
    let inset: Vec3 | null = null;
    for (let a = 0; a < around.length && inset === null; a++) {
      for (let b = a + 1; b < around.length && inset === null; b++) {
        for (let c = b + 1; c < around.length && inset === null; c++) {
          const [fa, fb, fc] = [around[a], around[b], around[c]] as [number, number, number];
          inset = intersect(
            faceNormals[fa] as Vec3,
            faceNormals[fb] as Vec3,
            faceNormals[fc] as Vec3,
            (planeDistance[fa] as number) - r,
            (planeDistance[fb] as number) - r,
            (planeDistance[fc] as number) - r,
          );
        }
      }
    }
    insetVertices.push(inset ?? vertex);
  });

  // 平らな面（group 0）。面の頂点を内へ寄せ、法線の向きへ r 戻す（元の平面の上）
  faces.forEach((face, i) => {
    const n = faceNormals[i] as Vec3;
    const ring = face.map((k) => offsetPoint(insetVertices[k] as Vec3, n, r));
    for (let k = 1; k + 1 < ring.length; k++) {
      pushTriangle(flat, [ring[0] as Vec3, ring[k] as Vec3, ring[k + 1] as Vec3], [n, n, n], n);
    }
  });

  if (r > 0) {
    // 稜（group 1）。隣り合う 2 つの面の法線のあいだを弧でつなぐ円柱の帯
    const edgeFaces = new Map<string, number>();
    faces.forEach((face, i) => {
      face.forEach((u, k) => {
        const v = face[(k + 1) % face.length] as number;
        edgeFaces.set(`${u},${v}`, i);
      });
    });
    for (const [key, faceA] of edgeFaces) {
      const [u, v] = key.split(',').map(Number) as [number, number];
      if (u > v) continue;
      const faceB = edgeFaces.get(`${v},${u}`);
      if (faceB === undefined) continue;
      const na = faceNormals[faceA] as Vec3;
      const nb = faceNormals[faceB] as Vec3;
      const pu = insetVertices[u] as Vec3;
      const pv = insetVertices[v] as Vec3;
      for (let j = 0; j < ARC_SEGMENTS; j++) {
        const d0 = arcDirection(na, nb, j / ARC_SEGMENTS);
        const d1 = arcDirection(na, nb, (j + 1) / ARC_SEGMENTS);
        const outward = add(d0, d1);
        const [u0, v0, u1, v1] = [offsetPoint(pu, d0, r), offsetPoint(pv, d0, r), offsetPoint(pu, d1, r), offsetPoint(pv, d1, r)];
        pushTriangle(round, [u0, v0, v1], [d0, d0, d1], outward);
        pushTriangle(round, [u0, v1, u1], [d0, d1, d1], outward);
      }
    }

    // 角（group 1）。頂点に集まる面の法線を結ぶ球面。中心の向きから各辺の弧へ三角形の格子で張る
    vertices.forEach((_, k) => {
      const around = facesAround[k] as number[];
      const center = insetVertices[k] as Vec3;
      const middle = normalize(around.reduce<Vec3>((acc, f) => add(acc, faceNormals[f] as Vec3), [0, 0, 0]));
      const S = ARC_SEGMENTS;
      for (let m = 0; m < around.length; m++) {
        const a = faceNormals[around[m] as number] as Vec3;
        const b = faceNormals[around[(m + 1) % around.length] as number] as Vec3;
        // P(i, j): i = 0 が中心の向き、i = S が a から b への弧
        const direction = (i: number, j: number): Vec3 =>
          normalize(add(add(scale(middle, 1 - i / S), scale(a, (i - j) / S)), scale(b, j / S)));
        const at = (i: number, j: number): Vec3 => offsetPoint(center, direction(i, j), r);
        for (let i = 0; i < S; i++) {
          for (let j = 0; j <= i; j++) {
            const lower = [direction(i + 1, j), direction(i + 1, j + 1)] as const;
            const upper = direction(i, j);
            pushTriangle(round, [at(i, j), at(i + 1, j), at(i + 1, j + 1)], [upper, lower[0], lower[1]], add(add(upper, lower[0]), lower[1]));
            if (j < i) {
              const side = direction(i, j + 1);
              pushTriangle(round, [at(i, j), at(i + 1, j + 1), at(i, j + 1)], [upper, lower[1], side], add(add(upper, lower[1]), side));
            }
          }
        }
      }
    });
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute([...flat.positions, ...round.positions], 3));
  geometry.setAttribute('normal', new Float32BufferAttribute([...flat.normals, ...round.normals], 3));
  const flatCount = flat.positions.length / 3;
  const roundCount = round.positions.length / 3;
  geometry.addGroup(0, flatCount, 0);
  if (roundCount > 0) geometry.addGroup(flatCount, roundCount, 1);
  return geometry;
}
