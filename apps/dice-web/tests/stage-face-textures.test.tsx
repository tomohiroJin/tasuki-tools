/**
 * 面の数字のテクスチャ（#725 3D の Task 6）。偽の `document.fonts.load` と偽の 2D コンテキストで、
 * 書体を待つ上限（800ms）・**後から書体が届いても描き直さない**（止まった後に見た目を変えない。U6）・描く内容を見る。
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DICE_COLORS } from '@tasuki/dice-core';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { atlasKeyOf, drawAtlas, type AtlasContext, type AtlasStyle } from '../src/stage/face-atlas';
import { faceCells } from '../src/stage/face-uv';
import type { DiceNumerals } from '../src/stage/types';
import type { FaceText } from '../src/stage/face-labels';
import { DIE_COLOR_TOKENS, contrastRatio, parseTokenColor } from '../src/stage/stage-colors';
import type { StageTokens } from '../src/stage/stage-colors';
import { atlasBitmapOf, createFaceTextureStore, fontFallback, useDisplayFont, useFaceTextures, FONT_WAIT_MS } from '../src/stage/use-face-textures';
import { fakeContext } from './support/stage-canvas';

const DISPLAY = "'Fraunces', 'Zen Kaku Gothic New', serif";
const STYLE: AtlasStyle = { background: '#c65f45', ink: '#f5efdd', outline: '#26231c', fontFamily: DISPLAY };

const texts = (values: readonly string[]): FaceText[] => values.map((text) => ({ text, underline: text === '6' || text === '9' }));

describe('fontFallback', () => {
  it('Given 3 つの並び / When 次の書体 / Then 先頭を除く', () => {
    expect(fontFallback(DISPLAY)).toBe("'Zen Kaku Gothic New', serif");
  });

  it('Given 1 つだけの並び / When 次の書体 / Then serif', () => {
    expect(fontFallback("'Fraunces'")).toBe('serif');
  });
});

describe('useDisplayFont', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    Reflect.deleteProperty(document, 'fonts');
  });

  const stubFonts = (load: () => Promise<unknown>): void => {
    Object.defineProperty(document, 'fonts', { configurable: true, value: { load } });
  };

  it('Given load が 800ms を過ぎても終わらない / When 待つ / Then 代わりの書体に決まり、後から load が終わっても変わらない', async () => {
    let finish: () => void = () => undefined;
    stubFonts(() => new Promise<void>((resolve) => (finish = resolve)));
    const { result } = renderHook(() => useDisplayFont(DISPLAY));
    expect(result.current).toBeNull();
    act(() => {
      vi.advanceTimersByTime(FONT_WAIT_MS - 1);
    });
    expect(result.current).toBeNull();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(result.current).toBe(fontFallback(DISPLAY));
    await act(async () => {
      finish();
      await Promise.resolve();
    });
    expect(result.current).toBe(fontFallback(DISPLAY));
  });

  it('Given load が速く終わる / When 待つ / Then そのままの並びに決まる', async () => {
    stubFonts(() => Promise.resolve([]));
    const { result } = renderHook(() => useDisplayFont(DISPLAY));
    await act(async () => {
      await Promise.resolve();
    });
    expect(result.current).toBe(DISPLAY);
  });

  it('Given load が失敗する / When 待つ / Then 代わりの書体に決まる', async () => {
    stubFonts(() => Promise.reject(new Error('読めない')));
    const { result } = renderHook(() => useDisplayFont(DISPLAY));
    await act(async () => {
      await Promise.resolve();
    });
    expect(result.current).toBe(fontFallback(DISPLAY));
  });

  it('Given load が投げる / When 待つ / Then 代わりの書体に決まる', () => {
    stubFonts(() => {
      throw new Error('不正な書体');
    });
    const { result } = renderHook(() => useDisplayFont(DISPLAY));
    expect(result.current).toBe(fontFallback(DISPLAY));
  });

  it('Given FontFaceSet が無い環境 / When 待つ / Then そのままの並び（待たない）', () => {
    const { result } = renderHook(() => useDisplayFont(DISPLAY));
    expect(result.current).toBe(DISPLAY);
  });

  it('Given 書体がまだ読めていない（null） / When 待つ / Then 決めない', () => {
    const { result } = renderHook(() => useDisplayFont(null));
    expect(result.current).toBeNull();
  });
});

describe('atlasBitmapOf（Worker へ送る格子の画像）', () => {
  it('Given 格子の canvas / When 画像にする / Then 向きを上下反転・アルファを掛け直さない選択で作る（three は ImageBitmap に flipY・premultiplyAlpha を当てないため）', async () => {
    const canvas = {} as HTMLCanvasElement;
    const bitmap = {} as ImageBitmap;
    const create = vi.fn(() => Promise.resolve(bitmap));
    await expect(atlasBitmapOf(canvas, create)).resolves.toBe(bitmap);
    expect(create).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledWith(canvas, { imageOrientation: 'flipY', premultiplyAlpha: 'none' });
  });
});

describe('createFaceTextureStore', () => {
  const COLOR = { css: '#c65f45', value: 0xc65f45 };
  const deps = (ctx: AtlasContext | null) => ({
    createCanvas: vi.fn(() => ({ width: 0, height: 0, getContext: () => ctx }) as unknown as HTMLCanvasElement),
    tokens: { ink: { css: '#f5efdd', value: 0xf5efdd }, outline: { css: '#26231c', value: 0x26231c } },
    fontFamily: fontFallback(DISPLAY),
    cellPx: 128,
    numerals: 'digits' as const,
  });

  it('Given 同じ形・字・色 / When 2 回引く / Then 同じテクスチャで、描くのは 1 度だけ（後から描き直さない）', () => {
    const { ctx, log } = fakeContext();
    const store = createFaceTextureStore(deps(ctx));
    const faces = texts(['1', '2', '3', '4', '5', '6']);
    const a = store.atlasFor('d6', faces, COLOR);
    const drawn = log.fillText.length;
    const b = store.atlasFor('d6', faces, COLOR);
    expect(b).toBe(a);
    expect(log.fillText).toHaveLength(drawn);
    expect(drawn).toBe(6);
  });

  it('Given 字が違う・色が違う / When 引く / Then 別のテクスチャ', () => {
    const { ctx } = fakeContext();
    const store = createFaceTextureStore(deps(ctx));
    const a = store.atlasFor('d6', texts(['1', '2', '3', '4', '5', '6']), COLOR);
    expect(store.atlasFor('d6', texts(['6', '5', '4', '3', '2', '1']), COLOR)).not.toBe(a);
    expect(store.atlasFor('d6', texts(['1', '2', '3', '4', '5', '6']), { css: '#4a7fe0', value: 0x4a7fe0 })).not.toBe(a);
  });

  it('Given 格子の 2D の canvas を引く / When 同じ形・字・色を 2 回 / Then 同じ canvas・鍵は atlasKeyOf（マスの大きさ・札かどうかを含む）で、描くのは 1 度だけ', () => {
    const { ctx, log } = fakeContext();
    const store = createFaceTextureStore({ ...deps(ctx), plate: true });
    const faces = texts(['1', '2', '3', '4', '5', '6']);
    const a = store.canvasFor('d6', faces, COLOR);
    const b = store.canvasFor('d6', faces, COLOR);
    expect(b.canvas).toBe(a.canvas);
    expect(log.fillText).toHaveLength(6);
    expect(a.key).toBe(atlasKeyOf({ kind: 'd6', texts: faces, color: COLOR, cellPx: 128, plate: true }));
    const other = createFaceTextureStore({ ...deps(fakeContext().ctx), cellPx: 256 }).canvasFor('d6', faces, COLOR);
    expect(other.key).not.toBe(a.key);
  });

  it('Given 解く / When dispose を 2 回 / Then 持っていた全部が 1 回ずつ解かれる', () => {
    const { ctx } = fakeContext();
    const store = createFaceTextureStore(deps(ctx));
    const a = store.atlasFor('d6', texts(['1', '2', '3', '4', '5', '6']), COLOR);
    const b = store.atlasFor('d4', texts(['1', '2', '3', '4']), COLOR);
    const spyA = vi.spyOn(a, 'dispose');
    const spyB = vi.spyOn(b, 'dispose');
    store.dispose();
    store.dispose();
    expect(spyA).toHaveBeenCalledTimes(1);
    expect(spyB).toHaveBeenCalledTimes(1);
  });

  /** 描いた面の地・字・縁の色（描く関数を呼んだ時点の様式を拾う） */
  function paintedColors(cellPx: number, color: { css: string; value: number }): { face: number; ink: number; outline: number } {
    const { ctx } = fakeContext();
    const seen: Record<string, string> = {};
    ctx.fillRect = () => void (seen.face = String(ctx.fillStyle));
    ctx.fillText = () => void (seen.ink = String(ctx.fillStyle));
    ctx.strokeText = () => void (seen.outline = String(ctx.strokeStyle));
    const store = createFaceTextureStore({ ...deps(ctx), cellPx });
    store.atlasFor('d20', texts(['1', '6', '9', '20']), color);
    const num = (css: string | undefined): number => parseTokenColor(css ?? '') as number;
    return { face: num(seen.face), ink: num(seen.ink), outline: num(seen.outline) };
  }

  const PALETTE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../packages/ui/src/tokens/palette.css');
  const paletteValue = (token: string): number => {
    const match = new RegExp('^\\s*' + token + ':\\s*([^;]+);', 'm').exec(readFileSync(PALETTE, 'utf8'));
    return parseTokenColor((match as RegExpExecArray)[1] as string) as number;
  };

  it.each([256, 128] as const)(
    'Given クリスタル版・軽量版（マス %i px）で、palette.css の全部の宝石の色 / When 数字を描く / Then 描いた地と字のコントラスト比が 4.5 以上で、縁は字と反対',
    (cellPx) => {
      const ivory = paletteValue('--ivory');
      const coal = paletteValue('--coal');
      for (const name of DICE_COLORS) {
        const value = paletteValue(DIE_COLOR_TOKENS[name]);
        const painted = paintedColors(cellPx, { css: '#' + value.toString(16).padStart(6, '0'), value });
        expect(contrastRatio(painted.face, painted.ink), name + ' の字と地').toBeGreaterThanOrEqual(4.5);
        expect([ivory, coal]).toContain(painted.ink);
        expect(painted.outline).toBe(painted.ink === ivory ? coal : ivory);
      }
    },
  );

  it('Given クリスタル（札）で、palette.css の全部の宝石の色 / When 数字を描く / Then 字は象牙・縁は暗い色の濃い縁取り（コントラスト比 4.5 以上）で、地も下地の円も塗らない', () => {
    const ivory = paletteValue('--ivory');
    const coal = paletteValue('--coal');
    // 字（象牙）と縁（暗い色）の組はダイスの色に依らない。色のループの外で 1 度だけ見る
    expect(contrastRatio(ivory, coal)).toBeGreaterThanOrEqual(4.5);
    for (const name of DICE_COLORS) {
      const value = paletteValue(DIE_COLOR_TOKENS[name]);
      const { ctx, log } = fakeContext();
      const store = createFaceTextureStore({ ...deps(ctx), plate: true });
      store.atlasFor('d6', texts(['1', '2', '3', '4', '5', '6']), { css: '#' + value.toString(16).padStart(6, '0'), value });
      expect(log.fillRect, name + ' の地は塗らない（透明）').toBe(0);
      // ダイスの色（ガラス越しの色）に関わらず、字は象牙で固定する（地の色に合わせて字の明暗を変えない）
      expect(new Set(log.textFills.map((c) => parseTokenColor(c))), name + ' の字は象牙').toEqual(new Set([ivory]));
      // 縁取りは試作と同じく、字ごとに 1 回の濃い縁（不透明な `--coal`）。にじみは描かない
      expect(log.strokeTexts, name + ' の縁取りは字ごとに 1 回').toHaveLength(6);
      for (const s of log.strokeTexts) expect(parseTokenColor(s.style), name + ' の濃い縁').toBe(coal);
    }
  });

  it('Given 札で暗い字を頼む / When 数字を描く / Then 字は暗い色・縁は象牙で、象牙の字とは別の canvas', () => {
    const { ctx, log } = fakeContext();
    const store = createFaceTextureStore({ ...deps(ctx), plate: true });
    const faces = texts(['1', '2', '3', '4', '5', '6']);
    const dark = store.canvasFor('d6', faces, COLOR, 'dark');
    expect(new Set(log.textFills.map((c) => parseTokenColor(c)))).toEqual(new Set([paletteValue('--coal')]));
    expect(new Set(log.strokeTexts.map((s) => parseTokenColor(s.style)))).toEqual(new Set([paletteValue('--ivory')]));
    expect(store.canvasFor('d6', faces, COLOR).key).not.toBe(dark.key);
  });

  it('Given 札で縁なしの字を頼む / When 数字を描く / Then 字は暗い色で、縁も下線の縁も描かず、縁のある字とは別の canvas', () => {
    const { ctx, log } = fakeContext();
    const store = createFaceTextureStore({ ...deps(ctx), plate: true });
    const faces = texts(['1', '2', '3', '4', '5', '6']);
    const bare = store.canvasFor('d6', faces, COLOR, 'bare');
    expect(new Set(log.textFills.map((c) => parseTokenColor(c)))).toEqual(new Set([paletteValue('--coal')]));
    expect(log.strokeTexts).toEqual([]);
    expect(log.lines, '6 の下線は字の 1 本だけ').toBe(1);
    expect(store.canvasFor('d6', faces, COLOR, 'dark').key).not.toBe(bare.key);
  });

  it('Given 2D の描画面が作れない / When 引く / Then 投げる（親が数字の盤へ戻す）', () => {
    const store = createFaceTextureStore(deps(null));
    expect(() => store.atlasFor('d6', texts(['1', '2', '3', '4', '5', '6']), COLOR)).toThrow();
  });
});

