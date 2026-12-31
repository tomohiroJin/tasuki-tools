/**
 * 3D の舞台の物理の計算と転がりの選び方（#725 3D の Task 3）。cannon-es は Node で動く。乱数は引数で固定する。
 * 試験の環境の速さ・値は実機の値ではない（計算の時間の目安は測らない）。
 */
import { DICE_SIDES, type DiceSides } from '@tasuki/dice-core';
import { describe, expect, it, vi } from 'vitest';
import { START_CHOICE, isAcceptable, stepChoice, type ChoiceProgress, type ChosenRoll, type StepChoiceInput } from '../src/stage/choose-roll';
import { faceValueOf, labelingFor, splitD100 } from '../src/stage/labeling';
import { placedPose } from '../src/stage/place';
import { readableTiltDeg, rotateByQuaternion, topOf, type Quat } from '../src/stage/pose';
import { convexShape, shapeOf, type ShapeKind } from '../src/stage/shapes';
import { createSimulation, describeResting, isQuiet, physicalDiceOf, simulate, throwSpeedOf, type DieSpec, type Recording } from '../src/stage/simulate';
import { boardFor } from '../src/stage/board';
import { PHYSICS, PLAYBACK, RECORD, RETRY, ROLL_POWER, SETTLE, THROW, TILT_MARGIN, TILT_MAX_DEG } from '../src/stage/stage-params';
import { len, sub, type Vec3 } from '../src/stage/vec3';

// 呼び出しの回数を数えるため、本物の simulate を包む（実装はそのまま通す）
vi.mock('../src/stage/simulate', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/stage/simulate')>();
  return { ...actual, simulate: vi.fn(actual.simulate), createSimulation: vi.fn(actual.createSimulation) };
});

const KINDS: readonly ShapeKind[] = ['d4', 'd6', 'd8', 'd10', 'd12', 'd20'];
const FLOATS = RECORD.floatsPerDie;

/** 固定の種の擬似乱数（mulberry32）。試験の名前に種の番号を入れない */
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

const quatOf = (frame: Float32Array, die: number): Quat => {
  const o = die * FLOATS;
  return [frame[o + 3] as number, frame[o + 4] as number, frame[o + 5] as number, frame[o + 6] as number];
};
const positionOf = (frame: Float32Array, die: number): Vec3 => {
  const o = die * FLOATS;
  return [frame[o] as number, frame[o + 1] as number, frame[o + 2] as number];
};

/** 実装とは別の道で上を引く: D4 は y が最大の頂点・ほかは y が最大の面（面の頂点の高さの平均） */
function independentTop(kind: ShapeKind, q: Quat): number {
  const { vertices, faces } = convexShape(kind);
  const rotated = vertices.map((v) => rotateByQuaternion(q, v));
  if (kind === 'd4') return rotated.reduce((best, v, i) => (v[1] > (rotated[best] as Vec3)[1] ? i : best), 0);
  const heights = faces.map((face) => face.reduce((sum, k) => sum + (rotated[k] as Vec3)[1], 0) / face.length);
  return heights.reduce((best, h, i) => (h > (heights[best] as number) ? i : best), 0);
}

const dicesOf = (kind: ShapeKind, count: number): DieSpec[] => Array.from({ length: count }, () => ({ kind }));
const RANGE: Readonly<Record<ShapeKind, readonly [number, number]>> = { d4: [1, 4], d6: [1, 6], d8: [1, 8], d10: [0, 9], d12: [1, 12], d20: [1, 20] };

/** 偽の記録（選び方の試験用。物理を回さない） */
const fakeRecording = (overrides: Partial<Recording> = {}): Recording => ({
  frames: [new Float32Array(FLOATS)],
  settledAtMs: 1000,
  topIndices: [0],
  tilted: false,
  ...overrides,
});

/** 偽の計測（`run` は呼ばず、渡した記録と時間を返す） */
const fakeMeasure =
  (recording: Recording, ms: number): StepChoiceInput['measureMs'] =>
  () => ({ recording, ms });

/** 1 回の試行を最後まで進める計測（時間は `ms` とみなす）。1 回の `stepChoice` で試行が終わる */
const wholeAttempt =
  (ms: number): StepChoiceInput['measureMs'] =>
  (run) => {
    let recording = run();
    while (recording === null) recording = run();
    return { recording, ms };
  };

/** done になるまで進める。呼んだ回数と、最後の結果を返す */
function runToDone(input: StepChoiceInput): { calls: number; done: ReturnType<typeof stepChoice> & { done: unknown } } {
  let progress: ChoiceProgress = START_CHOICE;
  for (let calls = 1; calls <= 50; calls++) {
    const result = stepChoice(progress, input);
    if ('done' in result) return { calls, done: result as never };
    progress = result.next;
  }
  throw new Error('終わらない');
}

/**
 * @requirements #725 設計 §2 の失敗の形 2（画面の上の面とサーバーの出目の食い違い）・設計 §6.4
 */
