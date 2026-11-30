/**
 * 最近のメンツの端末への保存（#672）。期待値はリテラルで書く。
 */
import { describe, expect, it } from 'vitest';
import { MAX_RECENT, RECENT_KEY, RECENT_VERSION, deleteAllRecent, deleteRecent, loadRecent, recentReadable, rememberRecent } from '../src/storage/recent';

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

let seq = 0;
const newId = (): string => `id${++seq}`;
const c = (names: string[], method: 'once' | 'order' | 'press' = 'once', pickCount = 1) => ({ names, method, pickCount });
const raw = (s: Storage): { version: number; items: Record<string, unknown>[] } => JSON.parse(s.getItem(RECENT_KEY) ?? 'null');

/**
 * @requirements #672（前に使ったメンツ。5 件・同じ中身なら先頭へ動かす）
 */
describe('最近のメンツの端末への保存', () => {
  it('定数は設計のとおり', () => {
    expect(RECENT_KEY).toBe('tasuki.roulette.recent');
    expect(RECENT_VERSION).toBe(1);
    expect(MAX_RECENT).toBe(5);
  });

  it('Given 何も無い / When 残す / Then 版つきで、名前・人数・決め方が入る', () => {
    const s = fakeStorage();
    const r = rememberRecent(s, c(['あや', 'ゆう'], 'order', 2), 1000, () => 'n1');
    expect(r.ok).toBe(true);
    expect(raw(s)).toEqual({ version: 1, items: [{ id: 'n1', usedAtMs: 1000, names: ['あや', 'ゆう'], pickCount: 2, method: 'order' }] });
  });

  it('Given 同じ中身がある / When もう一度残す / Then 増えず、先頭へ動いて時刻が変わる（id は保つ）', () => {
    const s = fakeStorage();
    rememberRecent(s, c(['あや']), 100, () => 'a');
    rememberRecent(s, c(['ゆう']), 200, () => 'b');
    const r = rememberRecent(s, c(['あや']), 300, () => 'z');
    expect(r.ok && r.items.map((i) => [i.id, i.usedAtMs])).toEqual([['a', 300], ['b', 200]]);
    expect(loadRecent(s)).toHaveLength(2);
  });

  it('Given 名前は同じで人数か決め方が違う / When 残す / Then 別の項目になる', () => {
    const s = fakeStorage();
    rememberRecent(s, c(['あや'], 'once', 1), 1, newId);
    rememberRecent(s, c(['あや'], 'once', 2), 2, newId);
    rememberRecent(s, c(['あや'], 'order', 1), 3, newId);
    expect(loadRecent(s)).toHaveLength(3);
  });

  it('Given 名前の並びだけが違う / When 残す / Then 同じ中身（名前は集合で比べる）として先頭へ動き、新しい並びになる', () => {
    const s = fakeStorage();
    rememberRecent(s, c(['あや', 'ゆう']), 1, () => 'a');
    const r = rememberRecent(s, c(['ゆう', 'あや']), 2, () => 'b');
    expect(r.ok && r.items.map((i) => [i.id, i.names])).toEqual([['a', ['ゆう', 'あや']]]);
  });

  it('Given 名前が 1 人違う / When 残す / Then 別の項目', () => {
    const s = fakeStorage();
    rememberRecent(s, c(['あや', 'ゆう']), 1, newId);
    rememberRecent(s, c(['あや', 'れん']), 2, newId);
    expect(loadRecent(s)).toHaveLength(2);
  });

  it('Given 5 件ある / When 6 件目を残す / Then いちばん古い 1 件が落ちる', () => {
    const s = fakeStorage();
    for (let i = 1; i <= 5; i++) rememberRecent(s, c([`n${i}`]), i, newId);
    rememberRecent(s, c(['n6']), 6, newId);
    expect(loadRecent(s).map((r) => r.names[0])).toEqual(['n6', 'n5', 'n4', 'n3', 'n2']);
  });

  it('Given 名前が空・24 人超・人数が範囲外 / When 残す / Then 書かない', () => {
    const s = fakeStorage();
    rememberRecent(s, c([]), 1, newId);
    rememberRecent(s, c(Array.from({ length: 25 }, (_, i) => `n${i}`)), 1, newId);
    rememberRecent(s, c(['あや'], 'once', 0), 1, newId);
    rememberRecent(s, c(['あや'], 'once', 5), 1, newId);
    expect(s.setCalls).toBe(0);
  });

  it('Given 壊れた JSON・知らない版 / When 読む / Then 空で、残そうとしても上書きしない。使えない保存として知らせられる', () => {
    for (const bad of ['{x', JSON.stringify({ version: 2, items: [] })]) {
      const s = fakeStorage();
      s.setItem(RECENT_KEY, bad);
      expect(loadRecent(s)).toEqual([]);
      expect(recentReadable(s)).toBe(false);
      expect(rememberRecent(s, c(['あや']), 1, newId)).toEqual({ ok: false, reason: 'unreadable' });
      expect(s.getItem(RECENT_KEY)).toBe(bad);
    }
    expect(recentReadable(null)).toBe(false);
    expect(recentReadable(fakeStorage())).toBe(true);
  });

  it('Given 合わない項目が混じる / When 読む・残す / Then 合う項目だけ読み、合わない項目は書き戻す', () => {
    const s = fakeStorage();
    const good = { id: 'g', usedAtMs: 1, names: ['あや'], pickCount: 1, method: 'once' };
    const odd = [
      { ...good, id: 'o1', method: 'dice' },
      { ...good, id: 'o2', names: [' あや '] },
      { ...good, id: 'o3', names: [] },
      { ...good, id: 'o4', pickCount: 9 },
      'x',
    ];
    s.setItem(RECENT_KEY, JSON.stringify({ version: 1, items: [good, ...odd] }));
    expect(loadRecent(s).map((r) => r.id)).toEqual(['g']);
    rememberRecent(s, c(['ゆう']), 5, () => 'n');
    expect(raw(s).items).toEqual([{ id: 'n', usedAtMs: 5, names: ['ゆう'], pickCount: 1, method: 'once' }, good, ...odd]);
  });

  it('Given 書き込みが投げる環境 / When 残す / Then write-failed', () => {
    const s = fakeStorage();
    s.setItem = () => {
      throw new Error('Quota');
    };
    expect(rememberRecent(s, c(['あや']), 1, newId)).toEqual({ ok: false, reason: 'write-failed' });
    expect(rememberRecent(null, c(['あや']), 1, newId)).toEqual({ ok: false, reason: 'write-failed' });
  });

  it('Given 2 件 / When 1 件消す・すべて消す / Then 残りだけ・空になる', () => {
    const s = fakeStorage();
    rememberRecent(s, c(['あや']), 1, () => 'a');
    rememberRecent(s, c(['ゆう']), 2, () => 'b');
    const r = deleteRecent(s, 'b');
    expect(r.ok && r.items.map((i) => i.id)).toEqual(['a']);
    expect(deleteRecent(s, 'zzz').ok).toBe(true);
    expect(deleteAllRecent(s)).toEqual({ ok: true, items: [] });
    expect(raw(s)).toEqual({ version: 1, items: [] });
  });

  it('Given 読めない保存 / When すべて消す / Then 上書きしない', () => {
    const s = fakeStorage();
    s.setItem(RECENT_KEY, '{x');
    expect(deleteAllRecent(s)).toEqual({ ok: false, reason: 'unreadable' });
    expect(s.getItem(RECENT_KEY)).toBe('{x');
  });
});
