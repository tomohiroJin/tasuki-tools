/**
 * 返事を待つ操作の判断（#956・純粋）。「待っている操作 = 種類・相手の id・送った字・番号」の 1 つの形を当てる。
 */
import { describe, expect, it } from 'vitest';
import { afterSaved, isBusy, lostResult, type Editing, type Waiting } from '../src/edit';
import { anchorsOf, shiftFor } from '../src/view';

const draft = (body: string) => ({ keyword: 'k', body });
const editing = (id: string, body: string): Editing => ({ id, base: draft('前'), draft: draft(body) });
const save = (id: string, over: Partial<Extract<Waiting, { kind: 'save' }>> = {}): Extract<Waiting, { kind: 'save' }> => ({
  kind: 'save',
  seq: 1,
  id,
  from: null,
  base: draft('前'),
  sent: draft('送った '),
  text: draft('送った'),
  since: null,
  ...over,
});

describe('isBusy', () => {
  it('Given 保存・消すの返事待ち / When 同じ id を聞く / Then 待っている。別の id・戻す・返事の分からなくなった保存は待たない', () => {
    expect(isBusy([save('a')], 'a')).toBe(true);
    expect(isBusy([{ kind: 'remove', seq: 2, id: 'a', from: null, content: draft(''), since: null }], 'a')).toBe(true);
    expect(isBusy([save('a')], 'b')).toBe(false);
    expect(isBusy([{ kind: 'restore', seq: 3, id: 'a', from: null, since: null }], 'a')).toBe(false);
    expect(isBusy([save('a', { since: [] })], 'a')).toBe(false);
  });
});

describe('afterSaved（保存が通った後の、いまの編集）', () => {
  it('Given 別の 1 件を直している・何も直していない / When 当てる / Then 触らない', () => {
    expect(afterSaved(editing('b', '送った '), save('a'))).toEqual({ kind: 'ignore' });
    expect(afterSaved(null, save('a'))).toEqual({ kind: 'ignore' });
  });
  it('Given 送った字のまま / When 当てる / Then 閉じる', () => {
    expect(afterSaved(editing('a', '送った '), save('a'))).toEqual({ kind: 'close' });
  });
  it('Given 送った後に書き足した / When 当てる / Then 開いたまま、比べる元だけを保存された字に替える', () => {
    expect(afterSaved(editing('a', '送った追記'), save('a'))).toEqual({
      kind: 'keep',
      editing: { id: 'a', base: draft('送った'), draft: draft('送った追記') },
    });
  });
});

describe('lostResult（返事の分からなくなった操作）', () => {
  const before = [{ id: 'a', keyword: 'k', body: '送った', at: 0, by: 'x', parentId: null, topicId: null }];
  const lost = save('a', { since: before });
  it('Given 切れた時のままの一覧 / When 見る / Then まだ分からない', () => {
    expect(lostResult(lost, before)).toBe('wait');
  });
  it('Given 新しい一覧の中身が送った字 / When 見る / Then 通った', () => {
    expect(lostResult(lost, [...before])).toBe('passed');
  });
  it('Given 新しい一覧の中身が違う・その 1 件が無い / When 見る / Then 通ったとはみなさない', () => {
    expect(lostResult(lost, [{ ...before[0]!, body: '別' }])).toBe('not');
    expect(lostResult(lost, [])).toBe('not');
  });
});

describe('一覧の読んでいる位置', () => {
  const rows = [
    { id: 'a', top: -80, bottom: -10 },
    { id: 'b', top: -10, bottom: 40 },
    { id: 'c', top: 50, bottom: 100 },
    { id: 'd', top: 110, bottom: 160 },
  ];
  it('Given 途中を読んでいる / When 目印を選ぶ / Then 上端から始まる行が先、途中から見える行は後。見えていない行は使わない', () => {
    expect(anchorsOf(rows).map((a) => a.id)).toEqual(['c', 'd', 'b']);
  });
  it('Given 目印 / When 当て直す / Then 残っている最初の目印がずれた分を返す。どれも無ければ 0', () => {
    const anchors = anchorsOf(rows);
    expect(shiftFor(anchors, new Map([['c', -20], ['d', 40]]))).toBe(-70);
    expect(shiftFor(anchors, new Map([['d', 40]]))).toBe(-70);
    expect(shiftFor(anchors, new Map())).toBe(0);
  });
});

describe('lostResult（消す・戻す）', () => {
  const here = [{ id: 'a', keyword: 'k', body: 'b', at: 0, by: 'x', parentId: null, topicId: null }];
  const remove = (since: typeof here) => ({ kind: 'remove', seq: 1, id: 'a', from: null, content: draft(''), since }) as const;
  const restore = (since: typeof here) => ({ kind: 'restore', seq: 1, id: 'a', from: null, since }) as const;
  it('Given 消す / When 新しい一覧に無い・ある / Then 通った・通っていない', () => {
    expect(lostResult(remove(here), here)).toBe('wait');
    expect(lostResult(remove(here), [])).toBe('passed');
    expect(lostResult(remove(here), [...here])).toBe('not');
  });
  it('Given 戻す / When 新しい一覧にある・無い / Then 通った・通っていない', () => {
    const none: typeof here = [];
    expect(lostResult(restore(none), none)).toBe('wait');
    expect(lostResult(restore(none), here)).toBe('passed');
    expect(lostResult(restore(none), [])).toBe('not');
  });
});
