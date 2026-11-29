/**
 * 結果の記録の端末への保存（#671）。期待値はリテラルで書く（実装の関数で組まない）。
 */
import { describe, expect, it } from 'vitest';
import { MAX_RECORDS, RECORDS_KEY, RECORDS_VERSION, addRecord, deleteAllRecords, deleteRecord, loadRecords, recordsReadable } from '../src/storage/records';

const fakeStorage = (): Storage & { setCalls: number } => {
  const m = new Map<string, string>();
  const s = {
    setCalls: 0,
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    getItem: (k: string) => m.get(k) ?? null,
    key: (i: number) => [...m.keys()][i] ?? null,
    removeItem: (k: string) => void m.delete(k),
    setItem: (k: string, val: string) => {
      s.setCalls++;
      m.set(k, String(val));
    },
  };
  return s;
};

const rec = (id: string, savedAtMs: number) => ({ id, savedAtMs, title: '1 回で決める・1 人', markdown: `## 結果 ${id}\n\n- 項目：${id}` });
const SIX_HOURS = 6 * 60 * 60 * 1000;
const put = (s: Storage, doc: unknown): void => s.setItem(RECORDS_KEY, typeof doc === 'string' ? doc : JSON.stringify(doc));
const raw = (s: Storage): { version: number; items: unknown[] } => JSON.parse(s.getItem(RECORDS_KEY) ?? 'null');

/**
 * @requirements #671（端末の記録は版つきで localStorage に持つ・50 件・同じ結果を二重に残さない）
 */
