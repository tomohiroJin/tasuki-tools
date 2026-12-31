/**
 * 3D の舞台の再生（#725 3D の Task 4）。時刻の補間・途中参加・止まった後の姿と、
 * **最後に上を向く面が出目と一致すること**（設計 §2 の失敗の形 2）を、全部の面の種類で見る。
 */
import { describe, expect, it } from 'vitest';
import { START_CHOICE, stepChoice, type ChosenRoll } from '../src/stage/choose-roll';
import { labelingFor } from '../src/stage/labeling';
import { isWithinSpeedUp, monotonicMs, placeOnArrival, playbackMs, playbackRate, poseAt, poseOf, topIndicesOf } from '../src/stage/playback';
import { placedPose } from '../src/stage/place';
import { topOf, type Quat } from '../src/stage/pose';
import type { ShapeKind } from '../src/stage/shapes';
import type { Recording } from '../src/stage/simulate';
import { PLAYBACK, RECORD } from '../src/stage/stage-params';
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

/** 1 回の試行を最後まで進める計測（時間は 10ms とみなす。試行は何フレームにも分かれうるので、ここでは 1 回の呼び出しで終える） */
const wholeAttempt = (run: () => Recording | null): { recording: Recording; ms: number } => {
  let recording = run();
  while (recording === null) recording = run();
  return { recording, ms: 10 };
};

/** 実際の道（`stepChoice` を done まで 1 回ずつ進める）で転がりを選ぶ */
function choose(kind: ShapeKind, seed: number): ChosenRoll {
  const random = seeded(seed);
  let progress = START_CHOICE;
  for (let guard = 0; guard < 20; guard++) {
    const result = stepChoice(progress, {
      dice: [{ kind }],
      durationMs: DURATION_MS,
      power: 'normal',
      material: 'standard',
      random,
      measureMs: wholeAttempt,
    });
    if ('done' in result) return result.done;
    progress = result.next;
  }
  throw new Error('選び終わらなかった');
}

/** 割り付けた字の、止まった姿で上を向く面（D4 は頂点）の値 */
function topLabel(kind: ShapeKind, chosen: ChosenRoll, value: number, ms: number): number | undefined {
  const top = topOf(kind, quatAt(poseOf(chosen, ms, DURATION_MS), 0));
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

describe('monotonicMs', () => {
  it('Given 出した最大より小さい時刻 / When 単調にする / Then 最大のまま戻らない', () => {
    expect(monotonicMs(550, 500)).toBe(550);
  });

  it('Given 最大より大きい時刻・まだ出していない盤 / When 単調にする / Then その時刻', () => {
    expect(monotonicMs(550, 600)).toBe(600);
    expect(monotonicMs(undefined, 0)).toBe(0);
  });
});

describe('placeOnArrival',() => {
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
    expect(Array.from(poseOf(chosen, 1e7, DURATION_MS))).toEqual(Array.from(poseOf(chosen, Number.POSITIVE_INFINITY, DURATION_MS)));
    for (let value = min; value <= max; value++) {
      // 止まる時刻（durationMs）・その後（再読み込みで止まった後に見る）のどちらで見ても、上の面の字は値と同じ
      expect(topLabel(kind, chosen, value, DURATION_MS)).toBe(value);
      expect(topLabel(kind, chosen, value, Number.POSITIVE_INFINITY)).toBe(value);
    }
  });

  it('Given 転がりが選べず置いた状態になる設定 / When 値を割り付ける / Then 置いた状態でも上の面の字は値と同じ', () => {
    // durationMs が短すぎて（400ms。止まり始めを 250ms に合わせるには 3 倍以上の速めが要る）、どの試行も、速める倍率が限りを超える → 8 回の後に placed
    const random = seeded(5);
    let progress = START_CHOICE;
    let done: ChosenRoll | null = null;
    for (let guard = 0; guard < 20 && done === null; guard++) {
      const result = stepChoice(progress, { dice: [{ kind: 'd20' }], durationMs: 400, power: 'normal', material: 'standard', random, measureMs: wholeAttempt });
      if ('done' in result) done = result.done;
      else progress = result.next;
    }
    expect(done?.kind).toBe('placed');
    for (let value = 1; value <= 20; value++) expect(topLabel('d20', done as ChosenRoll, value, 400)).toBe(value);
  });
});

/**
 * 再生の時間の軸の伸縮（#725 3D の見た目の直し）。物理が止まる時刻は `durationMs` と合わないので、記録を一様に伸縮して
 * 止まり始めを `durationMs - marginMs` に重ねる。倍率は記録と `durationMs` だけで決まる。
 */
describe('playbackRate', () => {
  const dur = 2200;
  const target = dur - PLAYBACK.marginMs;

  it('Given 止まり始めが目標と同じ / When 倍率 / Then 等倍', () => {
    expect(playbackRate(target, dur)).toBe(1);
  });

  it('Given 止まり始めが目標の 1.2 倍 / When 倍率 / Then 1.2（速める）', () => {
    expect(playbackRate(target * 1.2, dur)).toBeCloseTo(1.2, 10);
  });

  it('Given 速める限りの境 / When 倍率と採れるか / Then ちょうど限りは内・超えたら外', () => {
    const edge = PLAYBACK.maxSpeedUp * target;
    expect(playbackRate(edge, dur)).toBeCloseTo(PLAYBACK.maxSpeedUp, 10);
    expect(isWithinSpeedUp(edge, dur)).toBe(true);
    expect(isWithinSpeedUp(edge + 1, dur)).toBe(false);
  });

  it('Given 止まり始めが目標よりずっと早い（D6 を多く振った） / When 倍率 / Then 遅くする限りで止まる（0.75 倍より遅くならない）', () => {
    expect(playbackRate(target * 0.5, dur)).toBe(PLAYBACK.minSpeed);
    expect(playbackRate(target * PLAYBACK.minSpeed, dur)).toBeCloseTo(PLAYBACK.minSpeed, 10);
    expect(playbackRate(target * 0.76, dur)).toBeCloseTo(0.76, 10);
    expect(isWithinSpeedUp(target * 0.5, dur)).toBe(true);
  });

  it('Given 止まらなかった記録・余白を引くと 0 以下の durationMs / When 倍率 / Then 等倍（0 割りも NaN も出さない）', () => {
    expect(playbackRate(null, dur)).toBe(1);
    expect(playbackRate(0, dur)).toBe(1);
    expect(playbackRate(1000, PLAYBACK.marginMs)).toBe(1);
    expect(playbackRate(1000, 0)).toBe(1);
  });

  it('Given 同じ記録の止まり始めと durationMs / When 何度呼んでも / Then 同じ倍率（端末の速さ・時計に依らない純粋関数）', () => {
    expect(playbackRate(2600, 3000)).toBe(playbackRate(2600, 3000));
    expect(playbackRate.length).toBe(2);
  });
});

