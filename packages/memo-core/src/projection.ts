/**
 * 配るメモの形（#956）。全員に同じもの。次に振る番号（`nextId`）はサーバーの持ち物なので載せない。
 */
import type { MemoItem, MemoState } from "./types.js";

export interface MemoView {
  readonly items: readonly MemoItem[];
}

/** 見せる・数える・直す相手になる 1 件（消した印の無いもの）を、並びの順に返す */
export function visibleItems(state: MemoState): readonly MemoItem[] {
  return state.entries.flatMap((entry) => ("item" in entry ? [entry.item] : []));
}

export function toView(state: MemoState): MemoView {
  return { items: visibleItems(state) };
}
