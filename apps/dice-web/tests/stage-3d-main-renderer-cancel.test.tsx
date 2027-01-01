/**
 * 主スレッドで描くときの描画器の塊の読み込み（ADR 0044 決定 5）の途中で、部品が外れたとき。
 * 読み込みが済んだ後に描画器を作ると、誰も解かない描画器と WebGL の文脈が残る。外れた後は作らない。
 * 描画器は本物（`dice-renderer.ts`）で、three の `WebGLRenderer` だけを偽物にして、作られた数を数える。
 */
type Rtl = typeof import('@testing-library/react');
type UseRenderer = typeof import('../src/stage/use-dice-renderer');
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { settingsOf } from '../src/stage/quality-settings';
import type { StageTokens } from '../src/stage/stage-colors';

import type { RendererHandle } from '../src/stage/use-dice-renderer';
import { LOOKS } from './support/looks';

// 描画器の塊は 1 度読めたら覚える。「まだ覚えていない」を試験の並びに依らず作るため、試験ごとにモジュールを読み直す（React も同じ組で読み直す）
let rtl: Rtl;
let lib: UseRenderer;
const fake = vi.hoisted(() => ({ renderers: 0 }));

beforeEach(async () => {
  fake.renderers = 0;
  vi.resetModules();
  rtl = await import('@testing-library/react');
  lib = await import('../src/stage/use-dice-renderer');
});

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

const color = { css: '#112233', value: 0x112233 };
const tokens: StageTokens = {
  floor: color,
  wall: color,
  ink: color,
  outline: color,
  dice: { ruby: color, sapphire: color, emerald: color, amethyst: color, amber: color, clear: color },
  fontDisplay: 'serif',
  fontBody: 'serif',
};

function options() {
  return {
    surface: { canvas: document.createElement('canvas'), settings: settingsOf(LOOKS.standard) },
    tokens,
    size: { width: 100, height: 100 },
    handleRef: { current: null as RendererHandle | null },
    onContextLost: vi.fn(),
    onUnavailable: vi.fn(),
    onImportFailed: vi.fn(),
    requestFrame: vi.fn(),
  };
}

describe('主スレッドの描画器の塊の読み込み中に部品が外れる', () => {
  it('Given 塊を読み込み中（まだ覚えていない） / When 読み込みが済む前に外れる / Then 描画器を作らない', async () => {
    const stable = options();
    const view = rtl.renderHook(() => lib.useDiceRenderer(stable));
    view.unmount();
    // 読み込みが済むのを待つ（外れた後に済んでも、作らない）
    await lib.preloadDiceRenderer();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(fake.renderers).toBe(0);
    expect(stable.handleRef.current).toBeNull();
  });

  it('Given 塊を覚えた後 / When 部品が付く / Then 描画器を作り、外れるときに置き場を空にして解く（対照）', async () => {
    const stable = options();
    const view = rtl.renderHook(() => lib.useDiceRenderer(stable));
    await rtl.waitFor(() => expect(fake.renderers).toBe(1));
    expect(stable.handleRef.current).not.toBeNull();
    view.unmount();
    expect(stable.handleRef.current).toBeNull();
  });
});
