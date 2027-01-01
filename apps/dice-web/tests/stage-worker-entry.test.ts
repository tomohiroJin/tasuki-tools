// @vitest-environment jsdom
/**
 * 舞台の Worker の入口（`stage-worker.ts`。ADR 0044 決定 3）。薄い入口が、`self.onmessage` を処理へつなぎ、
 * 描き終えの合図（`presented`）を「`requestAnimationFrame` を 2 回待った後」に返すこと。
 *
 * 1 回だと、全件を並列に流した重い描画で、合図の直後に撮った絵が 1 コマ前のままのことがあった（E2E の止めた時計の 8D6。
 * 単体では描画のコマの実物は見えないので、「合図は 2 回目の rAF の後・`drawn` は rAF を待たない」だけを固定する）。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { settingsOf } from '../src/stage/quality-settings';
import type { StageTokens } from '../src/stage/stage-colors';

const fake = vi.hoisted(() => ({ created: 0 }));

vi.mock('../src/stage/dice-renderer', () => ({
  createDiceRenderer: vi.fn(() => {
    fake.created += 1;
    return { resize: vi.fn(), draw: vi.fn(), dispose: vi.fn() };
  }),
}));

class FakeOffscreenCanvas {
  addEventListener(): void {}
  removeEventListener(): void {}
}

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

let posted: { type: string; seq?: number }[];
let frameQueue: (() => void)[];

/** 溜めた rAF を 1 コマぶん流す（流している間に増えたぶんは次のコマ） */
function runFrame(): void {
  const callbacks = frameQueue.splice(0);
  for (const callback of callbacks) callback();
}

beforeEach(async () => {
  posted = [];
  frameQueue = [];
  fake.created = 0;
  vi.resetModules();
  vi.stubGlobal('OffscreenCanvas', FakeOffscreenCanvas);
  vi.stubGlobal('ImageBitmap', class {});
  vi.stubGlobal('postMessage', (message: { type: string; seq?: number }) => posted.push(message));
  vi.stubGlobal('requestAnimationFrame', (callback: () => void) => frameQueue.push(callback));
  await import('../src/stage/stage-worker');
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const send = (data: unknown): void => {
  (globalThis as unknown as { onmessage: (event: { data: unknown }) => void }).onmessage({ data });
};

describe('stage-worker.ts（入口）', () => {
  it('Given init と draw を受けた / When 描く / Then drawn は rAF を待たずに返り、presented は rAF を 2 回待った後に返る', () => {
    send({ type: 'init', gen: 1, canvas: new FakeOffscreenCanvas(), settings: settingsOf({ material: 'standard', lite: false }), tokens, size: { width: 300, height: 200, pixelRatio: 1 } });
    expect(fake.created, '描画器を作った').toBe(1);
    expect(posted.map((m) => m.type)).toEqual(['ready']);

    send({ type: 'draw', gen: 1, seq: 1, frames: [], rects: [], builds: [], atlases: [] });
    expect(posted.map((m) => m.type), 'drawn は描いた同じタスクで返る').toEqual(['ready', 'drawn']);
    expect(frameQueue, 'rAF を 1 つ待っている').toHaveLength(1);

    runFrame();
    expect(posted.map((m) => m.type), '1 コマ目では合図を返さない').toEqual(['ready', 'drawn']);
    expect(frameQueue, 'もう 1 コマ待つ').toHaveLength(1);

    runFrame();
    expect(posted.map((m) => m.type), '2 コマ目で presented').toEqual(['ready', 'drawn', 'presented']);
    expect(posted.at(-1)?.seq).toBe(1);
  });

  it('Given 契約に合わない通信 / When 受ける / Then failed を返す（入口が処理へつないでいる）', () => {
    send({ nope: true });
    expect(posted.map((m) => m.type)).toEqual(['failed']);
  });
});
