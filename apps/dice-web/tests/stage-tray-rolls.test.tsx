/**
 * 盤ごとの転がりを選んで描くループ（#725 3D の Task 6）。偽の時計・偽の `requestAnimationFrame`・偽の `visibilityState` で、
 * 予約の数と `stepChoice` の呼び出しを数える。**伏せた札と値つきの札で、軌道・選び方・かかる時間が変わらないこと**も固定する。
 */
import { render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as chooseRoll from '../src/stage/choose-roll';
import { createTrayEngine, useTrayRolls, type TrayDraw, type TrayEngineCallbacks, type TrayEngineDeps } from '../src/stage/use-tray-rolls';
import type { StageTray } from '../src/stage/types';
import { hiddenStageTray, seeded, stageTray } from './support/stage-states';

vi.mock('../src/stage/choose-roll', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/stage/choose-roll')>();
  return { ...actual, stepChoice: vi.fn(actual.stepChoice) };
});

/** 偽の時計・予約の列。`flush()` で予約されている 1 フレームを流す */
function harness(seed = 1) {
  let time = 1000;
  let visibility: DocumentVisibilityState = 'visible';
  let next = 1;
  const queue = new Map<number, () => void>();
  const deps: TrayEngineDeps = {
    now: () => time,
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
    draw: vi.fn((frames: readonly TrayDraw[]) => {
      draws.push(frames);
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

  it('Given 予約がある / When stop / Then 取り消す', () => {
    const h = harness();
    h.engine.setTrays([stageTray({ durationMs: 2200 })]);
    expect(h.pending()).toBe(1);
    h.engine.stop();
    expect(h.pending()).toBe(0);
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

  it('Given 始めに null で描き始めた盤 / When 同じ鍵で値つきの札が来る / Then none のまま（数字を足さない）', () => {
    const h = harness();
    h.engine.setTrays([stageTray({ durationMs: 2200, dice: [{ sides: 6, color: 'ruby', value: null }] })]);
    flushUntilChosen(h);
    h.engine.setTrays([stageTray({ durationMs: 2200, elapsedMs: 300, dice: [{ sides: 6, color: 'ruby', value: 5 }] })]);
    h.flush();
    expect(h.draws.at(-1)?.[0]?.build?.labels).toEqual({ kind: 'none' });
  });

  it('Given 選ぶ途中で値が届く / When 選び終える / Then 始めた時点の null のとおり none（途中から数字を足さない）', () => {
    const h = harness();
    h.engine.setTrays([stageTray({ durationMs: 2200, dice: [{ sides: 6, color: 'ruby', value: null }] })]);
    h.engine.setTrays([stageTray({ durationMs: 2200, elapsedMs: 100, dice: [{ sides: 6, color: 'ruby', value: 5 }] })]);
    flushUntilChosen(h);
    expect(h.draws.at(-1)?.[0]?.build?.labels).toEqual({ kind: 'none' });
  });

  it('Given 本人の振り（値つき） / When 格子を引く関数が決まるまで / Then 空の盤で待ち、決まったら数字つきで出す', () => {
    const h = harness();
    h.engine.setCallbacks({ ...h.callbacks, atlasFor: null });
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
    h.engine.setCallbacks({ ...h.callbacks, atlasFor: null });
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

  function Probe({ trays, draw }: { trays: readonly StageTray[]; draw: (frames: readonly TrayDraw[]) => void }) {
    useTrayRolls({ trays, draw, atlasFor: null, onLabelFailed: vi.fn(), onFailure: vi.fn() });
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
    const { unmount } = render(<Probe trays={[stageTray({ durationMs: 2200 })]} draw={vi.fn()} />);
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
    render(<Probe trays={[stageTray({ durationMs: 2200 })]} draw={vi.fn()} />);
    expect(queue.size).toBe(0);
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(queue.size).toBe(1);
  });
});