describe('poseOf（時間の軸の伸縮）', () => {
  /** x が記録の時刻（ミリ秒）と同じ値になる記録: コマ i の x = i × 16.667（1/60 秒ごと）。止まり始めは settledAtMs */
  const FRAME_MS = RECORD.stepSec * 1000;
  const ramp = (settledAtMs: number): ChosenRoll => {
    const count = Math.ceil(settledAtMs / FRAME_MS) + 15;
    const frames = Array.from({ length: count }, (_, i) => frameOf(i * FRAME_MS, 0));
    return { kind: 'rolled', attempts: 1, recording: { frames, settledAtMs, topIndices: [0], tilted: false } };
  };
  const xAt = (chosen: ChosenRoll, ms: number, dur: number): number => (poseOf(chosen, ms, dur)[0] as number);

  it('Given 止まり始めが durationMs より遅い記録（D12・D20） / When 再生する / Then 速めて、止まり始めが durationMs - 余白 に来る', () => {
    const dur = 2200;
    const chosen = ramp(2800); // 倍率 2800 / 2050
    const rate = 2800 / (dur - PLAYBACK.marginMs);
    expect(xAt(chosen, 1000, dur)).toBeCloseTo(1000 * rate, 0);
    expect(xAt(chosen, dur - PLAYBACK.marginMs, dur)).toBeCloseTo(2800, 0);
  });

  it('Given 止まり始めが durationMs よりずっと早い記録（D6 を多く） / When 再生する / Then 0.75 倍で進み、早めに止まって止まった姿で待つ', () => {
    const dur = 4300;
    const chosen = ramp(1500);
    expect(xAt(chosen, 1000, dur)).toBeCloseTo(1000 * PLAYBACK.minSpeed, 0);
    // 記録の終わり（止まり始め + 窓）より後は、durationMs の前でも最後のコマのまま
    const lastX = (ramp(1500).kind === 'rolled' ? (ramp(1500) as { recording: Recording }).recording.frames.at(-1)![0] : 0) as number;
    expect(xAt(chosen, dur - 1, dur)).toBe(lastX);
    expect(xAt(chosen, 3000, dur)).toBe(lastX);
  });

  it('Given durationMs に届いた・過ぎた / When 再生する / Then 全部の時刻で記録の最後のコマ（止まった姿）。途中参加・再読み込みでも同じ', () => {
    const dur = 2200;
    const chosen = ramp(2800);
    const lastX = xAt(chosen, Number.POSITIVE_INFINITY, dur);
    for (const ms of [dur, dur + 1, 5000, 1e9, Number.POSITIVE_INFINITY]) expect(xAt(chosen, ms, dur)).toBe(lastX);
    // 経過の途中からの再生は、同じ時刻に同じ姿（途中参加の経過 = playbackMs の値）
    const joined = playbackMs({ trayElapsedMs: 1500, propsAtMs: 10, nowMs: 10, durationMs: dur });
    const fromStart = playbackMs({ trayElapsedMs: 0, propsAtMs: 0, nowMs: 1500, durationMs: dur });
    expect(xAt(chosen, joined, dur)).toBe(xAt(chosen, fromStart, dur));
  });

  it('Given 0 と各点の経過 / When 再生する / Then 0 の姿は最初のコマ・時刻に対して単調に進む', () => {
    const dur = 2200;
    const chosen = ramp(2000);
    expect(xAt(chosen, 0, dur)).toBe(0);
    let previous = -1;
    for (const ms of [0, 200, 500, 1000, 1500, 2000, 2049, 2050, 2199, 2200]) {
      const x = xAt(chosen, ms, dur);
      expect(x).toBeGreaterThanOrEqual(previous);
      previous = x;
    }
  });

  it('Given 速める限りの内の記録を実際の道で選んだ転がり / When 止まった時刻の姿を見る / Then 上の面の字は全部の値で出目と同じ（最後に上を向く面が出目）', () => {
    for (const kind of KINDS) {
      const chosen = choose(kind, 21);
      const [min, max] = RANGE[kind];
      for (let value = min; value <= max; value++) {
        expect(topLabel(kind, chosen, value, DURATION_MS)).toBe(value);
        expect(topLabel(kind, chosen, value, DURATION_MS + 5000)).toBe(value);
      }
    }
  });

  it('Given 置いた状態 / When 再生の時刻を変える / Then 時刻にも durationMs にも依らず同じ姿', () => {
    const placed = { kind: 'placed' as const, ...placedPose([{ kind: 'd6' }], seeded(2)) };
    expect(Array.from(poseOf(placed, 0, 2200))).toEqual(Array.from(poseOf(placed, 99999, 100)));
  });
});
