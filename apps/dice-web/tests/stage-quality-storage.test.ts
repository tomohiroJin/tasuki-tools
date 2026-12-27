// @vitest-environment jsdom
/**
 * ダイスの見た目の記憶（#725 3D の Task 5・2026-12-07 に 3 つへ・保存の版は 2）。偽の `Storage` で端末 I/O を見る。
 */
import { describe, expect, it, vi } from 'vitest';
import { STAGE_QUALITY_KEY, STAGE_QUALITY_VERSION, loadStageQuality, saveStageQuality } from '../src/storage/stage-quality';

/** 最小の偽の保存先 */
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

/** 読み書きが投げる保存先（保存禁止・容量超過の環境） */
function throwingStorage(): Storage {
  const fail = (): never => {
    throw new Error('denied');
  };
  return { length: 0, clear: fail, getItem: fail, key: fail, removeItem: fail, setItem: fail };
}

describe('ダイスの見た目の記憶', () => {
  it('Given 保存の鍵と版 / When 見る / Then 鍵は tasuki.dice.stage-quality・版は 2', () => {
    expect(STAGE_QUALITY_KEY).toBe('tasuki.dice.stage-quality');
    expect(STAGE_QUALITY_VERSION).toBe(2);
  });

  it.each(['standard', 'crystal', 'lite'] as const)('Given %s を書く / When 読む / Then 同じ値', (quality) => {
    const storage = new FakeStorage();
    expect(saveStageQuality(quality, storage)).toBe(true);
    expect(loadStageQuality(storage)).toBe(quality);
  });

  it("Given 'lite' の後に 'crystal' を書く / When 読む / Then 'crystal'", () => {
    const storage = new FakeStorage();
    saveStageQuality('lite', storage);
    expect(saveStageQuality('crystal', storage)).toBe(true);
    expect(loadStageQuality(storage)).toBe('crystal');
  });

  it("Given 何も書いていない / When 読む / Then 既定の 'standard'", () => {
    expect(loadStageQuality(new FakeStorage())).toBe('standard');
  });

  it.each([
    ["知らない値 'gold'", JSON.stringify({ version: 2, items: ['gold'] })],
    ['空の列', JSON.stringify({ version: 2, items: [] })],
    ['数の項', JSON.stringify({ version: 2, items: [1] })],
    ['壊れた JSON', '{not json'],
    ['先の版', JSON.stringify({ version: 3, items: ['lite'] })],
    ['items が配列でない', JSON.stringify({ version: 2, items: 'lite' })],
  ])("Given %s の保存 / When 読む / Then 'standard'", (_label, raw) => {
    const storage = new FakeStorage();
    storage.setItem(STAGE_QUALITY_KEY, raw);
    expect(loadStageQuality(storage)).toBe('standard');
  });

  it.each([
    ['壊れた JSON', '{not json'],
    ['先の版', JSON.stringify({ version: 3, items: ['lite'] })],
  ])('Given %s の保存 / When 書く / Then 上書きせず false', (_label, raw) => {
    const storage = new FakeStorage();
    storage.setItem(STAGE_QUALITY_KEY, raw);
    expect(saveStageQuality('lite', storage)).toBe(false);
    expect(storage.getItem(STAGE_QUALITY_KEY)).toBe(raw);
  });

  describe('版 1（クリスタル版・軽量版の 2 つだった頃）の保存は、言葉の意味を保って読む', () => {
    it("Given 版 1 の 'lite' / When 読む / Then 'lite'（軽い表示のまま）", () => {
      const storage = new FakeStorage();
      storage.setItem(STAGE_QUALITY_KEY, JSON.stringify({ version: 1, items: ['lite'] }));
      expect(loadStageQuality(storage)).toBe('lite');
    });

    it("Given 版 1 の 'crystal' / When 読む / Then 'standard'（前の既定の見た目は「ふつう」になった。新しい 'crystal' にはならない）", () => {
      const storage = new FakeStorage();
      storage.setItem(STAGE_QUALITY_KEY, JSON.stringify({ version: 1, items: ['crystal'] }));
      expect(loadStageQuality(storage)).toBe('standard');
    });

    it("Given 版 1 の知らない値・壊れた形 / When 読む / Then 'standard'", () => {
      for (const doc of [{ version: 1, items: ['gold'] }, { version: 1, items: 'lite' }, { version: 1 }]) {
        const storage = new FakeStorage();
        storage.setItem(STAGE_QUALITY_KEY, JSON.stringify(doc));
        expect(loadStageQuality(storage)).toBe('standard');
      }
    });

    it('Given 版 1 の保存 / When 書く / Then 版 2 で書き直す', () => {
      const storage = new FakeStorage();
      storage.setItem(STAGE_QUALITY_KEY, JSON.stringify({ version: 1, items: ['lite'] }));
      expect(saveStageQuality('crystal', storage)).toBe(true);
      expect(JSON.parse(storage.getItem(STAGE_QUALITY_KEY) as string)).toEqual({ version: 2, items: ['crystal'] });
    });
  });

  it("Given getItem・setItem が投げる保存先 / When 読む・書く / Then 'standard'・false で、例外を出さない", () => {
    const storage = throwingStorage();
    expect(loadStageQuality(storage)).toBe('standard');
    expect(saveStageQuality('lite', storage)).toBe(false);
  });

  it("Given 保存先が無い（null） / When 読む・書く / Then 'standard'・false", () => {
    expect(loadStageQuality(null)).toBe('standard');
    expect(saveStageQuality('lite', null)).toBe(false);
  });

  it("Given window.localStorage の取得そのものが投げる環境 / When 引数なしで読む・書く / Then 'standard'・false で、例外を出さない", () => {
    const denied = vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new Error('denied');
    });
    try {
      expect(loadStageQuality()).toBe('standard');
      expect(saveStageQuality('lite')).toBe(false);
    } finally {
      denied.mockRestore();
    }
  });

  it('Given 書いた値 / When 保存の中身を見る / Then 見た目の 1 語（standard・crystal・lite のどれか）だけ', () => {
    const storage = new FakeStorage();
    saveStageQuality('lite', storage);
    expect(JSON.parse(storage.getItem(STAGE_QUALITY_KEY) as string)).toEqual({ version: 2, items: ['lite'] });
    saveStageQuality('crystal', storage);
    expect(JSON.parse(storage.getItem(STAGE_QUALITY_KEY) as string)).toEqual({ version: 2, items: ['crystal'] });
  });

  it('Given 引数なし / When jsdom の localStorage に書いて読む / Then 端末の保存先を使う', () => {
    localStorage.clear();
    expect(saveStageQuality('lite')).toBe(true);
    expect(loadStageQuality()).toBe('lite');
    localStorage.clear();
  });
});
