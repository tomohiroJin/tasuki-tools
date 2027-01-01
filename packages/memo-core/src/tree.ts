/**
 * 並びの中の親子の形（#956・PR 3・設計 §9）。
 *
 * **不変条件**: 控え（消した印の 1 件）も含めた並びで、`parentId` を持つ 1 件は、親の直後に続く子の列の中に居る。
 * 親が消した印の間は、子の `parentId` を書き換えず、見せる時だけ親なしにする（親を戻すと元の形になる）。
 * 親が取り除かれた時と、子の列が途切れた時は、{@link settle} が `parentId` を null にする。
 */
import type { MemoEntry, MemoItem, MemoState } from "./types.js";

export const itemOf = (entry: MemoEntry): MemoItem => ("item" in entry ? entry.item : entry.removed);

/** 親だけを替える（消した印の有無は変えない）。同じなら同じ参照 */
export function withParent(entry: MemoEntry, parentId: string | null): MemoEntry {
  if (itemOf(entry).parentId === parentId) return entry;
  return "item" in entry
    ? { item: { ...entry.item, parentId } }
    : { removed: { ...entry.removed, parentId }, removedAt: entry.removedAt };
}

/** 区切りだけを替える（消した印の有無は変えない）。同じなら同じ参照 */
export function withTopic(entry: MemoEntry, topicId: string | null): MemoEntry {
  if (itemOf(entry).topicId === topicId) return entry;
  return "item" in entry
    ? { item: { ...entry.item, topicId } }
    : { removed: { ...entry.removed, topicId }, removedAt: entry.removedAt };
}

/** 親の直後に続いていない子を、親なしにする。何も変わらなければ同じ参照 */
export function settle(entries: readonly MemoEntry[]): readonly MemoEntry[] {
  let head: string | null = null;
  let changed = false;
  const next = entries.map((entry) => {
    const { id, parentId } = itemOf(entry);
    if (parentId !== null && parentId === head) return entry;
    head = id;
    const settled = withParent(entry, null);
    changed ||= settled !== entry;
    return settled;
  });
  return changed ? next : entries;
}

/** 消した印の無い 1 件の id */
export function liveIds(entries: readonly MemoEntry[]): ReadonlySet<string> {
  return new Set(entries.flatMap((entry) => ("item" in entry ? [entry.item.id] : [])));
}

/** 見せる・数える・直す相手になる 1 件を、並びの順に返す。親が消した印の子は、親なしにして返す */
export function visibleItems(state: MemoState): readonly MemoItem[] {
  const live = liveIds(state.entries);
  return state.entries.flatMap((entry) => {
    if (!("item" in entry)) return [];
    const { item } = entry;
    return [item.parentId === null || live.has(item.parentId) ? item : { ...item, parentId: null }];
  });
}

/** `head` の子の列（控えを含む）が終わる次の位置 */
export function blockEnd(entries: readonly MemoEntry[], head: number): number {
  const { id } = itemOf(entries[head]!);
  let end = head + 1;
  while (end < entries.length && itemOf(entries[end]!).parentId === id) end += 1;
  return end;
}

/** 見える並びと親子の形と区切りが同じか */
export function sameShape(a: MemoState, b: MemoState): boolean {
  const shapeOf = (state: MemoState): string => JSON.stringify(visibleItems(state).map((i) => [i.id, i.parentId, i.topicId]));
  return shapeOf(a) === shapeOf(b);
}
