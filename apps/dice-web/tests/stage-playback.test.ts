/**
 * 3D の舞台の再生（#725 3D の Task 4）。時刻の補間・途中参加・止まった後の姿と、
 * **最後に上を向く面が出目と一致すること**（設計 §2 の失敗の形 2）を、全部の面の種類で見る。
 */
import { describe, expect, it } from 'vitest';
import { START_CHOICE, stepChoice, type ChosenRoll } from '../src/stage/choose-roll';
import { labelingFor } from '../src/stage/labeling';
import { placeOnArrival, playbackMs, poseAt, poseOf, topIndicesOf } from '../src/stage/playback';
import { placedPose } from '../src/stage/place';
import { topOf, type Quat } from '../src/stage/pose';
import type { ShapeKind } from '../src/stage/shapes';
import type { Recording } from '../src/stage/simulate';
import { RECORD } from '../src/stage/stage-params';
import { seeded } from './support/stage-states';

const FLOATS = RECORD.floatsPerDie;
const KINDS: readonly ShapeKind[] = ['d4', 'd6', 'd8', 'd10', 'd12', 'd20'];
const RANGE: Readonly<Record<ShapeKind, readonly [number, number]> > = { d4: [1, 4], d6: [1, 6], d8: [1, 8], d10: [0, 9], d12: [1, 12], d20: [1, 20] };
const DURATION_MS = 2200;

const quatAt = (pose: Float32Array, die: number): Quat => {
  const o = die * FLOATS;
  return [pose[o + 3] as number, pose[o + 4] as number, pose[o + 5] as number, pose[o + 6] as number];
};

/** 1 個ぶんのコマ（位置 (x, 0, 0)・向きは y 軸まわりの角度） */
const frameOf = (x: number, angle: number): Float32Array => Float32Array.from([x, 0, 0, 0, Math.sin(angle / 2), 0, Math.cos(angle / 2)]);

const recordingOf = (frames: Float32Array[]): Recording => ({ frames, settledAtMs: 100, topIndices: [0], tilted: false });

/** 実際の道（`stepChoice` を done まで 1 回ずつ進める）で転がりを選ぶ */
function choose(kind: ShapeKind, seed: number): ChosenRoll {
  const random = seeded(seed);
  let progress = START_CHOICE;
  for (let guard = 0; guard < 20; guard++) {
    const result = stepChoice(progress, {
      dice: [{ kind }],
      durationMs: DURATION_MS,
      random,
      measureMs: (run) => ({ recording: run(), ms: 10 }),
    });
    if ('done' in result) return result.done;
    progress = result.next;
  }
  throw new Error('選び終わらなかった');
}

/** 割り付けた字の、止まった姿で上を向く面（D4 は頂点）の値 */
function topLabel(kind: ShapeKind, chosen: ChosenRoll, value: number, ms: number): number | undefined {
  const top = topOf(kind, quatAt(poseOf(chosen, ms), 0));
  expect(top.index).toBe(topIndicesOf(chosen)[0]);
  return labelingFor(kind, top.index, value)?.[top.index];
}

describe('playbackMs', () => {
  it('Given 経過 300・props を受けて 250ms / When playbackMs / Then 550', () => {
    expect(playbackMs({ trayElapsedMs: 300, propsAtMs: 1000, nowMs: 1250, durationMs: 2200 })).toBe(550);
  });

  it('Given 経過 2100・durationMs 2200・500ms 後 / When playbackMs / Then 2200 で止まる', () => {
    expect(playbackMs({ trayElapsedMs: 2100, propsAtMs: 0, nowMs: 500, durationMs: 2200 })).toBe(2200);
  });

  it('Given 時計が props より前を指す / When playbackMs / Then 経過より戻らない', () => {
    expect(playbackMs({ trayElapsedMs: 300, propsAtMs: 1000, nowMs: 900, durationMs: 2200 })).toBe(300);
  });

  it('Given 途中から受けた経過（再読み込み） / When playbackMs / Then 0 から転がさず、その経過から進む', () => {
    expect(playbackMs({ trayElapsedMs: 1500, propsAtMs: 10, nowMs: 10, durationMs: 2200 })).toBe(1500);
  });
});

describe('placeOnArrival', () => {
  it('Given durationMs 5000 / When 経過 4700 で初めて見る / Then 真（残り 300ms）', () => {
    expect(placeOnArrival(4700, 5000)).toBe(true);
  });

  it('Given durationMs 5000 / When 経過 4500 / Then 偽（残り 500ms）', () => {
    expect(placeOnArrival(4500, 5000)).toBe(false);
  });

  it('Given 残りがちょうど 400ms / When 判定 / Then 偽（400ms 未満だけ置く）', () => {
    expect(placeOnArrival(4600, 5000)).toBe(false);
    expect(placeOnArrival(4601, 5000)).toBe(true);
  });

  it('Given すでに止まっている振り / When 経過が durationMs を過ぎている / Then 真', () => {
    expect(placeOnArrival(6000, 5000)).toBe(true);
  });
});