describe('simulate', () => {
  it.each(KINDS)('Given %s を 2 個 / When 種を変えて 20 回 simulate し、出た上の面に labelingFor で全部の値を割り付ける / Then 止まった回は、実際に上を向いた面の値がどれも割り付けた値', (kind) => {
    let settledCount = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const recording = simulate(dicesOf(kind, 2), seeded(seed), 8000);
      if (recording.settledAtMs === null) continue;
      settledCount++;
      const last = recording.frames[recording.frames.length - 1] as Float32Array;
      recording.topIndices.forEach((top, i) => {
        // 実装の上の面は、別の道で引いた上の面と同じ
        expect(top).toBe(independentTop(kind, quatOf(last, i)));
        const [min, max] = RANGE[kind];
        for (let value = min; value <= max; value++) {
          expect(labelingFor(kind, top, value)![independentTop(kind, quatOf(last, i))]).toBe(value);
        }
      });
    }
    expect(settledCount).toBeGreaterThanOrEqual(15);
  });

  it.each(KINDS)('Given %s / When 同じ乱数で 2 回 simulate / Then コマごとに同じ記録（端末の速さ・呼び出しの回数に依らない）', (kind) => {
    const a = simulate(dicesOf(kind, 3), seeded(7), 3000);
    const b = simulate(dicesOf(kind, 3), seeded(7), 3000);
    expect(b.settledAtMs).toBe(a.settledAtMs);
    expect(b.topIndices).toEqual(a.topIndices);
    expect(b.frames).toHaveLength(a.frames.length);
    a.frames.forEach((frame, i) => expect(Array.from(b.frames[i] as Float32Array)).toEqual(Array.from(frame)));
  });

  it('Given 違う乱数 / When simulate / Then 違う転がり', () => {
    const a = simulate(dicesOf('d6', 2), seeded(1), 2000);
    const b = simulate(dicesOf('d6', 2), seeded(2), 2000);
    expect(Array.from(a.frames[30] as Float32Array)).not.toEqual(Array.from(b.frames[30] as Float32Array));
  });

  it('Given 値つきの札と値 null の札 / When 同じ乱数で simulate / Then 記録はコマごとに同じ（値で姿勢が変わらない。Review Focus 1）', () => {
    const plain: DieSpec[] = [{ kind: 'd6' }, { kind: 'd20' }];
    // 値を渡しても読まれない（引数に値が無いことは、関数の引数の数でも固定する）
    const withValue = [
      { kind: 'd6', value: 3 },
      { kind: 'd20', value: 17 },
    ] as unknown as DieSpec[];
    const hidden = [
      { kind: 'd6', value: null },
      { kind: 'd20', value: null },
    ] as unknown as DieSpec[];
    expect(simulate.length).toBe(3);
    expect(stepChoice.length).toBe(2);
    const a = simulate(plain, seeded(11), 3000);
    for (const dice of [withValue, hidden]) {
      const b = simulate(dice, seeded(11), 3000);
      expect(b.frames).toHaveLength(a.frames.length);
      a.frames.forEach((frame, i) => expect(Array.from(b.frames[i] as Float32Array)).toEqual(Array.from(frame)));
      expect(b.topIndices).toEqual(a.topIndices);
    }
  });

  it('Given 2 個 / When 記録を見る / Then 1 コマ 7 個の数 × 2 で、先頭は投げ込みの高さ・盤の内側。止まったら記録を打ち切る', () => {
    const recording = simulate(dicesOf('d6', 2), seeded(5), 6000);
    for (const frame of recording.frames) expect(frame).toHaveLength(2 * FLOATS);
    const first = recording.frames[0] as Float32Array;
    for (let i = 0; i < 2; i++) {
      const [x, y, z] = positionOf(first, i);
      expect(y).toBeGreaterThanOrEqual(ROLL_POWER.normal.height);
      expect(Math.abs(x)).toBeLessThan(boardFor(2).width / 2);
      expect(z).toBeLessThan(boardFor(2).depth / 2);
    }
    expect(recording.settledAtMs).not.toBeNull();
    // 最後のコマは、止まり始めから窓の長さ（holdSec）だけ後
    const windowFrames = Math.ceil(SETTLE.holdSec / RECORD.stepSec);
    expect(recording.frames.length - 1).toBe(Math.round(recording.settledAtMs! / (RECORD.stepSec * 1000)) + windowFrames);
  });

  it('Given 全部のコマ / When ダイスの位置を見る / Then 盤の内側（床の上・壁の内）に収まる', () => {
    for (const kind of KINDS) {
      const recording = simulate(dicesOf(kind, 4), seeded(3), 3000);
      for (const frame of recording.frames) {
        for (let i = 0; i < 4; i++) {
          const [x, y, z] = positionOf(frame, i);
          expect(Math.abs(x)).toBeLessThan(boardFor(4).width / 2);
          expect(Math.abs(z)).toBeLessThan(boardFor(4).depth / 2);
          expect(y).toBeGreaterThan(0.2);
        }
      }
    }
  });

  it('Given 上限までに止まらない短い上限 / When simulate / Then settledAtMs は null', () => {
    const recording = simulate(dicesOf('d6', 2), seeded(1), 400);
    expect(recording.settledAtMs).toBeNull();
  });
});

