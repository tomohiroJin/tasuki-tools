/**
 * 終了の一覧の端末の記録（#671）。鍵 `tasuki.agenda.records`・版つき・最大 50 件・同じ回は 1 件・読めない保存は上書きしない。
 */
import { describe, expect, it } from 'vitest';
import {
  DUPLICATE_WINDOW_MS,
  MAX_RECORDS,
  RECORDS_KEY,
  addRecord,
  clearRecords,
  deleteRecord,
  loadRecords,
  type AgendaRecord,
} from '../src/storage/records';

const fakeStorage = (): Storage => {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, val) => void m.set(k, String(val)),
  };
};

const rec = (n: number): AgendaRecord => ({ id: `id-${n}`, savedAtMs: n * 1000, title: `会 ${n}`, markdown: `## 進行タイマー\n\n会 ${n}` });

describe('終了の一覧の端末の記録', () => {
  it('残して読み直すと同じ中身で、版 1 で書かれ、新しい順に並ぶ', () => {
    const s = fakeStorage();
    expect(addRecord(s, rec(1)).ok).toBe(true);
    expect(addRecord(s, rec(2)).ok).toBe(true);
    expect(loadRecords(s)).toEqual([rec(2), rec(1)]);
    expect(JSON.parse(s.getItem(RECORDS_KEY) ?? '').version).toBe(1);
  });

  it('同じ結果を開き直して残し直しても（日時の行だけが違う・6 時間以内）、1 件のまま最初の中身を変えない', () => {
    const s = fakeStorage();
    addRecord(s, rec(1));
    const again = addRecord(s, { ...rec(1), id: 'other', savedAtMs: rec(1).savedAtMs + 60_000, markdown: rec(1).markdown.replace('進行タイマー', '進行タイマー（別の日時）') });
    expect(again.ok).toBe(true);
    expect(loadRecords(s)).toEqual([rec(1)]);
  });

  it('同じ結果でも、直前の記録から 6 時間をちょうど過ぎるまでは残さず、1 ms 過ぎたら残す', () => {
    const s = fakeStorage();
    expect(DUPLICATE_WINDOW_MS).toBe(6 * 60 * 60 * 1000);
    addRecord(s, rec(1));
    addRecord(s, { ...rec(1), id: 'edge', savedAtMs: rec(1).savedAtMs + DUPLICATE_WINDOW_MS });
    expect(loadRecords(s)).toHaveLength(1);
    addRecord(s, { ...rec(1), id: 'past', savedAtMs: rec(1).savedAtMs + DUPLICATE_WINDOW_MS + 1 });
    expect(loadRecords(s).map((r) => r.id)).toEqual(['past', 'id-1']);
  });

  it('中身（日時の行を除いた文）が違えば、続けて残しても別の記録', () => {
    const s = fakeStorage();
    addRecord(s, rec(1));
    addRecord(s, { ...rec(1), id: 'b', savedAtMs: rec(1).savedAtMs + 1000, markdown: `${rec(1).markdown}\n| 別 |` });
    expect(loadRecords(s)).toHaveLength(2);
  });

  it('比べるのはいちばん新しい 1 件だけ（A → B → A は、2 つ前の A と同じでも残す）', () => {
    const s = fakeStorage();
    const base = rec(1).savedAtMs;
    addRecord(s, { ...rec(1), id: 'a1' });
    addRecord(s, { ...rec(1), id: 'b', savedAtMs: base + 1000, markdown: '## 見出し\n\n別の中身' });
    addRecord(s, { ...rec(1), id: 'a2', savedAtMs: base + 2000 });
    expect(loadRecords(s).map((r) => r.id)).toEqual(['a2', 'b', 'a1']);
  });

  it('同じ時刻に別の結果を 2 件残しても、識別は重ならない', () => {
    const s = fakeStorage();
    addRecord(s, { ...rec(1), markdown: '## 見出し\n\nA' });
    addRecord(s, { ...rec(1), markdown: '## 見出し\n\nB' });
    const ids = loadRecords(s).map((r) => r.id);
    expect(ids).toHaveLength(2);
    expect(new Set(ids).size).toBe(2);
  });

  it('上限（50 件）を超えたら、古いものから落とす', () => {
    const s = fakeStorage();
    expect(MAX_RECORDS).toBe(50);
    for (let n = 1; n <= MAX_RECORDS + 3; n++) addRecord(s, rec(n));
    const got = loadRecords(s);
    expect(got).toHaveLength(MAX_RECORDS);
    expect(got[0]).toEqual(rec(MAX_RECORDS + 3));
    expect(got.at(-1)).toEqual(rec(4));
  });

  it('ちょうど上限のときは何も落とさない', () => {
    const s = fakeStorage();
    for (let n = 1; n <= MAX_RECORDS; n++) addRecord(s, rec(n));
    expect(loadRecords(s)).toHaveLength(MAX_RECORDS);
    expect(loadRecords(s).at(-1)).toEqual(rec(1));
  });

  it('上限いっぱいのとき、残した時刻がいちばん古い記録を足しても、新しい 50 件を落とさない', () => {
    const s = fakeStorage();
    for (let n = 2; n <= MAX_RECORDS + 1; n++) addRecord(s, rec(n));
    addRecord(s, rec(1));
    const got = loadRecords(s);
    expect(got).toHaveLength(MAX_RECORDS);
    expect(got.map((r) => r.id)).not.toContain('id-1');
    expect(got.at(-1)).toEqual(rec(2));
  });

  it('1 件消す・すべて消す', () => {
    const s = fakeStorage();
    addRecord(s, rec(1));
    addRecord(s, rec(2));
    const r = deleteRecord(s, 'id-1');
    expect(r).toEqual({ ok: true, items: [rec(2)] });
    expect(clearRecords(s)).toEqual({ ok: true, items: [] });
    expect(loadRecords(s)).toEqual([]);
  });

  it('壊れた項目は読み飛ばし、残りは読める（読み込みは投げない）', () => {
    const s = fakeStorage();
    s.setItem(
      RECORDS_KEY,
      JSON.stringify({ version: 1, items: [rec(1), { id: 'x' }, null, 7, { ...rec(3), markdown: 5 }, { ...rec(4), savedAtMs: 'a' }, { ...rec(5), id: '' }, rec(2)] }),
    );
    expect(loadRecords(s)).toEqual([rec(2), rec(1)]);
  });

  it('壊れた JSON・知らない版・items が配列でない保存は空として読み、上書きしない', () => {
    for (const text of ['{oops', JSON.stringify({ version: 9, items: [rec(1)] }), JSON.stringify({ version: 1, items: 'x' }), 'null']) {
      const s = fakeStorage();
      s.setItem(RECORDS_KEY, text);
      expect(loadRecords(s)).toEqual([]);
      expect(addRecord(s, rec(1))).toEqual({ ok: false, reason: 'unreadable' });
      expect(deleteRecord(s, 'id-1')).toEqual({ ok: false, reason: 'unreadable' });
      expect(clearRecords(s)).toEqual({ ok: false, reason: 'unreadable' });
      expect(s.getItem(RECORDS_KEY)).toBe(text);
    }
  });

  it('getItem が投げる保存は読めない扱い（投げない）', () => {
    const s = { ...fakeStorage(), getItem: () => { throw new Error('denied'); } } as Storage;
    expect(loadRecords(s)).toEqual([]);
    expect(addRecord(s, rec(1))).toEqual({ ok: false, reason: 'unreadable' });
  });

  it('書けない保存（容量超過）は write-failed で、投げない', () => {
    const s = { ...fakeStorage(), setItem: () => { throw new Error('quota'); } } as Storage;
    expect(addRecord(s, rec(1))).toEqual({ ok: false, reason: 'write-failed' });
  });

  it('規則に合わない記録（空の id・数でない時刻・文でない中身）は残さない', () => {
    const s = fakeStorage();
    expect(addRecord(s, { ...rec(1), id: '' })).toEqual({ ok: false, reason: 'invalid' });
    expect(addRecord(s, { ...rec(1), savedAtMs: Number.NaN })).toEqual({ ok: false, reason: 'invalid' });
    expect(addRecord(s, { ...rec(1), markdown: '' })).toEqual({ ok: false, reason: 'invalid' });
    expect(s.getItem(RECORDS_KEY)).toBeNull();
  });

  it('合わない項目は、残す・消すの書き戻しでも生のまま残る（将来の版の項目を壊さない）', () => {
    const s = fakeStorage();
    s.setItem(RECORDS_KEY, JSON.stringify({ version: 1, items: [{ id: 'future', extra: true }] }));
    addRecord(s, rec(1));
    expect(JSON.parse(s.getItem(RECORDS_KEY) ?? '').items).toContainEqual({ id: 'future', extra: true });
  });
});
