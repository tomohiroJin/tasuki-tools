/**
 * ダイスの色の読み方（#725 3D の Task 4）。トークンの値は写さず、形だけを見る（印と舞台が 1 組を共用する）。
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DICE_COLORS } from '@tasuki/dice-core';
import { describe, expect, it } from 'vitest';
import { DIE_COLOR_TOKENS, parseTokenColor, stageTokensFrom } from '../src/stage/stage-colors';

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
    for (const color of DICE_COLORS) expect(tokens?.dice[color].css).toBe(VALUES[`--dice-${color}`]);
  });

  it('Given どれか 1 つが #rrggbb でない / When 読む / Then null（別の色で代えない）', () => {
    for (const name of Object.keys(VALUES).filter((n) => n !== '--font-display')) {
      expect(stageTokensFrom((n) => (n === name ? 'rgba(1,2,3,0.5)' : (VALUES[n] ?? '')))).toBeNull();
    }
  });

  it('Given 書体が空 / When 読む / Then null', () => {
    expect(stageTokensFrom((n) => (n === '--font-display' ? '  ' : (VALUES[n] ?? '')))).toBeNull();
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
