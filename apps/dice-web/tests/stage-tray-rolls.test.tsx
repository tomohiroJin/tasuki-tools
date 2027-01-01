/**
 * 盤ごとの転がりを選んで描くループ（#725 3D の Task 6）。偽の時計・偽の `requestAnimationFrame`・偽の `visibilityState` で、
 * 予約の数と `stepChoice` の呼び出しを数える。**伏せた札と値つきの札で、軌道・選び方・かかる時間が変わらないこと**も固定する。
 */
import { render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as chooseRoll from '../src/stage/choose-roll';
import * as faceLabels from '../src/stage/face-labels';
import * as playback from '../src/stage/playback';
import { COMPUTE } from '../src/stage/stage-params';
import { MAX_ENTRIES } from '../src/stage/tray-cache';
import { createTrayEngine, useTrayRolls, type TrayDraw, type TrayEngineCallbacks, type TrayEngineDeps } from '../src/stage/use-tray-rolls';
import type { StageDie, StageTray } from '../src/stage/types';
import type { DiceSides } from '@tasuki/dice-core';
import { hiddenStageTray, seeded, stageTray } from './support/stage-states';

vi.mock('../src/stage/choose-roll', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/stage/choose-roll')>();
  return { ...actual, stepChoice: vi.fn(actual.stepChoice) };
});

vi.mock('../src/stage/face-labels', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/stage/face-labels')>();
  return { ...actual, labelsForTray: vi.fn(actual.labelsForTray) };
});

vi.mock('../src/stage/playback', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/stage/playback')>();
  return { ...actual, poseOf: vi.fn(actual.poseOf) };
});

/** 偽の時計・予約の列。`flush()` で予約されている 1 フレームを流す */
function harness(seed = 1) {
  let time = 1000;
  let visibility: DocumentVisibilityState = 'visible';
  let next = 1;
  const queue = new Map<number, () => void>();
  /** 時計を読むたびに進める量（既定は 0。計算が時間を食う端末を、読むたびに 1ms 進めて真似る） */
  let perRead = 0;
  const deps: TrayEngineDeps = {
    now: () => {
      const value = time;
      time += perRead;
      return value;
    },
    requestFrame: (callback) => {
      queue.set(next, callback);
      return next++;
    },
    cancelFrame: (handle) => {
      queue.delete(handle);
    },
    visibility: () => visibility,
    random: seeded(seed),
  };
  const draws: (readonly TrayDraw[])[] = [];
  const callbacks = {
    numerals: 'digits' as TrayEngineCallbacks['numerals'],
    draw: vi.fn((frames: readonly TrayDraw[]) => {
      draws.push(frames);
      return true;
    }),
    atlasFor: (() => {
      throw new Error('このテストでは格子を作らない');
    }) as TrayEngineCallbacks['atlasFor'],
    onLabelFailed: vi.fn(),
    onFailure: vi.fn(),
  };
  const engine = createTrayEngine(deps, callbacks);
  return {
    engine,
    callbacks,
    draws,
    advance: (ms: number): void => {
      time += ms;
    },
    clock: (): number => time,
    setPerRead: (ms: number): void => {
      perRead = ms;
    },
    setVisibility: (value: DocumentVisibilityState): void => {
      visibility = value;
    },
    pending: (): number => queue.size,
    flush: (): void => {
      const [first] = [...queue.entries()];
      if (first === undefined) return;
      queue.delete(first[0]);
      first[1]();
    },
  };
}

const stepChoice = chooseRoll.stepChoice as unknown as ReturnType<typeof vi.fn>;
const labelsForTray = faceLabels.labelsForTray as unknown as ReturnType<typeof vi.fn>;
const poseOf = playback.poseOf as unknown as ReturnType<typeof vi.fn>;

/** 転がりを選び終えるまで、1 フレームずつ流す（最大 12） */
function flushUntilChosen(h: ReturnType<typeof harness>): void {
  for (let i = 0; i < 12 && h.pending() > 0; i++) {
    h.flush();
    const last = h.draws.at(-1);
    if (last !== undefined && last.every((frame) => frame.pose !== null)) return;
  }
}

describe('裏のタブ', () => {
  it('Given visibilityState が hidden / When 新しい盤が来て 5 フレーム進める / Then stepChoice は 0 回で、予約もしない', () => {
    const h = harness();
    h.setVisibility('hidden');
    h.engine.setTrays([stageTray({ durationMs: 2200 })]);
    for (let i = 0; i < 5; i++) h.flush();
    expect(stepChoice).not.toHaveBeenCalled();
    expect(h.pending()).toBe(0);
  });

  it('Given hidden から visible に戻る / When 描き直しを求める / Then 進み出す', () => {
    const h = harness();
    h.setVisibility('hidden');
    h.engine.setTrays([stageTray({ durationMs: 2200 })]);
    h.flush();
    expect(stepChoice).not.toHaveBeenCalled();
    h.setVisibility('visible');
    h.engine.requestFrame();
    h.flush();
    expect(stepChoice).toHaveBeenCalledTimes(1);
  });

  it('Given 裏で時間が過ぎた / When 戻る / Then その時の経過で判定し直し、残りが少なければ計算せずに置いた状態で出す', () => {
    const h = harness();
    h.setVisibility('hidden');
    h.engine.setTrays([stageTray({ durationMs: 1000, elapsedMs: 0 })]);
    h.advance(900);
    h.setVisibility('visible');
    h.engine.requestFrame();
    h.flush();
    expect(stepChoice).not.toHaveBeenCalled();
    expect(h.draws.at(-1)?.[0]?.pose).not.toBeNull();
  });
});

