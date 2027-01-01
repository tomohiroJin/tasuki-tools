/**
 * 「上へ」「下へ」「ぶら下げる」「外に出す」を、いまの一覧から移り先にする判断（#956・PR 3・純粋）。
 */
import { describe, expect, it } from 'vitest';
import { moveOf, targetParentOf } from '../src/move';
import { AT_BOTTOM, AT_TOP, HAS_CHILDREN, NO_ABOVE } from '../src/copy';
import { item } from './support/memo-states';

/** 1（子 2・3）、4、5（子 6） */
const items = [item(1), item(2, { parentId: 'm-1' }), item(3, { parentId: 'm-1' }), item(4), item(5), item(6, { parentId: 'm-5' })];
const to = (parentId: string | null, afterId: string | null) => ({ topicId: null, parentId, afterId });

describe('moveOf', () => {
  it.each([
    ['m-4', 'up', to(null, null)],
    ['m-5', 'up', to(null, 'm-1')],
    ['m-1', 'down', to(null, 'm-4')],
    ['m-4', 'down', to(null, 'm-5')],
    ['m-3', 'up', to('m-1', null)],
    ['m-2', 'down', to('m-1', 'm-3')],
    ['m-4', 'nest', to('m-1', 'm-3')],
    ['m-2', 'unnest', to(null, 'm-1')],
  ] as const)('Given %s / When %s / Then 移り先 %j', (id, action, move) => {
    expect(moveOf(items, id, action, [null])).toEqual({ move });
  });

  it.each([
    ['m-1', 'up', AT_TOP],
    ['m-5', 'down', AT_BOTTOM],
    ['m-2', 'up', AT_TOP],
    ['m-3', 'down', AT_BOTTOM],
    ['m-5', 'nest', HAS_CHILDREN],
  ] as const)('Given %s / When %s / Then 理由を返して動かさない', (id, action, blocked) => {
    expect(moveOf(items, id, action, [null])).toEqual({ blocked });
  });

  it('Given いちばん上の子の無い 1 件 / When ぶら下げる / Then 上にメモが無い', () => {
    expect(moveOf([item(1), item(2)], 'm-1', 'nest', [null])).toEqual({ blocked: NO_ABOVE });
  });

  it('Given 居ない 1 件・子を重ねてぶら下げる・親なしを外へ / When 判断する / Then 何もしない', () => {
    expect(moveOf(items, 'm-9', 'up', [null])).toBeNull();
    expect(moveOf(items, 'm-2', 'nest', [null])).toBeNull();
    expect(moveOf(items, 'm-4', 'unnest', [null])).toBeNull();
  });
});

describe('targetParentOf（ぶら下げる先）', () => {
  it('Given 足した 1 件が親なし・子・居ない / When 先を選ぶ / Then 自分・その親・無し', () => {
    expect(targetParentOf(items, 'm-4')?.id).toBe('m-4');
    expect(targetParentOf(items, 'm-2')?.id).toBe('m-1');
    expect(targetParentOf(items, 'm-9')).toBeUndefined();
    expect(targetParentOf(items, undefined)).toBeUndefined();
  });
});
