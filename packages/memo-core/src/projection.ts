/**
 * 配るメモの形（#956）。全員に同じもの。次に振る番号（`nextId`）と控えの順はサーバーの持ち物なので載せない。
 */
import { canUnsort } from "./arrange.js";
import { visibleItems } from "./tree.js";
import type { MemoItem, MemoState } from "./types.js";

export interface MemoView {
  readonly items: readonly MemoItem[];
  /** 直前の並びに戻せる */
  readonly canUnsort: boolean;
}

export function toView(state: MemoState): MemoView {
  return { items: visibleItems(state), canUnsort: canUnsort(state) };
}