describe('isQuiet と describeResting', () => {
  const still = (n: number, dice = 1): Float32Array[] =>
    Array.from({ length: n }, () => {
      const frame = new Float32Array(dice * FLOATS);
      for (let i = 0; i < dice; i++) frame.set([i, 0.5, 0, 0, 0, 0, 1], i * FLOATS);
      return frame;
    });
  const WINDOW = Math.ceil(SETTLE.holdSec / RECORD.stepSec);

  it('Given 窓の長さより短い記録 / When isQuiet / Then 偽（窓が満ちるまで止まったと見なさない）', () => {
    expect(isQuiet(still(WINDOW), 1, WINDOW)).toBe(false);
    expect(isQuiet(still(WINDOW + 1), 1, WINDOW)).toBe(true);
  });

  it('Given 窓のあいだ 0.004 だけ動いた / When isQuiet / Then 真。0.01 動いたら偽（平均の速さ 0.02 の境）', () => {
    const near = still(WINDOW + 1);
    (near[3] as Float32Array)[0] = 0.004;
    expect(isQuiet(near, 1, WINDOW)).toBe(true);
    const far = still(WINDOW + 1);
    (far[3] as Float32Array)[0] = 0.01;
    expect(isQuiet(far, 1, WINDOW)).toBe(false);
  });

  it('Given 窓のあいだ 0.005 rad 回った / When isQuiet / Then 真。0.03 rad なら偽', () => {
    const turned = (angle: number): Float32Array[] => {
      const frames = still(WINDOW + 1);
      (frames[2] as Float32Array).set([0, 0.5, 0, Math.sin(angle / 2), 0, 0, Math.cos(angle / 2)], 0);
      return frames;
    };
    expect(isQuiet(turned(0.005), 1, WINDOW)).toBe(true);
    expect(isQuiet(turned(0.03), 1, WINDOW)).toBe(false);
  });

  it('Given 2 個のうち 1 個だけまだ動いている / When isQuiet / Then 偽（全部が止まるまで待つ）', () => {
    const frames = still(WINDOW + 1, 2);
    (frames[0] as Float32Array)[FLOATS] = 0.5;
    expect(isQuiet(frames, 2, WINDOW)).toBe(false);
  });

  it('Given q と -q は同じ向き / When isQuiet / Then 真（符号の反転を動きと見ない）', () => {
    const frames = still(WINDOW + 1);
    (frames[1] as Float32Array).set([0, 0.5, 0, 0, 0, 0, -1], 0);
    expect(isQuiet(frames, 1, WINDOW)).toBe(true);
  });

  /** 上を向いた状態から、x 軸のまわりに angleDeg だけ傾けた 1 コマ */
  const tiltedFrame = (angleDeg: number): Float32Array => {
    const half = (angleDeg * Math.PI) / 360;
    return Float32Array.from([0, 0.5, 0, Math.sin(half), 0, 0, Math.cos(half)]);
  };

  it(`Given 傾き 20° で止まった記録 / When describeResting / Then 傾き（形ごとの限り ${TILT_MAX_DEG}° 以内を超える）。もたれた 10° は傾きではない`, () => {
    expect(describeResting([{ kind: 'd6' }], tiltedFrame(20)).tilted).toBe(true);
    expect(describeResting([{ kind: 'd6' }], tiltedFrame(10)).tilted).toBe(false);
    expect(describeResting([{ kind: 'd6' }], tiltedFrame(0)).tilted).toBe(false);
  });

  it.each(KINDS)('Given %s / When 傾きの限りちょうどと、1° 超えを見る / Then 限りちょうどは傾きでなく、1° 超えは傾き', (kind) => {
    const limit = readableTiltDeg(kind);
    const upright = placedPose([{ kind }], seeded(1)).pose;
    const tiltBy = (angleDeg: number): Float32Array => {
      const [x, y, z, w] = [upright[3] as number, upright[4] as number, upright[5] as number, upright[6] as number];
      const half = (angleDeg * Math.PI) / 360;
      const [sx, cw] = [Math.sin(half), Math.cos(half)];
      return Float32Array.from([0, 0.5, 0, cw * x + sx * w, cw * y - sx * z, cw * z + sx * y, cw * w - sx * x]);
    };
    expect(describeResting([{ kind }], tiltBy(limit - 0.1)).tilted).toBe(false);
    expect(describeResting([{ kind }], tiltBy(limit + 1)).tilted).toBe(true);
  });

  describe('readableTiltDeg（上の面が一意に読める傾きの限り）', () => {
    it.each(KINDS)('Given %s / When 限りを見る / Then 0 より大きく、見た目の上限（TILT_MAX_DEG）以下', (kind) => {
      expect(readableTiltDeg(kind)).toBeGreaterThan(0);
      expect(readableTiltDeg(kind)).toBeLessThanOrEqual(TILT_MAX_DEG);
    });

    it('Given 形 / When 限りを見る / Then 隣り合う置き場が近い D20 だけが上限より小さい（D20 ≈ 14.6°。ほかは 15°）', () => {
      expect(readableTiltDeg('d20')).toBeCloseTo((TILT_MARGIN * 41.81) / 2, 1);
      for (const kind of ['d4', 'd6', 'd8', 'd10', 'd12'] as const) expect(readableTiltDeg(kind)).toBe(TILT_MAX_DEG);
    });

    it.each(KINDS)('Given 上の面 0 を立てた %s / When 限りまでどの向きへ傾けても / Then 上の面は 0 のまま（出目が一意に読める）', (kind) => {
      const { pose } = placedPose([{ kind }], seeded(2));
      const [x, y, z, w] = [pose[3] as number, pose[4] as number, pose[5] as number, pose[6] as number];
      const limit = readableTiltDeg(kind);
      const half = (limit * Math.PI) / 360;
      for (let azimuth = 0; azimuth < 360; azimuth += 15) {
        // 水平な軸（向きは azimuth）のまわりに limit だけ傾ける: 軸 (ax, 0, az) の回転 (s ax, 0, s az, c) を左から掛ける
        const a = (azimuth * Math.PI) / 180;
        const [sx, sz, cw] = [Math.sin(half) * Math.cos(a), Math.sin(half) * Math.sin(a), Math.cos(half)];
        const tilted: Quat = [
          cw * x + sx * w - sz * y,
          cw * y + sz * x - sx * z,
          cw * z + sz * w + sx * y,
          cw * w - sx * x - sz * z,
        ];
        expect(topOf(kind, tilted).index).toBe(0);
      }
    });
  });

  it.each(KINDS)('Given 上の面 0 を鉛直に立てた %s を x 軸まわりに 5° 傾けた / When topOf / Then 上は面 0 のまま、傾きは 5°', (kind) => {
    const { pose } = placedPose([{ kind }], seeded(1));
    const [x, y, z, w] = [pose[3] as number, pose[4] as number, pose[5] as number, pose[6] as number];
    const half = (5 * Math.PI) / 360;
    const [sx, cw] = [Math.sin(half), Math.cos(half)];
    // 傾け（x 軸まわり）を左から掛ける: (sx, 0, 0, cw) * (x, y, z, w)
    const tilted: Quat = [cw * x + sx * w, cw * y - sx * z, cw * z + sx * y, cw * w - sx * x];
    const top = topOf(kind, tilted);
    expect(top.index).toBe(0);
    expect(top.tiltDeg).toBeCloseTo(5, 1);
  });

  it('Given 上の面 0 を鉛直に立てた向き / When topOf / Then index 0・傾きはほぼ 0（記録は単精度なので 0.05° まで）', () => {
    for (const kind of KINDS) {
      const { pose } = placedPose([{ kind }], seeded(1));
      const top = topOf(kind, [pose[3] as number, pose[4] as number, pose[5] as number, pose[6] as number]);
      expect(top.index).toBe(0);
      expect(top.tiltDeg).toBeLessThan(0.05);
    }
  });
});