describe('描くループの予約', () => {
  it('Given 全部止まった / When 1 フレーム進める / Then 次の予約は 0', () => {
    const h = harness();
    h.engine.setTrays([stageTray({ durationMs: 1000, elapsedMs: 1500 })]);
    expect(h.pending()).toBe(1);
    h.flush();
    expect(h.draws).toHaveLength(1);
    expect(h.pending()).toBe(0);
  });

  it('Given 転がっている盤 / When 毎フレーム進める / Then 毎フレーム予約が 1 つあり、止まる時刻を過ぎると 0', () => {
    const h = harness();
    h.engine.setTrays([stageTray({ durationMs: 2200, elapsedMs: 0 })]);
    flushUntilChosen(h);
    const first = h.draws.at(-1)?.[0];
    expect(first?.pose).not.toBeNull();
    for (let i = 0; i < 4; i++) {
      expect(h.pending()).toBe(1);
      h.advance(100);
      h.flush();
    }
    h.advance(5000);
    h.flush();
    expect(h.pending()).toBe(0);
  });

  it('Given 選ぶ途中の盤だけ / When 1 フレーム進める / Then 次の予約が 1 つある（選び終えるまで回す）', () => {
    const h = harness();
    h.engine.setTrays([stageTray({ durationMs: 2200, elapsedMs: 0 })]);
    const calls = stepChoice.mock.calls.length;
    h.flush();
    expect(stepChoice.mock.calls.length).toBe(calls + 1);
    // 1 回で採れても外れても、予約は残る（採れたら転がる盤として、外れたら選ぶ途中として）
    expect(h.pending()).toBe(1);
  });

  it('Given 区画の大きさが変わった / When requestFrame(true) / Then 止まった盤も 1 度だけ描き直し、その後は 0', () => {
    const h = harness();
    h.engine.setTrays([stageTray({ durationMs: 1000, elapsedMs: 1500 })]);
    h.flush();
    expect(h.pending()).toBe(0);
    h.engine.requestFrame(true);
    expect(h.pending()).toBe(1);
    h.flush();
    expect(h.draws).toHaveLength(2);
    expect(h.pending()).toBe(0);
  });

  it('Given 同じ札が経過だけ進んで届く（100ms ごとの時計） / When setTrays / Then 止まった盤は予約しない', () => {
    const h = harness();
    h.engine.setTrays([stageTray({ durationMs: 1000, elapsedMs: 1500 })]);
    h.flush();
    h.engine.setTrays([stageTray({ durationMs: 1000, elapsedMs: 1600 })]);
    expect(h.pending()).toBe(0);
  });

  it('Given 描きが投げる / When 1 フレーム進める / Then onFailure を呼び、予約を続けない', () => {
    const h = harness();
    h.callbacks.draw.mockImplementationOnce(() => {
      throw new Error('描けない');
    });
    h.engine.setTrays([stageTray({ durationMs: 2200 })]);
    h.flush();
    expect(h.callbacks.onFailure).toHaveBeenCalledTimes(1);
    expect(h.pending()).toBe(0);
  });

  it('Given 選ぶ計算（物理）が投げる / When 1 フレーム進める / Then onFailure を 1 回だけ呼び、予約を続けない（同じ例外を毎フレーム出さない）', () => {
    const h = harness();
    stepChoice.mockImplementationOnce(() => {
      throw new Error('物理が投げた');
    });
    h.engine.setTrays([stageTray({ durationMs: 2200 })]);
    h.flush();
    expect(h.callbacks.onFailure).toHaveBeenCalledTimes(1);
    expect(h.pending()).toBe(0);
    h.engine.requestFrame();
    h.flush();
    expect(stepChoice).toHaveBeenCalledTimes(1);
    expect(h.callbacks.onFailure).toHaveBeenCalledTimes(1);
  });

  it('Given 選ぶ計算が投げて退避した後 / When 新しい盤が届く / Then 同じ計算を繰り返さず、onFailure も 1 回のまま（退避した後は進めない）', () => {
    const h = harness();
    stepChoice.mockImplementationOnce(() => {
      throw new Error('物理が投げた');
    });
    h.engine.setTrays([stageTray({ key: 'a', durationMs: 2200 })]);
    h.flush();
    expect(h.callbacks.onFailure).toHaveBeenCalledTimes(1);
    h.engine.setTrays([stageTray({ key: 'b', durationMs: 2200 })]);
    expect(h.pending()).toBe(0);
    h.flush();
    expect(stepChoice).toHaveBeenCalledTimes(1);
    expect(h.callbacks.onFailure).toHaveBeenCalledTimes(1);
  });

  it('Given 選び終えた直後の字の割り付けが投げる / When 1 フレーム進める / Then onFailure を呼び、予約を続けない', () => {
    const h = harness();
    stepChoice.mockImplementationOnce(() => ({ done: { kind: 'placed', pose: new Float32Array(14), topIndices: [0, 0] } }));
    labelsForTray.mockImplementationOnce(() => {
      throw new Error('割り付けが投げた');
    });
    h.engine.setTrays([stageTray({ durationMs: 2200 })]);
    h.flush();
    expect(h.callbacks.onFailure).toHaveBeenCalledTimes(1);
    expect(h.pending()).toBe(0);
  });

  it('Given 置いた状態で出す盤の字の割り付けが投げる / When setTrays / Then 投げ返さず、onFailure を呼ぶ', () => {
    const h = harness();
    labelsForTray.mockImplementationOnce(() => {
      throw new Error('割り付けが投げた');
    });
    expect(() => h.engine.setTrays([stageTray({ durationMs: 1000, elapsedMs: 1500 })])).not.toThrow();
    expect(h.callbacks.onFailure).toHaveBeenCalledTimes(1);
    expect(h.pending()).toBe(0);
  });

  it('Given 姿の補間が投げる / When 1 フレーム進める / Then onFailure を呼び、予約を続けない', () => {
    const h = harness();
    poseOf.mockImplementationOnce(() => {
      throw new Error('補間が投げた');
    });
    h.engine.setTrays([stageTray({ durationMs: 1000, elapsedMs: 1500 })]);
    h.flush();
    expect(h.callbacks.onFailure).toHaveBeenCalledTimes(1);
    expect(h.pending()).toBe(0);
  });

  it('Given 予約がある / When stop / Then 取り消す', () => {
    const h = harness();
    h.engine.setTrays([stageTray({ durationMs: 2200 })]);
    expect(h.pending()).toBe(1);
    h.engine.stop();
    expect(h.pending()).toBe(0);
  });
});