describe('drawAtlas', () => {
  it('Given d6 の字 / When 描く / Then 面ごとに 1 つ、字の縁と字を描き、下線は 6 だけ', () => {
    const { ctx, log } = fakeContext();
    drawAtlas(ctx, 'd6', texts(['1', '2', '3', '4', '5', '6']), 128, STYLE);
    expect(log.fillText).toEqual(['1', '2', '3', '4', '5', '6']);
    expect(log.strokeText).toEqual(log.fillText);
    // 下線 = 縁と字の 2 本
    expect(log.lines).toBe(2);
  });

  it('Given d20 の 16 と 19 / When 描く / Then 下線は付かない（1 桁の 6 と 9 だけ）', () => {
    const { ctx, log } = fakeContext();
    drawAtlas(ctx, 'd20', texts(Array.from({ length: 20 }, (_, i) => String(i + 1)).map((t) => t)).map((t) => ({ ...t, underline: false })), 128, STYLE);
    expect(log.lines).toBe(0);
    expect(log.fillText).toContain('16');
    expect(log.fillText).toContain('19');
  });

  it('Given D4 / When 描く / Then 4 つの面の 3 つの角に、その角の頂点の字を描く（12 個）', () => {
    const { ctx, log } = fakeContext();
    drawAtlas(ctx, 'd4', texts(['1', '2', '3', '4']), 128, STYLE);
    expect(log.fillText).toHaveLength(12);
    // どの面にも、自分の向かいの頂点の字は無い（面 i は頂点 i の向かい）ので、4 つの字がそれぞれ 3 回
    for (const label of ['1', '2', '3', '4']) expect(log.fillText.filter((t) => t === label)).toHaveLength(3);
  });

  it('Given 札の指定なし / When 描く / Then 地を 1 度塗り、札の円は描かない（ふつう・軽いは今までどおり）', () => {
    const { ctx, log } = fakeContext();
    drawAtlas(ctx, 'd6', texts(['1', '2', '3', '4', '5', '6']), 128, STYLE);
    expect(log.fillRect).toBe(1);
  });

  it('Given 札を指定 / When 描く / Then 地も下地の円も塗らず、字ごとに「濃い縁 → 象牙の字」の順で描く（D4 は 12 個）', () => {
    const { ctx, log } = fakeContext();
    drawAtlas(ctx, 'd6', texts(['1', '2', '3', '4', '5', '6']), 128, { ...STYLE, plate: true });
    expect(log.fillRect).toBe(0);
    expect(log.fillText).toEqual(['1', '2', '3', '4', '5', '6']);
    expect(log.strokeText).toEqual(['1', '2', '3', '4', '5', '6']);
    expect(log.textFills.every((c) => c === STYLE.ink)).toBe(true);
    const d4 = fakeContext();
    drawAtlas(d4.ctx, 'd4', texts(['1', '2', '3', '4']), 128, { ...STYLE, plate: true });
    expect(d4.log.fillText).toHaveLength(12);
    expect(d4.log.strokeText).toHaveLength(12);
  });

  it('Given 札の縁取り / When 太さを見る / Then 濃い縁は字の大きさの 14% 以上で、面の内接円に収まる大きさ', () => {
    const { ctx, log } = fakeContext();
    drawAtlas(ctx, 'd6', texts(['1', '2', '3', '4', '5', '6']), 128, { ...STYLE, plate: true });
    const sizes = log.fonts.map((f) => Number(/(\d+(?:\.\d+)?)px/.exec(f)?.[1]));
    log.strokeTexts.forEach((s, i) => {
      expect(s.width).toBeGreaterThanOrEqual((sizes[i] as number) * 0.14);
      expect(s.width).toBeLessThan(64);
    });
  });

  it('Given 幅が足りない長い字 / When 描く / Then 字の大きさを縮めて収める', () => {
    const { ctx, log } = fakeContext();
    drawAtlas(ctx, 'd6', texts(['1', '2', '3', '4', '5', '6']).map((t, i) => (i === 0 ? { ...t, text: '000000000000' } : t)), 128, STYLE);
    const sizes = log.fonts.map((f) => Number(/(\d+(?:\.\d+)?)px/.exec(f)?.[1]));
    expect(Math.min(...sizes)).toBeLessThan(Math.max(...sizes));
  });

  it('Given 書体 / When 描く / Then 太さ 600 と、渡した書体の並びで描く', () => {
    const { ctx, log } = fakeContext();
    drawAtlas(ctx, 'd6', texts(['1', '2', '3', '4', '5', '6']), 128, STYLE);
    expect(log.fonts.every((f) => f.startsWith('600 ') && f.endsWith(DISPLAY))).toBe(true);
  });
});

