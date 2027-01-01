// @vitest-environment jsdom
/**
 * 描画器が作れない環境（#725 3D の Task 6）。本物の three を使い、WebGL を持たない jsdom の canvas で、
 * 描画器を作ると null になる（呼ぶ側が数字の盤へ戻る）ことを見る。
 */
import { describe, expect, it, vi } from 'vitest';
import { settingsOf } from '../src/stage/quality-settings';
import { stageTokensFrom } from '../src/stage/stage-colors';
import { createDiceRenderer } from '../src/stage/dice-renderer';
import { LOOKS } from './support/looks';

const VALUES: Record<string, string> = {
  '--felt-800': '#10382a',
  '--felt-950': '#071f18',
  '--ivory': '#f5efdd',
  '--coal': '#26231c',
  '--font-body': "'Zen', sans-serif",
  '--font-display': "'Fraunces', serif",
  '--dice-ruby': '#e0405a',
  '--dice-sapphire': '#4a7fe0',
  '--dice-emerald': '#2fbf71',
  '--dice-amethyst': '#a56be0',
  '--dice-amber': '#e8a33a',
  '--dice-clear': '#a7b1a0',
};

describe('createDiceRenderer', () => {
  it('Given getContext が null を返す canvas / When 描画器を作る / Then null（例外を出さない）', () => {
    const canvas = document.createElement('canvas');
    vi.spyOn(canvas, 'getContext').mockReturnValue(null);
    const tokens = stageTokensFrom((name) => VALUES[name] ?? '');
    expect(tokens).not.toBeNull();
    expect(createDiceRenderer(canvas, settingsOf(LOOKS.crystal), tokens!, vi.fn())).toBeNull();
  });

  it('Given getContext が投げる canvas / When 描画器を作る / Then null', () => {
    const canvas = document.createElement('canvas');
    vi.spyOn(canvas, 'getContext').mockImplementation(() => {
      throw new Error('文脈を作れない');
    });
    const tokens = stageTokensFrom((name) => VALUES[name] ?? '');
    expect(createDiceRenderer(canvas, settingsOf(LOOKS.lite), tokens!, vi.fn())).toBeNull();
  });
});
