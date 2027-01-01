/**
 * 配るメモの形（#956）。全員に同じもの。次に振る番号（`nextId`）はサーバーの持ち物なので載せない。
 */
import type { MemoItem, MemoState } from "./types.js";

export interface MemoView {
  readonly items: readonly MemoItem[];
}

export function toView(state: MemoState): MemoView {
  return { items: state.items };
}
