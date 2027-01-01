/**
 * 「上へ」「下へ」「ぶら下げる」「外に出す」を、**いまの一覧**から移り先（親と、その中の後ろに置く相手）にする（#956・純粋）。
 * 位置では指さない。押せない時は、その理由を返す。
 *
 * **親なしの 1 件の「上へ」「下へ」は、区切りの端で隣の区切りへ移る**（PR 4・設計 §10）。上へなら上の区切りの末尾、下へなら
 * 下の区切りの先頭。端と言うのは、いちばん上の区切りの先頭と、いちばん下の区切りの末尾だけ。子は親の中だけを動く。
 */
import type { MemoItem } from '@tasuki/memo-core';
import { AT_BOTTOM, AT_TOP, HAS_CHILDREN, NO_ABOVE } from './copy';

export type MoveAction = 'up' | 'down' | 'nest' | 'unnest';
/** 見出しの行の操作 */
export type SortAction = 'time' | 'keyword' | 'unsort';

export type Move =
  | { readonly move: { readonly topicId: string | null; readonly parentId: string | null; readonly afterId: string | null } }
  | { readonly blocked: string };

/**
 * `items` は区切りを決めた後のもの（`sections.ts` の `placed`）。`order` は見せている区切りの順。
 * ルーム全体は、見せていなくても（1 件も無くても）いつも最後の区切りである。
 * その 1 件が居ない・その操作を出さない形（子をぶら下げる・親なしを外へ）なら null
 */
export function moveOf(
  items: readonly MemoItem[],
  id: string,
  action: MoveAction,
  order: readonly (string | null)[],
): Move | null {
  const item = items.find((other) => other.id === id);
  if (item === undefined) return null;
  const { parentId, topicId } = item;
  const to = (parent: string | null, afterId: string | null | undefined, topic: string | null = topicId): Move => ({
    move: { topicId: topic, parentId: parent, afterId: afterId ?? null },
  });
  const siblings = items.filter((other) => other.parentId === parentId && other.topicId === topicId);
  const at = siblings.indexOf(item);
  const all = order.includes(null) ? order : [...order, null];
  /** 隣の区切り（親なしの 1 件だけ）。端なら undefined */
  const neighbor = (step: 1 | -1): string | null | undefined => (parentId === null ? all[all.indexOf(topicId) + step] : undefined);
  switch (action) {
    case 'up': {
      if (at > 0) return to(parentId, siblings[at - 2]?.id);
      const above = neighbor(-1);
      if (above === undefined) return { blocked: AT_TOP };
      return to(null, items.filter((other) => other.parentId === null && other.topicId === above).at(-1)?.id, above);
    }
    case 'down': {
      if (at < siblings.length - 1) return to(parentId, siblings[at + 1]?.id);
      const below = neighbor(1);
      return below === undefined ? { blocked: AT_BOTTOM } : to(null, null, below);
    }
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
