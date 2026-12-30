// 舞台（3D）の試験の固定データ（#725）。乱数は固定の種で、試験の名前に種の番号を入れない。
import type { StageDie, StageTray } from '../../src/stage/types';

/** 固定の種の擬似乱数（mulberry32） */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 舞台の札 1 枚ぶん（既定: あやが D6 を 2 個、4 と 3 が出た。転がる時間 1000ms・経過 0・位置 0） */
export function stageTray(over: Partial<StageTray> = {}): StageTray {
  const dice: readonly StageDie[] = [
    { sides: 6, color: 'ruby', value: 4 },
    { sides: 6, color: 'ruby', value: 3 },
  ];
  return { key: 'r1', owner: 'あや', dice, durationMs: 1000, power: 'normal', elapsedMs: 0, slot: 0, ...over };
}

/** 他人が伏せて振った、公開する前の振り（値は `null`） */
export function hiddenStageTray(over: Partial<StageTray> = {}): StageTray {
  return stageTray({ key: 'r2', owner: 'ゆう', dice: [{ sides: 20, color: 'ruby', value: null }], durationMs: 800, ...over });
}
