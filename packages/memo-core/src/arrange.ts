/**
 * 動かす・子にする・並べ直す・直前の並びに戻す（#956・PR 3・`docs/adr/0045` 決定 3・設計 §9）。
 *
 * どの操作も、相手は `id` で指す（位置で指さない）。何も変わらない操作は同じ参照を返す。
 */
import { err, ok, type Result } from "neverthrow";
import type { MemoError } from "./errors.js";
import { blockEnd, itemOf, liveIds, sameShape, settle, visibleItems, withParent } from "./tree.js";
import type { MemoEntry, MemoItem, MemoState } from "./types.js";

export interface MoveCommand {
  readonly id: string;
  /** 移り先の親。null は親なし */
  readonly parentId: string | null;
  /** この 1 件の後ろへ。null は、その親の先頭 */
  readonly afterId: string | null;
}

export type SortKey = "time" | "keyword";

/** 親なしの 1 件の見える順 */
const topIds = (state: MemoState): string =>
  visibleItems(state)
    .flatMap((item) => (item.parentId === null ? [item.id] : []))
    .join();

/**
 * `id` を、親 `parentId` の中の `afterId` の後ろへ移す。親を動かせば子も一緒に動く。
 * 指した 1 件が無い（`afterId` がその親の中に居ないものを含む）なら `MEMO_GONE`、子が 2 段になる指し方は `MEMO_NESTING`。
 */
export function moveMemo(state: MemoState, { id, parentId, afterId }: MoveCommand): Result<MemoState, MemoError> {
  const visible = visibleItems(state);
  const find = (target: string): MemoItem | undefined => visible.find((item) => item.id === target);
  const item = find(id);
  if (item === undefined) return err({ code: "MEMO_GONE" });
  if (parentId === id || afterId === id) return err({ code: "MEMO_NESTING" });
  if (parentId !== null) {
    const parent = find(parentId);
    if (parent === undefined) return err({ code: "MEMO_GONE" });
    if (parent.parentId !== null || visible.some((child) => child.parentId === id)) return err({ code: "MEMO_NESTING" });
  }
  if (afterId !== null && find(afterId)?.parentId !== parentId) return err({ code: "MEMO_GONE" });
  const siblings = visible.filter((other) => other.parentId === item.parentId);
  const previous = siblings[siblings.findIndex((other) => other.id === id) - 1]?.id ?? null;
  if (item.parentId === parentId && previous === afterId) return ok(state);

  // 移り先の親が、消した親から上がってきた 1 件なら、ここで本当に親なしにする
  const entries = state.entries.map((entry) => (itemOf(entry).id === parentId ? withParent(entry, null) : entry));
  const start = entries.findIndex((entry) => itemOf(entry).id === id);
  const end = blockEnd(entries, start);
  const rest = [...entries.slice(0, start), ...entries.slice(end)];
  // 子の列（控えを含む）は一緒に動く。子になるなら、控えの子は同じ親の子にする
  const block = entries
    .slice(start, end)
    .map((entry, i) => (i === 0 ? withParent(entry, parentId) : withParent(entry, parentId ?? id)));
  const indexOf = (target: string): number => rest.findIndex((entry) => itemOf(entry).id === target);
  const anchor = afterId ?? parentId;
  const at = anchor === null ? 0 : parentId === null ? blockEnd(rest, indexOf(anchor)) : indexOf(anchor) + 1;
  const next = { ...state, entries: settle([...rest.slice(0, at), ...block, ...rest.slice(at)]) };
  const saved = next.saved !== null && topIds(state) !== topIds(next) ? { ...next.saved, stale: true } : next.saved;
  return ok({ ...next, saved });
}

/** 並べ直す単位。親なしとして見える 1 件と、一緒に動く子の列 */
interface Unit {
  readonly head: MemoEntry;
  readonly rest: MemoEntry[];
}

/** 控えも 1 件として数える。消した親から上がった子は、自分の単位になる */
function unitsOf(entries: readonly MemoEntry[]): Unit[] {
  const live = liveIds(entries);
  const units: Unit[] = [];
  for (const entry of entries) {
    const { id, parentId } = itemOf(entry);
    const unit = units.at(-1);
    if (unit !== undefined && parentId === itemOf(unit.head).id && (live.has(parentId) || !live.has(id))) {
      unit.rest.push(entry);
    } else units.push({ head: entry, rest: [] });
  }
  return units;
}

const arranged = (units: readonly Unit[]): readonly MemoEntry[] =>
  settle(units.flatMap((unit) => [withParent(unit.head, null), ...unit.rest]));

const numberOf = (id: string): number => Number(id.slice(2));
/** 日本語の照合（数字は数の大きさで比べる） */
const collator = new Intl.Collator("ja", { numeric: true });

const COMPARE: Record<SortKey, (a: MemoItem, b: MemoItem) => number> = {
  time: (a, b) => a.at - b.at || numberOf(a.id) - numberOf(b.id),
  // キーワードの無い 1 件は末尾。同じなら今の順（安定な並べ替え）
  keyword: (a, b) =>
    a.keyword === "" || b.keyword === ""
      ? Number(a.keyword === "") - Number(b.keyword === "")
      : collator.compare(a.keyword, b.keyword),
};

/**
 * 親なしの 1 件を並べ直す。子は親の下で置いた順のまま。
 * 並べ直しが続く間は、最初の並べ直しの前の順を持ち続ける（間に手で親なしの順を変えていたら、取り直す）。
 */
export function sortMemos(state: MemoState, { by }: { readonly by: SortKey }): MemoState {
  const units = unitsOf(state.entries);
  const sorted = [...units].sort((a, b) => COMPARE[by](itemOf(a.head), itemOf(b.head)));
  const next = { ...state, entries: arranged(sorted) };
  if (sameShape(state, next)) return state;
  const saved =
    state.saved !== null && !state.saved.stale
      ? state.saved
      : { order: units.map((unit) => itemOf(unit.head).id), stale: false };
  return { ...next, saved };
}

/** 控えの順に戻した並び。控えに無い 1 件は、今の順で後ろ */
function unsorted(state: MemoState, order: readonly string[]): MemoState {
  const units = unitsOf(state.entries);
  const rank = new Map(order.map((id, i) => [id, i]));
  const rankOf = (unit: Unit): number => rank.get(itemOf(unit.head).id) ?? order.length;
  return { ...state, entries: arranged([...units].sort((a, b) => rankOf(a) - rankOf(b))) };
}

/** 直前の並び（手で並べた順）に戻し、控えを捨てる。控えが無ければ同じ参照 */
export function unsortMemos(state: MemoState): MemoState {
  if (state.saved === null) return state;
  const next = unsorted(state, state.saved.order);
  return { ...(sameShape(state, next) ? state : next), saved: null };
}

/** 戻すと並びが変わるか */
export function canUnsort(state: MemoState): boolean {
  return state.saved !== null && !sameShape(state, unsorted(state, state.saved.order));
}
