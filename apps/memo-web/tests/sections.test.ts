/**
 * 一覧の話題ごとの区切り（#956・PR 4・設計 §10・純粋）。
 */
import { describe, expect, it } from 'vitest';
import { orderOf, placed, sectionsOf } from '../src/sections';
import { moveOf } from '../src/move';
import { AT_BOTTOM, AT_TOP } from '../src/copy';
import { item } from './support/memo-states';

const TOPICS = [
  { id: 't-1', title: '認証' },
  { id: 't-2', title: '配布' },
  { id: 't-3', title: '監視' },
];
const shape = (sections: ReturnType<typeof sectionsOf>) => sections.map((s) => [s.key, s.title, s.items.map((i) => i.id)]);

describe('placed', () => {
  it('Given 一覧に無い話題の 1 件 / When 区切りを決める / Then ルーム全体の末尾に、いまの順で置く（サーバーが移した後と同じ並び）', () => {
    const items = [item(1, { topicId: 't-9' }), item(2), item(3, { topicId: 't-1' }), item(4, { topicId: 't-9' }), item(5)];
    expect(placed(items, TOPICS).map((i) => [i.id, i.topicId])).toEqual([
      ['m-2', null],
      ['m-3', 't-1'],
      ['m-5', null],
      ['m-1', null],
      ['m-4', null],
    ]);
  });

  it('Given 一覧に無い話題が 2 つ混じる / When 区切りを決める / Then 元の区切りごとにまとめる（サーバーと同じ）', () => {
    const items = [item(1, { topicId: 't-8' }), item(2, { topicId: 't-9' }), item(3, { topicId: 't-8' })];
    expect(placed(items, TOPICS).map((i) => i.id)).toEqual(['m-1', 'm-3', 'm-2']);
  });

  it('Given 全部の話題がある / When 区切りを決める / Then 同じ参照', () => {
    const items = [item(1), item(2, { topicId: 't-1' })];
    expect(placed(items, TOPICS)).toBe(items);
  });
});

describe('sectionsOf', () => {
  const items = [item(1), item(2, { topicId: 't-3' }), item(3, { topicId: 't-1' })];

  it('Given メモのある話題と場の話題 / When 区切る / Then 一覧の順、ルーム全体、いちばん下が足す先（場の話題）', () => {
    expect(shape(sectionsOf(items, TOPICS, 't-2'))).toEqual([
      ['t-1', '認証', ['m-3']],
      ['t-3', '監視', ['m-2']],
      [null, null, ['m-1']],
      ['t-2', '配布', []],
    ]);
  });

  it('Given 場に何も出ていない / When 区切る / Then 足す先のルーム全体がいちばん下', () => {
    expect(sectionsOf(items, TOPICS, null).map((s) => s.key)).toEqual(['t-1', 't-3', null]);
  });

  it('Given ルーム全体が空で見出しが出ない / When 移り先の順を作る / Then ルーム全体は置き場所のまま入る', () => {
    expect(orderOf(sectionsOf([items[2]!], TOPICS, 't-2'))).toEqual(['t-1', null, 't-2']);
    expect(orderOf(sectionsOf([items[2]!], TOPICS, null))).toEqual(['t-1', null]);
    expect(orderOf(sectionsOf([], TOPICS, null))).toEqual([null]);
  });

  it('Given メモの無い話題で場にも出ていない / When 区切る / Then 見せない', () => {
    expect(sectionsOf(items, TOPICS, null).map((s) => s.key)).toEqual(['t-1', 't-3', null]);
  });

  it('Given ルーム全体に 1 件も無い / When 話題の区切りがある / Then ルーム全体の区切りは出さない', () => {
    expect(sectionsOf([items[2]!], TOPICS, null).map((s) => s.key)).toEqual(['t-1']);
  });

  it('Given 話題の区切りが 1 つも無い / When 区切る / Then ルーム全体の 1 つだけ（見出しを出さない）', () => {
    expect(shape(sectionsOf([item(1)], TOPICS, null))).toEqual([[null, null, ['m-1']]]);
    expect(shape(sectionsOf([], [], null))).toEqual([[null, null, []]]);
  });
});

describe('moveOf（区切りの端）', () => {
  /** 認証: 1（子 2）・3 / 配布: 空 / ルーム全体: 4 */
  const items = [
    item(1, { topicId: 't-1' }),
    item(2, { topicId: 't-1', parentId: 'm-1' }),
    item(3, { topicId: 't-1' }),
    item(4),
  ];
  const order = ['t-1', 't-2', null];
  const to = (topicId: string | null, parentId: string | null, afterId: string | null) => ({ move: { topicId, parentId, afterId } });

  it.each([
    ['m-3', 'down', to('t-2', null, null)],
    ['m-4', 'up', to('t-2', null, null)],
    ['m-3', 'up', to('t-1', null, null)],
    ['m-1', 'down', to('t-1', null, 'm-3')],
  ] as const)('Given %s / When %s / Then %j', (id, action, expected) => {
    expect(moveOf(items, id, action, order)).toEqual(expected);
  });

  it('Given 上の区切りに 1 件がある / When 上へ / Then その末尾（子でなく親の後ろ）', () => {
    expect(moveOf(items, 'm-4', 'up', ['t-1', null])).toEqual(to('t-1', null, 'm-3'));
  });

  it.each([
    ['m-1', 'up', AT_TOP],
    ['m-4', 'down', AT_BOTTOM],
    ['m-2', 'up', AT_TOP],
    ['m-2', 'down', AT_BOTTOM],
  ] as const)('Given いちばん端の %s・子 / When %s / Then 端', (id, action, blocked) => {
    expect(moveOf(items, id, action, order)).toEqual({ blocked });
  });

  it('Given ルーム全体が空で足す先の上にある / When 上下へ / Then 置き場所のルーム全体を通る', () => {
    const inStage = [item(1, { topicId: 't-2' }), item(3, { topicId: 't-1' })];
    const around = orderOf(sectionsOf(inStage, TOPICS, 't-2'));
    expect(moveOf(inStage, 'm-3', 'down', around)).toEqual(to(null, null, null));
    expect(moveOf(inStage, 'm-1', 'up', around)).toEqual(to(null, null, null));
  });

  it('Given 別の区切りの 1 件が上にある / When ぶら下げる / Then 同じ区切りの上の 1 件だけを相手にする', () => {
    expect(moveOf(items, 'm-4', 'nest', order)).toHaveProperty('blocked');
    expect(moveOf(items, 'm-3', 'nest', order)).toEqual(to('t-1', 'm-1', 'm-2'));
    expect(moveOf(items, 'm-2', 'unnest', order)).toEqual(to('t-1', null, 'm-1'));
  });
});
