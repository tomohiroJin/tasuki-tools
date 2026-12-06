import { describe, expect, it } from 'vitest';
import { faceColorsFromItems, itemsAfterRoll } from '../src/input/face-color-items';

/** @requirements #725 設計 §4.9（面ごとに最後に使った色の並びを端末に覚える・読んだ値は検証する） */
describe('faceColorsFromItems', () => {
  it('Given 面ごとの項目 / When 取り出す / Then 面ごとの色の並びになる', () => {
    expect(
      faceColorsFromItems([
        { sides: 6, colors: ['amber', 'emerald'] },
        { sides: 100, colors: ['clear'] },
      ]),
    ).toEqual({ 6: ['amber', 'emerald'], 100: ['clear'] });
  });

  it('Given おまかせ（auto）を覚えた面 / When 取り出す / Then おまかせも色として残る', () => {
    expect(faceColorsFromItems([{ sides: 6, colors: ['auto', 'amber'] }])).toEqual({ 6: ['auto', 'amber'] });
  });

  it('Given 知らない面・知らない色・型の違う項目 / When 取り出す / Then その項目・その色だけ捨てる', () => {
    expect(
      faceColorsFromItems([
        { sides: 7, colors: ['ruby'] },
        { sides: 6, colors: ['gold', 'emerald'] },
        { sides: 4, colors: 'ruby' },
        null,
        'x',
        [],
      ]),
    ).toEqual({ 6: ['emerald'] });
  });

  it('Given 色が全部知らないものの面 / When 取り出す / Then その面は無いものとして既定に落ちる', () => {
    expect(faceColorsFromItems([{ sides: 8, colors: ['gold'] }, { sides: 10, colors: [] }])).toEqual({});
  });

  it('Given 7 色並んだ面 / When 取り出す / Then 7 色目からは捨てる', () => {
    expect(
      faceColorsFromItems([{ sides: 6, colors: ['ruby', 'sapphire', 'emerald', 'amethyst', 'amber', 'clear', 'ruby'] }]),
    ).toEqual({ 6: ['ruby', 'sapphire', 'emerald', 'amethyst', 'amber', 'clear'] });
  });

  it('Given 同じ面が 2 件 / When 取り出す / Then 先の項目を採る', () => {
    expect(
      faceColorsFromItems([
        { sides: 6, colors: ['amber'] },
        { sides: 6, colors: ['clear'] },
      ]),
    ).toEqual({ 6: ['amber'] });
  });
});

/** @requirements #725 設計 §4.9（別の版の画面が書いた項目を壊さない・出目などを持たない） */
describe('itemsAfterRoll', () => {
  const spec = {
    terms: [
      { count: 2, sides: 6, color: 'amber' },
      { count: 1, sides: 4, color: 'clear' },
      { count: 3, sides: 6, color: 'emerald' },
    ],
    modifier: 5,
  } as const;

  it('Given 空の保存 / When 振った式を重ねる / Then 面ごとに 1 件・項の順の並びで、個数と修正値は持たない', () => {
    expect(itemsAfterRoll([], spec)).toEqual([
      { sides: 6, colors: ['amber', 'emerald'] },
      { sides: 4, colors: ['clear'] },
    ]);
  });

  it('Given 知らない面の項目と別の版の項目 / When 振った式を重ねる / Then それらは生のまま残り、振った面だけ差し替わる', () => {
    const foreign = { sides: 30, colors: ['ruby'], extra: 1 };
    const stale = { sides: 6, colors: ['ruby', 'sapphire', 'clear'] };
    const other = { sides: 20, colors: ['amethyst'] };
    expect(itemsAfterRoll([foreign, stale, other], spec)).toEqual([
      foreign,
      other,
      { sides: 6, colors: ['amber', 'emerald'] },
      { sides: 4, colors: ['clear'] },
    ]);
  });

  it('Given 7 項の式 / When 重ねる / Then その面の並びは 6 色で止まる', () => {
    const colors = ['ruby', 'sapphire', 'emerald', 'amethyst', 'amber', 'clear', 'ruby'] as const;
    const seven = { terms: colors.map((color) => ({ count: 1, sides: 6 as const, color })), modifier: 0 };
    expect(itemsAfterRoll([], seven)).toEqual([{ sides: 6, colors: ['ruby', 'sapphire', 'emerald', 'amethyst', 'amber', 'clear'] }]);
  });
});
