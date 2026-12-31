import { describe, expect, it } from 'vitest';
import { addedSince, announcementFor, byOthers, isAtEnd } from '../src/view';
import { ADDED_ONE, addedMany } from '../src/copy';
import { item } from './support/memo-states';

describe('ほかの人が足した分', () => {
  it('Given 見た id の集合 / When 新しい一覧を比べる / Then 新しく足された分だけを返す', () => {
    expect(addedSince(new Set(['m-1']), [item(1), item(2), item(3)])).toEqual([item(2), item(3)]);
  });

  it('Given 自分が足した id / When 除く / Then 書いた人の名前が同じでも、id の違う 1 件は残る', () => {
    const items = [item(2, { by: 'あや' }), item(3, { by: 'あや' })];
    expect(byOthers(items, new Set(['m-2']))).toEqual([item(3, { by: 'あや' })]);
  });

  it('Given 1 件と 3 件 / When 知らせの文にする / Then 1 件は中身、まとまりは件数', () => {
    expect(announcementFor([item(1)])).toBe(ADDED_ONE('ゆう', 'K1 B1'));
    expect(announcementFor([item(1), item(2), item(3)])).toBe(addedMany(3));
    expect(announcementFor([])).toBe('');
  });
});

describe('末尾を見ているか', () => {
  it('Given 末尾までの残り / When 判定する / Then 2px までは末尾、それより上は途中', () => {
    expect(isAtEnd({ scrollTop: 300, clientHeight: 200, scrollHeight: 500 })).toBe(true);
    expect(isAtEnd({ scrollTop: 298.5, clientHeight: 200, scrollHeight: 500 })).toBe(true);
    expect(isAtEnd({ scrollTop: 250, clientHeight: 200, scrollHeight: 500 })).toBe(false);
  });
});
