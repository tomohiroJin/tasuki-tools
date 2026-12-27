// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readVersionedList, safeLocalStorage, writeVersionedList, type Migrations } from '../src/device/index.js';

/**
 * `@tasuki/web-kit/device` の版つきの保存の読み書き（#723）。agenda・checkin・roulette の端末の保存が使う。
 * 境界の入力は、寄せる前の各アプリのテスト（`saved-scenarios`・`regulars-storage`・`records-store`・`recent-store`）が見ていたものを写した。
 */

const KEY = 'tasuki.test.items';

/** メモリの Storage。`failGet`・`failSet` で投げる環境を作る */
function memoryStorage(initial?: string): Storage & { failGet: boolean; failSet: boolean } {
  const map = new Map<string, string>(initial === undefined ? [] : [[KEY, initial]]);
  return {
    failGet: false,
    failSet: false,
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    key: (i: number) => [...map.keys()][i] ?? null,
    getItem(k: string) {
      if (this.failGet) throw new Error('SecurityError');
      return map.get(k) ?? null;
    },
    setItem(k: string, v: string) {
      if (this.failSet) throw new Error('QuotaExceededError');
      map.set(k, v);
    },
    removeItem: (k: string) => void map.delete(k),
  };
}

const NO_MIGRATIONS: Migrations = {};

describe('readVersionedList', () => {
  it('保存が無ければ、空の列として読める', () => {
    expect(readVersionedList(memoryStorage(), KEY, 1, NO_MIGRATIONS)).toEqual({ kind: 'ok', rawItems: [] });
  });

  it('いまの版の保存は、項目を検証せずに生のまま返す（合わない項目も落とさない）', () => {
    // Given
    const items = [{ id: 'a' }, 42, null, 's', { future: true }];
    const s = memoryStorage(JSON.stringify({ version: 1, items }));
    // When / Then（読んだ結果をその場で見るので、呼び出しと検証が同じ式になる）
    expect(readVersionedList(s, KEY, 1, NO_MIGRATIONS)).toEqual({ kind: 'ok', rawItems: items });
  });

  it.each([
    ['壊れた JSON', '{"version":1,"items":['],
    ['空の文字列', ''],
    ['オブジェクトでない（数）', '1'],
    ['オブジェクトでない（null）', 'null'],
    ['配列', '[]'],
    ['版が無い', '{"items":[]}'],
    ['版が数でない', '{"version":"1","items":[]}'],
    ['知らない版（移行が無い）', '{"version":2,"items":[]}'],
    ['items が無い', '{"version":1}'],
    ['items が配列でない', '{"version":1,"items":{"a":1}}'],
  ])('%s は読めない保存（unreadable）', (_name, text) => {
    // Given（表の各行が、保存されている文字列）
    // When / Then（読んだ結果をその場で見るので、呼び出しと検証が同じ式になる）
    expect(readVersionedList(memoryStorage(text), KEY, 1, NO_MIGRATIONS)).toEqual({ kind: 'unreadable' });
  });

  it('getItem が投げても、投げずに unreadable を返す', () => {
    // Given
    const s = memoryStorage(JSON.stringify({ version: 1, items: [] }));
    s.failGet = true;
    // When / Then（読んだ結果をその場で見るので、呼び出しと検証が同じ式になる）
    expect(readVersionedList(s, KEY, 1, NO_MIGRATIONS)).toEqual({ kind: 'unreadable' });
  });

  it('古い版は、migrations を順に当てて、いまの版の形で読む', () => {
    // Given
    const s = memoryStorage(JSON.stringify({ version: 0, list: ['a', 'b'] }));
    const migrations: Migrations = {
      0: (raw) => ({ version: 1, entries: (raw as { list: string[] }).list }),
      1: (raw) => ({ version: 2, items: (raw as { entries: string[] }).entries.map((id) => ({ id })) }),
    };
    // When / Then（読んだ結果をその場で見るので、呼び出しと検証が同じ式になる）
    expect(readVersionedList(s, KEY, 2, migrations)).toEqual({ kind: 'ok', rawItems: [{ id: 'a' }, { id: 'b' }] });
  });

  it('いまの版の保存には、migrations を当てない', () => {
    // Given
    const step = vi.fn((raw: unknown) => raw);
    const s = memoryStorage(JSON.stringify({ version: 1, items: [1] }));
    // When / Then（読んだ結果をその場で見るので、呼び出しと検証が同じ式になる）
    expect(readVersionedList(s, KEY, 1, { 1: step, 0: step })).toEqual({ kind: 'ok', rawItems: [1] });
    expect(step).not.toHaveBeenCalled();
  });

  // 「版が数でない」の判定そのものを守る（#723 のレビュー）。上の表の「版が数でない」は移行が無い局面なので、
  // 判定を外しても「移行が無い」で同じ unreadable になり、判定の有無で結果が分かれない。
  // 分かれるのは、文字列の版と同じ鍵の移行があるとき（`migrations["0"]` は `migrations[0]` と同じ項目を引く）。
  // 期待値は寄せる前の各アプリの実装と同じ（`typeof cur.version !== 'number'` なら読めない保存）。
  it.each([
    ['文字列の "0"', '{"version":"0","items":[1]}'],
    ['真偽値', '{"version":false,"items":[1]}'],
    ['null', '{"version":null,"items":[1]}'],
    ['配列 [0]', '{"version":[0],"items":[1]}'],
  ])('版が数でない（%s）保存は、同じ鍵の移行があっても移さず、読めない保存にする', (_name, text) => {
    // Given
    const step = vi.fn(() => ({ version: 1, items: ['migrated'] }));
    const migrations = { 0: step, false: step, null: step } as unknown as Migrations;
    // When / Then（読んだ結果をその場で見るので、呼び出しと検証が同じ式になる）
    expect(readVersionedList(memoryStorage(text), KEY, 1, migrations)).toEqual({ kind: 'unreadable' });
    expect(step).not.toHaveBeenCalled();
  });

  it('移行の結果の版が数でなければ、続きの移行を当てず、読めない保存にする', () => {
    // Given
    const second = vi.fn(() => ({ version: 2, items: ['migrated'] }));
    const migrations: Migrations = { 0: () => ({ version: '1', items: [1] }), 1: second };
    const s = memoryStorage(JSON.stringify({ version: 0, items: [1] }));
    // When / Then（読んだ結果をその場で見るので、呼び出しと検証が同じ式になる）
    expect(readVersionedList(s, KEY, 2, migrations)).toEqual({ kind: 'unreadable' });
    expect(second).not.toHaveBeenCalled();
  });

  it.each<[string, Migrations]>([
    ['途中の版の移行が欠けている', { 0: (raw) => ({ ...(raw as object), version: 5 }) }],
    ['移行が投げる', { 0: () => { throw new Error('boom'); } }],
    ['移行がオブジェクトでないものを返す', { 0: () => null }],
    ['移行が版を進めない（止まらない）', { 0: (raw) => raw }],
    ['移行の結果の items が配列でない', { 0: () => ({ version: 1, items: 'x' }) }],
  ])('%s ときは unreadable（投げない・止まる）', (_name, migrations) => {
    // Given
    const s = memoryStorage(JSON.stringify({ version: 0, items: [1] }));
    // When / Then（読んだ結果をその場で見るので、呼び出しと検証が同じ式になる）
    expect(readVersionedList(s, KEY, 1, migrations)).toEqual({ kind: 'unreadable' });
  });

  it('別の鍵の保存は読まない', () => {
    const s = memoryStorage(JSON.stringify({ version: 1, items: [1] }));
    expect(readVersionedList(s, 'tasuki.test.other', 1, NO_MIGRATIONS)).toEqual({ kind: 'ok', rawItems: [] });
  });
});

