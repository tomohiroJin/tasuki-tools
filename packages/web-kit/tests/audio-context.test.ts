import { afterEach, describe, expect, it, vi } from 'vitest';
import { audioContextCtor, createFirstGestureHook, createSharedAudioContext, scheduleTones } from '../src/device/index.js';

/**
 * `@tasuki/web-kit/device` の音の土台（#723）。timer と agenda の `platform/sound.ts` が使う。
 * 期待値は、寄せる前の 2 本の実装が同じ入力で行っていたこと（呼び出しの順と引数）を写した。
 * AudioContext は jsdom に無いので、各アプリのテストと同じく手書きの代役を `vi.stubGlobal` で置く。
 */

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('audioContextCtor', () => {
  it('AudioContext がある環境では、それを返す', () => {
    class Standard {}
    vi.stubGlobal('AudioContext', Standard);
    expect(audioContextCtor()).toBe(Standard);
  });

  it('AudioContext が無く webkitAudioContext がある環境（古い Safari）では、そちらを返す', () => {
    class Legacy {}
    vi.stubGlobal('AudioContext', undefined);
    vi.stubGlobal('webkitAudioContext', Legacy);
    expect(audioContextCtor()).toBe(Legacy);
  });

  it('どちらも無い環境では undefined', () => {
    vi.stubGlobal('AudioContext', undefined);
    expect(audioContextCtor()).toBeUndefined();
  });
});

describe('createSharedAudioContext', () => {
  it('最初の get まで作らず、作ったあとは同じ 1 つを返す（peek は作らない）', () => {
    let count = 0;
    class Ctx {
      constructor() {
        count += 1;
      }
    }
    vi.stubGlobal('AudioContext', Ctx);
    const shared = createSharedAudioContext();
    expect(shared.peek()).toBe(null);
    expect(count).toBe(0);
    const first = shared.get();
    expect(first).toBeInstanceOf(Ctx);
    expect(shared.get()).toBe(first);
    expect(shared.peek()).toBe(first);
    expect(count).toBe(1);
  });

  it('作ったときに 1 度だけ、作った AudioContext を onCreate に渡す', () => {
    class Ctx {}
    vi.stubGlobal('AudioContext', Ctx);
    const onCreate = vi.fn();
    const shared = createSharedAudioContext(onCreate);
    const ctx = shared.get();
    shared.get();
    expect(onCreate).toHaveBeenCalledTimes(1);
    expect(onCreate).toHaveBeenCalledWith(ctx);
  });

  it('コンストラクタが投げたら null を返し（onCreate は呼ばない）、次の get で作り直す', () => {
    let fail = true;
    class Ctx {
      constructor() {
        if (fail) throw new Error('NotAllowedError');
      }
    }
    vi.stubGlobal('AudioContext', Ctx);
    const onCreate = vi.fn();
    const shared = createSharedAudioContext(onCreate);
    expect(shared.get()).toBe(null);
    expect(shared.peek()).toBe(null);
    expect(onCreate).not.toHaveBeenCalled();
    fail = false;
    expect(shared.get()).toBeInstanceOf(Ctx);
    expect(onCreate).toHaveBeenCalledTimes(1);
  });

  it('AudioContext が無い環境では null（作ったあとに無くなっても null）', () => {
    class Ctx {}
    vi.stubGlobal('AudioContext', undefined);
    const shared = createSharedAudioContext();
    expect(shared.get()).toBe(null);
    vi.stubGlobal('AudioContext', Ctx);
    const ctx = shared.get();
    expect(ctx).toBeInstanceOf(Ctx);
    vi.stubGlobal('AudioContext', undefined);
    expect(shared.get()).toBe(null);
    expect(shared.peek()).toBe(ctx);
  });

  it('作った 2 つは、状態を分け合わない', () => {
    class Ctx {}
    vi.stubGlobal('AudioContext', Ctx);
    const a = createSharedAudioContext();
    const b = createSharedAudioContext();
    expect(a.get()).not.toBe(b.get());
  });
});

