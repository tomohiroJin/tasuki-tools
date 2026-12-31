/**
 * Worker で描く道の描画器の取っ手（`useOffscreenStage` が `handleRef` に置くもの）の `draw` の返り値（ADR 0044 決定 3）。
 * `draw` は「描けたか」を返す。止めた Worker（主スレッドへ倒れた後・外れた後）の取っ手は、描けなかったと返す。
 * 倒れた直後は、予約済みの描くループが片付けより先に走りうる（取っ手はまだ `handleRef` に残っている）。そのとき `true` を返すと、
 * 主スレッドの道が空の canvas を描けたことにする（`data-painted` が偽の true になる）。
 */
import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { settingsOf } from '../src/stage/quality-settings';
import type { StageTokens } from '../src/stage/stage-colors';
import type { RendererHandle } from '../src/stage/use-dice-renderer';
import { useOffscreenStage } from '../src/stage/use-offscreen-stage';

const color = { css: '#112233', value: 0x112233 };
const tokens: StageTokens = {
  floor: color,
  wall: color,
  ink: color,
  outline: color,
  dice: { ruby: color, sapphire: color, emerald: color, amethyst: color, amber: color, clear: color },
  fontDisplay: 'serif',
};

class FakeWorker {
  terminated = false;
  private readonly listeners = new Map<string, Set<(event: unknown) => void>>();
  postMessage(): void {}
  terminate(): void {
    this.terminated = true;
  }
  addEventListener(type: string, listener: (event: unknown) => void): void {
    const set = this.listeners.get(type) ?? new Set();
    set.add(listener);
    this.listeners.set(type, set);
  }
  removeEventListener(type: string, listener: (event: unknown) => void): void {
    this.listeners.get(type)?.delete(listener);
  }
  emit(type: string, data: unknown = {}): void {
    for (const listener of [...(this.listeners.get(type) ?? [])]) listener(data);
  }
}

let workers: FakeWorker[];

beforeEach(() => {
  workers = [];
  Object.defineProperty(HTMLCanvasElement.prototype, 'transferControlToOffscreen', { configurable: true, writable: true, value: () => ({}) });
});

afterEach(() => {
  Reflect.deleteProperty(HTMLCanvasElement.prototype, 'transferControlToOffscreen');
});

function mount() {
  const handleRef = { current: null as RendererHandle | null };
  const onFallbackToMain = vi.fn();
  const view = renderHook(() =>
    useOffscreenStage({
      enabled: true,
      createWorker: () => {
        const worker = new FakeWorker();
        workers.push(worker);
        return worker as unknown as Worker;
      },
      surface: { canvas: document.createElement('canvas'), settings: settingsOf({ material: 'standard', lite: false }) },
      tokens,
      size: { width: 100, height: 100 },
      handleRef,
      faces: null,
      composeNow: () => [],
      requestFrame: vi.fn(),
      onFallbackToMain,
      onContextLost: vi.fn(),
      onRenderFailed: vi.fn(),
      onPainted: vi.fn(),
    }),
  );
  return { handleRef, onFallbackToMain, view };
}

describe('Worker の取っ手の draw の返り値', () => {
  it('Given 起こした Worker / When draw する / Then 描けた（true）', () => {
    const { handleRef } = mount();
    expect(handleRef.current).not.toBeNull();
    expect(handleRef.current!.draw([], [])).toBe(true);
  });

  it('Given 主スレッドへ倒れた（Worker を止めた）が、取っ手はまだ handleRef に残っている / When draw する / Then 描けなかった（false）', () => {
    const { handleRef, onFallbackToMain } = mount();
    const handle = handleRef.current!;
    workers[0]!.emit('error');
    expect(onFallbackToMain).toHaveBeenCalledTimes(1);
    expect(workers[0]!.terminated).toBe(true);
    // 倒れた直後: 片付け（passive effect）が走る前は、取っ手は置き場に残っている
    expect(handleRef.current).toBe(handle);
    expect(handle.draw([], [])).toBe(false);
  });

  it('Given 外れた（アンマウント） / When 残っていた取っ手に draw する / Then 描けなかった（false）', async () => {
    const { handleRef, view } = mount();
    const handle = handleRef.current!;
    view.unmount();
    await Promise.resolve();
    expect(handle.draw([], [])).toBe(false);
  });
});
