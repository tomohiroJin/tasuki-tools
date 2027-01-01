/**
 * ダイスの色の読み方（#725 3D の Task 4）。トークンの値は写さず、形だけを見る（印と舞台が 1 組を共用する）。
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DICE_COLORS } from '@tasuki/dice-core';
import { describe, expect, it } from 'vitest';
import { DIE_COLOR_TOKENS, FACE_CONTRAST_TARGET, contrastRatio, cssOfColor, facePaintFor, parseTokenColor, relativeLuminance, stageTokensFrom } from '../src/stage/stage-colors';

const PALETTE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../packages/ui/src/tokens/palette.css');

describe('DIE_COLOR_TOKENS', () => {
  it('Given DIE_COLOR_TOKENS / When 値を集める / Then DICE_COLORS の 6 色とも重ならないトークンで、自分の色の名前', () => {
    expect(Object.keys(DIE_COLOR_TOKENS).sort()).toEqual([...DICE_COLORS].sort());
    const tokens = Object.values(DIE_COLOR_TOKENS);
    expect(new Set(tokens).size).toBe(DICE_COLORS.length);
    for (const color of DICE_COLORS) expect(DIE_COLOR_TOKENS[color]).toBe(`--dice-${color}`);
  });
});

describe('palette.css の --dice-*', () => {
  const css = readFileSync(PALETTE, 'utf8');

  it('Given palette.css の文 / When --dice-* を読む / Then 6 つとも在り、不透明な #rrggbb の形', () => {
    for (const token of Object.values(DIE_COLOR_TOKENS)) {
      const match = new RegExp(`^\\s*${token}:\\s*([^;]+);`, 'm').exec(css);
      expect(match, `${token} が無い`).not.toBeNull();
      expect(parseTokenColor((match as RegExpExecArray)[1] as string), `${token} が #rrggbb でない`).not.toBeNull();
    }
  });

  it('Given palette.css の P3 などの上書きの塊 / When 見る / Then --dice-* を含まない（three が読める形を保つ）', () => {
    const overrides = css.slice(css.indexOf('@supports'));
    expect(overrides.length).toBeGreaterThan(0);
    expect(overrides).not.toContain('--dice-');
  });
});

describe('stageTokensFrom', () => {
  const VALUES: Record<string, string> = {
    '--felt-800': '#10382a',
    '--felt-950': '#071f18',
    '--ivory': '#f5efdd',
    '--coal': '#26231c',
    '--font-display': " 'Fraunces', serif ",
    '--font-body': " 'Zen', sans-serif ",
    '--dice-ruby': '#e0405a',
    '--dice-sapphire': '#4a7fe0',
    '--dice-emerald': '#2fbf71',
    '--dice-amethyst': '#a56be0',
    '--dice-amber': '#e8a33a',
    '--dice-clear': '#a7b1a0',
  };

  it('Given 全部のトークンが #rrggbb / When 読む / Then 色の数と css の字・書体の並びが揃う（6 色とも別のトークンから）', () => {
    const tokens = stageTokensFrom((name) => VALUES[name] ?? '');
    expect(tokens?.floor).toEqual({ css: '#10382a', value: 0x10382a });
    expect(tokens?.outline.css).toBe('#26231c');
    expect(tokens?.fontDisplay).toBe("'Fraunces', serif");
    expect(tokens?.fontBody).toBe("'Zen', sans-serif");
    for (const color of DICE_COLORS) expect(tokens?.dice[color].css).toBe(VALUES[`--dice-${color}`]);
  });

  it('Given どれか 1 つが #rrggbb でない / When 読む / Then null（別の色で代えない）', () => {
    for (const name of Object.keys(VALUES).filter((n) => !n.startsWith('--font-'))) {
      expect(stageTokensFrom((n) => (n === name ? 'rgba(1,2,3,0.5)' : (VALUES[n] ?? '')))).toBeNull();
    }
  });

  it('Given 書体が空 / When 読む / Then null', () => {
    for (const font of ['--font-display', '--font-body']) expect(stageTokensFrom((n) => (n === font ? '  ' : (VALUES[n] ?? '')))).toBeNull();
  });

  it('Given 実際の palette.css の --dice-* / When 読む / Then どの色も 1 つ目のトークンの値（ほかの色のトークンを読まない）', () => {
    const css = readFileSync(PALETTE, 'utf8');
    const valueOf = (token: string): string => new RegExp(`^\\s*${token}:\\s*([^;]+);`, 'm').exec(css)?.[1]?.trim() ?? '';
    const tokens = stageTokensFrom((n) => (n.startsWith('--dice-') ? valueOf(n) : (VALUES[n] ?? '')));
    expect(tokens).not.toBeNull();
    expect(new Set(DICE_COLORS.map((c) => tokens?.dice[c].value)).size).toBe(DICE_COLORS.length);
  });
});

describe('parseTokenColor', () => {
  it('Given "#c65f45"・" #C65F45 " / When 読む / Then 同じ数', () => {
    expect(parseTokenColor('#c65f45')).toBe(0xc65f45);
    expect(parseTokenColor(' #C65F45 ')).toBe(0xc65f45);
  });

  it.each(['rgba(1,2,3,0.5)', '', '#fff', '#12345g', 'var(--x)', '#c65f4580'])('Given %j / When 読む / Then null（別の色で代えない）', (value) => {
    expect(parseTokenColor(value)).toBeNull();
  });
});

/**
 * 数字と面の地のコントラスト（#725 3D の見た目の直し）。標準の見た目の数字が灰色で鈍く、読めなかった。
 * 材質の元の色（palette.css の値）で測る。光の当たりで変わる分は、目標（5）が WCAG AA（4.5）に足した余裕で受ける。画面の見え方は E2E の撮影で確かめる。
 */
