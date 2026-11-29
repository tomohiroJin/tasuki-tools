/**
 * 開いた回の端末の記録の保存（#671・設計 §1）。版つき・上限 50 件・同じ回を二重に残さない・
 * 読み込みは投げない・読めない保存は上書きしない。
 *
 * @requirements #671（Check-in Cards の記録）
 */
import { beforeEach, describe, expect, it } from 'vitest';
import {
  CURRENT_VERSION,
  MAX_RECORDS,
  RECORDS_KEY,
  clearRecords,
  deleteRecord,
  loadRecords,
  recordIdOf,
  saveRecord,
  type Migrations,
} from '../src/storage/records';

beforeEach(() => localStorage.clear());

const input = (id: string, markdown = '## 記録') => ({ id, title: `題 ${id}`, markdown });
const stored = (): unknown => JSON.parse(localStorage.getItem(RECORDS_KEY) ?? 'null');

/** 書き込みが投げる保存（容量超過・保存禁止） */
function throwingStorage(): Storage {
  return {
    getItem: () => null,
    setItem: () => {
      throw new Error('QuotaExceededError');
    },
    removeItem: () => undefined,
    clear: () => undefined,
    key: () => null,
    length: 0,
  };
}

describe('保存と読み込み', () => {
  it('Given 空の保存 / When 1 件残す / Then 版つきで書かれ、新しい順に読める', () => {
    const r = saveRecord(localStorage, input('R1:1'), 1000);
    expect(r).toEqual({ ok: true, items: [{ id: 'R1:1', savedAtMs: 1000, title: '題 R1:1', markdown: '## 記録' }] });
    expect(stored()).toMatchObject({ version: CURRENT_VERSION, items: [{ id: 'R1:1' }] });
    saveRecord(localStorage, input('R1:2'), 2000);
    expect(loadRecords(localStorage).map((x) => x.id)).toEqual(['R1:2', 'R1:1']);
  });

  it('Given 保存が無い・null の保存 / When 読む / Then 空', () => {
    expect(loadRecords(localStorage)).toEqual([]);
    expect(loadRecords(null)).toEqual([]);
  });
});

describe('同じ回を二重に残さない', () => {
  it('Given 同じ id を残した / When もう一度残す / Then 増えず、最初の時刻と中身のまま書き換えない', () => {
    saveRecord(localStorage, input('R1:1', '## 最初'), 1000);
    const before = localStorage.getItem(RECORDS_KEY);
    const r = saveRecord(localStorage, input('R1:1', '## 開き直した'), 9000);
    expect(r.ok && r.items).toEqual([{ id: 'R1:1', savedAtMs: 1000, title: '題 R1:1', markdown: '## 最初' }]);
    expect(localStorage.getItem(RECORDS_KEY)).toBe(before);
  });
});

describe('回の識別（ルームのコードを使わない）', () => {
  const body = '### チェックイン: 今日の天気\n\n公開の仕方: 名前つき\n\n- 晴れ: 1 人';
  const withHead = (stamp: string) => `## チェックイン・チェックアウトの記録（${stamp}）\n\n${body}`;

  it('Given 同じ回を開き直した（見出しの日時だけ違う） / When 識別を作る / Then 同じ', () => {
    expect(recordIdOf(3, withHead('2026-11-29 10:00'))).toBe(recordIdOf(3, withHead('2026-11-29 11:30')));
  });

  it('Given 回の番号が違う・中身が違う / When 識別を作る / Then 別', () => {
    const id = recordIdOf(3, withHead('2026-11-29 10:00'));
    expect(recordIdOf(4, withHead('2026-11-29 10:00'))).not.toBe(id);
    expect(recordIdOf(3, withHead('2026-11-29 10:00').replace('晴れ', '雨'))).not.toBe(id);
  });
});

describe('上限', () => {
  it('Given 上限まで残した / When もう 1 件残す / Then 一番古い 1 件が落ち、新しいものが残る', () => {
    for (let i = 0; i < MAX_RECORDS; i++) saveRecord(localStorage, input(`r${i}`), 1000 + i);
    expect(loadRecords(localStorage)).toHaveLength(MAX_RECORDS);
    const r = saveRecord(localStorage, input('new'), 5000);
    expect(r.ok).toBe(true);
    const ids = loadRecords(localStorage).map((x) => x.id);
    expect(ids).toHaveLength(MAX_RECORDS);
    expect(ids[0]).toBe('new');
    expect(ids).not.toContain('r0');
    expect(ids).toContain('r1');
  });

  it('Given 上限は 50 件 / When 定数を読む / Then 50', () => {
    expect(MAX_RECORDS).toBe(50);
  });

  it('Given 残した時刻が前後する / When 上限を超える / Then 並びでなく時刻の一番古いものが落ちる', () => {
    saveRecord(localStorage, input('old'), 10);
    for (let i = 1; i < MAX_RECORDS; i++) saveRecord(localStorage, input(`r${i}`), 1000 + i);
    saveRecord(localStorage, input('late'), 3000);
    const ids = loadRecords(localStorage).map((x) => x.id);
    expect(ids).not.toContain('old');
    expect(ids).toContain('late');
  });
});

