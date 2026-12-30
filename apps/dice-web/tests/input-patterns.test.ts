import { describe, expect, it } from 'vitest';
import type { RollSpec } from '@tasuki/dice-core';
import { EMPTY_DRAFT, notationOf, type Draft } from '../src/input/draft';
import {
  INITIAL_PATTERNS,
  MAX_PATTERNS,
  MAX_PATTERN_NAME,
  addPattern,
  applyPattern,
  normalizePatternName,
  orderForDisplay,
  parsePattern,
  patternExpr,
  removePattern,
  updatePattern,
  type Pattern,
} from '../src/input/patterns';

const attack: RollSpec = { terms: [{ count: 1, sides: 20, color: 'ruby' }], modifier: 5 };
const damage: RollSpec = { terms: [{ count: 2, sides: 6, color: 'auto' }], modifier: 3 };
let seq = 0;
const newId = (): string => `p${(seq += 1)}`;

function filled(n: number): Pattern[] {
  return Array.from({ length: n }, (_, i) => ({ id: `x${i}`, name: `n${i}`, spec: damage }));
}

/**
 * @requirements #769 設計 §3（保存したパターン。純粋な足す・直す・消す・上限・初めの札）
 */
describe('保存したパターン（純粋）', () => {
  it('Given 初めの札 / When 見る / Then 1D6・2D6・3D6・1D10・1D20・1D100 の 6 つで、名前は無い', () => {
    expect(INITIAL_PATTERNS.map(patternExpr)).toEqual(['1D6', '2D6', '3D6', '1D10', '1D20', '1D100']);
    expect(INITIAL_PATTERNS.every((p) => p.name === '')).toBe(true);
    expect(new Set(INITIAL_PATTERNS.map((p) => p.id)).size).toBe(6);
  });

  it('Given 名前 / When 整える / Then 前後の空白を除き、20 字までに切る（空でもよい）', () => {
    expect(normalizePatternName('  攻撃  ')).toBe('攻撃');
    expect(normalizePatternName('')).toBe('');
    expect(normalizePatternName('あ'.repeat(MAX_PATTERN_NAME + 5))).toBe('あ'.repeat(MAX_PATTERN_NAME));
  });

  it('Given 式 / When 足す / Then 末尾に 1 件増え、名前は整える', () => {
    const r = addPattern([], { name: ' 攻撃 ', spec: attack }, newId);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.items).toHaveLength(1);
    expect(r.items[0]).toMatchObject({ name: '攻撃', spec: attack });
    expect(patternExpr(r.items[0] as Pattern)).toBe('1D20+5');
  });

  it('Given ダイスの無い式・上限を超える式 / When 足す / Then invalid', () => {
    expect(addPattern([], { name: 'x', spec: { terms: [], modifier: 0 } }, newId)).toEqual({ ok: false, reason: 'invalid' });
    const tooMany: RollSpec = { terms: [{ count: 99, sides: 6, color: 'auto' }], modifier: 0 };
    expect(addPattern([], { name: 'x', spec: tooMany }, newId)).toEqual({ ok: false, reason: 'invalid' });
  });

  it(`Given ${MAX_PATTERNS} 件 / When 足す / Then full で、増やさない`, () => {
    expect(addPattern(filled(MAX_PATTERNS), { name: 'x', spec: attack }, newId)).toEqual({ ok: false, reason: 'full' });
    expect(addPattern(filled(MAX_PATTERNS - 1), { name: 'x', spec: attack }, newId).ok).toBe(true);
  });

  it('Given 保存した 1 件 / When 直す / Then 同じ位置で名前と式が替わり、ほかは変わらない', () => {
    const items = filled(3);
    const r = updatePattern(items, 'x1', { name: '新', spec: attack });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.items.map((p) => p.id)).toEqual(['x0', 'x1', 'x2']);
    expect(r.items[1]).toMatchObject({ name: '新', spec: attack });
    expect(r.items[0]).toBe(items[0]);
  });

  it('Given 無い ID・不正な式 / When 直す / Then missing・invalid', () => {
    expect(updatePattern(filled(1), 'zzz', { name: 'a', spec: attack })).toEqual({ ok: false, reason: 'missing' });
    expect(updatePattern(filled(1), 'x0', { name: 'a', spec: { terms: [], modifier: 0 } })).toEqual({ ok: false, reason: 'invalid' });
  });

  it('Given 3 件 / When 1 件消す / Then 残りの並びは保つ。無い ID なら同じ参照', () => {
    const items = filled(3);
    expect(removePattern(items, 'x1').map((p) => p.id)).toEqual(['x0', 'x2']);
    expect(removePattern(items, 'zzz')).toBe(items);
  });

  it('Given 保存の生の項目 / When 読む / Then 形と式が正しいものだけ Pattern になる', () => {
    expect(parsePattern({ id: 'a', name: '攻撃', spec: attack })).toEqual({ id: 'a', name: '攻撃', spec: attack });
    expect(parsePattern({ id: 'a', spec: damage })).toEqual({ id: 'a', name: '', spec: damage });
    expect(parsePattern(null)).toBeNull();
    expect(parsePattern({ name: 'x', spec: attack })).toBeNull();
    expect(parsePattern({ id: 'a', name: 5, spec: attack })).toBeNull();
    expect(parsePattern({ id: 'a', name: 'x', spec: { terms: [], modifier: 0 } })).toBeNull();
    expect(parsePattern({ id: 'a', name: 'x', spec: { terms: [{ count: 1, sides: 7, color: 'auto' }], modifier: 0 } })).toBeNull();
    expect(parsePattern({ id: 'a', name: 'あ'.repeat(MAX_PATTERN_NAME + 1), spec: attack })).toBeNull();
  });

  it('Given 組んでいる式 / When パターンを呼び出す / Then 式を置き換え、覚えた色の控えは保つ', () => {
    const prev: Draft = { spec: { terms: [{ count: 1, sides: 4, color: 'amber' }], modifier: 1 }, faceColors: { 6: ['amber'] }, usedColors: { 4: ['amber'] } };
    const next = applyPattern(prev, { id: 'a', name: '攻撃', spec: attack });
    expect(next.spec).toEqual(attack);
    expect(notationOf(next)).toBe('1D20+5');
    expect(next.faceColors).toBe(prev.faceColors);
    expect(next.usedColors).toBe(prev.usedColors);
  });

  it('Given 手を付けていない初めの札 / When 呼び出す / Then その面の覚えた色を使う（今のよく使う式と同じ）', () => {
    const initial = INITIAL_PATTERNS.find((p) => patternExpr(p) === '2D6') as Pattern;
    const next = applyPattern({ ...EMPTY_DRAFT, faceColors: { 6: ['amber'] } }, initial);
    expect(next.spec.terms[0]?.color).toBe('amber');
    expect(next.spec.modifier).toBe(0);
  });

  it('Given 初めの札の後ろに、保存した札・式を直した初めの札・名前だけ付けた初めの札 / When 見せる順にする / Then 使う人のものが今の並びのまま前、手を付けていない初めの札が後ろ', () => {
    // Given
    const [a, b, c, d] = INITIAL_PATTERNS as readonly [Pattern, Pattern, Pattern, Pattern];
    const edited: Pattern = { ...b, spec: { terms: [{ count: 2, sides: 6, color: 'ruby' }], modifier: 2 } };
    const named: Pattern = { ...c, name: '回復' };
    const own: Pattern = { id: 'own', name: '', spec: attack };
    const items = [a, edited, named, d, own];
    // When
    const shown = orderForDisplay(items);
    // Then
    expect(shown).toEqual([edited, named, own, a, d]);
    expect(items).toEqual([a, edited, named, d, own]);
  });

  it('Given 空の一覧・初めの札だけ / When 見せる順にする / Then 並びは変わらない', () => {
    // Given
    const none: readonly Pattern[] = [];
    // When
    const results = [orderForDisplay(none), orderForDisplay(INITIAL_PATTERNS)];
    // Then
    expect(results).toEqual([[], INITIAL_PATTERNS]);
  });

  it('Given 直した初めの札 / When 呼び出す / Then 保存した式のとおり（覚えた色で上書きしない）', () => {
    const initial = INITIAL_PATTERNS.find((p) => patternExpr(p) === '2D6') as Pattern;
    const edited: Pattern = { ...initial, spec: { terms: [{ count: 2, sides: 6, color: 'ruby' }], modifier: 2 } };
    const next = applyPattern({ ...EMPTY_DRAFT, faceColors: { 6: ['amber'] } }, edited);
    expect(next.spec).toEqual(edited.spec);
  });
});