describe('計算の分け方（1 フレームの予算）', () => {
  /** 10D6 の盤を、時計が読むたびに 1ms 進む環境で、選び終えるまで 1 フレームずつ流す */
  function chooseSliced() {
    const h = harness(3);
    h.setPerRead(1);
    const dice = Array.from({ length: 10 }, () => ({ sides: 6 as const, color: 'ruby' as const, value: 3 }));
    h.engine.setTrays([stageTray({ durationMs: 30000, elapsedMs: 0, dice })]);
    return h;
  }

  /** 1 フレームを流し、そのフレームで進んだ計算の切れの数・偽の時計で測った 1 フレームの時間・試行が続いたか（途中の状態を返したか）を返す */
  async function flushCounted(h: ReturnType<typeof harness>): Promise<{ slices: number; frameMs: number; continued: boolean }> {
    const actual = await vi.importActual<typeof import('../src/stage/choose-roll')>('../src/stage/choose-roll');
    let slices = 0;
    let continued = false;
    stepChoice.mockImplementationOnce((progress: chooseRoll.ChoiceProgress, input: chooseRoll.StepChoiceInput) => {
      const result = actual.stepChoice(progress, {
        ...input,
        measureMs: (run) =>
          input.measureMs(() => {
            slices += 1;
            return run();
          }),
      });
      continued = 'next' in result;
      return result;
    });
    const before = h.clock();
    h.flush();
    return { slices, frameMs: h.clock() - before, continued };
  }

  it('Given 計算が時間を食う端末 / When 選ぶ / Then 1 回の試行が複数のフレームに分かれ、1 フレームの計算は予算（COMPUTE.frameBudgetMs）を大きく超えず、予算が余っているあいだは同じフレームで続けて進む', async () => {
    const h = chooseSliced();
    let continuedFrames = 0;
    for (let frameCount = 0; h.pending() > 0 && frameCount < 400; frameCount++) {
      const { slices, frameMs, continued } = await flushCounted(h);
      if (!continued) break;
      continuedFrames += 1;
      // 時計は読むたびに 1ms 進む。予算が尽きるまで続けて進める（1 フレーム 1 切れに縮めない）
      expect(slices, '予算の内で続けて進む切れの数').toBeGreaterThanOrEqual(COMPUTE.frameBudgetMs - 1);
      expect(slices, '予算を超えて進まない').toBeLessThanOrEqual(COMPUTE.frameBudgetMs + 1);
      // 1 フレームの時計の進み（読み取りの数 ≒ 予算 ＋ 数回）が予算を大きく超えない
      expect(frameMs, '1 フレームの時間').toBeLessThanOrEqual(COMPUTE.frameBudgetMs + 4);
    }
    // 1 回の試行（10D6）は数十の切れなので、何フレームにも分かれる
    expect(continuedFrames).toBeGreaterThan(3);
  });

  it('Given 試行の途中 / When 盤が外れる / Then 続きは進めない（選びかけを捨てる）', () => {
    const h = chooseSliced();
    h.flush();
    expect(h.pending()).toBe(1);
    h.engine.setTrays([]);
    const calls = stepChoice.mock.calls.length;
    h.flush();
    expect(stepChoice.mock.calls.length).toBe(calls);
  });

  it('Given 試行の途中 / When 部品が外れる（stop） / Then 予約を取り消し、続きは進めない', () => {
    const h = chooseSliced();
    h.flush();
    h.engine.stop();
    expect(h.pending()).toBe(0);
    const calls = stepChoice.mock.calls.length;
    h.flush();
    expect(stepChoice.mock.calls.length).toBe(calls);
  });

  it('Given 試行の途中で止まる間際まで時間が進んだ / When 次のフレーム / Then 計算を続けず、置いた状態で出す', () => {
    const h = chooseSliced();
    h.flush();
    h.setPerRead(0);
    h.advance(29900);
    const calls = stepChoice.mock.calls.length;
    h.flush();
    expect(stepChoice.mock.calls.length, '続きを進めない').toBe(calls);
    expect(h.draws.at(-1)?.[0]?.pose).not.toBeNull();
  });
});

