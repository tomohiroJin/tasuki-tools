import { describe, expect, it } from 'vitest';
import type { Term } from '@tasuki/dice-core';
import { EMPTY_DRAFT, notationOf, type Draft } from '../src/input/draft';
import { PRESETS, applyPreset } from '../src/input/presets';

function preset(count: number, sides: (typeof PRESETS)[number]['sides']) {
  const found = PRESETS.find((p) => p.count === count && p.sides === sides);
  if (found === undefined) throw new Error(`選ぶだけの組み合わせに無い: ${count}D${sides}`);
  return found;
}

/**
 * @requirements #725 設計 §12.2（選ぶだけの組み合わせ）
 */
describe('選ぶだけの組み合わせ', () => {
  it('Given 出発点の並び / When 見る / Then 1D6・2D6・3D6・1D10・1D20・1D100 の順', () => {
    expect(PRESETS.map((p) => `${p.count}D${p.sides}`)).toEqual(['1D6', '2D6', '3D6', '1D10', '1D20', '1D100']);
  });

  it('Given 1D20 の式 / When 2D6 を選ぶ / Then 式は 2D6 だけ（修正値 0）', () => {
    const prev: Draft = { spec: { terms: [{ count: 1, sides: 20, color: 'ruby' }], modifier: 4 }, faceColors: {}, usedColors: {} };
    const next = applyPreset(prev, preset(2, 6));
    expect(next.spec).toEqual({ terms: [{ count: 2, sides: 6, color: 'ruby' }], modifier: 0 });
    expect(notationOf(next)).toBe('2D6');
  });

  it('Given D6 に [amber] / When 2D6 を選ぶ / Then 色は amber', () => {
    const next = applyPreset({ ...EMPTY_DRAFT, faceColors: { 6: ['amber'] } }, preset(2, 6));
    const terms: readonly Term[] = next.spec.terms;
    expect(terms[0]?.color).toBe('amber');
  });

  it('Given 覚えた色 / When 選ぶ / Then faceColors は変わらない', () => {
    const prev: Draft = { ...EMPTY_DRAFT, faceColors: { 6: ['amber'] } };
    expect(applyPreset(prev, preset(1, 100)).faceColors).toBe(prev.faceColors);
  });
});
