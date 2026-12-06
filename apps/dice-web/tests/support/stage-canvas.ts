// 舞台（3D）の試験の、偽の 2D コンテキスト（描いた文字を記録する）。jsdom は canvas の 2D を持たない。
import { vi } from 'vitest';
import type { AtlasContext } from '../../src/stage/face-atlas';

/** 描いた文字・下線・書体・地の塗り・円・字の縁取り（色と太さ）を記録する偽の 2D コンテキスト（幅は 1 字 10px） */
export function fakeContext() {
  const log = {
    fillText: [] as string[],
    strokeText: [] as string[],
    /** 字の縁取り（`strokeText` を呼んだ時点の色と太さ。呼んだ順） */
    strokeTexts: [] as { style: string; width: number }[],
    /** 字（`fillText`）を塗った色 */
    textFills: [] as string[],
    lines: 0,
    fonts: [] as string[],
    fillRect: 0,
    arcs: [] as { radius: number }[],
    fills: [] as string[],
  };
  const ctx: AtlasContext = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineJoin: 'miter',
    lineCap: 'butt',
    textAlign: 'start',
    textBaseline: 'alphabetic',
    get font(): string {
      return log.fonts.at(-1) ?? '';
    },
    set font(value: string) {
      log.fonts.push(value);
    },
    fillRect: () => void (log.fillRect += 1),
    fillText: (text) => {
      log.fillText.push(text);
      log.textFills.push(String(ctx.fillStyle));
    },
    strokeText: (text) => {
      log.strokeText.push(text);
      log.strokeTexts.push({ style: String(ctx.strokeStyle), width: ctx.lineWidth });
    },
    measureText: (text) => ({ width: text.length * 10 }),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: () => void (log.lines += 1),
    stroke: vi.fn(),
    arc: (_x, _y, radius) => void log.arcs.push({ radius }),
    fill: () => void log.fills.push(String(ctx.fillStyle)),
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    rotate: vi.fn(),
  };
  return { ctx, log };
}
