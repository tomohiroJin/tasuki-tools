// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { MAX_TEMPLATES } from '../src/setup/template-rules';
import {
  LAST_DESTINATIONS_KEY,
  TEMPLATES_KEY,
  deleteTemplate,
  loadLastRows,
  loadTemplates,
  overwriteTemplate,
  saveLastRows,
  saveTemplate,
} from '../src/storage/templates';

const rows = [
  { name: '朝会', count: 10 },
  { name: 'ふりかえり', count: 1 },
];

let n = 0;
const nextId = (): string => `id-${++n}`;

beforeEach(() => {
  localStorage.clear();
  n = 0;
});

/**
 * @requirements #735 設計 §4.7（テンプレート: 名前を付けて保存・選んで入れる・上書き・消す・件数の上限・直前の行き先）
 */
describe('テンプレートの保存', () => {
  it('Given 空の端末 / When 名前を付けて保存 / Then 読み直すと同じ名前と行が出る（版つきの形で書く）', () => {
    const result = saveTemplate(localStorage, { name: ' 2 週の当番 ', rows }, 100, nextId);
    expect(result.ok).toBe(true);
    expect(loadTemplates(localStorage)).toEqual([{ id: 'id-1', name: '2 週の当番', savedAt: 100, rows }]);
    expect(JSON.parse(localStorage.getItem(TEMPLATES_KEY)!)).toMatchObject({ version: 1 });
  });

  it('Given 名前の無い行だけ・空の名前 / When 保存 / Then invalid で書かない', () => {
    expect(saveTemplate(localStorage, { name: 'a', rows: [{ name: ' ', count: 1 }] }, 1, nextId)).toEqual({ ok: false, reason: 'invalid' });
    expect(saveTemplate(localStorage, { name: ' ', rows }, 1, nextId)).toEqual({ ok: false, reason: 'invalid' });
    expect(localStorage.getItem(TEMPLATES_KEY)).toBeNull();
  });

  it('Given 同じ名前がある / When 保存 / Then name-taken（上書きは別の操作）', () => {
    saveTemplate(localStorage, { name: '当番', rows }, 1, nextId);
    expect(saveTemplate(localStorage, { name: '当番', rows }, 2, nextId)).toEqual({ ok: false, reason: 'name-taken' });
  });

  it(`Given ${MAX_TEMPLATES} 件ある / When もう 1 件保存 / Then full で増えない`, () => {
    for (let i = 0; i < MAX_TEMPLATES; i++) expect(saveTemplate(localStorage, { name: `t${i}`, rows }, i, nextId).ok).toBe(true);
    expect(saveTemplate(localStorage, { name: 'もう 1 つ', rows }, 99, nextId)).toEqual({ ok: false, reason: 'full' });
    expect(loadTemplates(localStorage)).toHaveLength(MAX_TEMPLATES);
  });

  it('Given 2 件 / When 読む / Then 保存した時刻の新しい順', () => {
    saveTemplate(localStorage, { name: '古い', rows }, 1, nextId);
    saveTemplate(localStorage, { name: '新しい', rows }, 2, nextId);
    expect(loadTemplates(localStorage).map((t) => t.name)).toEqual(['新しい', '古い']);
  });

  it('Given 1 件 / When 上書き / Then 行が替わり、件数は増えない', () => {
    saveTemplate(localStorage, { name: '当番', rows }, 1, nextId);
    const next = [{ name: 'レビュー', count: 2 }];
    const result = overwriteTemplate(localStorage, 'id-1', next, 5);
    expect(result).toEqual({ ok: true, items: [{ id: 'id-1', name: '当番', savedAt: 5, rows: next }] });
  });

  it('Given 1 件 / When 消す / Then 無くなる', () => {
    saveTemplate(localStorage, { name: '当番', rows }, 1, nextId);
    expect(deleteTemplate(localStorage, 'id-1')).toEqual({ ok: true, items: [] });
    expect(loadTemplates(localStorage)).toEqual([]);
  });

  it('Given 読めない保存（壊れた JSON） / When 保存 / Then unreadable で上書きしない', () => {
    localStorage.setItem(TEMPLATES_KEY, '{壊れた');
    expect(saveTemplate(localStorage, { name: '当番', rows }, 1, nextId)).toEqual({ ok: false, reason: 'unreadable' });
    expect(localStorage.getItem(TEMPLATES_KEY)).toBe('{壊れた');
    expect(loadTemplates(localStorage)).toEqual([]);
  });

  it('Given 合わない項目が混ざる / When 保存 / Then 合わない項目は消さずに書き戻す', () => {
    localStorage.setItem(TEMPLATES_KEY, JSON.stringify({ version: 1, items: [{ id: 'x', name: '', rows: 'bad' }] }));
    expect(saveTemplate(localStorage, { name: '当番', rows }, 1, nextId).ok).toBe(true);
    const stored = JSON.parse(localStorage.getItem(TEMPLATES_KEY)!) as { items: unknown[] };
    expect(stored.items).toHaveLength(2);
    expect(loadTemplates(localStorage).map((t) => t.name)).toEqual(['当番']);
  });

  it('Given 端末の保存が使えない / When 読む・保存 / Then 空・write-failed（投げない）', () => {
    expect(loadTemplates(null)).toEqual([]);
    expect(saveTemplate(null, { name: '当番', rows }, 1, nextId)).toEqual({ ok: false, reason: 'write-failed' });
  });
});

describe('直前に始めた行き先', () => {
  it('Given 何も無い / When 読む / Then null', () => {
    expect(loadLastRows(localStorage)).toBeNull();
  });

  it('Given 始めた行き先を覚えた / When 読む / Then 同じ行（名前の無い行は落とす）', () => {
    expect(saveLastRows(localStorage, [...rows, { name: '', count: 1 }])).toBe(true);
    expect(loadLastRows(localStorage)).toEqual(rows);
  });

  it('Given 読めない保存 / When 覚える / Then 上書きしない', () => {
    localStorage.setItem(LAST_DESTINATIONS_KEY, 'x');
    expect(saveLastRows(localStorage, rows)).toBe(false);
    expect(localStorage.getItem(LAST_DESTINATIONS_KEY)).toBe('x');
  });
});
