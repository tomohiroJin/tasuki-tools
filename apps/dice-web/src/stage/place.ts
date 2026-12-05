/**
 * 置いた状態（#725 3D の Task 3）。転がさずに、重ならない格子の上へ、各ダイスの「上の面 0」を上にして置く。純粋判断。
 *
 * 転がりを採れなかったとき（計算し直しの上限）と、止まった振りを初めて見たとき（残りが少ない）に使う。
 * **置いた状態でも、割り付けで出目は必ず合う**（`labelingFor(kind, 0, 値)`。設計 §6.4）。
 * 値は受け取らない（伏せた振りの姿勢が値に依らない）。向きの散らし（上の軸まわり）にだけ乱数を使う。
 */
import { Quaternion, Vector3 } from 'three';
import { rotateByQuaternion, type Quat } from './pose';
import { convexShape, labelAnchors } from './shapes';
import { boardFor } from './board';
import { RECORD } from './stage-params';
import type { DieSpec } from './simulate';
import { len, type Vec3 } from './vec3';

/** 隣り合うダイスの外接球どうしの隙間 */
const GAP = 0.1;
/** 盤の縁から空ける余白 */
const MARGIN = 0.5;

/** 置いた状態。重ならない格子・各ダイスの「上の面 0」を上に。転がさない */
export function placedPose(dice: readonly DieSpec[], random: () => number): { pose: Float32Array; topIndices: readonly number[] } {
  const pose = new Float32Array(dice.length * RECORD.floatsPerDie);
  if (dice.length === 0) return { pose, topIndices: [] };

  const radius = Math.max(...dice.map((die) => Math.max(...convexShape(die.kind).vertices.map((v) => len(v)))));
  const cell = 2 * radius + GAP;
  const board = boardFor(dice.length);
  const columns = Math.max(1, Math.min(dice.length, Math.floor((board.width - 2 * MARGIN) / cell)));
  const rows = Math.ceil(dice.length / columns);
  const up = new Vector3(0, 1, 0);

  dice.forEach((die, i) => {
    const row = Math.floor(i / columns);
    const rowCount = Math.min(columns, dice.length - row * columns);
    const column = i % columns;
    const anchor = labelAnchors(die.kind)[0] as Vec3;
    // 「上の面 0」を上へ向け、上の軸まわりに乱数で散らす
    const align = new Quaternion().setFromUnitVectors(new Vector3(anchor[0], anchor[1], anchor[2]), up);
    const yaw = new Quaternion().setFromAxisAngle(up, random() * 2 * Math.PI);
    const q = yaw.multiply(align);
    const quat: Quat = [q.x, q.y, q.z, q.w];
    // 床に接するように持ち上げる
    const lowest = Math.min(...convexShape(die.kind).vertices.map((v) => rotateByQuaternion(quat, v)[1]));
    const o = i * RECORD.floatsPerDie;
    pose[o] = (column - (rowCount - 1) / 2) * cell;
    pose[o + 1] = -lowest;
    pose[o + 2] = (row - (rows - 1) / 2) * cell;
    pose[o + 3] = q.x;
    pose[o + 4] = q.y;
    pose[o + 5] = q.z;
    pose[o + 6] = q.w;
  });
  return { pose, topIndices: dice.map(() => 0) };
}