describe('コントラスト比', () => {
  it('Given 黒と白 / When 比 / Then 21。順序に依らない。同じ色は 1', () => {
    expect(contrastRatio(0x000000, 0xffffff)).toBeCloseTo(21, 5);
    expect(contrastRatio(0xffffff, 0x000000)).toBeCloseTo(21, 5);
    expect(contrastRatio(0x808080, 0x808080)).toBe(1);
    expect(relativeLuminance(0xffffff)).toBeCloseTo(1, 10);
    expect(relativeLuminance(0x000000)).toBe(0);
  });

  it('Given 色の数 / When css にする / Then 6 桁の #rrggbb（先頭の 0 を落とさない）', () => {
    expect(cssOfColor(0x0a0b0c)).toBe('#0a0b0c');
    expect(cssOfColor(0x000000)).toBe('#000000');
  });
});

describe('facePaintFor（数字が読める面の地）', () => {
  const css = readFileSync(PALETTE, 'utf8');
  const tokenValue = (token: string): number => {
    const match = new RegExp(`^\\s*${token}:\\s*([^;]+);`, 'm').exec(css);
    return parseTokenColor((match as RegExpExecArray)[1] as string) as number;
  };
  const IVORY = tokenValue('--ivory');
  const COAL = tokenValue('--coal');

  it.each([...DICE_COLORS])('Given palette.css の %s / When facePaintFor / Then 字と地のコントラストが 4.5 以上（目標は 5）で、字は象牙か炭、縁は反対', (color) => {
    const base = tokenValue(DIE_COLOR_TOKENS[color]);
    const paint = facePaintFor(base, IVORY, COAL);
    expect(contrastRatio(paint.face, paint.ink)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(paint.face, paint.ink)).toBeGreaterThanOrEqual(FACE_CONTRAST_TARGET);
    expect([IVORY, COAL]).toContain(paint.ink);
    expect(paint.outline).toBe(paint.ink === IVORY ? COAL : IVORY);
    // 縁は字と反対の端にあり、字が地から浮く
    expect(contrastRatio(paint.ink, paint.outline)).toBeGreaterThan(10);
  });

  it('Given 6 色 / When 地を見る / Then 元の色から動かす量が小さい（色の名前が変わるほど塗り替えない）。すでに足りる色は動かさない', () => {
    for (const color of DICE_COLORS) {
      const base = tokenValue(DIE_COLOR_TOKENS[color]);
      const paint = facePaintFor(base, IVORY, COAL);
      const distance = Math.hypot(...[16, 8, 0].map((shift) => ((paint.face >> shift) & 0xff) - ((base >> shift) & 0xff)));
      expect(distance, `${color} を動かしすぎ`).toBeLessThan(150);
    }
    expect(facePaintFor(0x000000, IVORY, COAL)).toEqual({ face: 0x000000, ink: IVORY, outline: COAL });
    expect(facePaintFor(0xffffff, IVORY, COAL)).toEqual({ face: 0xffffff, ink: COAL, outline: IVORY });
  });

  it('Given 地と字がどちらも途中の灰色 / When facePaintFor / Then 目標へ届くまで地を寄せる（届かない設定でも投げない）', () => {
    const paint = facePaintFor(0x808080, 0x909090, 0x707070);
    expect(paint.face).toBeGreaterThanOrEqual(0);
    expect([0x909090, 0x707070]).toContain(paint.ink);
  });
});