describe('createFirstGestureHook', () => {
  const GESTURES = ['pointerdown', 'keydown', 'touchstart'];

  afterEach(() => vi.restoreAllMocks());

  it('何度呼んでも、3 つの操作（pointerdown・keydown・touchstart）を 1 度ずつだけ聞く', () => {
    const add = vi.spyOn(window, 'addEventListener');
    const install = createFirstGestureHook(() => true);
    expect(add).not.toHaveBeenCalled();
    install();
    install();
    expect(add.mock.calls.map((c) => c[0])).toEqual(GESTURES);
    // 後片付け: 聞くのをやめさせる（window は次のテストと共有）
    window.dispatchEvent(new Event('keydown'));
  });

  it('onGesture が true を返したら、3 つとも聞くのをやめる（次の操作では呼ばない）', () => {
    const remove = vi.spyOn(window, 'removeEventListener');
    const onGesture = vi.fn((_e: Event) => true);
    createFirstGestureHook(onGesture)();
    window.dispatchEvent(new Event('keydown'));
    expect(onGesture).toHaveBeenCalledTimes(1);
    expect(onGesture.mock.calls[0]?.[0]).toBeInstanceOf(Event);
    expect(remove.mock.calls.map((c) => c[0])).toEqual(GESTURES);
    window.dispatchEvent(new Event('pointerdown'));
    window.dispatchEvent(new Event('touchstart'));
    window.dispatchEvent(new Event('keydown'));
    expect(onGesture).toHaveBeenCalledTimes(1);
  });

  it('onGesture が false を返した操作では聞き続け、true を返した操作でやめる', () => {
    const remove = vi.spyOn(window, 'removeEventListener');
    const answers = [false, false, true];
    const onGesture = vi.fn(() => answers.shift() ?? true);
    createFirstGestureHook(onGesture)();
    window.dispatchEvent(new Event('pointerdown'));
    window.dispatchEvent(new Event('touchstart'));
    expect(remove).not.toHaveBeenCalled();
    window.dispatchEvent(new Event('pointerdown'));
    window.dispatchEvent(new Event('pointerdown'));
    expect(onGesture).toHaveBeenCalledTimes(3);
  });

  it('やめたあとに呼び直しても、聞き直さない', () => {
    const onGesture = vi.fn(() => true);
    const install = createFirstGestureHook(onGesture);
    install();
    window.dispatchEvent(new Event('keydown'));
    install();
    window.dispatchEvent(new Event('keydown'));
    expect(onGesture).toHaveBeenCalledTimes(1);
  });
});

/** 呼び出しの列を残す AudioContext の代役 */
function recordingContext(state: AudioContextState, resume: () => Promise<void> = () => Promise.resolve()) {
  const calls: unknown[][] = [];
  const oscillators: { type: string; frequency: { value: number } }[] = [];
  const ctx = {
    state,
    destination: { name: 'destination' },
    get currentTime(): number {
      calls.push(['currentTime']);
      return 10;
    },
    resume(): Promise<void> {
      calls.push(['resume']);
      return resume().then(() => {
        ctx.state = 'running';
      });
    },
    createOscillator() {
      const n = oscillators.length;
      const osc = {
        type: '',
        frequency: { value: 0 },
        connect: (to: unknown) => calls.push([`osc${n}.connect`, to]),
        start: (when: number) => calls.push([`osc${n}.start`, when]),
        stop: (when?: number) => calls.push([`osc${n}.stop`, when]),
      };
      oscillators.push(osc);
      return osc;
    },
    createGain() {
      const gain = {
        name: 'gain',
        gain: {
          setValueAtTime: (v: number, t: number) => calls.push(['set', v, t]),
          exponentialRampToValueAtTime: (v: number, t: number) => calls.push(['ramp', v, t]),
        },
        connect: (to: unknown) => calls.push(['gain.connect', to]),
      };
      return gain;
    },
  };
  return { ctx: ctx as unknown as AudioContext, calls, oscillators, destination: ctx.destination };
}

