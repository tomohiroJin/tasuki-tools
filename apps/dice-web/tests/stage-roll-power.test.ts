/**
 * 「振る」の強さ（#900）。強さは見た目（転がりの計算）だけを変え、ふつうは強さを足す前と 1 ビットも変わらない。
 */
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createSimulation, simulate, type DieSpec, type Recording } from '../src/stage/simulate';
import { PHYSICS, RECORD, ROLL_POWERS, type RollPower } from '../src/stage/stage-params';
import type { ShapeKind } from '../src/stage/shapes';

/** 固定の種の擬似乱数（mulberry32） */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const dicesOf = (kind: ShapeKind, count: number): DieSpec[] => Array.from({ length: count }, () => ({ kind }));

/** 記録の指紋（全コマの全部の数のバイトと、止まり始め） */
function fingerprint(recording: Recording): string {
  const hash = createHash('sha256');
  for (const frame of recording.frames) hash.update(new Uint8Array(frame.buffer, frame.byteOffset, frame.byteLength));
  return `${recording.frames.length}:${recording.settledAtMs}:${hash.digest('hex')}`;
}

/** 強さを足す前のコード（f5368c782）から取った指紋。`THROW`・`PHYSICS` を調整したときは取り直す */
const BEFORE_POWER = [
  { kind: 'd6', count: 2, seed: 901, expected: '101:1417:98e3b7524ab7ca69c9a7cf8cf6ef813ea7d99e3bf192e486d4029c26457db16e' },
  { kind: 'd12', count: 5, seed: 902, expected: '266:4167:507e3895f2b94a40badec34a0169a23ef2fb795db1e89e2e3f9975d6d8e45ecf' },
  { kind: 'd20', count: 10, seed: 903, expected: '192:2933:e10326bd507f154681bc5bf45cff2a172dc96400fcf4d482229fab974d85abd4' },
] as const;

/** 全部の試行の、ダイスの中心が上がった最高の高さの平均と、コマ間の向きの変化（ラジアン）の合計の平均 */
function motionOf(power: RollPower): { readonly peak: number; readonly turned: number } {
  const trials = 20;
  let peak = 0;
  let turned = 0;
  for (let seed = 0; seed < trials; seed++) {
    const { frames } = simulate(dicesOf('d6', 2), seeded(seed + 1), PHYSICS.limitMs, power);
    let top = 0;
    for (let k = 0; k < frames.length; k++) {
      const frame = frames[k] as Float32Array;
      for (let i = 0; i < 2; i++) {
        const o = i * RECORD.floatsPerDie;
        top = Math.max(top, frame[o + 1]!);
        if (k === 0) continue;
        const before = frames[k - 1] as Float32Array;
        let dot = 0;
        for (let j = 3; j < 7; j++) dot += frame[o + j]! * before[o + j]!;
        turned += 2 * Math.acos(Math.min(1, Math.abs(dot)));
      }
    }
    peak += top;
  }
  return { peak: peak / trials, turned: turned / trials };
}

describe('振る強さ', () => {
  it.each(BEFORE_POWER)('Given $count 個の $kind / When ふつう（と省略）で計算する / Then 強さを足す前と全コマ一致', ({ kind, count, seed, expected }) => {
    expect(fingerprint(simulate(dicesOf(kind, count), seeded(seed), PHYSICS.limitMs))).toBe(expected);
    expect(fingerprint(simulate(dicesOf(kind, count), seeded(seed), PHYSICS.limitMs, 'normal'))).toBe(expected);
  });

  it('Given 3 つの強さ / When 同じ 2D6 を計算する / Then 高さと回った量が、弱 < ふつう < 強', () => {
    const [soft, normal, strong] = [motionOf('soft'), motionOf('normal'), motionOf('strong')];
    expect(soft.peak).toBeLessThan(normal.peak);
    expect(normal.peak).toBeLessThan(strong.peak);
    expect(soft.turned).toBeLessThan(normal.turned);
    expect(normal.turned).toBeLessThan(strong.turned);
  });

  it('Given 3 つの強さ / When 乱数を引く回数を数える / Then どれも同じ（強さは乱数の列をずらさない）', () => {
    const counts = ROLL_POWERS.map((power) => {
      let count = 0;
      const random = seeded(3);
      createSimulation(dicesOf('d6', 3), () => (count++, random()), PHYSICS.limitMs, power);
      return count;
    });
    expect(new Set(counts).size).toBe(1);
  });
});
