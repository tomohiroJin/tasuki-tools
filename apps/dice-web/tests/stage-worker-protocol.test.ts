/**
 * 主スレッド ⇄ Worker の通信の契約（ADR 0044 決定 4・原則 IV）。受ける側は `v.safeParse` で検める。
 * jsdom には `OffscreenCanvas`・`ImageBitmap` が無いので、型の有無を見る契約には偽の組み立てを渡す。
 */
import * as v from 'valibot';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RenderSettings } from '../src/stage/quality-settings';
import type { StageTokens } from '../src/stage/stage-colors';
import type { TrayDraw } from '../src/stage/stage-scene';
import { HostToWorkerSchema, WorkerToHostSchema, type DrawMessage, type HostToWorker, type InitMessage, type WorkerToHost } from '../src/stage/worker-protocol';

class FakeOffscreenCanvas {}
class FakeImageBitmap {}

const color = { css: '#112233', value: 0x112233 };
const tokens = {
  floor: color,
  wall: color,
  ink: color,
  outline: color,
  dice: { ruby: color, sapphire: color, emerald: color, amethyst: color, amber: color, clear: color },
  fontDisplay: 'Fraunces, serif',
  fontBody: 'Zen, serif',
};
const settings = { antialias: true, maxPixelRatio: 2, shadows: true, transmission: true, material: 'standard', plate: false, blobShadow: false, labelPx: 256 };

function validDraw(): unknown {
  return {
    type: 'draw',
    gen: 1,
    seq: 3,
    frames: [
      { key: 'a', slot: 0, board: { width: 16, depth: 12 }, pose: new Float32Array(14) },
      { key: 'b', slot: 1, board: { width: 16, depth: 12 }, pose: null },
    ],
    rects: [{ slot: 0, x: 0, y: 0, width: 100, height: 80 }],
    builds: [
      {
        key: 'a',
        physical: [{ kind: 'd6', source: 0, role: 'single' }],
        colors: ['ruby'],
        labels: { kind: 'labels', perDie: [[{ text: '3', underline: false }]] },
      },
    ],
    atlases: [{ key: 'd6|#112233|3|256|face', bitmap: new FakeImageBitmap() }],
  };
}

