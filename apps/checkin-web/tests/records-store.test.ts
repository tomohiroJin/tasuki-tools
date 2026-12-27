// @vitest-environment jsdom
/**
 * 開いた回の端末の記録の保存（#671・設計 §1）。版つき・上限 50 件・同じ結果を二重に残さない・
 * 読み込みは投げない・読めない保存は上書きしない。
 *
 * @requirements #671（Check-in Cards の記録）
 */
import { beforeEach, describe, expect, it } from 'vitest';
import {
  CURRENT_VERSION,
  DUPLICATE_WINDOW_MS,
  MAX_RECORDS,
  RECORDS_KEY,
  clearRecords,
  deleteRecord,
  isRecordable,
  loadRecords,
  saveRecord,
  type Migrations,
} from '../src/storage/records';

beforeEach(() => localStorage.clear());

/** 先頭の行は書き出した日時の見出し。本文が `body`。 */
const md = (body: string, stamp = '2026-11-29 10:00') => `## 記録（${stamp}）\n\n${body}`;
const input = (body: string, stamp?: string) => ({ title: `題 ${body}`, markdown: md(body, stamp) });
/** id を指定して残す（本文は id と同じにして、別の記録として扱われるようにする） */
const put = (id: string, at: number) => saveRecord(localStorage, input(id), at, () => id);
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
    const r = put('a', 1000);
    expect(r).toEqual({ ok: true, items: [{ id: 'a', savedAtMs: 1000, title: '題 a', markdown: md('a') }] });
    expect(stored()).toMatchObject({ version: CURRENT_VERSION, items: [{ id: 'a' }] });
    put('b', 2000);
    expect(loadRecords(localStorage).map((x) => x.id)).toEqual(['b', 'a']);
  });

  it('Given 保存が無い・null の保存 / When 読む / Then 空', () => {
    expect(loadRecords(localStorage)).toEqual([]);
    expect(loadRecords(null)).toEqual([]);
  });
});

describe('同じ結果を二重に残さない（いちばん新しい 1 件と、日時の行を除いた中身と、6 時間で比べる）', () => {
  it('Given 同じ中身（見出しの日時だけ違う）を残した / When 6 時間以内にもう一度残す / Then 増えず、最初の時刻と中身のまま書き換えない', () => {
    saveRecord(localStorage, input('x', '2026-11-29 10:00'), 1000, () => 'first');
    const before = localStorage.getItem(RECORDS_KEY);
    const r = saveRecord(localStorage, input('x', '2026-11-29 11:30'), 1000 + DUPLICATE_WINDOW_MS, () => 'second');
    expect(r.ok && r.items.map((x) => x.id)).toEqual(['first']);
    expect(localStorage.getItem(RECORDS_KEY)).toBe(before);
  });

  it('Given 同じ中身 / When 6 時間を過ぎてから残す / Then 別の回として増える', () => {
    saveRecord(localStorage, input('x'), 1000, () => 'first');
    saveRecord(localStorage, input('x'), 1000 + DUPLICATE_WINDOW_MS + 1, () => 'second');
    expect(loadRecords(localStorage).map((x) => x.id)).toEqual(['second', 'first']);
  });

  it('Given 回の番号が違う同じ中身（匿名の同じ分かれ方の別の回） / When すぐ残す / Then 増える。回の番号が同じなら増えない', () => {
    saveRecord(localStorage, { ...input('x'), seq: 1 }, 1000, () => 'a');
    saveRecord(localStorage, { ...input('x'), seq: 2 }, 1001, () => 'b');
    expect(loadRecords(localStorage).map((r) => [r.id, r.seq])).toEqual([['b', 2], ['a', 1]]);
    saveRecord(localStorage, { ...input('x'), seq: 2 }, 1002, () => 'c');
    expect(loadRecords(localStorage)).toHaveLength(2);
  });

  it('Given 回の番号の無い古い記録 / When 回の番号つきで同じ中身を残す / Then 増える。数でない seq は無いものとして読む', () => {
    localStorage.setItem(RECORDS_KEY, JSON.stringify({ version: 1, items: [{ id: 'o', savedAtMs: 1000, title: 't', markdown: md('x'), seq: 'bad' }] }));
    expect(loadRecords(localStorage)).toEqual([{ id: 'o', savedAtMs: 1000, title: 't', markdown: md('x') }]);
    saveRecord(localStorage, { ...input('x'), seq: 1 }, 1001, () => 'n');
    expect(loadRecords(localStorage)).toHaveLength(2);
  });

  it('Given 中身が違う / When すぐ残す / Then 別の回として増える', () => {
    saveRecord(localStorage, input('x'), 1000, () => 'first');
    saveRecord(localStorage, input('y'), 1001, () => 'second');
    expect(loadRecords(localStorage)).toHaveLength(2);
  });

  it('Given 同じ中身が 2 件目より前にある / When 別の中身を挟んで同じ中身を残す / Then いちばん新しい 1 件とだけ比べるので増える', () => {
    saveRecord(localStorage, input('x'), 1000, () => 'a');
    saveRecord(localStorage, input('y'), 2000, () => 'b');
    saveRecord(localStorage, input('x'), 3000, () => 'c');
    expect(loadRecords(localStorage).map((r) => r.id)).toEqual(['c', 'b', 'a']);
  });

  it('Given 中身が本文でなく見出しの行だけ違う / When 比べる / Then 見出しの行は比べない', () => {
    saveRecord(localStorage, { title: 't', markdown: '## 一\n本文' }, 1000, () => 'a');
    saveRecord(localStorage, { title: 't', markdown: '## 二\n本文' }, 2000, () => 'b');
    expect(loadRecords(localStorage)).toHaveLength(1);
  });

  it('Given 残した記録を消した / When 同じ中身をもう一度残す / Then また残せる', () => {
    saveRecord(localStorage, input('x'), 1000, () => 'a');
    deleteRecord(localStorage, 'a');
    expect(saveRecord(localStorage, input('x'), 2000, () => 'b').ok).toBe(true);
    expect(loadRecords(localStorage).map((r) => r.id)).toEqual(['b']);
  });
});