describe('再生の時刻', () => {
  it('Given 札が 100ms ごとの時計で遅れて届く / When 基準を置き直しても / Then 出した再生の時刻は戻らない', () => {
    const h = harness();
    h.engine.setTrays([stageTray({ durationMs: 2200, elapsedMs: 300 })]);
    flushUntilChosen(h);
    h.advance(250);
    h.engine.requestFrame();
    h.flush();
    const before = poseOf.mock.calls.at(-1)?.[1] as number;
    expect(before).toBeGreaterThanOrEqual(550);
    // 10ms 後に届いた札の経過は 400（100ms の時計の刻みの手前。素の計算だと 400 へ戻る）
    h.advance(10);
    h.engine.setTrays([stageTray({ durationMs: 2200, elapsedMs: 400 })]);
    h.engine.requestFrame();
    h.flush();
    const after = poseOf.mock.calls.at(-1)?.[1] as number;
    expect(after).toBeGreaterThanOrEqual(before);
  });

  it('Given 盤が外れて同じ鍵で戻る / When 経過が小さい札が届く / Then 外れる前の最大には縛られない', () => {
    const h = harness();
    h.engine.setTrays([stageTray({ durationMs: 2200, elapsedMs: 1500 })]);
    h.engine.requestFrame();
    h.flush();
    h.engine.setTrays([]);
    h.engine.setTrays([stageTray({ durationMs: 2200, elapsedMs: 100 })]);
    h.engine.requestFrame();
    h.flush();
    expect(poseOf.mock.calls.at(-1)?.[1] as number).toBeLessThan(1500);
  });
});

describe('覚えの片付け', () => {
  it('Given 覚えの上限（MAX_ENTRIES）を超える数の盤を順に選び終えた / When 表示中の盤が最も古い / Then 表示中の盤は選び直さず、同じ姿のまま', () => {
    const h = harness();
    const trays = (keys: readonly string[]): StageTray[] => keys.map((key, i) => stageTray({ key, slot: (i % 2) as 0 | 1, durationMs: 1000, elapsedMs: 1500 }));
    h.engine.setTrays(trays(['k0']));
    const first = h.draws.length;
    h.flush();
    const pose0 = Array.from(h.draws.at(-1)?.[0]?.pose ?? []);
    expect(h.draws.length).toBe(first + 1);
    // k0 を表示したまま、新しい盤を上限より 1 つ多く足す（置いた状態で出す盤は選び直さず入る）
    for (let i = 1; i <= MAX_ENTRIES + 1; i++) h.engine.setTrays(trays(['k0', `k${i}`]));
    h.engine.requestFrame();
    h.flush();
    expect(Array.from(h.draws.at(-1)?.[0]?.pose ?? [])).toEqual(pose0);
  });
});

