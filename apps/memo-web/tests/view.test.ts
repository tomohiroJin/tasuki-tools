import { describe, expect, it } from 'vitest';
import { addedSince, announcementFor, byOthers, isAtEnd, isReordered, movedIds, treeOf } from '../src/view';
import { ADDED_ONE, addedMany, MOVED_MANY, movedBy, sortedBy } from '../src/copy';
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

describe('ほかの人が動かした・並べ直した知らせの文', () => {
  const notice = (name: string, action: 'move' | 'time' | 'keyword' | 'unsort') => ({ name, action });

  it('Given 同じ人が続けて動かした / When 文にする / Then 1 文。別の人が混じれば名前を言わない', () => {
    expect(announcementFor([], [notice('ゆう', 'move'), notice('ゆう', 'move')])).toBe(movedBy('ゆう'));
    expect(announcementFor([], [notice('ゆう', 'move'), notice('けん', 'move')])).toBe(MOVED_MANY);
  });

  it('Given 並べ直しが続いた / When 文にする / Then 最後の 1 回だけ', () => {
    expect(announcementFor([], [notice('ゆう', 'time'), notice('けん', 'keyword')])).toBe(sortedBy('けん', 'keyword'));
    expect(announcementFor([], [notice('ゆう', 'unsort')])).toBe(sortedBy('ゆう', 'unsort'));
  });

  it('Given 足した・動かした・並べ直した / When 文にする / Then まとめて 1 つの文', () => {
    expect(announcementFor([item(1)], [notice('ゆう', 'move'), notice('ゆう', 'time')])).toBe(
      [ADDED_ONE('ゆう', 'K1 B1'), movedBy('ゆう'), sortedBy('ゆう', 'time')].join('。'),
    );
  });
});

describe('入れ子の形', () => {
  it('Given 親の直後に子が続く並び / When 組む / Then 親ごとにまとめる', () => {
    const items = [item(1), item(2, { parentId: 'm-1' }), item(3)];
    expect(treeOf(items)).toEqual([
      { item: items[0], children: [items[1]] },
      { item: items[2], children: [] },
    ]);
  });
});

describe('並びが替わったか', () => {
  const of = (...ns: number[]) => ns.map((n) => item(n));

  it('Given 足す・消す / When 比べる / Then 並べ替えではない', () => {
    expect(isReordered(of(1, 2), of(1, 3, 2))).toBe(false);
    expect(isReordered(of(1, 2, 3), of(1, 3))).toBe(false);
    expect(isReordered(of(1, 2, 3), of(2, 1, 3))).toBe(true);
  });

  it('Given 1 件だけ動いた / When 動いた分を選ぶ / Then その 1 件だけ（ほかの行を読んでいる位置の目印にできる）', () => {
    expect([...movedIds(of(1, 2, 3, 4, 5), of(5, 1, 2, 3, 4))]).toEqual(['m-5']);
    expect([...movedIds(of(1, 2, 3, 4, 5), of(2, 3, 4, 5, 1))]).toEqual(['m-1']);
  });

  it('Given 大半が動いた / When 動いた分を選ぶ / Then 選ばない（上に見えている 1 件を保つ）', () => {
    expect([...movedIds(of(1, 2, 3, 4), of(4, 3, 2, 1))]).toEqual([]);
  });
});

describe('末尾を見ているか', () => {
  it('Given 末尾までの残り / When 判定する / Then 2px までは末尾、それより上は途中', () => {
    expect(isAtEnd({ scrollTop: 300, clientHeight: 200, scrollHeight: 500 })).toBe(true);
    expect(isAtEnd({ scrollTop: 298.5, clientHeight: 200, scrollHeight: 500 })).toBe(true);
    expect(isAtEnd({ scrollTop: 250, clientHeight: 200, scrollHeight: 500 })).toBe(false);
  });
});
