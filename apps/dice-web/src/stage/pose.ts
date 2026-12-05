/**
 * ダイスの姿勢の読み取り（#725 3D の Task 3）。純粋判断。記録 1 コマの向き（クォータニオン `x, y, z, w`）から、上の面を引く。
 */
import { labelAnchors, type ShapeKind } from './shapes';
import type { Vec3 } from './vec3';

/** 単位クォータニオン（`x, y, z, w`） */
export type Quat = readonly [number, number, number, number];

/** ベクトルを、単位クォータニオンで回す */
export function rotateByQuaternion(q: Quat, v: Vec3): Vec3 {
  const [qx, qy, qz, qw] = q;
  // v' = v + 2 w (u × v) + 2 u × (u × v)  （u = (qx, qy, qz)）
  const cx = qy * v[2] - qz * v[1];
  const cy = qz * v[0] - qx * v[2];
  const cz = qx * v[1] - qy * v[0];
  const dx = qy * cz - qz * cy;
  const dy = qz * cx - qx * cz;
  const dz = qx * cy - qy * cx;
  return [v[0] + 2 * (qw * cx + dx), v[1] + 2 * (qw * cy + dy), v[2] + 2 * (qw * cz + dz)];
}

/**
 * 止まったダイスの上の数字の置き場（面。D4 は頂点）と、傾き（度）。
 *
 * 置き場の向き（`labelAnchors`）を回し、最も上を向くものを上とする。傾きはその向きと鉛直のなす角。
 * D4 は頂点が上で、向かいの面（面 i は頂点 i の向かい）が下になる。正四面体では下の面の法線が頂点の向きの逆なので、
 * 「頂点の向きが鉛直から何度ずれたか」が下の面の傾きに等しい。
 */
export function topOf(kind: ShapeKind, q: Quat): { readonly index: number; readonly tiltDeg: number } {
  let best = 0;
  let bestY = -Infinity;
  labelAnchors(kind).forEach((anchor, i) => {
    const y = rotateByQuaternion(q, anchor)[1];
    if (y > bestY) {
      bestY = y;
      best = i;
    }
  });
  return { index: best, tiltDeg: (Math.acos(Math.min(1, Math.max(-1, bestY))) * 180) / Math.PI };
}