describe('選び方', () => {
  it('Given 3 つの盤が選ぶ途中 / When 1 フレーム進める / Then stepChoice はちょうど 1 回（1 フレームに 1 回の試行）', () => {
    const h = harness();
    h.engine.setTrays([stageTray({ key: 'a', slot: 0 }), stageTray({ key: 'b', slot: 1 }), stageTray({ key: 'c', slot: 2 })].map((t) => ({ ...t, durationMs: 2200 })));
    h.flush();
    expect(stepChoice).toHaveBeenCalledTimes(1);
  });

  it('Given 止まる間際（残り 300ms）の盤 / When 初めて見る / Then 計算せずに置いた状態で出す', () => {
    const h = harness();
    h.engine.setTrays([stageTray({ durationMs: 1000, elapsedMs: 700 })]);
    h.flush();
    expect(stepChoice).not.toHaveBeenCalled();
    expect(h.draws.at(-1)?.[0]?.pose).not.toBeNull();
  });

  it('Given 同じ鍵の盤で slot が 0 から 1 に変わる / When setTrays / Then 計算し直さず、同じ字と同じ姿のまま区画だけ移る', () => {
    const h = harness();
    h.engine.setTrays([stageTray({ durationMs: 2200, slot: 0 })]);
    flushUntilChosen(h);
    const before = h.draws.at(-1)?.[0];
    const calls = stepChoice.mock.calls.length;
    h.engine.setTrays([stageTray({ durationMs: 2200, slot: 1 })]);
    h.flush();
    const after = h.draws.at(-1)?.[0];
    expect(stepChoice.mock.calls.length).toBe(calls);
    expect(after?.slot).toBe(1);
    expect(after?.build?.labels).toBe(before?.build?.labels);
  });

  it('Given 盤が外れて同じ鍵で戻る / When setTrays / Then 覚えた転がりを使い、計算し直さない', () => {
    const h = harness();
    h.engine.setTrays([stageTray({ durationMs: 2200 })]);
    flushUntilChosen(h);
    const calls = stepChoice.mock.calls.length;
    h.engine.setTrays([]);
    h.engine.setTrays([stageTray({ durationMs: 2200, elapsedMs: 100 })]);
    h.flush();
    expect(stepChoice.mock.calls.length).toBe(calls);
    expect(h.draws.at(-1)?.[0]?.pose).not.toBeNull();
  });

  it('Given 選ぶ途中で盤が外れた / When setTrays / Then 選びかけを捨てる', () => {
    const h = harness();
    h.engine.setTrays([stageTray({ durationMs: 2200 })]);
    h.engine.setTrays([]);
    const calls = stepChoice.mock.calls.length;
    h.flush();
    expect(stepChoice.mock.calls.length).toBe(calls);
  });
});