beforeEach(() => {
  vi.stubGlobal('OffscreenCanvas', FakeOffscreenCanvas);
  vi.stubGlobal('ImageBitmap', FakeImageBitmap);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('主スレッド → Worker', () => {
  it('Given 盤 2 つ・姿つき・載せ物つきの draw / When 検める / Then 通る', () => {
    expect(v.safeParse(HostToWorkerSchema, validDraw()).success).toBe(true);
  });

  it('Given 正しい init・resize・dispose / When 検める / Then 通る', () => {
    const init = { type: 'init', gen: 1, canvas: new FakeOffscreenCanvas(), settings, tokens, size: { width: 300, height: 200, pixelRatio: 2 } };
    expect(v.safeParse(HostToWorkerSchema, init).success).toBe(true);
    expect(v.safeParse(HostToWorkerSchema, { type: 'resize', gen: 1, width: 1, height: 2, pixelRatio: 1 }).success).toBe(true);
    expect(v.safeParse(HostToWorkerSchema, { type: 'dispose' }).success).toBe(true);
  });

  it('Given pose が Float32Array でない / When 検める / Then 落ちる', () => {
    const bad = validDraw() as { frames: { pose: unknown }[] };
    bad.frames[0]!.pose = [0, 1, 2];
    expect(v.safeParse(HostToWorkerSchema, bad).success).toBe(false);
  });

  it('Given 知らない type・seq や gen が数でない・slot が 0〜3 の外 / When 検める / Then 落ちる', () => {
    expect(v.safeParse(HostToWorkerSchema, { type: 'nope' }).success).toBe(false);
    expect(v.safeParse(HostToWorkerSchema, { ...(validDraw() as object), seq: '3' }).success).toBe(false);
    expect(v.safeParse(HostToWorkerSchema, { ...(validDraw() as object), gen: undefined }).success).toBe(false);
    const bad = validDraw() as { frames: { slot: number }[] };
    bad.frames[0]!.slot = 4;
    expect(v.safeParse(HostToWorkerSchema, bad).success).toBe(false);
  });

  it('Given canvas が OffscreenCanvas でない init / When 検める / Then 落ちる', () => {
    const init = { type: 'init', gen: 1, canvas: {}, settings, tokens, size: { width: 3, height: 2, pixelRatio: 1 } };
    expect(v.safeParse(HostToWorkerSchema, init).success).toBe(false);
  });

  it('Given atlases の bitmap が ImageBitmap でない / When 検める / Then 落ちる', () => {
    const bad = validDraw() as { atlases: { bitmap: unknown }[] };
    bad.atlases[0]!.bitmap = {};
    expect(v.safeParse(HostToWorkerSchema, bad).success).toBe(false);
  });

  it('Given 組み立ての labels が failed・知らない色・知らない形 / When 検める / Then 落ちる（failed は送らない）', () => {
    const failed = validDraw() as { builds: { labels: unknown }[] };
    failed.builds[0]!.labels = { kind: 'failed' };
    expect(v.safeParse(HostToWorkerSchema, failed).success).toBe(false);
    const colorBad = validDraw() as { builds: { colors: unknown }[] };
    colorBad.builds[0]!.colors = ['purple'];
    expect(v.safeParse(HostToWorkerSchema, colorBad).success).toBe(false);
    const kindBad = validDraw() as { builds: { physical: { kind: string }[] }[] };
    kindBad.builds[0]!.physical[0]!.kind = 'd7';
    expect(v.safeParse(HostToWorkerSchema, kindBad).success).toBe(false);
  });
});

describe('Worker → 主スレッド', () => {
  it('Given 6 つの返事 / When 検める / Then 通る', () => {
    for (const message of [
      { type: 'ready', gen: 1 },
      { type: 'unavailable', gen: 1 },
      { type: 'drawn', gen: 1, seq: 2 },
      { type: 'presented', gen: 1, seq: 2 },
      { type: 'contextLost', gen: 1 },
      { type: 'failed', gen: 1 },
    ]) {
      expect(v.safeParse(WorkerToHostSchema, message).success, message.type).toBe(true);
    }
  });

  it('Given gen が無い・seq が無い drawn・知らない type / When 検める / Then 落ちる', () => {
    expect(v.safeParse(WorkerToHostSchema, { type: 'ready' }).success).toBe(false);
    expect(v.safeParse(WorkerToHostSchema, { type: 'drawn', gen: 1 }).success).toBe(false);
    expect(v.safeParse(WorkerToHostSchema, { type: 'hello', gen: 1 }).success).toBe(false);
  });
});

describe('型の食い違い（コンパイルが落ちる）', () => {
  it('Given 契約から導いた型 / When 既存の型へ代入する / Then 食い違わない', () => {
    // 実行はしない（型の検査だけ。食い違うと `pnpm typecheck` が落ちる）
    const typeChecks = (init: InitMessage, draw: DrawMessage, settingsIn: RenderSettings, tokensIn: StageTokens, frameIn: Pick<TrayDraw, 'key' | 'slot' | 'board' | 'pose'>): void => {
      const asSettings: RenderSettings = init.settings;
      const asTokens: StageTokens = init.tokens;
      const back: InitMessage['settings'] = settingsIn;
      const backTokens: InitMessage['tokens'] = tokensIn;
      // 盤の 1 枚ぶん（`TrayDraw` から組み立ての中身と atlasFor を除いたもの）は、そのまま送れる形
      const frame: Pick<TrayDraw, 'key' | 'slot' | 'board' | 'pose'> = draw.frames[0] as DrawMessage['frames'][number];
      const sendable: DrawMessage['frames'][number] = frameIn;
      void [asSettings, asTokens, back, backTokens, frame, sendable];
    };
    const messages: HostToWorker[] = [];
    const replies: WorkerToHost[] = [];
    expect([typeChecks, messages, replies].length).toBe(3);
  });
});
