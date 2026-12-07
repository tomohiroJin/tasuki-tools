import { describe, expect, it } from 'vitest';
import { DICE_COLORS, MAX_MODIFIER_ABS, assignDiceColors, MAX_PHYSICAL_DICE, MAX_TERMS, formatExpr, type DiceSides, type Term, type TermColor } from '@tasuki/dice-core';
import {
  DEFAULT_TERM_COLOR,
  EMPTY_DRAFT,
  MAX_REMEMBERED_COLORS,
  addBlockOf,
  addColorVariant,
  addDie,
  countOf,
  emptyDraft,
  fromNotation,
  isRollable,
  modifierBlockOf,
  nextVariantColor,
  notationOf,
  rememberColors,
  removeDie,
  setTermColor,
  shiftModifier,
  variantBlockOf,
  type Draft,
  type FaceColors,
} from '../src/input/draft';
import { applyPreset } from '../src/input/presets';

function term(count: number, sides: DiceSides, color: TermColor): Term {
  return { count, sides, color };
}

function draftOf(terms: readonly Term[], modifier = 0, faceColors: FaceColors = {}, usedColors: FaceColors = {}): Draft {
  return { spec: { terms, modifier }, faceColors, usedColors };
}

function colorsOf(draft: Draft): string[] {
  return draft.spec.terms.map((t) => t.color);
}

function parsed(prev: Draft, text: string): Draft {
  const result = fromNotation(prev, text);
  if (result.isErr()) throw new Error(`読めるはずの式が読めない: ${text}`);
  return result.value;
}

/**
 * @requirements #725 設計 §4.1・§4.2・§4.9・§12.2（式をボタンと記法の両方で組む）
 */