describe('漢数字の 2 文字（#914）', () => {
  /** 内接円の直径に対する、描いた字の幅（偽の測りは 1 字 = 字の大きさ） */
  const widthRatio = (text: string): number => {
    const { ctx, log } = fakeContext();
    ctx.measureText = (value) => ({ width: value.length * Number(/(\d+(?:\.\d+)?)px/.exec(ctx.font)?.[1]) });
    drawAtlas(ctx, 'd6', [{ text, underline: false }], 1000, STYLE);
    const size = Number(/(\d+(?:\.\d+)?)px/.exec(log.fonts.at(-1) ?? '')?.[1]);
    const diameter = 2 * faceCells('d6')[0]!.inradius * 1000;
    return (size * text.length) / diameter;
  };

  it('Given 漢字の 2 文字 / When 描く / Then 幅は内接円の直径の 0.82 倍まで', () => {
    expect(widthRatio('十八')).toBeCloseTo(0.82, 5);
  });

  it('Given 数字の 2 文字と、漢字の 1 文字 / When 描く / Then 今までどおり 0.62 倍まで', () => {
    expect(widthRatio('18')).toBeCloseTo(0.62, 5);
    expect(widthRatio('八')).toBeCloseTo(0.62, 5);
  });

  it.each(['XVIII', 'LXXX'])('Given ローマ数字の %s / When 描く / Then 幅は内接円の直径の 0.8 倍まで', (text) => {
    expect(widthRatio(text)).toBeCloseTo(0.8, 5);
  });

  it('Given ローマ数字の表記の D100 の 00 / When 描く / Then 数字と同じ 0.62 倍まで', () => {
    expect(widthRatio('00')).toBeCloseTo(0.62, 5);
  });
});