describe('結果の記録の端末への保存', () => {
  it('定数は設計のとおり', () => {
    expect(RECORDS_KEY).toBe('tasuki.roulette.records');
    expect(RECORDS_VERSION).toBe(1);
    expect(MAX_RECORDS).toBe(50);
  });

  it('Given 何も無い / When 足す / Then 版つきの形で書かれ、新しい順に読める', () => {
    const s = fakeStorage();
    expect(loadRecords(s)).toEqual([]);
    expect(addRecord(s, rec('a', 100)).ok).toBe(true);
    expect(addRecord(s, rec('b', 200)).ok).toBe(true);
    expect(raw(s)).toEqual({ version: 1, items: [rec('b', 200), rec('a', 100)] });
    expect(loadRecords(s).map((r) => r.id)).toEqual(['b', 'a']);
  });

  it('Given いちばん新しい 1 件と日時を除いた中身が同じ / When 6 時間以内にもう一度足す / Then 増えず、書き込みもしない（開き直しで増えない）', () => {
    const s = fakeStorage();
    addRecord(s, rec('a', 100));
    const before = s.setCalls;
    // 見出し（日時）の行だけが違う同じ結果。id も違う
    const again = { ...rec('b', 100 + SIX_HOURS), markdown: '## 結果（別の時刻）\n\n- 項目：a' };
    expect(addRecord(s, again)).toEqual({ ok: true, items: [rec('a', 100)] });
    expect(s.setCalls).toBe(before);
  });

  it('Given 同じ中身・6 時間以内だが回転の通し番号が違う / When 足す / Then 別の回なので残し、同じ番号なら残さない', () => {
    const s = fakeStorage();
    addRecord(s, { ...rec('a', 100), seq: 1 });
    // 続けて同じ人が当たった別の回（少人数の 1 人選び）
    addRecord(s, { ...rec('b', 200), seq: 2, markdown: '## 結果（別の時刻）\n\n- 項目：a' });
    expect(loadRecords(s).map((r) => [r.id, r.seq])).toEqual([['b', 2], ['a', 1]]);
    addRecord(s, { ...rec('c', 300), seq: 2, markdown: '## 結果（また別の時刻）\n\n- 項目：a' });
    expect(loadRecords(s)).toHaveLength(2);
  });

  it('Given 通し番号が数でない保存 / When 読む / Then 合わない項目として読み飛ばす', () => {
    const s = fakeStorage();
    put(s, { version: 1, items: [{ ...rec('a', 1), seq: 'x' }, { ...rec('b', 2), seq: 4 }, rec('c', 3)] });
    expect(loadRecords(s).map((r) => r.id)).toEqual(['c', 'b']);
  });

  it('Given いちばん新しい 1 件と同じ中身 / When 6 時間を過ぎて足す / Then 別の記録として残す', () => {
    const s = fakeStorage();
    addRecord(s, rec('a', 100));
    addRecord(s, { ...rec('b', 101 + SIX_HOURS), markdown: '## 結果（別の時刻）\n\n- 項目：a' });
    expect(loadRecords(s).map((r) => r.id)).toEqual(['b', 'a']);
  });

  it('Given 同じ中身が 2 件目にある / When 足す / Then いちばん新しい 1 件とだけ比べるので残す', () => {
    const s = fakeStorage();
    addRecord(s, rec('a', 100));
    addRecord(s, rec('b', 200));
    addRecord(s, { ...rec('c', 300), markdown: '## 結果（別の時刻）\n\n- 項目：a' });
    expect(loadRecords(s).map((r) => r.id)).toEqual(['c', 'b', 'a']);
  });

  it('Given 中身が違う / When すぐ足す / Then 残す（同じ id でも中身が違えば別の結果）', () => {
    const s = fakeStorage();
    addRecord(s, rec('a', 100));
    addRecord(s, { ...rec('a', 101), markdown: '## 結果 a\n\n- 項目：別' });
    expect(loadRecords(s)).toHaveLength(2);
  });

  it('Given 50 件ある / When 51 件目を足す / Then いちばん古い 1 件が落ちる', () => {
    const s = fakeStorage();
    for (let i = 1; i <= 50; i++) addRecord(s, rec(`r${i}`, i));
    expect(loadRecords(s)).toHaveLength(50);
    const result = addRecord(s, rec('r51', 51));
    expect(result.ok && result.items).toHaveLength(50);
    const ids = loadRecords(s).map((r) => r.id);
    expect(ids[0]).toBe('r51');
    expect(ids).not.toContain('r1');
    expect(ids).toContain('r2');
  });

  it('Given 51 件が手で書かれている / When 読む / Then 新しい 50 件だけ', () => {
    const s = fakeStorage();
    put(s, { version: 1, items: Array.from({ length: 51 }, (_, i) => rec(`r${i}`, i)) });
    const items = loadRecords(s);
    expect(items).toHaveLength(50);
    expect(items.map((r) => r.id)).not.toContain('r0');
  });

  it('Given 壊れた JSON・知らない版・形の違う文書 / When 読む / Then 空で、投げない', () => {
    for (const bad of ['{not json', JSON.stringify({ version: 99, items: [rec('a', 1)] }), JSON.stringify({ version: 1 }), 'null', '[]']) {
      const s = fakeStorage();
      put(s, bad);
      expect(loadRecords(s)).toEqual([]);
    }
  });

  it('Given 読めない保存 / When 足す・消す / Then 上書きせず unreadable', () => {
    const s = fakeStorage();
    put(s, '{not json');
    expect(addRecord(s, rec('a', 1))).toEqual({ ok: false, reason: 'unreadable' });
    expect(deleteRecord(s, 'a')).toEqual({ ok: false, reason: 'unreadable' });
    expect(deleteAllRecords(s)).toEqual({ ok: false, reason: 'unreadable' });
    expect(s.getItem(RECORDS_KEY)).toBe('{not json');
    expect(s.setCalls).toBe(1);
  });

  it('Given 合わない項目が混じる / When 読む・足す / Then 合う項目だけ読み、合わない項目は消さずに書き戻す', () => {
    const s = fakeStorage();
    const odd = { id: 'x', savedAtMs: 'いつか', title: 't', markdown: 'm' };
    put(s, { version: 1, items: [rec('a', 1), odd, 'ぶんしょう', { ...rec('b', 2), markdown: '' }, { ...rec('c', 3), title: '' }] });
    expect(loadRecords(s).map((r) => r.id)).toEqual(['a']);
    addRecord(s, rec('d', 4));
    expect(raw(s).items).toEqual([rec('d', 4), rec('a', 1), odd, 'ぶんしょう', { ...rec('b', 2), markdown: '' }, { ...rec('c', 3), title: '' }]);
  });

  it('Given 形の合わない記録 / When 足す / Then 書かない', () => {
    const s = fakeStorage();
    expect(addRecord(s, { ...rec('a', 1), markdown: '' })).toEqual({ ok: true, items: [] });
    expect(addRecord(s, { ...rec('', 1) })).toEqual({ ok: true, items: [] });
    expect(addRecord(s, { ...rec('a', Number.NaN) })).toEqual({ ok: true, items: [] });
    expect(s.setCalls).toBe(0);
  });

  it('Given 保存の状態 / When 使えるかを見る / Then 取れて読めるときだけ使える（取れない・壊れた・知らない版は使えない）', () => {
    const s = fakeStorage();
    expect(recordsReadable(s)).toBe(true);
    addRecord(s, rec('a', 1));
    expect(recordsReadable(s)).toBe(true);
    expect(recordsReadable(null)).toBe(false);
    put(s, '{not json');
    expect(recordsReadable(s)).toBe(false);
    put(s, { version: 9, items: [] });
    expect(recordsReadable(s)).toBe(false);
  });

  it('Given 書き込みが投げる環境 / When 足す / Then write-failed で、投げない', () => {
    const s = fakeStorage();
    s.setItem = () => {
      throw new Error('QuotaExceededError');
    };
    expect(addRecord(s, rec('a', 1))).toEqual({ ok: false, reason: 'write-failed' });
    expect(addRecord(null, rec('a', 1))).toEqual({ ok: false, reason: 'write-failed' });
    expect(loadRecords(null)).toEqual([]);
  });

  it('Given 読み出しが投げる環境 / When 読む・足す / Then 空・unreadable', () => {
    const s = fakeStorage();
    s.getItem = () => {
      throw new Error('SecurityError');
    };
    expect(loadRecords(s)).toEqual([]);
    expect(addRecord(s, rec('a', 1))).toEqual({ ok: false, reason: 'unreadable' });
  });

  it('Given 3 件 / When 1 件消す・すべて消す / Then その 1 件だけ・空になる', () => {
    const s = fakeStorage();
    for (const [id, at] of [['a', 1], ['b', 2], ['c', 3]] as const) addRecord(s, rec(id, at));
    const one = deleteRecord(s, 'b');
    expect(one.ok && one.items.map((r) => r.id)).toEqual(['c', 'a']);
    expect(deleteRecord(s, 'zzz')).toEqual({ ok: true, items: [rec('c', 3), rec('a', 1)] });
    expect(deleteAllRecords(s)).toEqual({ ok: true, items: [] });
    expect(raw(s)).toEqual({ version: 1, items: [] });
  });
});