describe('投げ込みの初速と、止まった位置の重心', () => {
  it('Given 投げ込みの位置が奥へ深い盤ほど / When throwSpeedOf / Then 初速は速くなり、下限（speedFloor）を割らない', () => {
    const near = throwSpeedOf([1.35]);
    const far = throwSpeedOf([5.1, 3.5]);
    expect(far).toBeGreaterThan(near);
    expect(near).toBeGreaterThanOrEqual(THROW.speedFloor);
    expect(throwSpeedOf([])).toBe(THROW.speedFloor);
    expect(throwSpeedOf([0.01])).toBe(THROW.speedFloor);
    expect(throwSpeedOf([-3])).toBe(THROW.speedFloor);
  });

  it('Given 進む距離の式（0.4 v + 0.036 v²） / When 初速から進む距離を戻す / Then 投げ込みの位置の平均に等しい', () => {
    const zs = [3.6, 2];
    const v = throwSpeedOf(zs);
    expect(THROW.travelLinear * v + THROW.travelQuad * v * v).toBeCloseTo(2.8, 6);
  });

  it.each([
    ['2 個', 6, 2],
    ['4 個', 6, 4],
    ['10 個', 6, 10],
    ['10 個の D12', 12, 10],
  ] as const)('Given %s の振りを 8 回（種を変えて） / When 止まった位置の重心を見る / Then 盤の奥に寄らず、中央の近くに散る', (_label, sides, count) => {
    const dice = dicesOf(sides === 6 ? 'd6' : 'd12', count);
    const board = boardFor(count);
    const centroids: number[] = [];
    let front = 0;
    let total = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const recording = simulate(dice, seeded(seed * 101), PHYSICS.limitMs);
      const last = recording.frames[recording.frames.length - 1] as Float32Array;
      let sumZ = 0;
      for (let i = 0; i < count; i++) {
        const z = positionOf(last, i)[2];
        sumZ += z;
        total += 1;
        if (z > 0) front += 1;
      }
      centroids.push(sumZ / count / board.depth);
    }
    const mean = centroids.reduce((a, b) => a + b, 0) / centroids.length;
    // 奥の壁ぎわ（−0.5）でなく、中央（0）の近く。手前の半分にも、全体のおよそ 2 割以上が止まる（初速を盤に合わせる前は 1〜2 割・重心は −0.2 前後）。
    // 限りは 0.1 から 0.17 へ広げた（#900。利用者が決めた「ふつう」は上向きの初速があり奥まで届く。この種の実測は −0.08〜−0.15、手前は 3〜4 割）
    expect(Math.abs(mean)).toBeLessThan(0.17);
    expect(front / total).toBeGreaterThan(0.2);
  });
});