describe('伏せた振りは出目で変わらない', () => {
  /** 同じ乱数で、値つきの札と値が null の札を、同じ経過で何フレームも流し、描いた内容を集める */
  function run(tray: StageTray): { poses: number[][]; calls: number; builds: (readonly string[])[] } {
    const h = harness(7);
    h.engine.setTrays([tray]);
    stepChoice.mockClear();
    for (let i = 0; i < 24 && h.pending() > 0; i++) {
      h.flush();
      h.advance(100);
    }
    const poses = h.draws.flatMap((frames) => frames.flatMap((f) => (f.pose === null ? [] : [Array.from(f.pose)])));
    const builds = h.draws.flatMap((frames) => frames.flatMap((f) => (f.build === null ? [] : [f.build.labels.kind === 'labels' ? ['labels'] : [f.build.labels.kind]])));
    return { poses, calls: stepChoice.mock.calls.length, builds };
  }

  it('Given 同じ乱数 / When 値つきの札と値 null の札を同じように流す / Then 描く姿は 1 コマも違わず、選ぶ回数も同じ', () => {
    const shown = stageTray({ durationMs: 3000, dice: [{ sides: 6, color: 'ruby', value: 5 }, { sides: 6, color: 'ruby', value: 3 }] });
    const hidden = stageTray({ durationMs: 3000, dice: [{ sides: 6, color: 'ruby', value: null }, { sides: 6, color: 'ruby', value: null }] });
    const a = run(shown);
    const b = run(hidden);
    expect(a.poses.length).toBeGreaterThan(5);
    expect(b.poses).toEqual(a.poses);
    expect(b.calls).toBe(a.calls);
  });

  it('Given 値が null の札 / When 描く内容を見る / Then 字の割り付けは none で、数字を貼らない', () => {
    const { builds } = run(hiddenStageTray({ durationMs: 2200 }));
    expect(builds.length).toBeGreaterThan(0);
    expect(new Set(builds.flat())).toEqual(new Set(['none']));
  });

  const nulls = (...sides: DiceSides[]): StageDie[] => sides.map((s) => ({ sides: s, color: 'ruby', value: null }));
  const shownDice = (...pairs: [DiceSides, number][]): StageDie[] => pairs.map(([s, value]) => ({ sides: s, color: 'ruby', value }));

  it.each([
    ['D4', [[4, 3]]],
    ['D6 を 2 個', [[6, 5], [6, 2]]],
    ['D10', [[10, 10]]],
    ['D100', [[100, 47]]],
    ['混ざった式', [[4, 1], [20, 17], [100, 100]]],
  ] as [string, [DiceSides, number][]][])(
    'Given 数字なしで止まった盤（%s） / When 全部の値が届く / Then 転がりと向きは変えず、同じ上の面に出目が貼られる',
    (_, pairs) => {
      // Given
      const h = harness(3);
      h.engine.setTrays([stageTray({ durationMs: 2200, elapsedMs: 3000, dice: nulls(...pairs.map(([s]) => s)) })]);
      h.flush();
      const before = h.draws.at(-1)![0]!;
      expect(before.build?.labels).toEqual({ kind: 'none' });
      const values = harness(3);
      values.engine.setTrays([stageTray({ durationMs: 2200, elapsedMs: 3000, dice: shownDice(...pairs) })]);
      values.flush();
      stepChoice.mockClear();

      // When
      h.engine.setTrays([stageTray({ durationMs: 2200, elapsedMs: 3000, dice: shownDice(...pairs) })]);
      h.flush();

      // Then
      const after = h.draws.at(-1)![0]!;
      expect(after.build?.labels).toEqual(values.draws.at(-1)![0]!.build?.labels);
      expect(after.build).not.toBe(before.build);
      expect(Array.from(after.pose!)).toEqual(Array.from(before.pose!));
      expect(stepChoice).not.toHaveBeenCalled();
    },
  );

  it('Given 数字なしで止まった盤 / When 値が一部だけ届く / Then 数字は足さない', () => {
    // Given
    const h = harness();
    h.engine.setTrays([stageTray({ durationMs: 2200, elapsedMs: 3000, dice: nulls(6, 6) })]);
    h.flush();

    // When
    h.engine.setTrays([stageTray({ durationMs: 2200, elapsedMs: 3000, dice: [...shownDice([6, 4]), ...nulls(6)] })]);
    h.flush();

    // Then
    expect(h.draws.at(-1)?.[0]?.build?.labels).toEqual({ kind: 'none' });
  });

  it('Given 数字つきの盤 / When 違う値の札や null の札が来る / Then 字は変わらない', () => {
    // Given
    const h = harness();
    h.engine.setTrays([stageTray({ durationMs: 2200, elapsedMs: 3000, dice: shownDice([6, 5]) })]);
    h.flush();
    const first = h.draws.at(-1)![0]!.build;

    // When
    h.engine.setTrays([stageTray({ durationMs: 2200, elapsedMs: 3000, dice: shownDice([6, 2]) })]);
    h.engine.setTrays([stageTray({ durationMs: 2200, elapsedMs: 3000, dice: nulls(6) })]);
    h.engine.requestFrame();
    h.flush();

    // Then
    expect(h.draws.at(-1)?.[0]?.build).toBe(first);
  });

  it('Given 選ぶ途中で値が届く / When 選び終える / Then 出目つきで出る', () => {
    // Given
    const h = harness();
    h.engine.setTrays([stageTray({ durationMs: 2200, dice: nulls(6) })]);

    // When
    h.engine.setTrays([stageTray({ durationMs: 2200, elapsedMs: 100, dice: shownDice([6, 5]) })]);
    flushUntilChosen(h);

    // Then
    expect(h.draws.at(-1)?.[0]?.build?.labels.kind).toBe('labels');
  });

  it('Given 裏のタブで値が届く / When 表へ戻る / Then 出目つきで描く', () => {
    // Given
    const h = harness();
    h.engine.setTrays([stageTray({ durationMs: 2200, elapsedMs: 3000, dice: nulls(6) })]);
    h.flush();
    h.setVisibility('hidden');

    // When
    h.engine.setTrays([stageTray({ durationMs: 2200, elapsedMs: 3000, dice: shownDice([6, 5]) })]);
    expect(h.pending()).toBe(0);
    h.setVisibility('visible');
    h.engine.requestFrame();
    h.flush();

    // Then
    expect(h.draws.at(-1)?.[0]?.build?.labels.kind).toBe('labels');
  });

  it('Given 格子を引く関数がまだ無い / When 値が届いてから関数が決まる / Then 出目つきになる', () => {
    // Given
    const h = harness();
    h.engine.setCallbacks({ ...h.callbacks, atlasFor: null, numerals: 'digits' as const });
    h.engine.setTrays([stageTray({ durationMs: 2200, elapsedMs: 3000, dice: nulls(6) })]);
    h.flush();

    // When
    h.engine.setTrays([stageTray({ durationMs: 2200, elapsedMs: 3000, dice: shownDice([6, 5]) })]);
    h.flush();
    expect(h.draws.at(-1)?.[0]?.build).toBeNull();
    h.engine.setCallbacks({ ...h.callbacks, atlasFor: () => { throw new Error('ここでは引かない'); } });
    h.flush();

    // Then
    expect(h.draws.at(-1)?.[0]?.build?.labels.kind).toBe('labels');
  });

  it('Given 数字なしの盤 / When 範囲外の値が届く / Then onLabelFailed を呼ぶ', () => {
    // Given
    const h = harness();
    h.engine.setTrays([stageTray({ durationMs: 2200, elapsedMs: 3000, dice: nulls(6) })]);

    // When
    h.engine.setTrays([stageTray({ durationMs: 2200, elapsedMs: 3000, dice: shownDice([6, 7]) })]);

    // Then
    expect(h.callbacks.onLabelFailed).toHaveBeenCalledTimes(1);
  });

  it('Given 本人の振り（値つき） / When 格子を引く関数が決まるまで / Then 空の盤で待ち、決まったら数字つきで出す', () => {
    const h = harness();
    h.engine.setCallbacks({ ...h.callbacks, atlasFor: null, numerals: 'digits' as const });
    h.engine.setTrays([stageTray({ durationMs: 1000, elapsedMs: 1500 })]);
    h.flush();
    expect(h.draws.at(-1)?.[0]?.build).toBeNull();
    expect(h.draws.at(-1)?.[0]?.pose).toBeNull();
    h.engine.setCallbacks({ ...h.callbacks, atlasFor: () => { throw new Error('ここでは引かない'); } });
    h.flush();
    expect(h.draws.at(-1)?.[0]?.build?.labels.kind).toBe('labels');
  });

  it('Given 数字の無い盤 / When 格子を引く関数がまだ無い / Then 待たずに出す（数字の無い盤は書体を待たない）', () => {
    const h = harness();
    h.engine.setCallbacks({ ...h.callbacks, atlasFor: null, numerals: 'digits' as const });
    h.engine.setTrays([hiddenStageTray({ durationMs: 1000, elapsedMs: 1500 })]);
    h.flush();
    expect(h.draws.at(-1)?.[0]?.build?.labels.kind).toBe('none');
  });
});