describe('表記と書体は組で替わる（#914）', () => {
  const color = { css: '#112233', value: 0x112233 };
  const tokens: StageTokens = {
    floor: color,
    wall: color,
    ink: color,
    outline: color,
    dice: { ruby: color, sapphire: color, emerald: color, amethyst: color, amber: color, clear: color },
    fontDisplay: "'Fraunces', serif",
    fontBody: "'Zen', sans-serif",
  };
  let loads: { font: string; text: string | undefined; done: () => void; fail: () => void }[];

  beforeEach(() => {
    vi.useFakeTimers();
    loads = [];
    Object.defineProperty(document, 'fonts', {
      configurable: true,
      value: {
        load: (font: string, text?: string) =>
          new Promise<void>((resolve, reject) => loads.push({ font, text, done: resolve, fail: () => reject(new Error('読めない')) })),
      },
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    Reflect.deleteProperty(document, 'fonts');
  });

  const finish = async (run: () => void): Promise<void> => {
    await act(async () => {
      run();
      await Promise.resolve();
    });
  };
  const mount = () => renderHook((numerals: DiceNumerals) => useFaceTextures(tokens, 128, false, numerals), { initialProps: 'digits' as DiceNumerals });

  it('Given 数字 / When 読み込む / Then 数字の書体を、字を指定せずに読む', async () => {
    const { result } = mount();
    expect(loads.map((l) => [l.font, l.text])).toEqual([["600 64px 'Fraunces', serif", undefined]]);
    await finish(() => loads[0]!.done());
    expect(result.current?.numerals).toBe('digits');
  });

  it('Given 数字で描いている / When ローマ数字を選ぶ / Then 同じ数字の書体なので、読み直さずにすぐ持ち主が替わる', async () => {
    const { result, rerender } = mount();
    await finish(() => loads[0]!.done());

    rerender('roman');

    expect(loads).toHaveLength(1);
    expect(result.current?.numerals).toBe('roman');
  });

  it.each([
    ['kanji', '二十八九'],
    ['daiji', '壱弐拾零'],
  ] as const)('Given 数字で描いている / When %s を選ぶ / Then 本文の書体を描く字つきで読み、届くまで持ち主は数字のまま（解かない）', async (numerals, sample) => {
    const { result, rerender } = mount();
    await finish(() => loads[0]!.done());
    const old = result.current!;
    const dispose = vi.spyOn(old, 'dispose');

    rerender(numerals);

    expect(loads[1]!.font).toBe("600 64px 'Zen', sans-serif");
    for (const ch of sample) expect(loads[1]!.text).toContain(ch);
    expect(result.current).toBe(old);
    expect(result.current?.numerals).toBe('digits');
    expect(dispose).not.toHaveBeenCalled();

    await finish(() => loads[1]!.done());
    expect(result.current?.numerals).toBe(numerals);
    expect(result.current).not.toBe(old);
    expect(dispose).toHaveBeenCalledTimes(1);
  });

  it.each(['失敗', '時間切れ'])('Given 漢数字の書体が%s / When 待つ / Then 次の書体で、漢数字の持ち主を作る（読める字が出る）', async (how) => {
    const { result, rerender } = mount();
    await finish(() => loads[0]!.done());
    rerender('kanji');
    if (how === '失敗') await finish(() => loads[1]!.fail());
    else act(() => void vi.advanceTimersByTime(FONT_WAIT_MS));
    expect(result.current?.numerals).toBe('kanji');
  });

  it('Given 漢数字を読み込み中に数字へ戻す / When 後から届く / Then 数字のまま', async () => {
    const { result, rerender } = mount();
    await finish(() => loads[0]!.done());
    const old = result.current;
    rerender('kanji');
    rerender('digits');
    await finish(() => loads[1]!.done());
    expect(result.current).toBe(old);
  });
});
