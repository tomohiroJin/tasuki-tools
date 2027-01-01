/**
 * 返事を待つ操作の判断（#956・純粋）。「待っている操作 = 種類・相手の id・送った字・番号」の 1 つの形を当てる。
 */
import { describe, expect, it } from 'vitest';
import { afterSaved, isBusy, lostSaveResult, type Editing, type Waiting } from '../src/edit';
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
    expect(isBusy([{ kind: 'remove', seq: 2, id: 'a', from: null, content: draft('') }], 'a')).toBe(true);
    expect(isBusy([save('a')], 'b')).toBe(false);
    expect(isBusy([{ kind: 'restore', seq: 3, id: 'a', from: null }], 'a')).toBe(false);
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

describe('lostSaveResult（返事の分からなくなった保存）', () => {
  const before = [{ id: 'a', keyword: 'k', body: '送った', at: 0, by: 'x', parentId: null }];
  const lost = save('a', { since: before });
  it('Given 切れた時のままの一覧 / When 見る / Then まだ分からない', () => {
    expect(lostSaveResult(lost, before)).toBe('wait');
  });
  it('Given 新しい一覧の中身が送った字 / When 見る / Then 通った', () => {
    expect(lostSaveResult(lost, [...before])).toBe('saved');
  });
  it('Given 新しい一覧の中身が違う・その 1 件が無い / When 見る / Then 通ったとはみなさない', () => {
    expect(lostSaveResult(lost, [{ ...before[0]!, body: '別' }])).toBe('unknown');
    expect(lostSaveResult(lost, [])).toBe('unknown');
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
