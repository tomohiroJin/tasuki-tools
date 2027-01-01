/**
 * 配るメモの形（#956）。全員に同じもの。次に振る番号（`nextId`）と控えの順はサーバーの持ち物なので載せない。
 */
import { unsortableTopics } from "./arrange.js";
import { visibleItems } from "./tree.js";
import type { MemoItem, MemoState } from "./types.js";

export interface MemoView {
  readonly items: readonly MemoItem[];
  /** 直前の並びに戻せる区切り（話題の `id`。null はルーム全体） */
  readonly unsortable: readonly (string | null)[];
}

export function toView(state: MemoState): MemoView {
  return { items: visibleItems(state), unsortable: unsortableTopics(state) };
}
