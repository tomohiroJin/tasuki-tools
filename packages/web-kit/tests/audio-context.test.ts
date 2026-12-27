// @vitest-environment jsdom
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
    // Given
    class Standard {}
    vi.stubGlobal('AudioContext', Standard);
    // When / Then（audioContextCtor は環境を読むだけなので、呼び出しと検証が同じ式になる）
    expect(audioContextCtor()).toBe(Standard);
  });

  it('AudioContext が無く webkitAudioContext がある環境（古い Safari）では、そちらを返す', () => {
    // Given
    class Legacy {}
    vi.stubGlobal('AudioContext', undefined);
    vi.stubGlobal('webkitAudioContext', Legacy);
    // When / Then（audioContextCtor は環境を読むだけなので、呼び出しと検証が同じ式になる）
    expect(audioContextCtor()).toBe(Legacy);
  });

  it('どちらも無い環境では undefined', () => {
    vi.stubGlobal('AudioContext', undefined);
    expect(audioContextCtor()).toBeUndefined();
  });
});

describe('createSharedAudioContext', () => {
  it('最初の get まで作らず、作ったあとは同じ 1 つを返す（peek は作らない）', () => {
    // Given
    let count = 0;
    class Ctx {
      constructor() {
        count += 1;
      }
    }
    vi.stubGlobal('AudioContext', Ctx);
    // When
    const shared = createSharedAudioContext();
    // Then
    expect(shared.peek()).toBe(null);
    expect(count).toBe(0);
    // When 2
    const first = shared.get();
    // Then 2
    expect(first).toBeInstanceOf(Ctx);
    expect(shared.get()).toBe(first);
    expect(shared.peek()).toBe(first);
    expect(count).toBe(1);
  });

  it('作ったときに 1 度だけ、作った AudioContext を onCreate に渡す', () => {
    // Given
    class Ctx {}
    vi.stubGlobal('AudioContext', Ctx);
    const onCreate = vi.fn();
    const shared = createSharedAudioContext(onCreate);
    // When
    const ctx = shared.get();
    shared.get();
    // Then
    expect(onCreate).toHaveBeenCalledTimes(1);
    expect(onCreate).toHaveBeenCalledWith(ctx);
  });

  it('コンストラクタが投げたら null を返し（onCreate は呼ばない）、次の get で作り直す', () => {
    // Given
    let fail = true;
    class Ctx {
      constructor() {
        if (fail) throw new Error('NotAllowedError');
      }
    }
    vi.stubGlobal('AudioContext', Ctx);
    const onCreate = vi.fn();
    const shared = createSharedAudioContext(onCreate);
    // When / Then（get の戻り値をその場で見るので、呼び出しと検証が同じ式になる）
    expect(shared.get()).toBe(null);
    expect(shared.peek()).toBe(null);
    expect(onCreate).not.toHaveBeenCalled();
    // When 2 / Then 2（投げるのをやめさせたあとの get も、同じ式で見る）
    fail = false;
    expect(shared.get()).toBeInstanceOf(Ctx);
    expect(onCreate).toHaveBeenCalledTimes(1);
  });

  it('AudioContext が無い環境では null（作ったあとに無くなっても null）', () => {
    // Given
    class Ctx {}
    vi.stubGlobal('AudioContext', undefined);
    const shared = createSharedAudioContext();
    // When / Then（get の戻り値をその場で見るので、呼び出しと検証が同じ式になる）
    expect(shared.get()).toBe(null);
    // When 2
    vi.stubGlobal('AudioContext', Ctx);
    const ctx = shared.get();
    // Then 2
    expect(ctx).toBeInstanceOf(Ctx);
    // When 3 / Then 3（無くしたあとの get も、同じ式で見る）
    vi.stubGlobal('AudioContext', undefined);
    expect(shared.get()).toBe(null);
    expect(shared.peek()).toBe(ctx);
  });

  it('作った 2 つは、状態を分け合わない', () => {
    // Given
    class Ctx {}
    vi.stubGlobal('AudioContext', Ctx);
    const a = createSharedAudioContext();
    const b = createSharedAudioContext();
    // When / Then（2 つの get の戻り値を比べるので、呼び出しと検証が同じ式になる）
    expect(a.get()).not.toBe(b.get());
  });
});

