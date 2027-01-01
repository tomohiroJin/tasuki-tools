/**
 * 3D の舞台を Worker の OffscreenCanvas で描く道（ADR 0044。計画の Task 3）。偽の Worker（`postMessage` を記録し、返事を手で送る）で、
 * 起こし方・倒し方・送り方・`data-painted`・品質の替え・後片付け・StrictMode を見る。主スレッドで描く道（倒した先）は three の偽物で通す。
 */
import { act, cleanup, render } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import DiceStage3D from '../src/stage/DiceStage3D';
import * as playback from '../src/stage/playback';
import { settingsOf } from '../src/stage/quality-settings';
import type { DiceNumerals, StageTray } from '../src/stage/types';
import { preloadDiceRenderer } from '../src/stage/use-dice-renderer';
import { fakeContext } from './support/stage-canvas';
import { hiddenStageTray, stageTray } from './support/stage-states';
import { LOOKS, type LookName } from './support/looks';

const fake = vi.hoisted(() => ({ renderers: 0, failConstruct: false }));

vi.mock('three', async (importOriginal) => {
  const actual = await importOriginal<typeof import('three')>();
  class FakeRenderer {
    autoClear = true;
    shadowMap = { enabled: false };
    constructor() {
      if (fake.failConstruct) throw new Error('WebGL2 が取れない');
      fake.renderers += 1;
    }
    setClearColor(): void {}
    setPixelRatio(): void {}
    setSize(): void {}
    setScissorTest(): void {}
    setScissor(): void {}
    setViewport(): void {}
    clear(): void {}
    render(): void {}
    dispose(): void {}
    forceContextLoss(): void {}
  }
  class FakePmrem {
    fromScene() {
      return { texture: new actual.Texture(), dispose: vi.fn() };
    }
    dispose(): void {}
  }
  return { ...actual, WebGLRenderer: FakeRenderer, PMREMGenerator: FakePmrem };
});

vi.mock('../src/stage/playback', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/stage/playback')>();
  return { ...actual, poseOf: vi.fn(actual.poseOf) };
});
const poseOf = playback.poseOf as unknown as ReturnType<typeof vi.fn>;

const TOKENS: Record<string, string> = {
  '--felt-800': '#10382a',
  '--felt-950': '#071f18',
  '--ivory': '#f5efdd',
  '--coal': '#26231c',
  '--font-body': "'Zen', sans-serif",
  '--font-display': "'Fraunces', serif",
  '--space-2': '0.5rem',
  '--dice-ruby': '#e0405a',
  '--dice-sapphire': '#4a7fe0',
  '--dice-emerald': '#2fbf71',
  '--dice-amethyst': '#a56be0',
  '--dice-amber': '#e8a33a',
  '--dice-clear': '#a7b1a0',
};

class FakeOffscreenCanvas {}

interface Post {
  readonly message: Record<string, unknown> & { type: string };
  readonly transfer: readonly unknown[];
}

class FakeWorker {
  readonly posts: Post[] = [];
  terminated = false;
  private readonly listeners = new Map<string, Set<(event: unknown) => void>>();
  constructor(private readonly log: string[]) {}
  postMessage(message: Post['message'], transfer: readonly unknown[] = []): void {
    this.log.push(`post:${message.type}`);
    this.posts.push({ message, transfer });
  }
  terminate(): void {
    this.terminated = true;
    this.log.push('terminate');
  }
  addEventListener(type: string, listener: (event: unknown) => void): void {
    const set = this.listeners.get(type) ?? new Set();
    set.add(listener);
    this.listeners.set(type, set);
  }
  removeEventListener(type: string, listener: (event: unknown) => void): void {
    this.listeners.get(type)?.delete(listener);
  }
  /** 返事（`message`）を主スレッドへ届ける */
  reply(data: unknown): void {
    act(() => {
      for (const listener of [...(this.listeners.get('message') ?? [])]) listener({ data });
    });
  }
  /** `error`・`messageerror` を届ける */
  emit(type: 'error' | 'messageerror'): void {
    act(() => {
      for (const listener of [...(this.listeners.get(type) ?? [])]) listener({});
    });
  }
  draws(): Post[] {
    return this.posts.filter((p) => p.message.type === 'draw');
  }
  inits(): Post[] {
    return this.posts.filter((p) => p.message.type === 'init');
  }
}

let log: string[];
let workers: FakeWorker[];
let queue: Map<number, FrameRequestCallback>;
let createBitmap: ReturnType<typeof vi.fn>;
let pendingBitmaps: (() => void)[];