describe('組んでいる式（draft）', () => {
  it('Given EMPTY_DRAFT / When 見る / Then notationOf は "" で isRollable は偽', () => {
    expect(notationOf(EMPTY_DRAFT)).toBe('');
    expect(isRollable(EMPTY_DRAFT)).toBe(false);
    expect(EMPTY_DRAFT).toEqual(emptyDraft({}));
  });

  it('Given 空の式・覚えた色なし / When D6 を 2 回・D4 を 1 回足す / Then notationOf は "2D6+1D4" で、色はどちらもおまかせ', () => {
    let d = addDie(EMPTY_DRAFT, 6);
    d = addDie(d, 6);
    d = addDie(d, 4);
    expect(notationOf(d)).toBe('2D6+1D4');
    expect(colorsOf(d)).toEqual(['auto', 'auto']);
    expect(isRollable(d)).toBe(true);
  });

  it('Given D6 に [amber] を覚えている / When D6 を足す / Then 項の色は amber', () => {
    const d = addDie(emptyDraft({ 6: ['amber'] }), 6);
    expect(colorsOf(d)).toEqual(['amber']);
  });

  it('Given D6 に [amber] を覚えている / When 記法 "2D6" を読む / Then 色はおまかせ（記法は色を持たない）', () => {
    const d = parsed(emptyDraft({ 6: ['amber'] }), '2D6');
    expect(colorsOf(d)).toEqual(['auto']);
  });

  it('Given 2D6（emerald に変えた）+1D4 / When 記法 "3D6+1D8" を読む / Then D6 の項は emerald のまま・D8 の項はおまかせ', () => {
    const prev = draftOf([term(2, 6, 'emerald'), term(1, 4, 'sapphire')]);
    const d = parsed(prev, '3D6+1D8');
    expect(d.spec.terms).toEqual([term(3, 6, 'emerald'), term(1, 8, 'auto')]);
  });

  it('Given 2D6 ruby + 2D6 sapphire / When 欄を "2D6+2D6+1" にする / Then 色は ruby・sapphire のまま', () => {
    const prev = draftOf([term(2, 6, 'ruby'), term(2, 6, 'sapphire')]);
    const d = parsed(prev, '2D6+2D6+1');
    expect(colorsOf(d)).toEqual(['ruby', 'sapphire']);
    expect(d.spec.modifier).toBe(1);
  });

  it('Given 2D6 amber + 2D6 emerald / When 欄を "2D6+2D6+2D6" にする / Then 色は amber・emerald・おまかせ', () => {
    const prev = draftOf([term(2, 6, 'amber'), term(2, 6, 'emerald')]);
    const d = parsed(prev, '2D6+2D6+2D6');
    expect(colorsOf(d)).toEqual(['amber', 'emerald', 'auto']);
  });

  it('Given 空文字・空白だけ / When 読む / Then 覚えた色を保った空の式で ok', () => {
    const prev = draftOf([term(2, 6, 'ruby')], 3, { 6: ['amber'] });
    expect(parsed(prev, '')).toEqual(emptyDraft({ 6: ['amber'] }));
    expect(parsed(prev, '   ')).toEqual(emptyDraft({ 6: ['amber'] }));
  });

  it('Given 記法 "2D7" / When 読む / Then err の code は DICE_INVALID_SIDES', () => {
    const result = fromNotation(EMPTY_DRAFT, '2D7');
    expect(result.isErr()).toBe(true);
    if (result.isErr()) expect(result.error.code).toBe('DICE_INVALID_SIDES');
  });

  it('Given 記法 "abc" / When 読む / Then err の code は DICE_INVALID_NOTATION', () => {
    const result = fromNotation(EMPTY_DRAFT, 'abc');
    expect(result.isErr()).toBe(true);
    if (result.isErr()) expect(result.error.code).toBe('DICE_INVALID_NOTATION');
  });

  describe('欄を打ち直す途中の色（この画面で使った色の控え）', () => {
    it('Given ruby と emerald の 2D6+2D6 / When 欄を 1 字ずつ消して 2D6+2 を通り、打ち直して 2D6+2D6 に戻す / Then 色は ruby・emerald のまま', () => {
      let d = parsed(EMPTY_DRAFT, '2D6+2D6');
      d = setTermColor(d, 0, 'ruby');
      d = setTermColor(d, 1, 'emerald');
      expect(notationOf(d)).toBe('2D6+2D6');
      // 読めない途中（2D6+2D）では式は変わらない（RollForm は読めたときだけ差し替える）
      expect(fromNotation(d, '2D6+2D').isErr()).toBe(true);
      d = parsed(d, '2D6+2');
      expect(d.spec.terms).toEqual([term(2, 6, 'ruby')]);
      expect(d.spec.modifier).toBe(2);
      expect(fromNotation(d, '2D6+2D').isErr()).toBe(true);
      d = parsed(d, '2D6+2D6');
      expect(colorsOf(d)).toEqual(['ruby', 'emerald']);
    });

    it('Given 控えに D6 の 2 つ目が emerald / When 前の式に 2 つ目が無い式を読む / Then 控えの 2 番目から引く（前の式が先）', () => {
      const d = draftOf([term(2, 6, 'ruby')], 0, {}, { 6: ['amber', 'emerald'] });
      // 前の式の同じ面の 1 つ目（ruby）が先で、控えの 1 つ目（amber）より優先される
      expect(colorsOf(parsed(d, '2D6+2D6'))).toEqual(['ruby', 'emerald']);
    });

    it('Given 控えは端末の並び（faceColors）と別 / When 欄を読む / Then 控えがあれば端末の並びより控えが先', () => {
      const d = draftOf([], 0, { 6: ['amber', 'amber'] }, { 6: ['ruby', 'clear'] });
      expect(colorsOf(parsed(d, '2D6+2D6'))).toEqual(['ruby', 'clear']);
    });

    it('Given 控えが無い面 / When 欄を読む / Then おまかせ（端末の並びは使わない）', () => {
      const d = draftOf([], 0, { 6: ['amber', 'emerald'] });
      expect(colorsOf(parsed(d, '2D6+2D6'))).toEqual(['auto', 'auto']);
    });

    it('Given 色ちがいで足した項の色を変えた / When 項が消えても / Then 控えは削らず、足し直すと同じ色', () => {
      let d = addDie(EMPTY_DRAFT, 6);
      d = addColorVariant(d, 0);
      d = setTermColor(d, 1, 'amber');
      d = removeDie(removeDie(d, 6), 6);
      expect(d.spec.terms).toEqual([]);
      expect(colorsOf(parsed(d, '1D6+1D6'))).toEqual(['auto', 'amber']);
    });

    it('Given 空の欄 / When 読む・やり直す / Then 控えは残る', () => {
      let d = parsed(EMPTY_DRAFT, '1D6+1D6');
      d = setTermColor(d, 1, 'clear');
      expect(parsed(d, '').usedColors[6]).toEqual(['auto', 'clear']);
      expect(colorsOf(parsed(parsed(d, ''), '1D6+1D6'))).toEqual(['auto', 'clear']);
    });

    it('Given 控え / When 控えを更新する / Then 前の控えを書き換えない', () => {
      const d = draftOf([term(1, 6, 'ruby')], 0, {}, { 6: ['amber', 'clear'] });
      const next = setTermColor(d, 0, 'emerald');
      expect(d.usedColors).toEqual({ 6: ['amber', 'clear'] });
      expect(next.usedColors).toEqual({ 6: ['emerald', 'clear'] });
    });

    it('Given 控え / When 式の置き換え（よく使う式）/ Then 控えを変えない', () => {
      const d = draftOf([term(1, 6, 'ruby')], 0, {}, { 6: ['amber', 'clear'] });
      expect(applyPreset(d, { count: 2, sides: 6 }).usedColors).toBe(d.usedColors);
    });
  });

  describe('覚えた色（faceColors）は各操作を通っても残る', () => {
    const remembered: FaceColors = { 6: ['amber', 'emerald'], 4: ['clear'] };
    const start = (): Draft => draftOf([term(1, 8, 'ruby')], 0, remembered);

    it.each([
      ['fromNotation（読めた式）', (d: Draft) => parsed(d, '2D8+1')],
      ['shiftModifier', (d: Draft) => shiftModifier(d, 1)],
      ['removeDie', (d: Draft) => removeDie(d, 8)],
      ['addColorVariant', (d: Draft) => addColorVariant(d, 0)],
      ['addDie', (d: Draft) => addDie(d, 8)],
      ['setTermColor', (d: Draft) => setTermColor(d, 0, 'clear')],
      ['空の欄', (d: Draft) => parsed(d, '')],
    ])('Given 覚えた並び / When %s を通る / Then 面を足すと覚えた並びの 1 つ目の色', (_name, through) => {
      const next = through(start());
      expect(next.faceColors).toEqual(remembered);
      expect(addDie(next, 6).spec.terms.find((t) => t.sides === 6)?.color).toBe('amber');
      expect(addDie(next, 4).spec.terms.find((t) => t.sides === 4)?.color).toBe('clear');
    });
  });

  describe('個数の上限', () => {
    it('Given 10D6 / When D6 の足す理由を見る / Then too-many-dice で、addDie は同じ参照', () => {
      const d = draftOf([term(10, 6, 'ruby')]);
      expect(addBlockOf(d, 6)).toBe('too-many-dice');
      expect(addDie(d, 6)).toBe(d);
    });

    it('Given 4D100+1D6（物理 9 個） / When 見る / Then D100 は too-many-dice・D6 は null', () => {
      const d = draftOf([term(4, 100, 'ruby'), term(1, 6, 'sapphire')]);
      expect(addBlockOf(d, 100)).toBe('too-many-dice');
      expect(addBlockOf(d, 6)).toBeNull();
      expect(addDie(d, 6).spec.terms[1]?.count).toBe(2);
    });

    it('Given 9D6 / When D6 の項に addColorVariant / Then 足せる（10 個ちょうど）', () => {
      const d = draftOf([term(9, 6, 'ruby')]);
      expect(variantBlockOf(d, 0)).toBeNull();
      expect(addColorVariant(d, 0).spec.terms).toEqual([term(9, 6, 'ruby'), term(1, 6, 'sapphire')]);
    });

    it('Given 4D100+1D6 / When D6 の項に色ちがい / Then too-many-dice（11 個）', () => {
      const d = draftOf([term(4, 100, 'ruby'), term(1, 6, 'sapphire')]);
      // 物理 9 個。D6 の項を 1 個足すだけなら 10 個ちょうどで足せる
      expect(variantBlockOf(d, 1)).toBeNull();
      const full = draftOf([term(4, 100, 'ruby'), term(2, 6, 'sapphire')]);
      expect(variantBlockOf(full, 1)).toBe('too-many-dice');
      const d100 = draftOf([term(4, 100, 'ruby'), term(1, 6, 'sapphire')]);
      expect(variantBlockOf(d100, 0)).toBe('too-many-dice');
    });

    it('Given 1D6 を色ちがいで 10 項（項 10・個数 10） / When variantBlockOf と addBlockOf（D4） / Then どちらも too-many-dice で、addColorVariant は同じ参照', () => {
      const terms = Array.from({ length: MAX_TERMS }, (_, i) => term(1, 6, DICE_COLORS[i % DICE_COLORS.length] ?? 'ruby'));
      const d = draftOf(terms);
      expect(variantBlockOf(d, 0)).toBe('too-many-dice');
      expect(addBlockOf(d, 4)).toBe('too-many-dice');
      expect(addBlockOf(d, 6)).toBe('too-many-dice');
      expect(addColorVariant(d, 0)).toBe(d);
    });

    it('Given MAX_TERMS と MAX_PHYSICAL_DICE / When 比べる / Then MAX_TERMS >= MAX_PHYSICAL_DICE', () => {
      expect(MAX_TERMS).toBeGreaterThanOrEqual(MAX_PHYSICAL_DICE);
    });
  });

  describe('色ちがいで足す', () => {
    it('Given 2D6（ruby） / When 項 0 に addColorVariant / Then 項は [2D6 ruby, 1D6 sapphire] の 2 項で、色が違う', () => {
      const d = addColorVariant(draftOf([term(2, 6, 'ruby')]), 0);
      expect(d.spec.terms).toEqual([term(2, 6, 'ruby'), term(1, 6, 'sapphire')]);
    });

    it('Given 2D6（ruby）+1D4（amber） / When 項 0 に addColorVariant / Then 足した項は項 0 のすぐ下で、D4 の項は後ろのまま', () => {
      const d = addColorVariant(draftOf([term(2, 6, 'ruby'), term(1, 4, 'amber')]), 0);
      expect(d.spec.terms).toEqual([term(2, 6, 'ruby'), term(1, 6, 'sapphire'), term(1, 4, 'amber')]);
    });

    it('Given D6 に [amber, emerald] を覚えている・2D6 amber / When 項 0 に addColorVariant / Then 足した項は emerald', () => {
      let d = addDie(emptyDraft({ 6: ['amber', 'emerald'] }), 6);
      d = addDie(d, 6);
      expect(colorsOf(d)).toEqual(['amber']);
      expect(addColorVariant(d, 0).spec.terms[1]?.color).toBe('emerald');
    });

    it('Given D6 に [amber, amber] を覚えている（壊れた並び）・2D6 amber / When 項 0 に addColorVariant / Then 足した項は ruby', () => {
      const d = draftOf([term(2, 6, 'amber')], 0, { 6: ['amber', 'amber'] });
      expect(addColorVariant(d, 0).spec.terms[1]?.color).toBe('ruby');
    });

    it('Given 2D6（ruby）+1D6（sapphire） / When D6 を足す / Then 下の項が 2D6 sapphire になり、上の項は 2D6 ruby のまま', () => {
      const d = addDie(draftOf([term(2, 6, 'ruby'), term(1, 6, 'sapphire')]), 6);
      expect(d.spec.terms).toEqual([term(2, 6, 'ruby'), term(2, 6, 'sapphire')]);
    });

    it('Given 1D6 を色ちがいで 6 項 / When 項 0 に addColorVariant / Then 足した 7 項目の色は ruby（重複を許す）', () => {
      const d = draftOf(['ruby', 'sapphire', 'emerald', 'amethyst', 'amber', 'clear'].map((c) => term(1, 6, c as TermColor)));
      expect(nextVariantColor(d, 0)).toBe('ruby');
      const next = addColorVariant(d, 0);
      expect(next.spec.terms).toHaveLength(7);
      expect(next.spec.terms[1]?.color).toBe('ruby');
    });

    it('Given 存在しない項 / When addColorVariant / Then 同じ参照', () => {
      const d = draftOf([term(1, 6, 'ruby')]);
      expect(addColorVariant(d, 5)).toBe(d);
      expect(variantBlockOf(d, 5)).toBeNull();
    });
  });

  describe('へらす・個数', () => {
    it('Given 2D6 / When へらす / Then 1D6、もう一度で項が消える', () => {
      const d = removeDie(draftOf([term(2, 6, 'ruby')]), 6);
      expect(d.spec.terms).toEqual([term(1, 6, 'ruby')]);
      expect(removeDie(d, 6).spec.terms).toEqual([]);
    });

    it('Given 2D6 ruby + 2D6 sapphire / When D6 をへらす / Then 最後の項から減る・countOf は項をまたいで足す', () => {
      const d = draftOf([term(2, 6, 'ruby'), term(2, 6, 'sapphire')]);
      expect(countOf(d, 6)).toBe(4);
      expect(removeDie(d, 6).spec.terms).toEqual([term(2, 6, 'ruby'), term(1, 6, 'sapphire')]);
    });

    it('Given その面が無い / When へらす / Then 同じ参照', () => {
      const d = draftOf([term(2, 6, 'ruby')]);
      expect(removeDie(d, 4)).toBe(d);
      expect(countOf(d, 4)).toBe(0);
    });
  });

  describe('修正値', () => {
    it('Given 項が無い（修正値 0） / When +1・-1 の理由を見る / Then どちらも no-dice で、shiftModifier は同じ参照', () => {
      expect(modifierBlockOf(EMPTY_DRAFT, 1)).toBe('no-dice');
      expect(modifierBlockOf(EMPTY_DRAFT, -1)).toBe('no-dice');
      expect(shiftModifier(EMPTY_DRAFT, 1)).toBe(EMPTY_DRAFT);
    });

    it('Given 1D6+2 / When D6 をへらす / Then 項は無く修正値は 2 のまま、+1 の理由は no-dice', () => {
      const d = removeDie(draftOf([term(1, 6, 'ruby')], 2), 6);
      expect(d.spec.terms).toEqual([]);
      expect(d.spec.modifier).toBe(2);
      expect(modifierBlockOf(d, 1)).toBe('no-dice');
    });

    it('Given 修正値 999 / When +1 の理由を見る / Then modifier-max、-999 の -1 は modifier-min', () => {
      const hi = draftOf([term(1, 6, 'ruby')], MAX_MODIFIER_ABS);
      expect(modifierBlockOf(hi, 1)).toBe('modifier-max');
      expect(modifierBlockOf(hi, -1)).toBeNull();
      expect(shiftModifier(hi, 1)).toBe(hi);
      const lo = draftOf([term(1, 6, 'ruby')], -MAX_MODIFIER_ABS);
      expect(modifierBlockOf(lo, -1)).toBe('modifier-min');
      expect(modifierBlockOf(lo, 1)).toBeNull();
      expect(shiftModifier(lo, -1)).toBe(lo);
    });

    it('Given 1D6 / When +1 を 2 回・-1 を 3 回 / Then 修正値は -1', () => {
      let d: Draft = draftOf([term(1, 6, 'ruby')]);
      d = shiftModifier(shiftModifier(d, 1), 1);
      expect(d.spec.modifier).toBe(2);
      d = shiftModifier(shiftModifier(shiftModifier(d, -1), -1), -1);
      expect(d.spec.modifier).toBe(-1);
      expect(notationOf(d)).toBe('1D6-1');
    });
  });

  describe('色の変更と記法', () => {
    it('Given 1D6 / When 色を変える / Then その項だけが変わり faceColors は変わらない', () => {
      const d = draftOf([term(1, 6, 'ruby'), term(1, 4, 'sapphire')], 0, { 6: ['amber'] });
      const next = setTermColor(d, 1, 'clear');
      expect(colorsOf(next)).toEqual(['ruby', 'clear']);
      expect(next.faceColors).toBe(d.faceColors);
      expect(setTermColor(d, 9, 'clear')).toBe(d);
    });

    it('Given 項のある式 / When notationOf / Then formatExpr と同じ', () => {
      const d = draftOf([term(2, 6, 'ruby'), term(2, 6, 'sapphire')], 3);
      expect(notationOf(d)).toBe(formatExpr(d.spec));
      expect(notationOf(d)).toBe('2D6+2D6+3');
    });

    it('Given 修正値だけの式 / When isRollable / Then 偽', () => {
      expect(isRollable(draftOf([], 3))).toBe(false);
    });
  });

  describe('覚えた色の更新（rememberColors）', () => {
    it('Given { 6: [ruby], 8: [clear] } / When 2D6（sapphire）+1D4（amber）を振った / Then { 6: [sapphire], 4: [amber], 8: [clear] }', () => {
      const next = rememberColors({ 6: ['ruby'], 8: ['clear'] }, { terms: [term(2, 6, 'sapphire'), term(1, 4, 'amber')], modifier: 0 });
      expect(next).toEqual({ 6: ['sapphire'], 4: ['amber'], 8: ['clear'] });
    });

    it('Given 2D6（ruby）+2D6（sapphire）+1D4 / When rememberColors / Then D6 は [ruby, sapphire]（項の順）', () => {
      const next = rememberColors({}, { terms: [term(2, 6, 'ruby'), term(2, 6, 'sapphire'), term(1, 4, 'emerald')], modifier: 0 });
      expect(next[6]).toEqual(['ruby', 'sapphire']);
    });

    it('Given 1D6 を色ちがいで 7 項 / When rememberColors / Then D6 の並びは先頭の 6 色', () => {
      const terms = Array.from({ length: 7 }, (_, i) => term(1, 6, DICE_COLORS[i % DICE_COLORS.length] ?? 'ruby'));
      const next = rememberColors({}, { terms, modifier: 0 });
      expect(next[6]).toHaveLength(MAX_REMEMBERED_COLORS);
      expect(next[6]).toEqual(terms.slice(0, 6).map((t) => t.color));
    });

    it('Given 前の並び / When rememberColors / Then 前の並びを書き換えない', () => {
      const prev: FaceColors = { 6: ['ruby'] };
      rememberColors(prev, { terms: [term(1, 6, 'amber')], modifier: 0 });
      expect(prev).toEqual({ 6: ['ruby'] });
    });
  });

  it('Given 項の既定の色 / When 見る / Then おまかせ（1 個ずつ色を変える）', () => {
    expect(DEFAULT_TERM_COLOR).toBe('auto');
  });

  describe('おまかせの色', () => {
    it('Given おまかせの 2D6（ruby・sapphire になる） / When 色ちがいで足す / Then 足す項は具体的な色で、おまかせの 2 個と重ならない', () => {
      const d = addColorVariant(draftOf([term(2, 6, 'auto')], 0, { 6: ['auto', 'auto'] }), 0);
      expect(d.spec.terms).toEqual([term(2, 6, 'auto'), term(1, 6, 'emerald')]);
    });

    /** 差し込んだ後の式の、振りの中のダイスごとの色（サーバーと同じ割り振り） */
    const dieColorsOf = (d: Draft): string[] => assignDiceColors(d.spec.terms);

    it('Given おまかせの 1D6+1D6 / When 1 項目で色ちがいで足す / Then 差し込んだ後の 3 個の色がすべて違う（後ろの項の通し番号がずれても重ならない）', () => {
      const d = addColorVariant(draftOf([term(1, 6, 'auto'), term(1, 6, 'auto')]), 0);
      const colors = dieColorsOf(d);
      expect(colors).toHaveLength(3);
      expect(new Set(colors).size).toBe(3);
      expect(d.spec.terms[1]?.color).toBe('sapphire');
      expect(colors[2]).toBe('emerald');
    });

    it('Given おまかせの 3 項 / When 真ん中の項で色ちがいで足す / Then 足した項の色は、ほかのどのダイスとも重ならない', () => {
      const d = addColorVariant(draftOf([term(2, 6, 'auto'), term(1, 4, 'auto'), term(2, 8, 'auto')]), 1);
      const colors = dieColorsOf(d);
      const added = d.spec.terms[2]?.color as string;
      expect(colors.filter((c) => c === added)).toHaveLength(1);
    });

    it('Given 色を選んだ項とおまかせの項が混ざった式 / When 色ちがいで足す / Then 選んだ色・おまかせのダイスとも重ならない', () => {
      const d = addColorVariant(draftOf([term(1, 6, 'ruby'), term(1, 4, 'auto'), term(1, 6, 'auto'), term(1, 8, 'auto')]), 0);
      const added = d.spec.terms[1]?.color as string;
      expect(dieColorsOf(d).filter((c) => c === added)).toHaveLength(1);
      expect(added).not.toBe('ruby');
    });

    it('Given 覚えた色がおまかせのダイスと重なる / When 色ちがいで足す / Then 覚えた色は使わず、重ならない色を選ぶ', () => {
      // 1D6 auto（ruby）+1D6 auto。差し込むと 3 個目が emerald になる。覚えた 2 番目は emerald
      const d = addColorVariant(draftOf([term(1, 6, 'auto'), term(1, 6, 'auto')], 0, { 6: ['auto', 'emerald'] }), 0);
      expect(d.spec.terms[1]?.color).not.toBe('emerald');
      expect(new Set(dieColorsOf(d)).size).toBe(3);
    });

    it('Given 6 色が使われ ruby だけ 2 個 / When 色ちがいで足す / Then 色が尽きたので、いちばん使われていない色（同数なら DICE_COLORS の順で先）を選ぶ', () => {
      const d = draftOf([term(2, 6, 'ruby'), ...(['sapphire', 'emerald', 'amethyst', 'amber', 'clear'] as const).map((c) => term(1, 6, c))]);
      expect(nextVariantColor(d, 0)).toBe('sapphire');
    });

    it('Given 2D6 ruby / When 色をおまかせに戻す / Then その項だけ auto になる', () => {
      const d = setTermColor(draftOf([term(2, 6, 'ruby'), term(1, 4, 'amber')]), 0, 'auto');
      expect(colorsOf(d)).toEqual(['auto', 'amber']);
    });

    it('Given おまかせの 2D6 を振った / When rememberColors / Then おまかせも覚える（次に足した D6 もおまかせ）', () => {
      const remembered = rememberColors({}, { terms: [term(2, 6, 'auto')], modifier: 0 });
      expect(remembered[6]).toEqual(['auto']);
      expect(colorsOf(addDie(emptyDraft(remembered), 6))).toEqual(['auto']);
    });
  });
});