describe('scheduleTones', () => {
  it('既定（正弦波・間隔 0.14 秒・山 0.5 × 音量）で、音ごとに立ち上げて下げ、間隔ぶんで止める', async () => {
    const { ctx, calls, oscillators, destination } = recordingContext('running');
    await scheduleTones(ctx, [660, 990], 0.6);
    expect(oscillators.map((o) => [o.type, o.frequency.value])).toEqual([
      ['sine', 660],
      ['sine', 990],
    ]);
    const second = 10 + 0.14;
    expect(calls).toEqual([
      ['currentTime'],
      ['osc0.connect', expect.objectContaining({ name: 'gain' })],
      ['gain.connect', destination],
      ['set', 0.0001, 10],
      ['ramp', 0.3, 10 + 0.01],
      ['ramp', 0.0001, 10 + 0.14 - 0.01],
      ['osc0.start', 10],
      ['osc0.stop', 10 + 0.14],
      ['osc1.connect', expect.objectContaining({ name: 'gain' })],
      ['gain.connect', destination],
      ['set', 0.0001, second],
      ['ramp', 0.3, second + 0.01],
      ['ramp', 0.0001, second + 0.14 - 0.01],
      ['osc1.start', second],
      ['osc1.stop', second + 0.14],
    ]);
  });

  it('波形・間隔・山の高さを渡せる', async () => {
    const { ctx, calls, oscillators } = recordingContext('running');
    await scheduleTones(ctx, [1318.5, 880], 0.6, { type: 'triangle', gap: 0.42, gain: 0.45 });
    expect(oscillators.map((o) => o.type)).toEqual(['triangle', 'triangle']);
    expect(calls.filter((c) => c[0] === 'ramp').map((c) => c[1])).toEqual([0.45 * 0.6, 0.0001, 0.45 * 0.6, 0.0001]);
    expect(calls.filter((c) => String(c[0]).endsWith('.start')).map((c) => c[1])).toEqual([10, 10 + 0.42]);
  });

  it('音量 0 でも、山は 0.0001 を下回らない（指数の変化は 0 へ向かえない）', async () => {
    const { ctx, calls } = recordingContext('running');
    await scheduleTones(ctx, [660], 0);
    expect(calls.filter((c) => c[0] === 'ramp').map((c) => c[1])).toEqual([0.0001, 0.0001]);
  });

  it('suspended のときは resume を待ってから、時刻を読んで予約する', async () => {
    const { ctx, calls } = recordingContext('suspended');
    const done = scheduleTones(ctx, [660], 0.6);
    expect(calls).toEqual([['resume']]);
    await done;
    expect(calls.slice(0, 2)).toEqual([['resume'], ['currentTime']]);
    expect(calls.some((c) => c[0] === 'osc0.start')).toBe(true);
  });

  it('running のときは resume を呼ばず、呼んだその場で予約する', () => {
    const { ctx, calls } = recordingContext('running');
    void scheduleTones(ctx, [660], 0.6);
    expect(calls.some((c) => c[0] === 'resume')).toBe(false);
    expect(calls.some((c) => c[0] === 'osc0.stop')).toBe(true);
  });

  it('resume が拒まれても投げず、何も予約しない', async () => {
    const { ctx, calls } = recordingContext('suspended', () => Promise.reject(new Error('NotAllowedError')));
    await expect(scheduleTones(ctx, [660], 0.6)).resolves.toBeUndefined();
    expect(calls).toEqual([['resume']]);
  });

  it('予約の途中で投げても（未対応の環境）、投げない', async () => {
    const { ctx } = recordingContext('running');
    (ctx as unknown as { createGain: () => never }).createGain = () => {
      throw new Error('NotSupportedError');
    };
    await expect(scheduleTones(ctx, [660], 0.6)).resolves.toBeUndefined();
  });

  it('track を渡すと、作ったオシレーターを作った順に足す（渡さなければ何も足さない）', async () => {
    const { ctx, oscillators } = recordingContext('running');
    const track: { stop(when?: number): void }[] = [];
    await scheduleTones(ctx, [660, 990], 0.6, { track });
    expect(track).toEqual(oscillators);
    await expect(scheduleTones(ctx, [660], 0.6, { track: undefined })).resolves.toBeUndefined();
    expect(track).toHaveLength(2);
  });
});