describe('上限', () => {
  it('Given 上限まで残した / When もう 1 件残す / Then 一番古い 1 件が落ち、新しいものが残る', () => {
    for (let i = 0; i < MAX_RECORDS; i++) put(`r${i}`, 1000 + i);
    expect(loadRecords(localStorage)).toHaveLength(MAX_RECORDS);
    const r = put('new', 5000);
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
    put('old', 10);
    for (let i = 1; i < MAX_RECORDS; i++) put(`r${i}`, 1000 + i);
    put('late', 3000);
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
    expect(put('x', 1)).toEqual({ ok: false, reason: 'unreadable' });
    expect(deleteRecord(localStorage, 'x')).toEqual({ ok: false, reason: 'unreadable' });
    expect(clearRecords(localStorage)).toEqual({ ok: false, reason: 'unreadable' });
    expect(localStorage.getItem(RECORDS_KEY)).toBe('{broken');
  });

  it('Given 知らない版 / When 読む・残す / Then 空で、上書きしない', () => {
    const text = JSON.stringify({ version: 99, items: [] });
    localStorage.setItem(RECORDS_KEY, text);
    expect(loadRecords(localStorage)).toEqual([]);
    expect(put('x', 1)).toEqual({ ok: false, reason: 'unreadable' });
    expect(localStorage.getItem(RECORDS_KEY)).toBe(text);
  });

  it('Given 合わない項目がある保存 / When 別の記録を残す / Then 合わない項目は消さずに書き戻す', () => {
    localStorage.setItem(RECORDS_KEY, JSON.stringify({ version: 1, items: [{ weird: true }] }));
    put('x', 1);
    expect((stored() as { items: unknown[] }).items).toEqual([{ weird: true }, { id: 'x', savedAtMs: 1, title: '題 x', markdown: md('x') }]);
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

describe('保存が使えるか', () => {
  it('Given 空・読める保存 / Then 使える', () => {
    expect(isRecordable(localStorage)).toBe(true);
    put('a', 1);
    expect(isRecordable(localStorage)).toBe(true);
  });

  it('Given 保存禁止（null）・壊れた保存 / Then 使えない', () => {
    expect(isRecordable(null)).toBe(false);
    localStorage.setItem(RECORDS_KEY, '{broken');
    expect(isRecordable(localStorage)).toBe(false);
  });
});

describe('消す', () => {
  it('Given 3 件 / When 1 件消す / Then その 1 件だけが無くなる', () => {
    for (const id of ['a', 'b', 'c']) put(id, 1);
    const r = deleteRecord(localStorage, 'b');
    expect(r.ok && r.items.map((x) => x.id).sort()).toEqual(['a', 'c']);
    expect(loadRecords(localStorage).map((x) => x.id).sort()).toEqual(['a', 'c']);
  });

  it('Given 無い id / When 消す / Then 何も変えず ok', () => {
    put('a', 1);
    const before = localStorage.getItem(RECORDS_KEY);
    expect(deleteRecord(localStorage, 'zzz').ok).toBe(true);
    expect(localStorage.getItem(RECORDS_KEY)).toBe(before);
  });

  it('Given 3 件 / When すべて消す / Then 0 件', () => {
    for (const id of ['a', 'b', 'c']) put(id, 1);
    expect(clearRecords(localStorage)).toEqual({ ok: true, items: [] });
    expect(loadRecords(localStorage)).toEqual([]);
  });
});
