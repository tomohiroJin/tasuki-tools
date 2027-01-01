/**
 * 主スレッドで描くときの描画器の塊（`dice-renderer.ts`）の読み込み（ADR 0044 決定 5）。動的 import が失敗したら数字の盤へ（`onImportFailed`）。
 * 描画器の塊は 1 度読めたら覚える（`preloadDiceRenderer`）ので、読み込みの失敗はこのファイルで 1 度も読めない形で見る。
 */
import { renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { settingsOf } from '../src/stage/quality-settings';
import type { StageTokens } from '../src/stage/stage-colors';
import { useDiceRenderer, type RendererHandle } from '../src/stage/use-dice-renderer';
import { LOOKS } from './support/looks';

vi.mock('../src/stage/dice-renderer', () => {
  throw new Error('描画器の塊が配り直しで消えた');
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

describe('主スレッドの描画器の塊が読めない', () => {
  it('Given 動的 import が reject / When 描画器を作ろうとする / Then onImportFailed を 1 度呼び、描画器の置き場は空のまま', async () => {
    const handleRef = { current: null as RendererHandle | null };
    const options = {
      surface: { canvas: document.createElement('canvas'), settings: settingsOf(LOOKS.standard) },
      tokens,
      size: { width: 100, height: 100 },
      handleRef,
      onContextLost: vi.fn(),
      onUnavailable: vi.fn(),
      onImportFailed: vi.fn(),
      requestFrame: vi.fn(),
    };
    renderHook(() => useDiceRenderer(options));
    await waitFor(() => expect(options.onImportFailed).toHaveBeenCalledTimes(1));
    expect(options.onUnavailable).not.toHaveBeenCalled();
    expect(handleRef.current).toBeNull();
  });

  it('Given 読み込みの途中で部品が外れる / When reject が届く / Then 何も知らせない', async () => {
    const options = {
      surface: { canvas: document.createElement('canvas'), settings: settingsOf(LOOKS.standard) },
      tokens,
      size: { width: 100, height: 100 },
      handleRef: { current: null as RendererHandle | null },
      onContextLost: vi.fn(),
      onUnavailable: vi.fn(),
      onImportFailed: vi.fn(),
      requestFrame: vi.fn(),
    };
    const view = renderHook(() => useDiceRenderer(options));
    view.unmount();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(options.onImportFailed).not.toHaveBeenCalled();
  });
});