describe('stepChoice', () => {
  const tiltedRecording = fakeRecording({ tilted: true });
  const base = (measureMs: StepChoiceInput['measureMs']): StepChoiceInput => ({ dice: dicesOf('d6', 2), durationMs: 2200, power: 'normal', material: 'standard', random: seeded(1), measureMs });

  it('Given 必ず傾く偽の結果・1 回 10ms / When stepChoice を done まで進める / Then 8 回目の後に placed', () => {
    const { calls, done } = runToDone(base(fakeMeasure(tiltedRecording, 10)));
    expect(calls).toBe(RETRY.maxAttempts);
    expect((done as { done: { kind: string } }).done.kind).toBe('placed');
  });

  it('Given 1 回 120ms / When 進める / Then 3 回目の後（合計 360ms）に placed（時間の上限が先に効く）', () => {
    const { calls, done } = runToDone(base(fakeMeasure(tiltedRecording, 120)));
    expect(calls).toBe(3);
    expect((done as { done: { kind: string } }).done.kind).toBe('placed');
  });

  it('Given 1 回 100ms / When 進める / Then 合計がちょうど 300ms の 3 回目では続け、4 回目で placed（300ms まで・超えたら）', () => {
    expect(runToDone(base(fakeMeasure(tiltedRecording, 100))).calls).toBe(4);
  });

  it('Given 試行を最後まで進める計測で 1 回の stepChoice / When 呼ぶ / Then 計算の準備（createSimulation）はちょうど 1 回', () => {
    const input: StepChoiceInput = {
      dice: dicesOf('d6', 2),
      durationMs: 2200,
      power: 'normal',
      material: 'standard',
      random: seeded(1),
      measureMs: wholeAttempt(1),
    };
    vi.mocked(createSimulation).mockClear();
    stepChoice(START_CHOICE, input);
    expect(createSimulation).toHaveBeenCalledTimes(1);
    expect(createSimulation).toHaveBeenCalledWith(input.dice, input.random, PHYSICS.limitMs, 'normal', 'standard');
  });

  it('Given 1 回の呼び出しで 1 切れ（sliceSteps 刻み）しか進めない計測 / When done まで呼ぶ / Then 試行は何回にも分かれ（途中は running を持つ next）、準備は 1 回で、分けずに計算した記録と同じ（分け方に依らない）', () => {
    const dice = dicesOf('d6', 3);
    const whole = simulate(dice, seeded(31), PHYSICS.limitMs);
    let slices = 0;
    const oneSlice: StepChoiceInput['measureMs'] = (run) => {
      slices += 1;
      return { recording: run(), ms: 1 };
    };
    vi.mocked(createSimulation).mockClear();
    let progress: ChoiceProgress = START_CHOICE;
    let done: ChosenRoll | null = null;
    for (let calls = 0; calls < 5000 && done === null; calls++) {
      const result = stepChoice(progress, { dice, durationMs: 3000, power: 'normal', material: 'standard', random: seeded(31), measureMs: oneSlice });
      if ('done' in result) done = result.done;
      else {
        progress = result.next;
        // 途中の状態は、試行の回数を進めず、計算の続きを持つ
        if (progress.running !== undefined) expect(progress.attempts).toBe(0);
      }
    }
    expect(slices, '1 回の試行が複数の呼び出しに分かれる').toBeGreaterThan(5);
    expect(createSimulation).toHaveBeenCalledTimes(1);
    expect(done).not.toBeNull();
    if (done !== null && done.kind === 'rolled') {
      expect(done.recording.frames.map((f) => Array.from(f))).toEqual(whole.frames.map((f) => Array.from(f)));
      expect(done.recording.settledAtMs).toBe(whole.settledAtMs);
      expect(done.recording.topIndices).toEqual(whole.topIndices);
    }
  });

  it('Given 1 フレームに 1 切れ・各 100ms の計測で、試行が複数のフレームにまたがる / When 進める / Then 途中のフレームの時間も合計へ足され、試行が終わった時点で 300ms を超えていれば 1 回の試行で placed', () => {
    // durationMs 400 は、どの記録も速める倍率が限りを超える（採れない）ので、試行が終わったら上限だけで決まる
    const dice = dicesOf('d6', 2);
    const oneSlice: StepChoiceInput['measureMs'] = (run) => ({ recording: run(), ms: 100 });
    vi.mocked(createSimulation).mockClear();
    let progress: ChoiceProgress = START_CHOICE;
    let frames = 0;
    let done: ChosenRoll | null = null;
    while (done === null && frames < 5000) {
      frames += 1;
      const result = stepChoice(progress, { dice, durationMs: 400, power: 'normal', material: 'standard', random: seeded(9), measureMs: oneSlice });
      if ('done' in result) done = result.done;
      else {
        progress = result.next;
        // 途中のフレーム（running がある）は、使った時間の合計がフレーム数 × 100ms
        if (progress.running !== undefined) expect(progress.spentMs, `${frames} フレーム目の合計`).toBe(frames * 100);
      }
    }
    expect(frames, '試行は 4 フレーム以上（合計 300ms を超える）にまたがる').toBeGreaterThan(4);
    expect(done?.kind).toBe('placed');
    expect(createSimulation, '2 回目の試行へ進まない（途中のフレームの時間も上限へ数える）').toHaveBeenCalledTimes(1);
    expect(RETRY.maxSpentMs).toBe(300);
  });

  it('Given 刻みの数を変えて進める / When 同じ種で createSimulation を進める / Then 何刻みずつ分けても、同じ記録（コマ・止まり始め・上の面・傾き）', () => {
    for (const kind of ['d6', 'd12', 'd20'] as const) {
      const dice = dicesOf(kind, 4);
      const whole = simulate(dice, seeded(41), 3000);
      for (const slice of [1, 3, 7, 16]) {
        const simulation = createSimulation(dice, seeded(41), 3000);
        while (!simulation.advance(slice)) {
          // 切れごとに進める
        }
        const split = simulation.finish();
        expect(split.settledAtMs, `${kind} ${slice} 刻みずつ`).toBe(whole.settledAtMs);
        expect(split.topIndices).toEqual(whole.topIndices);
        expect(split.tilted).toBe(whole.tilted);
        expect(split.frames).toHaveLength(whole.frames.length);
        split.frames.forEach((frame, i) => expect(Array.from(frame)).toEqual(Array.from(whole.frames[i] as Float32Array)));
      }
    }
  });

  it('Given 終わった計算 / When さらに advance / Then 何も進まず、記録は同じ', () => {
    const simulation = createSimulation(dicesOf('d6', 2), seeded(5), 3000);
    expect(simulation.advance(100000)).toBe(true);
    const before = simulation.finish();
    expect(simulation.advance(100)).toBe(true);
    const after = simulation.finish();
    expect(after.frames).toHaveLength(before.frames.length);
  });

  it('Given 1 回目で採れる偽の結果 / When stepChoice / Then rolled で試行は 1 回。採った記録をそのまま返す', () => {
    const recording = fakeRecording({ settledAtMs: 2000 });
    const result = stepChoice(START_CHOICE, base(fakeMeasure(recording, 5)));
    expect(result).toEqual({ done: { kind: 'rolled', recording, attempts: 1 } });
  });

  it('Given 2 回目で採れる / When 進める / Then attempts は 2', () => {
    let first = true;
    const measureMs: StepChoiceInput['measureMs'] = () => {
      const recording = first ? tiltedRecording : fakeRecording();
      first = false;
      return { recording, ms: 5 };
    };
    const { calls, done } = runToDone(base(measureMs));
    expect(calls).toBe(2);
    expect((done as { done: { kind: string; attempts: number } }).done).toMatchObject({ kind: 'rolled', attempts: 2 });
  });

  it('Given durationMs 2200 と、速める倍率が限りを超える settledAtMs の記録 / When stepChoice / Then 捨てる', () => {
    const tooLate = Math.ceil(PLAYBACK.maxSpeedUp * (2200 - PLAYBACK.marginMs)) + 1;
    expect(isAcceptable(fakeRecording({ settledAtMs: tooLate }), 2200)).toBe(false);
    expect('next' in stepChoice(START_CHOICE, base(fakeMeasure(fakeRecording({ settledAtMs: tooLate }), 5)))).toBe(true);
  });

  it('Given durationMs を超える settledAtMs でも、速める倍率が限りの内 / When isAcceptable / Then 採る（再生が伸縮して合わせる。D12・D20 が選び直しで落ちない）', () => {
    expect(isAcceptable(fakeRecording({ settledAtMs: 2500 }), 2200)).toBe(true);
    expect(isAcceptable(fakeRecording({ settledAtMs: 3000 }), 2200)).toBe(true);
  });

  it('Given 速める倍率がちょうど限り / When isAcceptable / Then 採る。1 ミリ秒過ぎれば捨てる。null は捨てる', () => {
    const edge = PLAYBACK.maxSpeedUp * (2200 - PLAYBACK.marginMs);
    expect(isAcceptable(fakeRecording({ settledAtMs: edge }), 2200)).toBe(true);
    expect(isAcceptable(fakeRecording({ settledAtMs: edge + 1 }), 2200)).toBe(false);
    expect(isAcceptable(fakeRecording({ settledAtMs: null }), 2200)).toBe(false);
  });

  it('Given durationMs が短い・長い / When 本物の物理を回す / Then 物理の計算の上限は durationMs と切り離した固定（PHYSICS.limitMs）', () => {
    const calls: number[] = [];
    const spy = vi.mocked(createSimulation);
    spy.mockClear();
    for (const durationMs of [800, 2200, 9000]) {
      stepChoice(START_CHOICE, { dice: dicesOf('d6', 1), durationMs, power: 'normal', material: 'standard', random: seeded(3), measureMs: wholeAttempt(1) });
      calls.push(spy.mock.calls.at(-1)![2]);
    }
    expect(calls).toEqual([PHYSICS.limitMs, PHYSICS.limitMs, PHYSICS.limitMs]);
  });

  it('Given 傾いた記録 / When stepChoice / Then 捨てる。傾かない記録は採る', () => {
    expect('next' in stepChoice(START_CHOICE, base(fakeMeasure(tiltedRecording, 5)))).toBe(true);
    expect('done' in stepChoice(START_CHOICE, base(fakeMeasure(fakeRecording(), 5)))).toBe(true);
  });

  it('Given 途中の状態 / When 外れる / Then 回数と使った時間を足した次の状態を返す', () => {
    const result = stepChoice({ attempts: 2, spentMs: 40 }, base(fakeMeasure(tiltedRecording, 7)));
    expect(result).toEqual({ next: { attempts: 3, spentMs: 47 } });
  });

  it('Given 同じ種で、速い端末と遅い端末（計測の時間だけが違う）/ When 1 回目で採れる / Then 同じ転がり（端末の速さに依らない）', () => {
    const dice = dicesOf('d6', 2);
    const probe = simulate(dice, seeded(21), 3000);
    expect(isAcceptable(probe, 3000)).toBe(true);
    const run = (ms: number) =>
      stepChoice(START_CHOICE, { dice, durationMs: 3000, power: 'normal', material: 'standard', random: seeded(21), measureMs: wholeAttempt(ms) }) as { done: { kind: 'rolled'; recording: Recording } };
    const fast = run(1);
    const slow = run(250);
    expect(fast.done.kind).toBe('rolled');
    expect(slow.done.kind).toBe('rolled');
    expect(slow.done.recording.frames.map((f) => Array.from(f))).toEqual(fast.done.recording.frames.map((f) => Array.from(f)));
    expect(slow.done.recording.settledAtMs).toBe(fast.done.recording.settledAtMs);
  });

  it('Given 上限で placed / When 結果を見る / Then 置いた状態で、全部の上の置き場は 0', () => {
    const { done } = runToDone(base(fakeMeasure(tiltedRecording, 200)));
    const placed = (done as { done: { kind: 'placed'; pose: Float32Array; topIndices: number[] } }).done;
    expect(placed.kind).toBe('placed');
    expect(placed.pose).toHaveLength(2 * FLOATS);
    expect(placed.topIndices).toEqual([0, 0]);
  });

  it('Given 本物の物理で 2 個 / When done まで進める / Then rolled か placed のどちらかで終わり、rolled なら採れる記録', () => {
    const dice = dicesOf('d6', 2);
    const { done } = runToDone({ dice, durationMs: 2200, power: 'normal', material: 'standard', random: seeded(4), measureMs: wholeAttempt(20) });
    const chosen = (done as { done: { kind: 'rolled' | 'placed'; recording?: Recording } }).done;
    if (chosen.kind === 'rolled') expect(isAcceptable(chosen.recording!, 2200)).toBe(true);
    else expect(chosen.kind).toBe('placed');
  });
});