describe('壊れた中身・読めない保存', () => {
  it('Given 合わない項目が混ざる / When 読む / Then 合う項目だけが返る', () => {
    localStorage.setItem(
      RECORDS_KEY,
      JSON.stringify({
        version: 1,
        items: [
          { id: 'ok', savedAtMs: 1, title: 't', markdown: 'm' },
          { id: '', savedAtMs: 1, title: 't', markdown: 'm' },
          { id: 'a', savedAtMs: 'x', title: 't', markdown: 'm' },
          { id: 'b', savedAtMs: 1, title: 5, markdown: 'm' },
          { id: 'c', savedAtMs: 1, title: 't' },
          null,
          'str',
        ],
      }),
    );
    expect(loadRecords(localStorage).map((x) => x.id)).toEqual(['ok']);
  });

  it('Given 壊れた JSON / When 読む / Then 投げずに空、残そうとしても上書きしない', () => {
    localStorage.setItem(RECORDS_KEY, '{broken');
    expect(loadRecords(localStorage)).toEqual([]);
    expect(saveRecord(localStorage, input('x'), 1)).toEqual({ ok: false, reason: 'unreadable' });
    expect(deleteRecord(localStorage, 'x')).toEqual({ ok: false, reason: 'unreadable' });
    expect(clearRecords(localStorage)).toEqual({ ok: false, reason: 'unreadable' });
    expect(localStorage.getItem(RECORDS_KEY)).toBe('{broken');
  });

  it('Given 知らない版 / When 読む・残す / Then 空で、上書きしない', () => {
    const text = JSON.stringify({ version: 99, items: [] });
    localStorage.setItem(RECORDS_KEY, text);
    expect(loadRecords(localStorage)).toEqual([]);
    expect(saveRecord(localStorage, input('x'), 1)).toEqual({ ok: false, reason: 'unreadable' });
    expect(localStorage.getItem(RECORDS_KEY)).toBe(text);
  });

  it('Given 合わない項目がある保存 / When 別の記録を残す / Then 合わない項目は消さずに書き戻す', () => {
    localStorage.setItem(RECORDS_KEY, JSON.stringify({ version: 1, items: [{ weird: true }] }));
    saveRecord(localStorage, input('x'), 1);
    expect((stored() as { items: unknown[] }).items).toEqual([{ weird: true }, { id: 'x', savedAtMs: 1, title: '題 x', markdown: '## 記録' }]);
  });

  it('Given 旧い版 / When 移行の表がある / Then 最新の形へ移して読む', () => {
    localStorage.setItem(RECORDS_KEY, JSON.stringify({ version: 0, items: [{ id: 'old', at: 7, title: 't', markdown: 'm' }] }));
    const migrations: Migrations = {
      0: (raw) => {
        const doc = raw as { items: { id: string; at: number; title: string; markdown: string }[] };
        return { version: 1, items: doc.items.map(({ at, ...rest }) => ({ ...rest, savedAtMs: at })) };
      },
    };
    expect(loadRecords(localStorage, migrations)).toEqual([{ id: 'old', savedAtMs: 7, title: 't', markdown: 'm' }]);
  });

  it('Given 書き込みが投げる保存 / When 残す / Then 投げずに write-failed', () => {
    expect(saveRecord(throwingStorage(), input('x'), 1)).toEqual({ ok: false, reason: 'write-failed' });
    expect(saveRecord(null, input('x'), 1)).toEqual({ ok: false, reason: 'write-failed' });
  });

  it('Given getItem が投げる保存 / When 読む・残す / Then 投げない', () => {
    const s = { ...throwingStorage(), getItem: () => { throw new Error('denied'); } } as Storage;
    expect(loadRecords(s)).toEqual([]);
    expect(saveRecord(s, input('x'), 1)).toEqual({ ok: false, reason: 'unreadable' });
  });
});

describe('消す', () => {
  it('Given 3 件 / When 1 件消す / Then その 1 件だけが無くなる', () => {
    for (const id of ['a', 'b', 'c']) saveRecord(localStorage, input(id), 1);
    const r = deleteRecord(localStorage, 'b');
    expect(r.ok && r.items.map((x) => x.id).sort()).toEqual(['a', 'c']);
    expect(loadRecords(localStorage).map((x) => x.id).sort()).toEqual(['a', 'c']);
  });

  it('Given 無い id / When 消す / Then 何も変えず ok', () => {
    saveRecord(localStorage, input('a'), 1);
    const before = localStorage.getItem(RECORDS_KEY);
    expect(deleteRecord(localStorage, 'zzz').ok).toBe(true);
    expect(localStorage.getItem(RECORDS_KEY)).toBe(before);
  });

  it('Given 3 件 / When すべて消す / Then 0 件', () => {
    for (const id of ['a', 'b', 'c']) saveRecord(localStorage, input(id), 1);
    expect(clearRecords(localStorage)).toEqual({ ok: true, items: [] });
    expect(loadRecords(localStorage)).toEqual([]);
  });

  it('Given 消した回 / When 同じ回をもう一度残す / Then また残せる（消すと二重の判定も消える）', () => {
    saveRecord(localStorage, input('a'), 1);
    deleteRecord(localStorage, 'a');
    expect(saveRecord(localStorage, input('a'), 2).ok).toBe(true);
    expect(loadRecords(localStorage)).toHaveLength(1);
  });
});