describe('割り付けの失敗', () => {
  it('Given 範囲外の値（d6 の 7） / When 選び終える / Then onLabelFailed を呼ぶ', () => {
    const h = harness();
    h.engine.setTrays([stageTray({ durationMs: 1000, elapsedMs: 1500, dice: [{ sides: 6, color: 'ruby', value: 7 }] })]);
    expect(h.callbacks.onLabelFailed).toHaveBeenCalledTimes(1);
    h.flush();
    // 失敗した盤は、数字の無いダイスとして描かない
    expect(h.draws.at(-1)?.[0]?.build).toBeNull();
  });
});

describe('useTrayRolls', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
  });

  function Probe({ trays, draw }: { trays: readonly StageTray[]; draw: (frames: readonly TrayDraw[]) => boolean }) {
    useTrayRolls({ trays, material: 'standard', draw, atlasFor: null, numerals: 'digits' as const, onLabelFailed: vi.fn(), onFailure: vi.fn() });
    return null;
  }

  it('Given 部品を描く / When 外す / Then 予約を取り消す', () => {
    const queue = new Map<number, FrameRequestCallback>();
    let next = 1;
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      queue.set(next, cb);
      return next++;
    });
    const cancel = vi.fn((handle: number) => {
      queue.delete(handle);
    });
    vi.stubGlobal('cancelAnimationFrame', cancel);
    const { unmount } = render(<Probe trays={[stageTray({ durationMs: 2200 })]} draw={vi.fn(() => true)} />);
    expect(queue.size).toBe(1);
    unmount();
    expect(cancel).toHaveBeenCalled();
    expect(queue.size).toBe(0);
  });

  it('Given 裏のタブで始めた / When visibilitychange で戻る / Then 予約して進み出す', () => {
    const queue = new Map<number, FrameRequestCallback>();
    let next = 1;
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      queue.set(next, cb);
      return next++;
    });
    vi.stubGlobal('cancelAnimationFrame', (handle: number) => queue.delete(handle));
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    render(<Probe trays={[stageTray({ durationMs: 2200 })]} draw={vi.fn(() => true)} />);
    expect(queue.size).toBe(0);
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(queue.size).toBe(1);
  });
});