describe('placedPose', () => {
  const MIXED: DieSpec[] = [{ kind: 'd4' }, { kind: 'd6' }, { kind: 'd8' }, { kind: 'd10' }, { kind: 'd12' }, { kind: 'd20' }, { kind: 'd6' }, { kind: 'd10' }, { kind: 'd20' }, { kind: 'd4' }];

  it('Given placedPose で 10 個 / When 見る / Then 重ならず、盤の内側で、上の面 0 の法線が鉛直', () => {
    const { pose, topIndices } = placedPose(MIXED, seeded(9));
    expect(pose).toHaveLength(10 * FLOATS);
    expect(topIndices).toEqual(Array.from({ length: 10 }, () => 0));
    const radius = (kind: ShapeKind): number => Math.max(...convexShape(kind).vertices.map((v) => len(v)));
    MIXED.forEach((die, i) => {
      const p = positionOf(pose, i);
      expect(Math.abs(p[0]) + radius(die.kind)).toBeLessThanOrEqual(boardFor(MIXED.length).width / 2);
      expect(Math.abs(p[2]) + radius(die.kind)).toBeLessThanOrEqual(boardFor(MIXED.length).depth / 2);
      // 上の面 0 が上: 別の道で引いた上の面が 0 で、傾きが無い
      expect(independentTop(die.kind, quatOf(pose, i))).toBe(0);
      expect(topOf(die.kind, quatOf(pose, i)).tiltDeg).toBeLessThan(0.05);
      // 床に接している（いちばん低い頂点の高さが 0）
      const lowest = Math.min(...convexShape(die.kind).vertices.map((v) => p[1] + rotateByQuaternion(quatOf(pose, i), v)[1]));
      expect(lowest).toBeCloseTo(0, 5);
      for (let j = i + 1; j < MIXED.length; j++) {
        const gap = len(sub(p, positionOf(pose, j)));
        expect(gap).toBeGreaterThan(radius(die.kind) + radius(MIXED[j]!.kind));
      }
    });
  });

  it('Given 同じ乱数 / When 2 回置く / Then 同じ姿勢。0 個は空', () => {
    expect(Array.from(placedPose(MIXED, seeded(2)).pose)).toEqual(Array.from(placedPose(MIXED, seeded(2)).pose));
    expect(placedPose([], seeded(2))).toEqual({ pose: new Float32Array(0), topIndices: [] });
  });

  it('Given 10 個 / When 置く / Then 重ならない', () => {
    const dice = Array.from({ length: 10 },(_, i) => ({ kind: KINDS[i % KINDS.length] as ShapeKind }));
    const { pose } = placedPose(dice, seeded(1));
    for (let i = 0; i < dice.length; i++) {
      for (let j = i + 1; j < dice.length; j++) expect(len(sub(positionOf(pose, i), positionOf(pose, j)))).toBeGreaterThan(1);
    }
  });
});

