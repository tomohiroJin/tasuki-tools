/**
 * 転がりの再生（#725 3D の Task 4）。純粋判断（時計は引数）。
 *
 * - `playbackMs`: いまの再生の時刻。サーバーの経過（props を受けた時点）を基準に、その後の時間を足し、`durationMs` で止める
 * - `placeOnArrival`: 止まる間際に初めて見た盤は、計算せずに置いた状態で出す
 * - `poseAt`・`poseOf`: 記録（または置いた状態）から、時刻のダイスごとの位置と向きを補う。範囲の外は端のコマ
 *
 * **止まった姿は記録の最後のコマ（または置いた状態）で、`topIndicesOf` が返す上の面と同じ姿勢から引いたもの。**
 * 途中参加・再読み込み・`durationMs` の後でも、最後に上を向く面は割り付けた出目と必ず一致する。
 */
import type { ChosenRoll } from './choose-roll';
import { RECORD, SETTLED_ON_ARRIVAL_MS } from './stage-params';
import type { Recording } from './simulate';

/** いまの再生の時刻（ミリ秒）。札の経過（props を受けた時点）に、その後の時間を足し、`durationMs` で止める。0 より前にならない */
export function playbackMs(input: { trayElapsedMs: number; propsAtMs: number; nowMs: number; durationMs: number }): number {
  const sinceProps = Math.max(0, input.nowMs - input.propsAtMs);
  return Math.min(input.durationMs, Math.max(0, input.trayElapsedMs + sinceProps));
}

/** 初めて見た盤を、計算せずに置いた状態で出すか（残りが `SETTLED_ON_ARRIVAL_MS` 未満） */
export function placeOnArrival(trayElapsedMs: number, durationMs: number): boolean {
  return durationMs - trayElapsedMs < SETTLED_ON_ARRIVAL_MS;
}

/** 単位クォータニオン 2 つの球面線形補間（短い側の弧を通る。ほぼ同じ向きは線形で補って 0 割りを避ける） */
function slerpInto(out: Float32Array, o: number, a: Float32Array, b: Float32Array, t: number): void {
  let [bx, by, bz, bw] = [b[o + 3] as number, b[o + 4] as number, b[o + 5] as number, b[o + 6] as number];
  const [ax, ay, az, aw] = [a[o + 3] as number, a[o + 4] as number, a[o + 5] as number, a[o + 6] as number];
  let cos = ax * bx + ay * by + az * bz + aw * bw;
  if (cos < 0) {
    cos = -cos;
    bx = -bx;
    by = -by;
    bz = -bz;
    bw = -bw;
  }
  let wa: number;
  let wb: number;
  if (cos > 0.9995) {
    wa = 1 - t;
    wb = t;
  } else {
    const angle = Math.acos(cos);
    const sin = Math.sin(angle);
    wa = Math.sin((1 - t) * angle) / sin;
    wb = Math.sin(t * angle) / sin;
  }
  const x = wa * ax + wb * bx;
  const y = wa * ay + wb * by;
  const z = wa * az + wb * bz;
  const w = wa * aw + wb * bw;
  const norm = Math.hypot(x, y, z, w) || 1;
  out[o + 3] = x / norm;
  out[o + 4] = y / norm;
  out[o + 5] = z / norm;
  out[o + 6] = w / norm;
}

/** 記録から、時刻（ミリ秒）のダイスごとの位置と向きを補う。位置は線形・向きは球面線形。範囲の外は端のコマ */
export function poseAt(recording: Recording, ms: number): Float32Array {
  const { frames } = recording;
  const last = frames.length - 1;
  if (last < 0) return new Float32Array(0);
  const position = Number.isFinite(ms) ? ms / (RECORD.stepSec * 1000) : Number.POSITIVE_INFINITY;
  if (position <= 0) return Float32Array.from(frames[0] as Float32Array);
  if (position >= last) return Float32Array.from(frames[last] as Float32Array);
  const index = Math.floor(position);
  const t = position - index;
  const from = frames[index] as Float32Array;
  const to = frames[index + 1] as Float32Array;
  const out = new Float32Array(from.length);
  const dice = from.length / RECORD.floatsPerDie;
  for (let i = 0; i < dice; i++) {
    const o = i * RECORD.floatsPerDie;
    for (let k = 0; k < 3; k++) out[o + k] = (from[o + k] as number) + ((to[o + k] as number) - (from[o + k] as number)) * t;
    slerpInto(out, o, from, to, t);
  }
  return out;
}

/** 選んだ転がり（または置いた状態）の、時刻のダイスごとの位置と向き。置いた状態は時刻に依らない */
export function poseOf(chosen: ChosenRoll, ms: number): Float32Array {
  return chosen.kind === 'rolled' ? poseAt(chosen.recording, ms) : chosen.pose;
}

/** 選んだ転がり（または置いた状態）で、止まったときに上を向く置き場（面。D4 は頂点） */
export function topIndicesOf(chosen: ChosenRoll): readonly number[] {
  return chosen.kind === 'rolled' ? chosen.recording.topIndices : chosen.topIndices;
}

/** 転がりが止まったか（再生の時刻が `durationMs` に届いた） */
export function isSettledAt(ms: number, durationMs: number): boolean {
  return ms >= durationMs;
}
