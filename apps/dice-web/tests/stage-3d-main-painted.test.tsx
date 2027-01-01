/**
 * 主スレッドで描く道の `data-painted`（ADR 0044 決定 3）。描画器（動的 import の塊）がまだ無いあいだは、canvas は空のまま。
 * そのあいだに `data-painted="true"` になると、撮る側（E2E の `expectPainted`）が空の盤を撮る。
 * 描画器の塊を先読みしない別ファイルで見る（`stage-3d-worker.test.tsx` は先読みするので、この壊れ方が見えない）。
 */
type Rtl = typeof import('@testing-library/react');
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
type Stage = typeof import('../src/stage/DiceStage3D');
import type { StageTray } from '../src/stage/types';
import { fakeContext } from './support/stage-canvas';
import { stageTray } from './support/stage-states';

// 描画器の塊は 1 度読めたら覚える（`use-dice-renderer` の `loaded`）。「まだ読めていない」を試験の並びに依らず作るため、試験ごとにモジュールを読み直す
// （React も同じ組で読み直すので、@testing-library/react と部品は読み直した後に動的に取る）
let rtl: Rtl;
let DiceStage3D: Stage['default'];
const fake = vi.hoisted(() => ({ renderers: 0 }));

vi.mock('three', async (importOriginal) => {
  const actual = await importOriginal<typeof import('three')>();
  class FakeRenderer {
    autoClear = true;
    shadowMap = { enabled: false };
    constructor() {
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

let queue: Map<number, FrameRequestCallback>;

/** 偽の予約を流す */
function frames(count: number): void {
  for (let i = 0; i < count; i++) {
    const first = [...queue.entries()][0];
    if (first === undefined) return;
    queue.delete(first[0]);
    rtl.act(() => first[1](0));
  }
}

beforeEach(async () => {
  vi.resetModules();
  rtl = await import('@testing-library/react');
  DiceStage3D = (await import('../src/stage/DiceStage3D')).default;
  queue = new Map();
  fake.renderers = 0;
  let next = 1;
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    queue.set(next, cb);
    return next++;
  });
  vi.stubGlobal('cancelAnimationFrame', (handle: number) => queue.delete(handle));
  vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: (name: string) => TOKENS[name] ?? '', fontSize: '16px' }));
  // Worker で描けない端末（主スレッドで描く道）
  Reflect.deleteProperty(HTMLCanvasElement.prototype, 'transferControlToOffscreen');
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ width: 800, height: 600, x: 0, y: 0, top: 0, left: 0, right: 800, bottom: 600, toJSON: () => ({}) });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => fakeContext().ctx) as unknown as HTMLCanvasElement['getContext']);
});

afterEach(() => {
  rtl.cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** 止まる間際（置いた状態）で来る盤。選ぶ計算が要らず、1 回の tick で姿が組める */
const arriving = (): StageTray => stageTray({ durationMs: 1000, elapsedMs: 950 });

function stage(trays: readonly StageTray[]) {
  return (
    <DiceStage3D
      trays={trays}
      quality={{ material: 'standard', lite: false }}
      layout="single"
      numerals="digits"
      onContextLost={vi.fn()}
      onLabelFailed={vi.fn()}
      onRenderFailed={vi.fn()}
      onRendererUnavailable={vi.fn()}
    />
  );
}

const rootOf = (container: HTMLElement): HTMLElement => container.querySelector('.dice-stage3d') as HTMLElement;

describe('主スレッドの道の data-painted', () => {
  it('Given 描画器の塊がまだ読めていない / When 描くループが回る / Then 描画器が無いあいだは data-painted は false のまま（空の盤を描けたことにしない）', () => {
    const { container } = rtl.render(stage([arriving()]));
    expect(rootOf(container).dataset.renderer).toBe('main');
    frames(3);
    expect(fake.renderers, '描画器はまだ無い').toBe(0);
    expect(rootOf(container).dataset.painted).toBe('false');
  });

  it('Given 描画器の塊が読めた / When 描くループが回る / Then 描いた後に data-painted が true になる（対照）', async () => {
    const { container } = rtl.render(stage([arriving()]));
    await rtl.waitFor(() => expect(fake.renderers).toBe(1));
    frames(3);
    expect(rootOf(container).dataset.painted).toBe('true');
  });
});