describe('createFirstGestureHook', () => {
  const GESTURES = ['pointerdown', 'keydown', 'touchstart'];

  afterEach(() => vi.restoreAllMocks());

  it('何度呼んでも、3 つの操作（pointerdown・keydown・touchstart）を 1 度ずつだけ聞く', () => {
    // Given
    const add = vi.spyOn(window, 'addEventListener');
    const install = createFirstGestureHook(() => true);
    // Given の確認: 呼ぶ前は聞いていない
    expect(add).not.toHaveBeenCalled();
    // When
    install();
    install();
    // Then
    expect(add.mock.calls.map((c) => c[0])).toEqual(GESTURES);
    // 後片付け: 聞くのをやめさせる（window は次のテストと共有）
    window.dispatchEvent(new Event('keydown'));
  });

  it('onGesture が true を返したら、3 つとも聞くのをやめる（次の操作では呼ばない）', () => {
    // Given
    const remove = vi.spyOn(window, 'removeEventListener');
    const onGesture = vi.fn((_e: Event) => true);
    createFirstGestureHook(onGesture)();
    // When
    window.dispatchEvent(new Event('keydown'));
    // Then
    expect(onGesture).toHaveBeenCalledTimes(1);
    expect(onGesture.mock.calls[0]?.[0]).toBeInstanceOf(Event);
    expect(remove.mock.calls.map((c) => c[0])).toEqual(GESTURES);
    // When 2
    window.dispatchEvent(new Event('pointerdown'));
    window.dispatchEvent(new Event('touchstart'));
    window.dispatchEvent(new Event('keydown'));
    // Then 2
    expect(onGesture).toHaveBeenCalledTimes(1);
  });

  it('onGesture が false を返した操作では聞き続け、true を返した操作でやめる', () => {
    // Given
    const remove = vi.spyOn(window, 'removeEventListener');
    const answers = [false, false, true];
    const onGesture = vi.fn(() => answers.shift() ?? true);
    createFirstGestureHook(onGesture)();
    // When
    window.dispatchEvent(new Event('pointerdown'));
    window.dispatchEvent(new Event('touchstart'));
    // Then
    expect(remove).not.toHaveBeenCalled();
    // When 2
    window.dispatchEvent(new Event('pointerdown'));
    window.dispatchEvent(new Event('pointerdown'));
    // Then 2
    expect(onGesture).toHaveBeenCalledTimes(3);
  });

  it('やめたあとに呼び直しても、聞き直さない', () => {
    // Given
    const onGesture = vi.fn(() => true);
    const install = createFirstGestureHook(onGesture);
    install();
    window.dispatchEvent(new Event('keydown'));
    // When
    install();
    window.dispatchEvent(new Event('keydown'));
    // Then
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
    // Given
    const { ctx, calls, oscillators, destination } = recordingContext('running');
    // When
    await scheduleTones(ctx, [660, 990], 0.6);
    // Then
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
    // Given
    const { ctx, calls, oscillators } = recordingContext('running');
    // When
    await scheduleTones(ctx, [1318.5, 880], 0.6, { type: 'triangle', gap: 0.42, gain: 0.45 });
    // Then
    expect(oscillators.map((o) => o.type)).toEqual(['triangle', 'triangle']);
    expect(calls.filter((c) => c[0] === 'ramp').map((c) => c[1])).toEqual([0.45 * 0.6, 0.0001, 0.45 * 0.6, 0.0001]);
    expect(calls.filter((c) => String(c[0]).endsWith('.start')).map((c) => c[1])).toEqual([10, 10 + 0.42]);
  });

  it('音量 0 でも、山は 0.0001 を下回らない（指数の変化は 0 へ向かえない）', async () => {
    // Given
    const { ctx, calls } = recordingContext('running');
    // When
    await scheduleTones(ctx, [660], 0);
    // Then
    expect(calls.filter((c) => c[0] === 'ramp').map((c) => c[1])).toEqual([0.0001, 0.0001]);
  });

  it('suspended のときは resume を待ってから、時刻を読んで予約する', async () => {
    // Given
    const { ctx, calls } = recordingContext('suspended');
    // When
    const done = scheduleTones(ctx, [660], 0.6);
    // Then
    expect(calls).toEqual([['resume']]);
    // When 2
    await done;
    // Then 2
    expect(calls.slice(0, 2)).toEqual([['resume'], ['currentTime']]);
    expect(calls.some((c) => c[0] === 'osc0.start')).toBe(true);
  });

  it('running のときは resume を呼ばず、呼んだその場で予約する', () => {
    // Given
    const { ctx, calls } = recordingContext('running');
    // When
    void scheduleTones(ctx, [660], 0.6);
    // Then
    expect(calls.some((c) => c[0] === 'resume')).toBe(false);
    expect(calls.some((c) => c[0] === 'osc0.stop')).toBe(true);
  });

  it('resume が拒まれても投げず、何も予約しない', async () => {
    // Given
    const { ctx, calls } = recordingContext('suspended', () => Promise.reject(new Error('NotAllowedError')));
    // When / Then（投げないことを resolves で見るので、操作と検証が同じ式になる）
    await expect(scheduleTones(ctx, [660], 0.6)).resolves.toBeUndefined();
    expect(calls).toEqual([['resume']]);
  });

  it('予約の途中で投げても（未対応の環境）、投げない', async () => {
    // Given
    const { ctx } = recordingContext('running');
    (ctx as unknown as { createGain: () => never }).createGain = () => {
      throw new Error('NotSupportedError');
    };
    // When / Then（投げないことを resolves で見るので、操作と検証が同じ式になる）
    await expect(scheduleTones(ctx, [660], 0.6)).resolves.toBeUndefined();
  });

  it('track を渡すと、作ったオシレーターを作った順に足す（渡さなければ何も足さない）', async () => {
    // Given
    const { ctx, oscillators } = recordingContext('running');
    const track: { stop(when?: number): void }[] = [];
    // When
    await scheduleTones(ctx, [660, 990], 0.6, { track });
    // Then
    expect(track).toEqual(oscillators);
    // When 2 / Then 2（track を渡さない呼び出しは、投げないことを同じ式で見る）
    await expect(scheduleTones(ctx, [660], 0.6, { track: undefined })).resolves.toBeUndefined();
    expect(track).toHaveLength(2);
  });
});
