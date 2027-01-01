/**
 * 「上へ」「下へ」「ぶら下げる」「外に出す」を、**いまの一覧**から移り先（親と、その中の後ろに置く相手）にする（#956・純粋）。
 * 位置では指さない。押せない時は、その理由を返す。
 */
import type { MemoItem } from '@tasuki/memo-core';
import { AT_BOTTOM, AT_TOP, HAS_CHILDREN, NO_ABOVE } from './copy';

export type MoveAction = 'up' | 'down' | 'nest' | 'unnest';
/** 見出しの行の操作 */
export type SortAction = 'time' | 'keyword' | 'unsort';

export type Move =
  | { readonly move: { readonly parentId: string | null; readonly afterId: string | null } }
  | { readonly blocked: string };

const to = (parentId: string | null, afterId: string | null | undefined): Move => ({
  move: { parentId, afterId: afterId ?? null },
});

/** その 1 件が居ない・その操作を出さない形（子をぶら下げる・親なしを外へ）なら null */
export function moveOf(items: readonly MemoItem[], id: string, action: MoveAction): Move | null {
  const item = items.find((other) => other.id === id);
  if (item === undefined) return null;
  const { parentId } = item;
  const siblings = items.filter((other) => other.parentId === parentId);
  const at = siblings.indexOf(item);
  switch (action) {
    case 'up':
      return at === 0 ? { blocked: AT_TOP } : to(parentId, siblings[at - 2]?.id);
    case 'down':
      return at === siblings.length - 1 ? { blocked: AT_BOTTOM } : to(parentId, siblings[at + 1]?.id);
    case 'nest': {
      if (parentId !== null) return null;
      if (items.some((other) => other.parentId === id)) return { blocked: HAS_CHILDREN };
      const above = siblings[at - 1];
      return above === undefined ? { blocked: NO_ABOVE } : to(above.id, items.filter((other) => other.parentId === above.id).at(-1)?.id);
    }
    case 'unnest':
      return parentId === null ? null : to(null, parentId);
  }
}

/** ぶら下げて足す時の先: その 1 件（子なら、その親）。居なければ undefined */
export function targetParentOf(items: readonly MemoItem[], id: string | undefined): MemoItem | undefined {
  const item = items.find((other) => other.id === id);
  if (item === undefined || item.parentId === null) return item;
  return items.find((other) => other.id === item.parentId);
}