describe('composeNow（Worker へ送るときに、今の時刻で姿を組む。ADR 0044）', () => {
  /** 止まる間際（置いた状態）で来る盤。選ぶ計算が要らず、すぐ姿が組める */
  const arriving = (over: Partial<StageTray> = {}): StageTray => stageTray({ durationMs: 1000, elapsedMs: 950, ...over });

  it('Given 選び終えた盤 / When composeNow / Then 描くループの tick と同じ組み方の姿を、今の時刻で返す。予約はしない', () => {
    const h = harness();
    h.engine.setTrays([arriving()]);
    h.flush();
    const drawn = h.draws.at(-1) as readonly TrayDraw[];
    const composed = h.engine.composeNow();
    expect(composed.map((f) => ({ key: f.key, slot: f.slot, board: f.board, hasBuild: f.build !== null }))).toEqual(drawn.map((f) => ({ key: f.key, slot: f.slot, board: f.board, hasBuild: f.build !== null })));
    expect(Array.from(composed[0]?.pose as Float32Array)).toEqual(Array.from(drawn[0]?.pose as Float32Array));
    expect(h.pending()).toBe(0);
    expect(h.callbacks.draw).toHaveBeenCalledTimes(1);
  });

  it('Given 選んでいる途中の盤 / When composeNow を 3 回 / Then stepChoice は呼ばれない（選ぶ計算を進めない）。盤は空のまま', () => {
    const h = harness();
    h.engine.setTrays([stageTray({ durationMs: 2200 })]);
    expect(stepChoice).not.toHaveBeenCalled();
    for (let i = 0; i < 3; i++) {
      const frames = h.engine.composeNow();
      expect(frames[0]?.build).toBeNull();
      expect(frames[0]?.pose).toBeNull();
    }
    expect(stepChoice).not.toHaveBeenCalled();
  });

  it('Given 姿の補間が投げる / When composeNow / Then 投げ直し、onFailure を 1 度だけ呼び、予約を取り消す。以後の tick は描かない', () => {
    const h = harness();
    h.engine.setTrays([arriving()]);
    expect(h.pending()).toBe(1);
    poseOf.mockImplementationOnce(() => {
      throw new Error('補間できない');
    });
    expect(() => h.engine.composeNow()).toThrow('補間できない');
    expect(h.callbacks.onFailure).toHaveBeenCalledTimes(1);
    expect(h.pending()).toBe(0);
    expect(() => h.engine.composeNow()).not.toThrow();
    h.engine.requestFrame();
    h.flush();
    expect(h.callbacks.draw).not.toHaveBeenCalled();
    expect(h.callbacks.onFailure).toHaveBeenCalledTimes(1);
  });

  it('Given onDrew・onRequested / When tick で描く・要りが立つ / Then 描いた後に続きが要るかと、要りが立ったことを知らせる', () => {
    const h = harness();
    const onDrew = vi.fn();
    const onRequested = vi.fn();
    h.engine.setCallbacks({ ...h.callbacks, onDrew, onRequested });
    h.engine.setTrays([stageTray({ durationMs: 2200 })]);
    expect(onRequested).toHaveBeenCalled();
    onRequested.mockClear();
    h.flush();
    expect(onDrew).toHaveBeenLastCalledWith(true);
    for (let i = 0; i < 12 && h.pending() > 0; i++) h.flush();
    h.advance(5000);
    h.engine.requestFrame();
    expect(onRequested).toHaveBeenCalledTimes(1);
    h.flush();
    expect(onDrew).toHaveBeenLastCalledWith(false);
  });

  it('Given 描けなかった（draw が false を返す。描画器がまだ無い・止めた Worker の取っ手） / When tick で描く / Then onDrew を呼ばない。描けたら呼ぶ', () => {
    const h = harness();
    const onDrew = vi.fn();
    h.engine.setCallbacks({ ...h.callbacks, onDrew });
    h.engine.setTrays([stageTray({ durationMs: 2200 })]);
    h.callbacks.draw.mockImplementation(() => false);
    h.flush();
    expect(h.callbacks.draw).toHaveBeenCalled();
    expect(onDrew).not.toHaveBeenCalled();
    h.callbacks.draw.mockImplementation(() => true);
    h.engine.requestFrame();
    h.flush();
    expect(onDrew).toHaveBeenCalledTimes(1);
  });
});

describe('目の表記の切り替え（#914）', () => {
  /** 描いた最後の盤の、物理のダイスごとの面の字 */
  const lastTexts = (h: ReturnType<typeof harness>): string[][] => {
    const labels = h.draws.at(-1)?.[0]?.build?.labels;
    return labels?.kind === 'labels' ? labels.perDie.map((faces) => faces.map((face) => face.text)) : [];
  };

  it('Given 止まった盤 / When 表記を替える / Then 選び直さず・割り付け直さず、姿はそのままで字だけが替わる（戻すと元の字）', () => {
    const h = harness();
    h.engine.setTrays([stageTray({ durationMs: 1000, elapsedMs: 1500 })]);
    h.flush();
    const before = h.draws.at(-1)![0]!;
    const digits = lastTexts(h);
    const assigned = labelsForTray.mock.calls.length;
    const chosen = stepChoice.mock.calls.length;

    h.engine.setCallbacks({ ...h.callbacks, numerals: 'kanji' });
    expect(h.pending(), '描き直しを予約する').toBe(1);
    h.flush();

    const after = h.draws.at(-1)![0]!;
    expect(after.pose).toEqual(before.pose);
    expect(after.build?.physical).toBe(before.build?.physical);
    expect(lastTexts(h)).toEqual(digits.map((faces) => faces.map((text) => ['一', '二', '三', '四', '五', '六'][Number(text) - 1])));
    expect(labelsForTray.mock.calls.length).toBe(assigned);
    expect(stepChoice.mock.calls.length).toBe(chosen);

    h.engine.setCallbacks({ ...h.callbacks, numerals: 'digits' });
    h.flush();
    expect(lastTexts(h)).toEqual(digits);
  });

  it('Given 表記も格子も同じ / When setCallbacks / Then 描き直しを予約しない', () => {
    const h = harness();
    h.engine.setTrays([stageTray({ durationMs: 1000, elapsedMs: 1500 })]);
    h.flush();
    h.engine.setCallbacks({ ...h.callbacks });
    expect(h.pending()).toBe(0);
  });
});
