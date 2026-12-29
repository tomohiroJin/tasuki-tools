/**
 * 「振る」の強さ（#900）。強さは見た目（転がりの計算）だけを変える。値は利用者が試作で決めた（2026-12-29）。
 */
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createSimulation, simulate, type DieSpec, type Recording } from '../src/stage/simulate';
import { ROLL_POWERS, type RollPower } from '@tasuki/dice-core';
import { PHYSICS, RECORD, ROLL_POWER } from '../src/stage/stage-params';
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
  it('Given 利用者が決めた 3 段の値 / When 表を読む / Then そのとおり（ふつうは今の本番より強い）', () => {
    // Given: 利用者が試作で決めた値
    const decided = {
      soft: { speedScale: 0.85, spinScale: 0.4, height: 1.1, lift: 0, restitution: 0.15, lateralRatio: 0.12 },
      normal: { speedScale: 1.1, spinScale: 1.5, height: 2.3, lift: 3, restitution: 0.3, lateralRatio: 0.35 },
      strong: { speedScale: 1.2, spinScale: 2.2, height: 2.6, lift: 5.5, restitution: 0.3, lateralRatio: 0.5 },
    };

    // When
    const table = ROLL_POWER;

    // Then
    expect(table).toEqual(decided);
  });

  it('Given 強さを省略 / When 計算する / Then ふつうと全コマ一致', () => {
    // Given
    const dice = dicesOf('d6', 2);
    const run = (power?: RollPower): string => fingerprint(simulate(dice, seeded(901), PHYSICS.limitMs, power));

    // When
    const omitted = run();

    // Then
    expect(omitted).toBe(run('normal'));
    expect(omitted).not.toBe(run('strong'));
  });

  it('Given 3 つの強さ / When 同じ 2D6 を計算する / Then 高さと回った量が、弱 < ふつう < 強', () => {
    // Given
    const powers = ['soft', 'normal', 'strong'] as const;

    // When
    const [soft, normal, strong] = [motionOf(powers[0]), motionOf(powers[1]), motionOf(powers[2])];

    // Then
    expect(soft.peak).toBeLessThan(normal.peak);
    expect(normal.peak).toBeLessThan(strong.peak);
    expect(soft.turned).toBeLessThan(normal.turned);
    expect(normal.turned).toBeLessThan(strong.turned);
  });

  it('Given 3 つの強さ / When 乱数を引く回数を数える / Then どれも同じ（強さは乱数の列をずらさない）', () => {
    // Given
    const countFor = (power: RollPower): number => {
      let count = 0;
      const random = seeded(3);
      createSimulation(dicesOf('d6', 3), () => (count++, random()), PHYSICS.limitMs, power);
      return count;
    };

    // When
    const counts = ROLL_POWERS.map(countFor);

    // Then
    expect(new Set(counts).size).toBe(1);
  });
});