/**
 * @requirements #725 設計 §4.1（D100 は十の位・一の位の d10 が 2 個）
 */
describe('D100', () => {
  it('Given D100 を 1 個 / When physicalDiceOf / Then 物理のダイスは d10 が 2 個（十の位・一の位）で、元の番号は同じ', () => {
    expect(physicalDiceOf([{ sides: 100 }])).toEqual([
      { kind: 'd10', source: 0, role: 'tens' },
      { kind: 'd10', source: 0, role: 'ones' },
    ]);
  });

  it('Given D6・D100・D20 / When physicalDiceOf / Then 4 個で、D100 の組は並びの上で隣り合う', () => {
    const dice = physicalDiceOf([{ sides: 6 }, { sides: 100 }, { sides: 20 }]);
    expect(dice.map((d) => [d.kind, d.source, d.role])).toEqual([
      ['d6', 0, 'single'],
      ['d10', 1, 'tens'],
      ['d10', 1, 'ones'],
      ['d20', 2, 'single'],
    ]);
  });

  it('Given D100 を 1 個 / When 選ぶ / Then 物理のダイスは d10 が 2 個で、隣り合って投げ込まれる', () => {
    const dice = physicalDiceOf([{ sides: 100 }]);
    const { done } = runToDone({ dice, durationMs: 3000, power: 'normal', material: 'standard', random: seeded(8), measureMs: wholeAttempt(1) });
    const chosen = (done as { done: { kind: string; recording?: Recording; pose?: Float32Array } }).done;
    const first = chosen.kind === 'rolled' ? (chosen.recording!.frames[0] as Float32Array) : (chosen.pose as Float32Array);
    expect(first).toHaveLength(2 * FLOATS);
    const gap = len(sub(positionOf(first, 0), positionOf(first, 1)));
    expect(gap).toBeLessThan(THROW.spacing + 0.5);
    expect(gap).toBeGreaterThan(0.5);
    // 投げ込みの最初のコマも、隣り合う（並びの隣どうしの間隔）
    const thrown = simulate(dice, seeded(8), 200).frames[0] as Float32Array;
    expect(len(sub(positionOf(thrown, 0), positionOf(thrown, 1)))).toBeLessThan(THROW.spacing + 0.5);
  });
});