describe('writeVersionedList', () => {
  it('版と項目の列を、この順の鍵で書く', () => {
    // Given
    const s = memoryStorage();
    // When / Then（書けたかの戻り値をその場で見るので、呼び出しと検証が同じ式になる）
    expect(writeVersionedList(s, KEY, 3, [{ id: 'a' }, 7, null])).toBe(true);
    expect(s.getItem(KEY)).toBe('{"version":3,"items":[{"id":"a"},7,null]}');
  });

  it('書いたものを同じ版で読み戻せる', () => {
    // Given
    const s = memoryStorage();
    // When
    writeVersionedList(s, KEY, 1, [{ id: 'a' }]);
    // Then
    expect(readVersionedList(s, KEY, 1, NO_MIGRATIONS)).toEqual({ kind: 'ok', rawItems: [{ id: 'a' }] });
  });

  it('setItem が投げたら（容量超過・保存禁止）、投げずに false を返し、前の中身を残す', () => {
    // Given
    const before = JSON.stringify({ version: 1, items: [{ id: 'keep' }] });
    const s = memoryStorage(before);
    s.failSet = true;
    // When / Then（書けたかの戻り値をその場で見るので、呼び出しと検証が同じ式になる）
    expect(writeVersionedList(s, KEY, 1, [])).toBe(false);
    expect(s.getItem(KEY)).toBe(before);
  });
});

describe('safeLocalStorage', () => {
  afterEach(() => vi.restoreAllMocks());

  it('取れる環境では window.localStorage を返す', () => {
    expect(safeLocalStorage()).toBe(window.localStorage);
  });

  it('取得そのものが投げる環境（保存禁止）では null', () => {
    // Given
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    // When / Then（safeLocalStorage は環境を読むだけなので、呼び出しと検証が同じ式になる）
    expect(safeLocalStorage()).toBe(null);
  });
});
