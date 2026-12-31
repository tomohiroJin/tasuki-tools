// @vitest-environment jsdom
/**
 * ダイスの見た目の記憶（#725 3D の Task 5・#913 で材質と軽い表示の 2 つに。保存の版は 3）。偽の `Storage` で端末 I/O を見る。
 */
import { describe, expect, it, vi } from 'vitest';
import { STAGE_QUALITY_KEY, STAGE_QUALITY_VERSION, loadStageQuality, saveStageQuality } from '../src/storage/stage-quality';
import { LOOKS } from './support/looks';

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

const STANDARD = LOOKS.standard;
const stored = (doc: unknown): FakeStorage => {
  const storage = new FakeStorage();
  storage.setItem(STAGE_QUALITY_KEY, typeof doc === 'string' ? doc : JSON.stringify(doc));
  return storage;
};
const written = (storage: Storage): unknown => JSON.parse(storage.getItem(STAGE_QUALITY_KEY) as string);

describe('ダイスの見た目の記憶', () => {
  it('Given 保存の鍵と版 / When 見る / Then 鍵は tasuki.dice.stage-quality・版は 3', () => {
    expect(STAGE_QUALITY_KEY).toBe('tasuki.dice.stage-quality');
    expect(STAGE_QUALITY_VERSION).toBe(3);
  });

  it.each(Object.values(LOOKS))('Given 材質 $material・軽い表示 $lite を書く / When 読む / Then 同じ組', (quality) => {
    const storage = new FakeStorage();
    expect(saveStageQuality(quality, storage)).toBe(true);
    expect(loadStageQuality(storage)).toEqual(quality);
  });

  it('Given 何も書いていない / When 読む / Then 既定（ふつう・軽い表示は切）', () => {
    expect(loadStageQuality(new FakeStorage())).toEqual(STANDARD);
  });

  it.each([
    ["知らない材質 'gold'", { version: 3, items: ['gold'] }],
    ['空の列', { version: 3, items: [] }],
    ['数の項', { version: 3, items: [1] }],
    ['壊れた JSON', '{not json'],
    ['先の版', { version: 4, items: ['crystal', 'lite'] }],
    ['items が配列でない', { version: 3, items: 'lite' }],
  ])('Given %s の保存 / When 読む / Then 既定', (_label, doc) => {
    expect(loadStageQuality(stored(doc))).toEqual(STANDARD);
  });

  it('Given 知らない材質と軽い表示 / When 読む / Then 材質だけ既定にし、軽い表示は残す（重い端末を重くしない）', () => {
    expect(loadStageQuality(stored({ version: 3, items: ['gold', 'lite'] }))).toEqual(LOOKS.lite);
  });

  it('Given 2 つ目の項が知らない言葉 / When 読む / Then 軽い表示は切', () => {
    expect(loadStageQuality(stored({ version: 3, items: ['crystal', 'heavy'] }))).toEqual(LOOKS.crystal);
  });

  it.each([
    ['壊れた JSON', '{not json'],
    ['先の版', JSON.stringify({ version: 4, items: ['crystal'] })],
  ])('Given %s の保存 / When 書く / Then 上書きせず false', (_label, raw) => {
    const storage = stored(raw);
    expect(saveStageQuality(LOOKS.lite, storage)).toBe(false);
    expect(storage.getItem(STAGE_QUALITY_KEY)).toBe(raw);
  });

  describe('前の版の保存は、言葉の意味を保って読む', () => {
    it.each([
      ["版 2 の 'lite'（軽い）", { version: 2, items: ['lite'] }, LOOKS.lite],
      ["版 2 の 'crystal'", { version: 2, items: ['crystal'] }, LOOKS.crystal],
      ["版 2 の 'standard'", { version: 2, items: ['standard'] }, LOOKS.standard],
      ["版 1 の 'lite'（軽量版）", { version: 1, items: ['lite'] }, LOOKS.lite],
      ["版 1 の 'crystal'（前の既定。今の「ふつう」で、新しいクリスタルにはならない）", { version: 1, items: ['crystal'] }, LOOKS.standard],
      ['版 1 の知らない値', { version: 1, items: ['gold'] }, LOOKS.standard],
      ['版 2 の知らない値', { version: 2, items: ['gold'] }, LOOKS.standard],
      ['版 1 の壊れた形', { version: 1, items: 'lite' }, LOOKS.standard],
      ['版 2 の壊れた形', { version: 2 }, LOOKS.standard],
    ])('Given %s / When 読む / Then 意味の合う組', (_label, doc, expected) => {
      expect(loadStageQuality(stored(doc))).toEqual(expected);
    });

    it.each([1, 2])('Given 版 %s の保存 / When 書く / Then 版 3 で書き直す', (version) => {
      const storage = stored({ version, items: ['lite'] });
      expect(saveStageQuality(LOOKS.crystal, storage)).toBe(true);
      expect(written(storage)).toEqual({ version: 3, items: ['crystal'] });
    });
  });

  it("Given getItem・setItem が投げる保存先 / When 読む・書く / Then 'standard'・false で、例外を出さない", () => {
    const storage = throwingStorage();
    expect(loadStageQuality(storage)).toEqual(LOOKS.standard);
    expect(saveStageQuality(LOOKS.lite, storage)).toBe(false);
  });

  it("Given 保存先が無い（null） / When 読む・書く / Then 'standard'・false", () => {
    expect(loadStageQuality(null)).toEqual(LOOKS.standard);
    expect(saveStageQuality(LOOKS.lite, null)).toBe(false);
  });

  it("Given window.localStorage の取得そのものが投げる環境 / When 引数なしで読む・書く / Then 'standard'・false で、例外を出さない", () => {
    const denied = vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new Error('denied');
    });
    try {
      expect(loadStageQuality()).toEqual(LOOKS.standard);
      expect(saveStageQuality(LOOKS.lite)).toBe(false);
    } finally {
      denied.mockRestore();
    }
  });

  it('Given 書いた値 / When 保存の中身を見る / Then 材質の 1 語と、軽い表示のときの lite だけ', () => {
    const storage = new FakeStorage();
    saveStageQuality(LOOKS.crystalLite, storage);
    expect(written(storage)).toEqual({ version: 3, items: ['crystal', 'lite'] });
    saveStageQuality(LOOKS.standard, storage);
    expect(written(storage)).toEqual({ version: 3, items: ['standard'] });
  });

  it('Given 引数なし / When jsdom の localStorage に書いて読む / Then 端末の保存先を使う', () => {
    localStorage.clear();
    expect(saveStageQuality(LOOKS.lite)).toBe(true);
    expect(loadStageQuality()).toEqual(LOOKS.lite);
    localStorage.clear();
  });
});
