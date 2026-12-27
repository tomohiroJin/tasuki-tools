// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DICE_COLORS_KEY, DICE_COLORS_VERSION, loadFaceColors, saveRolledColors } from '../src/storage/dice-colors';

/** 偽の Storage（中身を Map で持つ。呼び出しを数えられる） */
function fakeStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: vi.fn((key: string) => data.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => void data.set(key, value)),
    removeItem: vi.fn((key: string) => void data.delete(key)),
    clear: vi.fn(() => data.clear()),
    key: vi.fn(() => null),
    length: 0,
    data,
  };
}
type Fake = ReturnType<typeof fakeStorage>;
const asStorage = (fake: Fake): Storage => fake as unknown as Storage;

const spec = (...terms: [number, 4 | 6 | 8 | 10 | 12 | 20 | 100, 'ruby' | 'sapphire' | 'emerald' | 'amethyst' | 'amber' | 'clear'][]) => ({
  terms: terms.map(([count, sides, color]) => ({ count, sides, color })),
  modifier: 0,
});

const keysOf = (x: unknown, out: string[] = []): string[] => {
  if (Array.isArray(x)) x.forEach((v) => keysOf(v, out));
  else if (typeof x === 'object' && x !== null) {
    for (const [k, v] of Object.entries(x)) {
      out.push(k);
      keysOf(v, out);
    }
  }
  return out;
};

beforeEach(() => localStorage.clear());

/** @requirements #725 設計 §4.9（面ごとに最後に使った色の並びを端末に覚える） */
describe('dice-colors（端末の保存）', () => {
  it('Given { 6: [amber, emerald], 100: [clear] } を振って書く / When 読む / Then 同じ', () => {
    const storage = fakeStorage();
    expect(saveRolledColors(spec([2, 6, 'amber'], [1, 6, 'emerald'], [1, 100, 'clear']), asStorage(storage))).toBe(true);
    expect(loadFaceColors(asStorage(storage))).toEqual({ 6: ['amber', 'emerald'], 100: ['clear'] });
  });

  it('Given 既定の保存先（localStorage） / When 振って書いて読む / Then 同じ', () => {
    expect(saveRolledColors(spec([2, 6, 'sapphire']))).toBe(true);
    expect(loadFaceColors()).toEqual({ 6: ['sapphire'] });
  });

  it('Given 書いた JSON / When キーを集める / Then version・items・sides・colors だけ（出目・名前・伏せたか・個数・式が無い）', () => {
    const storage = fakeStorage();
    saveRolledColors({ terms: [{ count: 3, sides: 6, color: 'ruby' }], modifier: 7 }, asStorage(storage));
    const text = storage.data.get(DICE_COLORS_KEY) ?? '';
    const keys = new Set(keysOf(JSON.parse(text)));
    expect(keys).toEqual(new Set(['version', 'items', 'sides', 'colors']));
    expect(JSON.parse(text).version).toBe(DICE_COLORS_VERSION);
    for (const banned of ['value', 'total', 'secret', 'name', 'count', 'modifier']) expect(keys.has(banned)).toBe(false);
  });

  it('Given 知らない面・知らない色・型の違う項目 / When 読む / Then 6 面の emerald だけ', () => {
    const storage = fakeStorage({
      [DICE_COLORS_KEY]: JSON.stringify({
        version: 1,
        items: [
          { sides: 7, colors: ['ruby'] },
          { sides: 6, colors: ['gold', 'emerald'] },
          { sides: 4, colors: 'ruby' },
        ],
      }),
    });
    expect(loadFaceColors(asStorage(storage))).toEqual({ 6: ['emerald'] });
  });

  it('Given 版 2 の値・壊れた JSON・別の型 / When 読む / Then {}', () => {
    for (const text of [JSON.stringify({ version: 2, items: [{ sides: 6, colors: ['ruby'] }] }), '{broken', '[]', '"x"', JSON.stringify({ version: 1, items: 3 })]) {
      expect(loadFaceColors(asStorage(fakeStorage({ [DICE_COLORS_KEY]: text })))).toEqual({});
    }
  });

  it('Given 壊れた JSON が入っている / When 2D6 を振って saveRolledColors / Then false で setItem は呼ばれず、保存は壊れた JSON のまま', () => {
    const storage = fakeStorage({ [DICE_COLORS_KEY]: '{broken' });
    expect(saveRolledColors(spec([2, 6, 'ruby']), asStorage(storage))).toBe(false);
    expect(storage.setItem).not.toHaveBeenCalled();
    expect(storage.data.get(DICE_COLORS_KEY)).toBe('{broken');
  });

  it('Given 版 2 の値が入っている / When 振って saveRolledColors / Then false で、版 2 の値のまま', () => {
    const v2 = JSON.stringify({ version: 2, items: [{ sides: 6, colors: ['ruby'] }] });
    const storage = fakeStorage({ [DICE_COLORS_KEY]: v2 });
    expect(saveRolledColors(spec([2, 6, 'amber']), asStorage(storage))).toBe(false);
    expect(storage.setItem).not.toHaveBeenCalled();
    expect(storage.data.get(DICE_COLORS_KEY)).toBe(v2);
  });

  it('Given D6 と、知らない面 sides 30 の項目 / When 1D4 を振って書く / Then D6 と sides 30 は生のまま残り、D4 が足される', () => {
    const d6 = { sides: 6, colors: ['emerald'] };
    const unknown = { sides: 30, colors: ['ruby'], note: 'x' };
    const storage = fakeStorage({ [DICE_COLORS_KEY]: JSON.stringify({ version: 1, items: [d6, unknown] }) });
    expect(saveRolledColors(spec([1, 4, 'amethyst']), asStorage(storage))).toBe(true);
    const items = JSON.parse(storage.data.get(DICE_COLORS_KEY) ?? '{}').items;
    expect(items).toEqual([d6, unknown, { sides: 4, colors: ['amethyst'] }]);
  });

  it('Given getItem が投げる偽の Storage / When 読む・振って書く / Then {}・false で例外を出さない', () => {
    const storage = fakeStorage();
    storage.getItem.mockImplementation(() => {
      throw new Error('denied');
    });
    expect(loadFaceColors(asStorage(storage))).toEqual({});
    expect(saveRolledColors(spec([1, 6, 'ruby']), asStorage(storage))).toBe(false);
    expect(storage.setItem).not.toHaveBeenCalled();
  });

  it('Given setItem が投げる偽の Storage / When 振って書く / Then false で例外を出さない', () => {
    const storage = fakeStorage();
    storage.setItem.mockImplementation(() => {
      throw new Error('quota');
    });
    expect(saveRolledColors(spec([1, 6, 'ruby']), asStorage(storage))).toBe(false);
  });

  it('Given 保存先が無い（null） / When 読む・書く / Then {}・false', () => {
    expect(loadFaceColors(null)).toEqual({});
    expect(saveRolledColors(spec([1, 6, 'ruby']), null)).toBe(false);
  });

  it('Given 項が無い式 / When 書く / Then 読むと {} のまま', () => {
    const storage = fakeStorage();
    expect(saveRolledColors({ terms: [], modifier: 0 }, asStorage(storage))).toBe(true);
    expect(loadFaceColors(asStorage(storage))).toEqual({});
  });
});
