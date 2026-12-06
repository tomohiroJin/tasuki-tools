/**
 * 形を自分自身へ写す回転（鏡映を含まない）（#725 3D の Task 2）。three の `Matrix3` だけを読む（純粋判断）。
 *
 * 数字の割り付けは、既定の並びを**回転で写して**作る（2 面の入れ替えはしない。本物のダイスの並びを保つ）。
 * 回転は、頂点の集合を自分へ写すものを総当たりで求める: 離れた 2 頂点 p・q の組を、同じ長さ・同じ内積の組 p'・q' へ
 * 写す回転は 1 つに決まるので、それが頂点の集合を保つかを見る。順は頂点の並びで決まり、最初は恒等。
 */
import { Matrix3 } from 'three';
import { convexShape, type ShapeKind } from './shapes';
import { cross, dot, len, normalize, scale, sub, type Vec3 } from './vec3';

const EPS = 1e-6;

/** 2 つのベクトルから、右手系の正規直交の枠（列が e1・e2・e3）を作る。平行なら null */
function frameOf(p: Vec3, q: Vec3): readonly [Vec3, Vec3, Vec3] | null {
  const e1 = normalize(p);
  const rest = sub(q, scale(e1, dot(q, e1)));
  if (len(rest) < EPS) return null;
  const e2 = normalize(rest);
  return [e1, e2, cross(e1, e2)];
}

/** 回転 R の行列（行優先）。R = F' F^T（枠 F を枠 F' へ写す） */
function rotationBetween(from: readonly [Vec3, Vec3, Vec3], to: readonly [Vec3, Vec3, Vec3]): readonly number[] {
  const out: number[] = [];
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      out.push(to[0][i]! * from[0][j]! + to[1][i]! * from[1][j]! + to[2][i]! * from[2][j]!);
    }
  }
  return out;
}

function buildRotations(kind: ShapeKind): readonly Matrix3[] {
  const { vertices } = convexShape(kind);
  const p = vertices[0] as Vec3;
  const qIndex = vertices.findIndex((v) => frameOf(p, v) !== null);
  const q = vertices[qIndex] as Vec3;
  const base = frameOf(p, q) as readonly [Vec3, Vec3, Vec3];
  const found: { rows: readonly number[]; index: number }[] = [];
  let index = 0;
  for (const p2 of vertices) {
    for (const q2 of vertices) {
      index++;
      if (Math.abs(len(p2) - len(p)) > EPS || Math.abs(len(q2) - len(q)) > EPS || Math.abs(dot(p2, q2) - dot(p, q)) > EPS) continue;
      const target = frameOf(p2, q2);
      if (target === null) continue;
      const rows = rotationBetween(base, target);
      const maps = vertices.every((v) => {
        const x = rows[0]! * v[0] + rows[1]! * v[1] + rows[2]! * v[2];
        const y = rows[3]! * v[0] + rows[4]! * v[1] + rows[5]! * v[2];
        const z = rows[6]! * v[0] + rows[7]! * v[1] + rows[8]! * v[2];
        return vertices.some((w) => Math.abs(w[0] - x) < EPS && Math.abs(w[1] - y) < EPS && Math.abs(w[2] - z) < EPS);
      });
      if (maps) found.push({ rows, index });
    }
  }
  const isIdentity = (rows: readonly number[]): boolean => rows.every((value, i) => Math.abs(value - (i % 4 === 0 ? 1 : 0)) < EPS);
  // 恒等を先頭に置き、あとは見つけた順
  found.sort((a, b) => Number(isIdentity(b.rows)) - Number(isIdentity(a.rows)) || a.index - b.index);
  return found.map(({ rows }) => new Matrix3().set(rows[0]!, rows[1]!, rows[2]!, rows[3]!, rows[4]!, rows[5]!, rows[6]!, rows[7]!, rows[8]!));
}

const ROTATIONS: Readonly<Record<ShapeKind, readonly Matrix3[]>> = {
  d4: buildRotations('d4'),
  d6: buildRotations('d6'),
  d8: buildRotations('d8'),
  d10: buildRotations('d10'),
  d12: buildRotations('d12'),
  d20: buildRotations('d20'),
};

/** 形を自分自身へ写す回転（鏡映を含まない）。決まった順で並べる（先頭は恒等）。返した行列は書き換えない */
export function rotationsOf(kind: ShapeKind): readonly Matrix3[] {
  return ROTATIONS[kind];
}

/** 回転 `r` を向き（単位ベクトル）へ掛ける */
export function applyRotation(r: Matrix3, v: Vec3): Vec3 {
  const e = r.elements;
  return [e[0]! * v[0] + e[3]! * v[1] + e[6]! * v[2], e[1]! * v[0] + e[4]! * v[1] + e[7]! * v[2], e[2]! * v[0] + e[5]! * v[1] + e[8]! * v[2]];
}