describe('poseAt', () => {
  it('Given 2 コマの記録 / When その間の時刻 / Then 位置は線形に補う', () => {
    const recording = recordingOf([frameOf(0, 0), frameOf(2, 0)]);
    const half = poseAt(recording, (RECORD.stepSec * 1000) / 2);
    expect(half[0]).toBeCloseTo(1, 5);
  });

  it('Given 2 コマの記録 / When その間の時刻 / Then 向きは球面線形で補い、単位長のまま', () => {
    const recording = recordingOf([frameOf(0, 0), frameOf(0, Math.PI / 2)]);
    const half = poseAt(recording, (RECORD.stepSec * 1000) / 2);
    const q = quatAt(half, 0);
    expect(Math.hypot(...q)).toBeCloseTo(1, 5);
    // 0 度と 90 度の真ん中は 45 度（y 軸まわり）
    expect(q[1]).toBeCloseTo(Math.sin(Math.PI / 8), 5);
    expect(q[3]).toBeCloseTo(Math.cos(Math.PI / 8), 5);
  });

  it('Given 反対側の符号の向き（同じ回転） / When 補う / Then 遠回りせず、同じ向きのまま', () => {
    const a = frameOf(0, 0.2);
    const b = frameOf(0, 0.2);
    for (let k = 3; k < 7; k++) b[k] = -(b[k] as number);
    const q = quatAt(poseAt(recordingOf([a, b]), (RECORD.stepSec * 1000) / 2), 0);
    expect(Math.abs(q[3])).toBeCloseTo(Math.cos(0.1), 4);
  });

  it('Given 範囲の外の時刻 / When 補う / Then 端のコマ', () => {
    const recording = recordingOf([frameOf(0, 0), frameOf(2, 0), frameOf(5, 0)]);
    expect(poseAt(recording, -50)[0]).toBe(0);
    expect(poseAt(recording, 99999)[0]).toBe(5);
    expect(poseAt(recording, Number.POSITIVE_INFINITY)[0]).toBe(5);
  });

  it('Given 返した姿 / When 書き換える / Then 記録は変わらない', () => {
    const recording = recordingOf([frameOf(1, 0)]);
    poseAt(recording, 0)[0] = 99;
    expect((recording.frames[0] as Float32Array)[0]).toBe(1);
  });
});

describe('止まった姿は出目と一致する', () => {
  it.each(KINDS)('Given %s の置いた状態 / When 全部の値を割り付けて止まった時刻の姿を見る / Then 上の面の字は値と同じ', (kind) => {
    const placed = { kind: 'placed' as const, ...placedPose([{ kind }], seeded(3)) };
    const [min, max] = RANGE[kind];
    for (let value = min; value <= max; value++) {
      expect(topLabel(kind, placed, value, DURATION_MS)).toBe(value);
    }
  });

  it.each(KINDS)('Given %s を実際の道で選んだ転がり / When 全部の値を割り付けて、途中参加・止まった後の時刻で見る / Then 上の面の字は値と同じ', (kind) => {
    const chosen = choose(kind, 11);
    const [min, max] = RANGE[kind];
    // 記録の終わりより後は、どの時刻でも止まった姿（最後のコマ）のまま
    expect(Array.from(poseOf(chosen, 1e7))).toEqual(Array.from(poseOf(chosen, Number.POSITIVE_INFINITY)));
    for (let value = min; value <= max; value++) {
      // 止まる時刻（durationMs）・その後（再読み込みで止まった後に見る）のどちらで見ても、上の面の字は値と同じ
      expect(topLabel(kind, chosen, value, DURATION_MS)).toBe(value);
      expect(topLabel(kind, chosen, value, Number.POSITIVE_INFINITY)).toBe(value);
    }
  });

  it('Given 転がりが選べず置いた状態になる設定 / When 値を割り付ける / Then 置いた状態でも上の面の字は値と同じ', () => {
    // durationMs が短すぎて、どの試行も止まり終えない → 8 回の後に placed
    const random = seeded(5);
    let progress = START_CHOICE;
    let done: ChosenRoll | null = null;
    for (let guard = 0; guard < 20 && done === null; guard++) {
      const result = stepChoice(progress, { dice: [{ kind: 'd20' }], durationMs: 100, random, measureMs: (run) => ({ recording: run(), ms: 10 }) });
      if ('done' in result) done = result.done;
      else progress = result.next;
    }
    expect(done?.kind).toBe('placed');
    for (let value = 1; value <= 20; value++) expect(topLabel('d20', done as ChosenRoll, value, 100)).toBe(value);
  });
});
