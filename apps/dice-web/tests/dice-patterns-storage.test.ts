import { beforeEach, describe, expect, it } from 'vitest';
import { INITIAL_PATTERNS, type Pattern } from '../src/input/patterns';
import { DICE_PATTERNS_KEY, DICE_PATTERNS_VERSION, loadPatterns, savePatterns } from '../src/storage/dice-patterns';

const attack: Pattern = { id: 'a', name: '攻撃', spec: { terms: [{ count: 1, sides: 20, color: 'ruby' }], modifier: 5 } };
const damage: Pattern = { id: 'b', name: '', spec: { terms: [{ count: 2, sides: 6, color: 'auto' }], modifier: 3 } };

beforeEach(() => localStorage.clear());

/** 読み書きに失敗する保存先（保存禁止・容量超過の環境） */
function brokenStorage(over: Partial<Storage>): Storage {
  return { ...localStorage, getItem: () => null, setItem: () => undefined, ...over } as unknown as Storage;
}

/**
 * @requirements #769 設計 §3（保存したパターンは端末に置く。鍵・版・上限・読めない保存を上書きしない）
 */
describe('保存したパターンの端末の保存', () => {
  it('Given 鍵が無い / When 読む / Then 初めの札 6 つ。端末へは書かない', () => {
    expect(loadPatterns()).toEqual(INITIAL_PATTERNS);
    expect(localStorage.getItem(DICE_PATTERNS_KEY)).toBeNull();
  });

  it('Given 保存 / When 読み直す / Then 同じ並びで戻り、鍵・版・items の形で書かれている', () => {
    expect(savePatterns([attack, damage])).toBe(true);
    expect(loadPatterns()).toEqual([attack, damage]);
    expect(JSON.parse(localStorage.getItem(DICE_PATTERNS_KEY) ?? '')).toEqual({ version: DICE_PATTERNS_VERSION, items: [attack, damage] });
    expect(DICE_PATTERNS_KEY).toBe('tasuki.dice.patterns');
    expect(DICE_PATTERNS_VERSION).toBe(1);
  });

  it('Given 全部消して保存 / When 読む / Then 空のまま（初めの札へ戻さない）', () => {
    expect(savePatterns([])).toBe(true);
    expect(loadPatterns()).toEqual([]);
  });

  it('Given 壊れた JSON / When 読む / Then 初めの札を出し、保存は書かない（上書きしない）', () => {
    localStorage.setItem(DICE_PATTERNS_KEY, '{oops');
    expect(loadPatterns()).toEqual(INITIAL_PATTERNS);
    expect(savePatterns([attack])).toBe(false);
    expect(localStorage.getItem(DICE_PATTERNS_KEY)).toBe('{oops');
  });

  it('Given 別の版の保存 / When 保存 / Then 書かない', () => {
    const other = JSON.stringify({ version: 9, items: [{ future: true }] });
    localStorage.setItem(DICE_PATTERNS_KEY, other);
    expect(savePatterns([attack])).toBe(false);
    expect(localStorage.getItem(DICE_PATTERNS_KEY)).toBe(other);
  });

  it('Given 合わない項目が混じる / When 読む / Then 合う項目だけを返し、保存しても合わない項目は生のまま残す', () => {
    const odd = { id: 'z', name: 'x', spec: { terms: [], modifier: 0 }, extra: 1 };
    localStorage.setItem(DICE_PATTERNS_KEY, JSON.stringify({ version: 1, items: [attack, odd] }));
    expect(loadPatterns()).toEqual([attack]);
    expect(savePatterns([attack, damage])).toBe(true);
    expect(JSON.parse(localStorage.getItem(DICE_PATTERNS_KEY) ?? '').items).toEqual([attack, damage, odd]);
  });

  it('Given 保存先が無い・書けない・取れない / When 読む・書く / Then 投げず、初めの札と false', () => {
    expect(loadPatterns(null)).toEqual(INITIAL_PATTERNS);
    expect(savePatterns([attack], null)).toBe(false);
    expect(savePatterns([attack], brokenStorage({ setItem: () => { throw new Error('quota'); } }))).toBe(false);
    expect(loadPatterns(brokenStorage({ getItem: () => { throw new Error('denied'); } }))).toEqual(INITIAL_PATTERNS);
  });
});