/**
 * 全部の面の種類（D4・D6・D8・D10・D12・D20・D100）× 全部の出目 で、置いた状態の上の面に出目が出る（設計 §2 の失敗の形 2）。
 * 上の面は、割り付けの側の索引でなく、姿勢から別の道で引く。
 */
describe('全部の面の種類 × 全部の出目', () => {
  /** 画面の 1 個のダイスの出目を、止まった姿勢の上の面から読み戻す（Task 6 の貼り方と同じ道: faceValueOf・splitD100・labelingFor） */
  function readBack(sides: DiceSides, value: number, pose: Float32Array, dice: ReturnType<typeof physicalDiceOf>, topIndices: readonly number[]): number {
    const faceLabels = dice.map((die, i) => {
      const faceValue = die.role === 'single' ? faceValueOf(value, die.kind) : die.role === 'tens' ? splitD100(value)!.tens : splitD100(value)!.ones;
      const labels = labelingFor(die.kind, topIndices[i]!, faceValue!);
      expect(labels, `${sides} ${value} ${die.role}`).not.toBeNull();
      // 実際に上を向いた面の字を読む（姿勢から別の道で引いた上の面）
      return labels![independentTop(die.kind, quatOf(pose, i))] as number;
    });
    if (sides === 100) return faceLabels[0] === 0 && faceLabels[1] === 0 ? 100 : (faceLabels[0] as number) * 10 + (faceLabels[1] as number);
    // d10 の面の 0 は出目 10
    return sides === 10 && faceLabels[0] === 0 ? 10 : (faceLabels[0] as number);
  }

  it.each(DICE_SIDES)('Given d%i の全部の出目 / When 置いた状態に割り付けて上の面の字を読む / Then 出目に戻る', (sides) => {
    const dice = physicalDiceOf([{ sides }]);
    expect(dice.map((d) => d.kind)).toEqual(sides === 100 ? ['d10', 'd10'] : [shapeOf(sides)]);
    const { pose, topIndices } = placedPose(dice, seeded(sides));
    for (let value = 1; value <= sides; value++) {
      expect(readBack(sides, value, pose, dice, topIndices), `d${sides} 出目 ${value}`).toBe(value);
    }
  });

  it.each(DICE_SIDES)('Given d%i / When 転がして止まった姿勢に全部の出目を割り付ける / Then 出目に戻る', (sides) => {
    const dice = physicalDiceOf([{ sides }]);
    let checked = 0;
    for (let seed = 1; seed <= 6 && checked < 2; seed++) {
      const recording = simulate(dice, seeded(seed * 13), 8000);
      if (recording.settledAtMs === null || recording.tilted) continue;
      checked++;
      const last = recording.frames[recording.frames.length - 1] as Float32Array;
      for (let value = 1; value <= sides; value++) {
        expect(readBack(sides, value, last, dice, recording.topIndices), `d${sides} 出目 ${value}`).toBe(value);
      }
    }
    expect(checked).toBeGreaterThan(0);
  });
});