/** 偽の予約を流す */
function frames(count: number): void {
  for (let i = 0; i < count; i++) {
    const first = [...queue.entries()][0];
    if (first === undefined) return;
    queue.delete(first[0]);
    act(() => first[1](0));
  }
}

const settle = async (): Promise<void> => {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
};

beforeAll(async () => {
  await preloadDiceRenderer();
});

beforeEach(() => {
  log = [];
  workers = [];
  queue = new Map();
  pendingBitmaps = [];
  fake.renderers = 0;
  fake.failConstruct = false;
  let next = 1;
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    queue.set(next, cb);
    return next++;
  });
  vi.stubGlobal('cancelAnimationFrame', (handle: number) => queue.delete(handle));
  vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: (name: string) => TOKENS[name] ?? '', fontSize: '16px' }));
  vi.stubGlobal('Worker', class {});
  vi.stubGlobal('OffscreenCanvas', FakeOffscreenCanvas);
  createBitmap = vi.fn(
    () =>
      new Promise((resolve) => {
        pendingBitmaps.push(() => resolve({ close: () => undefined }));
      }),
  );
  vi.stubGlobal('createImageBitmap', createBitmap);
  Object.defineProperty(HTMLCanvasElement.prototype, 'transferControlToOffscreen', {
    configurable: true,
    writable: true,
    value: function transferControlToOffscreen(): FakeOffscreenCanvas {
      log.push('transfer');
      return new FakeOffscreenCanvas();
    },
  });
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ width: 800, height: 600, x: 0, y: 0, top: 0, left: 0, right: 800, bottom: 600, toJSON: () => ({}) });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => fakeContext().ctx) as unknown as HTMLCanvasElement['getContext']);
});

