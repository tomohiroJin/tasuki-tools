/**
 * 最近使ったシナリオ（#672）。鍵 `tasuki.agenda.recent`・版つき・最大 5 件・同じ中身は先頭へ動かす・読めない保存は上書きしない。
 */
import type { ScenarioInput } from '@tasuki/agenda-core';
import { describe, expect, it } from 'vitest';
import { MAX_RECENT, RECENT_KEY, clearRecent, deleteRecent, loadRecent, rememberRecent } from '../src/storage/recent';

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

const scenario = (title: string, min = 10): ScenarioInput => ({
  title,
  steps: [{ name: '議論', durationSec: min * 60, onTimeout: 'wait' }],
});

describe('最近使ったシナリオ', () => {
  it('覚えて読み直すと同じ中身で、版 1・新しい順', () => {
    const s = fakeStorage();
    expect(rememberRecent(s, scenario('朝会'), 1000).ok).toBe(true);
    expect(rememberRecent(s, scenario('夕会'), 2000).ok).toBe(true);
    expect(loadRecent(s)).toEqual([
      { id: expect.any(String), usedAtMs: 2000, scenario: scenario('夕会') },
      { id: expect.any(String), usedAtMs: 1000, scenario: scenario('朝会') },
    ]);
    expect(JSON.parse(s.getItem(RECENT_KEY) ?? '').version).toBe(1);
  });

  it('保存の形は 1 件が平らな { id, usedAtMs, title, steps }（回数は 2 以上のときだけ rounds を持つ）で、ルームの情報を持たない', () => {
    const s = fakeStorage();
    rememberRecent(s, scenario('朝会'), 1000);
    rememberRecent(s, { ...scenario('夕会'), rounds: 3 }, 2000);
    const items = JSON.parse(s.getItem(RECENT_KEY) ?? '').items as Record<string, unknown>[];
    expect(items.map((it) => Object.keys(it).sort())).toEqual([
      ['id', 'rounds', 'steps', 'title', 'usedAtMs'],
      ['id', 'steps', 'title', 'usedAtMs'],
    ]);
    expect(loadRecent(s).map((r) => r.scenario)).toEqual([{ ...scenario('夕会'), rounds: 3 }, scenario('朝会')]);
  });

  it('同じ中身は増やさず、先頭へ動かして時刻を更新する', () => {
    const s = fakeStorage();
    rememberRecent(s, scenario('朝会'), 1000);
    rememberRecent(s, scenario('夕会'), 2000);
    rememberRecent(s, scenario('朝会'), 3000);
    expect(loadRecent(s)).toEqual([
      { id: expect.any(String), usedAtMs: 3000, scenario: scenario('朝会') },
      { id: expect.any(String), usedAtMs: 2000, scenario: scenario('夕会') },
    ]);
  });

  it('名前が同じでも中身が違えば別の 1 件', () => {
    const s = fakeStorage();
    rememberRecent(s, scenario('朝会', 10), 1000);
    rememberRecent(s, scenario('朝会', 15), 2000);
    expect(loadRecent(s)).toHaveLength(2);
  });

  it('回数 1 と回数の省略は同じ中身', () => {
    const s = fakeStorage();
    rememberRecent(s, scenario('朝会'), 1000);
    rememberRecent(s, { ...scenario('朝会'), rounds: 1 }, 2000);
    expect(loadRecent(s)).toHaveLength(1);
  });

  it('上限（5 件）を超えたら、古いものから落とす', () => {
    const s = fakeStorage();
    expect(MAX_RECENT).toBe(5);
    for (let n = 1; n <= MAX_RECENT + 2; n++) rememberRecent(s, scenario(`会 ${n}`), n * 1000);
    const got = loadRecent(s);
    expect(got).toHaveLength(MAX_RECENT);
    expect(got[0]?.scenario.title).toBe('会 7');
    expect(got.at(-1)?.scenario.title).toBe('会 3');
  });

  it('1 件消す・すべて消す', () => {
    const s = fakeStorage();
    rememberRecent(s, scenario('朝会'), 1000);
    rememberRecent(s, scenario('夕会'), 2000);
    const morning = loadRecent(s).find((it) => it.scenario.title === '朝会');
    const r = deleteRecent(s, morning?.id ?? '');
    expect(r).toEqual({ ok: true, items: [{ id: expect.any(String), usedAtMs: 2000, scenario: scenario('夕会') }] });
    expect(clearRecent(s)).toEqual({ ok: true, items: [] });
  });

  it('壊れた項目（規則に合わないシナリオ・数でない時刻）は読み飛ばす', () => {
    const s = fakeStorage();
    s.setItem(
      RECENT_KEY,
      JSON.stringify({
        version: 1,
        items: [
          { id: 'a', usedAtMs: 1, ...scenario('良') },
          { id: 'b', usedAtMs: 2, title: 'x', steps: [] },
          { id: 'c', usedAtMs: 'a', ...scenario('悪') },
          { id: '', usedAtMs: 3, ...scenario('空の識別') },
          { usedAtMs: 4, ...scenario('識別なし') },
          null,
        ],
      }),
    );
    expect(loadRecent(s)).toEqual([{ id: 'a', usedAtMs: 1, scenario: scenario('良') }]);
  });

  it('読めない保存（壊れた JSON・知らない版）は空として読み、上書きしない', () => {
    for (const text of ['{oops', JSON.stringify({ version: 2, items: [] })]) {
      const s = fakeStorage();
      s.setItem(RECENT_KEY, text);
      expect(loadRecent(s)).toEqual([]);
      expect(rememberRecent(s, scenario('朝会'), 1)).toEqual({ ok: false, reason: 'unreadable' });
      expect(deleteRecent(s, 'u-1')).toEqual({ ok: false, reason: 'unreadable' });
      expect(clearRecent(s)).toEqual({ ok: false, reason: 'unreadable' });
      expect(s.getItem(RECENT_KEY)).toBe(text);
    }
  });

  it('規則に合わないシナリオは覚えない・書けない保存は write-failed', () => {
    const s = fakeStorage();
    expect(rememberRecent(s, { title: 'x', steps: [] }, 1)).toEqual({ ok: false, reason: 'invalid' });
    const full = { ...fakeStorage(), setItem: () => { throw new Error('quota'); } } as Storage;
    expect(rememberRecent(full, scenario('朝会'), 1)).toEqual({ ok: false, reason: 'write-failed' });
  });
});
