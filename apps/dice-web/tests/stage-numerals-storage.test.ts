// @vitest-environment jsdom
/**
 * ダイスの目の表記の記憶（#914）。作法は `stage-quality.ts` と同じ（読めない・知らない値は既定、読めない保存は上書きしない、投げない）。
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NUMERALS_KEY, NUMERALS_VERSION, loadStageNumerals, saveStageNumerals } from '../src/storage/stage-numerals';

class FakeStorage implements Storage {
  private readonly map = new Map<string, string>();
  get length(): number {
    return this.map.size;
  }
  clear(): void {
    this.map.clear();
  }
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  key(index: number): string | null {
    return [...this.map.keys()][index] ?? null;
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
}

const stored = (doc: unknown): FakeStorage => {
  const storage = new FakeStorage();
  storage.setItem(NUMERALS_KEY, typeof doc === 'string' ? doc : JSON.stringify(doc));
  return storage;
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe('ダイスの目の表記の記憶', () => {
  it('Given 鍵と版 / When 見る / Then tasuki.dice.numerals・版 1', () => {
    expect(NUMERALS_KEY).toBe('tasuki.dice.numerals');
    expect(NUMERALS_VERSION).toBe(1);
  });

  it.each(['digits', 'kanji', 'daiji', 'roman'] as const)('Given %s を書く / When 読む / Then 同じ表記で、形は版 1 の 1 語', (numerals) => {
    const storage = new FakeStorage();
    expect(saveStageNumerals(numerals, storage)).toBe(true);
    expect(JSON.parse(storage.getItem(NUMERALS_KEY) as string)).toEqual({ version: 1, items: [numerals] });
    expect(loadStageNumerals(storage)).toBe(numerals);
  });

  it('Given 何も書いていない / When 読む / Then digits', () => {
    expect(loadStageNumerals(new FakeStorage())).toBe('digits');
  });

  it.each([
    ['知らない表記', { version: 1, items: ['greek'] }],
    ['空の列', { version: 1, items: [] }],
    ['壊れた JSON', '{not json'],
    ['先の版', { version: 2, items: ['kanji'] }],
    ['items が配列でない', { version: 1, items: 'kanji' }],
  ])('Given %s / When 読む / Then digits', (_label, doc) => {
    expect(loadStageNumerals(stored(doc))).toBe('digits');
  });

  it.each([
    ['壊れた JSON', '{not json'],
    ['先の版', JSON.stringify({ version: 2, items: ['kanji'] })],
  ])('Given %s / When 書く / Then 上書きせず false', (_label, raw) => {
    const storage = stored(raw);
    expect(saveStageNumerals('daiji', storage)).toBe(false);
    expect(storage.getItem(NUMERALS_KEY)).toBe(raw);
  });

  it('Given 投げる保存先・保存先なし / When 読む・書く / Then digits・false で、例外を出さない', () => {
    const fail = (): never => {
      throw new Error('denied');
    };
    const throwing: Storage = { length: 0, clear: fail, getItem: fail, key: fail, removeItem: fail, setItem: fail };
    expect(loadStageNumerals(throwing)).toBe('digits');
    expect(saveStageNumerals('kanji', throwing)).toBe(false);
    expect(loadStageNumerals(null)).toBe('digits');
    expect(saveStageNumerals('kanji', null)).toBe(false);
  });

  it('Given window.localStorage の取得が投げる環境 / When 引数なしで読む・書く / Then digits・false', () => {
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new Error('denied');
    });
    expect(loadStageNumerals()).toBe('digits');
    expect(saveStageNumerals('kanji')).toBe(false);
  });
});