afterEach(() => {
  cleanup();
  Reflect.deleteProperty(HTMLCanvasElement.prototype, 'transferControlToOffscreen');
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const handlers = () => ({ onContextLost: vi.fn(), onLabelFailed: vi.fn(), onRenderFailed: vi.fn(), onRendererUnavailable: vi.fn() });

function makeWorker(): Worker {
  log.push('create');
  const worker = new FakeWorker(log);
  workers.push(worker);
  return worker as unknown as Worker;
}

function element(trays: readonly StageTray[], over: { quality?: LookName; numerals?: DiceNumerals; layout?: 'single' | 'pair' | 'quad'; h?: ReturnType<typeof handlers>; createWorker?: () => Worker } = {}) {
  const h = over.h ?? handlers();
  return {
    h,
    node: (
      <DiceStage3D
        trays={trays}
        quality={LOOKS[over.quality ?? 'standard']}
        layout={over.layout ?? 'single'}
        numerals={over.numerals ?? 'digits'}
        onContextLost={h.onContextLost}
        onLabelFailed={h.onLabelFailed}
        onRenderFailed={h.onRenderFailed}
        onRendererUnavailable={h.onRendererUnavailable}
        createWorker={over.createWorker ?? makeWorker}
      />
    ),
  };
}

const rootOf = (container: HTMLElement): HTMLElement => container.querySelector('.dice-stage3d') as HTMLElement;
/** 止まる間際（置いた状態）で来る盤。選ぶ計算が要らず、1 回の tick で姿が組める */
const arriving = (over: Partial<StageTray> = {}): StageTray => stageTray({ durationMs: 1000, elapsedMs: 950, ...over });
const arrivingHidden = (over: Partial<StageTray> = {}): StageTray => hiddenStageTray({ durationMs: 1000, elapsedMs: 950, ...over });

describe('起こし方', () => {
  it('Given 型がある端末 / When 描く / Then data-renderer=worker。Worker を作ってから canvas を移し、init（gen・設定・トークン・大きさ）を送る', () => {
    const { node, h } = element([arrivingHidden()]);
    const { container } = render(node);
    expect(rootOf(container).dataset.renderer).toBe('worker');
    expect(rootOf(container).dataset.painted).toBe('false');
    expect(log.slice(0, 3)).toEqual(['create', 'transfer', 'post:init']);
    const init = workers[0]!.inits()[0]!;
    expect(init.message.gen).toBe(1);
    expect(init.message.settings).toEqual(settingsOf(LOOKS.standard));
    expect(init.message.size).toEqual({ width: 800, height: 600, pixelRatio: window.devicePixelRatio });
    expect((init.message.tokens as { fontDisplay: string; fontBody: string }).fontDisplay).toBe("'Fraunces', serif");
    expect((init.message.tokens as { fontBody: string }).fontBody).toBe("'Zen', sans-serif");
    expect(init.transfer).toEqual([init.message.canvas]);
    expect(h.onRenderFailed).not.toHaveBeenCalled();
  });

  it('Given new Worker が同期で投げる / When 描く / Then canvas を移さず main（主スレッドの描画）で描く。作り直さない', () => {
    const { node } = element([arrivingHidden()], {
      createWorker: () => {
        log.push('create');
        throw new Error('Worker を作れない');
      },
    });
    const { container } = render(node);
    const canvas = container.querySelector('canvas');
    expect(rootOf(container).dataset.renderer).toBe('main');
    expect(log).not.toContain('transfer');
    expect(container.querySelector('canvas')).toBe(canvas);
    frames(2);
    expect(fake.renderers).toBe(1);
  });

  it('Given 主スレッドでも描画器を作れない / When Worker が投げて main へ倒れる / Then onRendererUnavailable（onRenderFailed ではない）', () => {
    fake.failConstruct = true;
    const { node, h } = element([arrivingHidden()], {
      createWorker: () => {
        throw new Error('Worker を作れない');
      },
    });
    render(node);
    expect(h.onRendererUnavailable).toHaveBeenCalledTimes(1);
    expect(h.onRenderFailed).not.toHaveBeenCalled();
  });
});

describe('倒し方（ready の前）', () => {
  const beforeReady: [string, (worker: FakeWorker) => void][] = [
    ['error', (w) => w.emit('error')],
    ['messageerror', (w) => w.emit('messageerror')],
    ['unavailable', (w) => w.reply({ type: 'unavailable', gen: 1 })],
    ['failed', (w) => w.reply({ type: 'failed', gen: 1 })],
    ['contextLost', (w) => w.reply({ type: 'contextLost', gen: 1 })],
    ['契約に合わない返事', (w) => w.reply({ type: 'hello', gen: 1 })],
  ];

  it.each(beforeReady)('Given ready の前に %s / When 起きる / Then Worker を terminate し、canvas を作り直して main で描く（数字の盤へは倒さない）', (_name, trigger) => {
    const { node, h } = element([arrivingHidden()]);
    const { container } = render(node);
    const before = container.querySelector('canvas');
    trigger(workers[0]!);
    expect(workers[0]!.terminated).toBe(true);
    expect(rootOf(container).dataset.renderer).toBe('main');
    expect(container.querySelector('canvas')).not.toBe(before);
    frames(2);
    expect(fake.renderers).toBe(1);
    expect(h.onRenderFailed).not.toHaveBeenCalled();
    expect(h.onContextLost).not.toHaveBeenCalled();
  });

  it('Given 倒れた後 / When 品質を替える / Then Worker に戻らない（同じページの中では main のまま）', async () => {
    const { node } = element([arrivingHidden()]);
    const { container, rerender } = render(node);
    workers[0]!.emit('error');
    rerender(element([arrivingHidden()], { quality: 'crystal' }).node);
    await settle();
    expect(rootOf(container).dataset.renderer).toBe('main');
    expect(workers).toHaveLength(1);
  });

  it('Given ready が来ない（固まった Worker） / When 時計を 60 秒進める / Then 倒さない（worker のまま・terminate もしない）', () => {
    vi.useFakeTimers();
    const { node, h } = element([arrivingHidden()]);
    const { container } = render(node);
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(rootOf(container).dataset.renderer).toBe('worker');
    expect(workers[0]!.terminated).toBe(false);
    expect(h.onRenderFailed).not.toHaveBeenCalled();
    expect(h.onRendererUnavailable).not.toHaveBeenCalled();
  });
});

describe('倒し方（ready の後）', () => {
  it('Given ready の後に failed・error・契約に合わない返事 / When 起きる / Then 数字の盤の知らせ（onRenderFailed）を 1 度だけ', () => {
    for (const trigger of [(w: FakeWorker) => w.reply({ type: 'failed', gen: 1 }), (w: FakeWorker) => w.emit('error'), (w: FakeWorker) => w.reply({ nope: true })]) {
      const { node, h } = element([arrivingHidden()]);
      const view = render(node);
      const worker = workers.at(-1)!;
      worker.reply({ type: 'ready', gen: 1 });
      trigger(worker);
      expect(h.onRenderFailed).toHaveBeenCalledTimes(1);
      expect(h.onContextLost).not.toHaveBeenCalled();
      expect(rootOf(view.container).dataset.renderer).toBe('worker');
      view.unmount();
      workers.length = 0;
    }
  });

  it('Given ready の後に contextLost / When 起きる / Then onContextLost', () => {
    const { node, h } = element([arrivingHidden()]);
    render(node);
    workers[0]!.reply({ type: 'ready', gen: 1 });
    workers[0]!.reply({ type: 'contextLost', gen: 1 });
    expect(h.onContextLost).toHaveBeenCalledTimes(1);
    expect(h.onRenderFailed).not.toHaveBeenCalled();
  });

  it('Given 今の世代でない返事 / When 届く / Then 捨てる', () => {
    const { node, h } = element([arrivingHidden()]);
    const { container } = render(node);
    workers[0]!.reply({ type: 'failed', gen: 9 });
    expect(workers[0]!.terminated).toBe(false);
    expect(rootOf(container).dataset.renderer).toBe('worker');
    expect(h.onRenderFailed).not.toHaveBeenCalled();
  });
});

describe('送り方と data-painted', () => {
  it('Given ready が来る / When 描くループが何度回る / Then drawn が来るまで次の draw を送らず、来た後に送る', () => {
    const { node } = element([hiddenStageTray({ durationMs: 60_000 })]);
    render(node);
    const worker = workers[0]!;
    expect(worker.draws()).toHaveLength(0);
    worker.reply({ type: 'ready', gen: 1 });
    frames(6);
    expect(worker.draws()).toHaveLength(1);
    const first = worker.draws()[0]!.message;
    expect(first.gen).toBe(1);
    expect(first.seq).toBe(1);
    worker.reply({ type: 'drawn', gen: 1, seq: 1 });
    expect(worker.draws()).toHaveLength(2);
    expect(worker.draws()[1]!.message.seq).toBe(2);
  });

  it('Given 止まる間際の盤 / When 描いて presented が来る / Then drawn では data-painted は true にならず、presented で true になる', () => {
    const { node } = element([arrivingHidden()]);
    const { container } = render(node);
    const worker = workers[0]!;
    worker.reply({ type: 'ready', gen: 1 });
    frames(3);
    expect(worker.draws()).toHaveLength(1);
    expect(rootOf(container).dataset.painted).toBe('false');
    worker.reply({ type: 'drawn', gen: 1, seq: 1 });
    expect(rootOf(container).dataset.painted).toBe('false');
    worker.reply({ type: 'presented', gen: 1, seq: 1 });
    expect(rootOf(container).dataset.painted).toBe('true');
  });

  it('Given 描いた姿 / When draw を見る / Then 姿は複製で送り（転送の一覧に入れない）、送った後も覚えの配列は使える', () => {
    const { node } = element([arrivingHidden()]);
    render(node);
    const worker = workers[0]!;
    worker.reply({ type: 'ready', gen: 1 });
    frames(3);
    const { message, transfer } = worker.draws()[0]!;
    const pose = (message.frames as { pose: Float32Array | null }[])[0]!.pose as Float32Array;
    expect(pose).toBeInstanceOf(Float32Array);
    expect(transfer).not.toContain(pose);
    expect(transfer.every((item) => !(item instanceof Float32Array))).toBe(true);
    expect(pose.buffer.byteLength).toBeGreaterThan(0);
  });

  it('Given 格子の画像を待つ盤 / When 描く / Then 組み立てを載せず空の盤で送り、画像が揃うと drawn の後に組み立てと格子を同じ送りに載せる', async () => {
    const { node } = element([arriving()]);
    const { container } = render(node);
    const worker = workers[0]!;
    worker.reply({ type: 'ready', gen: 1 });
    frames(3);
    const first = worker.draws()[0]!.message as unknown as { builds: unknown[]; atlases: unknown[]; frames: { pose: unknown }[] };
    expect(first.builds).toEqual([]);
    expect(first.atlases).toEqual([]);
    expect(first.frames[0]!.pose).toBeNull();
    expect(createBitmap).toHaveBeenCalled();
    expect(createBitmap.mock.calls[0]![1]).toEqual({ imageOrientation: 'flipY', premultiplyAlpha: 'none' });
    worker.reply({ type: 'drawn', gen: 1, seq: 1 });
    worker.reply({ type: 'presented', gen: 1, seq: 1 });
    expect(rootOf(container).dataset.painted).toBe('false');
    pendingBitmaps.splice(0).forEach((resolve) => resolve());
    await settle();
    // 画像は 1 枚ずつ揃う。揃いきるまでは、組み立てを載せず空の盤のまま（姿は null）で送る。送りは 1 つまで
    expect(worker.draws()).toHaveLength(2);
    expect((worker.draws()[1]!.message.builds as unknown[]).length).toBe(0);
    worker.reply({ type: 'drawn', gen: 1, seq: 2 });
    worker.reply({ type: 'presented', gen: 1, seq: 2 });
    expect(rootOf(container).dataset.painted).toBe('false');
    expect(worker.draws()).toHaveLength(3);
    const second = worker.draws()[2]!;
    const message = second.message as unknown as { builds: { key: string }[]; atlases: { key: string; bitmap: unknown }[]; frames: { pose: unknown }[] };
    expect(message.builds).toHaveLength(1);
    expect(message.atlases.length).toBeGreaterThan(0);
    expect(new Set(message.atlases.map((a) => a.key)).size).toBe(message.atlases.length);
    expect(second.transfer).toEqual(message.atlases.map((a) => a.bitmap));
    expect(message.frames[0]!.pose).not.toBeNull();
    expect(rootOf(container).dataset.painted).toBe('false');
    worker.reply({ type: 'drawn', gen: 1, seq: 3 });
    worker.reply({ type: 'presented', gen: 1, seq: 3 });
    expect(rootOf(container).dataset.painted).toBe('true');
  });

  it('Given 格子の画像の作成が失敗する / When 起きる / Then 数字の盤の知らせ（onRenderFailed）を 1 度だけ', async () => {
    createBitmap.mockImplementation(() => Promise.reject(new Error('作れない')));
    const { node, h } = element([arriving()]);
    render(node);
    workers[0]!.reply({ type: 'ready', gen: 1 });
    frames(3);
    await settle();
    expect(h.onRenderFailed).toHaveBeenCalledTimes(1);
  });

  it('Given 返事の後の送り / When 姿を組む（composeNow）が投げる / Then onRenderFailed を 1 度だけ（描くループの失敗と二重にならない）', () => {
    const { node, h } = element([arrivingHidden()], { layout: 'single' });
    const view = render(node);
    const worker = workers[0]!;
    worker.reply({ type: 'ready', gen: 1 });
    frames(3);
    expect(worker.draws()).toHaveLength(1);
    // 送っている間に要りが立つ（区画の割り方が替わる）
    view.rerender(element([arrivingHidden()], { layout: 'pair', h }).node);
    frames(3);
    poseOf.mockImplementationOnce(() => {
      throw new Error('補間できない');
    });
    worker.reply({ type: 'drawn', gen: 1, seq: 1 });
    expect(h.onRenderFailed).toHaveBeenCalledTimes(1);
    expect(worker.draws()).toHaveLength(1);
  });
});

describe('品質の替えと後片付け', () => {
  it('Given 品質を 2 回替える / When 再描画する / Then Worker は 1 つのまま、新しい世代の init（新しい canvas・設定）を送る。次の送りで組み立てを載せ直す', async () => {
    const { node } = element([arrivingHidden()]);
    const view = render(node);
    workers[0]!.reply({ type: 'ready', gen: 1 });
    frames(3);
    workers[0]!.reply({ type: 'drawn', gen: 1, seq: 1 });
    expect((workers[0]!.draws()[0]!.message.builds as unknown[]).length).toBe(1);
    view.rerender(element([arrivingHidden()], { quality: 'crystal' }).node);
    await settle();
    view.rerender(element([arrivingHidden()], { quality: 'lite' }).node);
    await settle();
    expect(workers).toHaveLength(1);
    const inits = workers[0]!.inits().map((p) => ({ gen: p.message.gen, settings: p.message.settings }));
    expect(inits).toEqual([
      { gen: 1, settings: settingsOf(LOOKS.standard) },
      { gen: 2, settings: settingsOf(LOOKS.crystal) },
      { gen: 3, settings: settingsOf(LOOKS.lite) },
    ]);
    expect(log.filter((entry) => entry === 'transfer')).toHaveLength(3);
    expect(workers[0]!.terminated).toBe(false);
    // 前の世代の返事は捨て、新しい世代の ready の後に全部を載せ直す
    workers[0]!.reply({ type: 'presented', gen: 1, seq: 1 });
    workers[0]!.reply({ type: 'ready', gen: 3 });
    frames(3);
    const last = workers[0]!.draws().at(-1)!.message;
    expect(last.gen).toBe(3);
    expect((last.builds as unknown[]).length).toBe(1);
  });

  it('Given 描いている部品 / When アンマウントする / Then dispose を送って terminate する（1 度ずつ）', async () => {
    const { node } = element([arrivingHidden()]);
    const view = render(node);
    workers[0]!.reply({ type: 'ready', gen: 1 });
    view.unmount();
    await settle();
    expect(workers[0]!.posts.filter((p) => p.message.type === 'dispose')).toHaveLength(1);
    expect(log.filter((entry) => entry === 'terminate')).toHaveLength(1);
  });

  it('Given StrictMode / When 描いてアンマウントする / Then Worker は 1 つ・canvas を移すのは 1 度・init は 1 度。アンマウントで 1 度だけ片付ける', async () => {
    const { node } = element([arrivingHidden()]);
    const view = render(<StrictMode>{node}</StrictMode>);
    await settle();
    expect(workers).toHaveLength(1);
    expect(log.filter((entry) => entry === 'transfer')).toHaveLength(1);
    expect(workers[0]!.inits()).toHaveLength(1);
    expect(workers[0]!.terminated).toBe(false);
    view.unmount();
    await settle();
    expect(workers[0]!.posts.filter((p) => p.message.type === 'dispose')).toHaveLength(1);
    expect(log.filter((entry) => entry === 'terminate')).toHaveLength(1);
  });
});

describe('目の表記と書体は組で替わる（#914）', () => {
  /** 2D の canvas に描いた字と、その時の書体 */
  let painted: { text: string; font: string }[];
  let loads: (() => void)[];

  beforeEach(() => {
    painted = [];
    loads = [];
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => {
      const { ctx } = fakeContext();
      const fill = ctx.fillText.bind(ctx);
      ctx.fillText = (text, x, y) => {
        painted.push({ text, font: ctx.font });
        fill(text, x, y);
      };
      return ctx;
    }) as unknown as HTMLCanvasElement['getContext']);
    Object.defineProperty(document, 'fonts', { configurable: true, value: { load: () => new Promise<void>((resolve) => loads.push(resolve)) } });
  });
  afterEach(() => {
    Reflect.deleteProperty(document, 'fonts');
  });

  const fontArrives = async (): Promise<void> => {
    await act(async () => {
      loads.at(-1)!();
      await Promise.resolve();
    });
  };

  /** 送り・返事・画像を、落ち着くまで回す */
  async function drain(worker: FakeWorker): Promise<void> {
    for (let i = 0; i < 6; i++) {
      frames(2);
      for (const resolve of pendingBitmaps.splice(0)) resolve();
      await settle();
      const last = worker.draws().at(-1);
      if (last !== undefined) worker.reply({ type: 'drawn', gen: 1, seq: last.message.seq });
    }
  }

  const sentTexts = (posts: readonly Post[]): string[] =>
    posts.flatMap((post) => (post.message.builds as { labels: { perDie?: { text: string }[][] } }[]).flatMap((build) => (build.labels.perDie ?? []).flat().map((face) => face.text)));

  it('Given 数字で描いた盤 / When 漢数字を選び、書体がまだ届かない / Then 漢数字を 1 字も描かず・送らない。届いたら本文の書体で描いて送る', async () => {
    const tray = arriving();
    const { node } = element([tray]);
    const { container, rerender } = render(node);
    const worker = workers[0]!;
    await fontArrives();
    worker.reply({ type: 'ready', gen: 1 });
    await drain(worker);
    expect(rootOf(container).dataset.numerals).toBe('digits');
    expect(painted.length).toBeGreaterThan(0);
    const sent = worker.draws().length;
    painted = [];

    rerender(element([tray], { numerals: 'kanji' }).node);
    await drain(worker);

    expect(rootOf(container).dataset.numerals).toBe('digits');
    expect(painted).toEqual([]);
    expect(sentTexts(worker.draws().slice(sent)).filter((text) => !/^[0-9]+$/.test(text))).toEqual([]);

    await fontArrives();
    await drain(worker);

    expect(rootOf(container).dataset.numerals).toBe('kanji');
    expect(painted.length).toBeGreaterThan(0);
    expect(painted.every((p) => /^[一二三四五六]$/.test(p.text) && p.font.includes("'Zen'"))).toBe(true);
    const texts = sentTexts(worker.draws().slice(sent));
    expect(texts.length).toBeGreaterThan(0);
    expect(texts.every((text) => /^[一二三四五六]$/.test(text))).toBe(true);
    expect(workers).toHaveLength(1);
    expect(worker.inits()).toHaveLength(1);
  });
});
