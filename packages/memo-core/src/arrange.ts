/**
 * 動かす・子にする・並べ直す・直前の並びに戻す（#956・PR 3・`docs/adr/0045` 決定 3・設計 §9）と、
 * 話題の区切り（PR 4・設計 §10）。区切りは並びを分けず、1 件の `topicId` で決まる（区切りの中の順は、並びの中の順）。
 *
 * どの操作も、相手は `id` で指す（位置で指さない）。何も変わらない操作は同じ参照を返す。
 */
import { err, ok, type Result } from "neverthrow";
import type { MemoError } from "./errors.js";
import { blockEnd, itemOf, liveIds, sameShape, settle, visibleItems, withParent, withTopic } from "./tree.js";
import type { MemoEntry, MemoItem, MemoState, SavedOrder } from "./types.js";

export interface MoveCommand {
  readonly id: string;
  /** 移り先の親。null は親なし */
  readonly parentId: string | null;
  /** この 1 件の後ろへ。null は、その親（親なしなら区切り）の先頭 */
  readonly afterId: string | null;
  /** 移り先の区切り。**親を指した時は親の区切りが勝つ** */
  readonly topicId: string | null;
}

export type SortKey = "time" | "keyword";

/** 区切りの中の、親なしの 1 件の見える順 */
const topIds = (state: MemoState, topicId: string | null): string =>
  visibleItems(state)
    .flatMap((item) => (item.parentId === null && item.topicId === topicId ? [item.id] : []))
    .join();

/**
 * `id` を、親 `parentId` の中の `afterId` の後ろへ移す。親を動かせば子も一緒に動く。
 * 指した 1 件が無い（`afterId` がその親の中に居ないものを含む）なら `MEMO_GONE`、子が 2 段になる指し方は `MEMO_NESTING`。
 */
export function moveMemo(state: MemoState, { id, parentId, afterId, topicId }: MoveCommand): Result<MemoState, MemoError> {
  const visible = visibleItems(state);
  const find = (target: string): MemoItem | undefined => visible.find((item) => item.id === target);
  const item = find(id);
  if (item === undefined) return err({ code: "MEMO_GONE" });
  if (parentId === id || afterId === id) return err({ code: "MEMO_NESTING" });
  let destination = topicId;
  if (parentId !== null) {
    const parent = find(parentId);
    if (parent === undefined) return err({ code: "MEMO_GONE" });
    destination = parent.topicId;
    if (parent.parentId !== null || visible.some((child) => child.parentId === id)) return err({ code: "MEMO_NESTING" });
  }
  const after = afterId === null ? undefined : find(afterId);
  if (afterId !== null && (after?.parentId !== parentId || after.topicId !== destination)) return err({ code: "MEMO_GONE" });
  const siblings = visible.filter((other) => other.parentId === item.parentId && other.topicId === item.topicId);
  const previous = siblings[siblings.findIndex((other) => other.id === id) - 1]?.id ?? null;
  if (item.topicId === destination && item.parentId === parentId && previous === afterId) return ok(state);

  // 移り先の親が、消した親から上がってきた 1 件なら、ここで本当に親なしにする
  const entries = state.entries.map((entry) => (itemOf(entry).id === parentId ? withParent(entry, null) : entry));
  const start = entries.findIndex((entry) => itemOf(entry).id === id);
  const end = blockEnd(entries, start);
  const rest = [...entries.slice(0, start), ...entries.slice(end)];
  // 子の列（控えを含む）は一緒に動く。子になるなら、控えの子は同じ親の子にする
  const block = entries
    .slice(start, end)
    .map((entry, i) => withTopic(withParent(entry, i === 0 ? parentId : (parentId ?? id)), destination));
  const indexOf = (target: string): number => rest.findIndex((entry) => itemOf(entry).id === target);
  const anchor = afterId ?? parentId;
  // 親なしの先頭は、移り先の区切りの最初の 1 件の前（配列の先頭へ置くと、区切りどうしの前後が替わる）
  const first = rest.findIndex((entry) => itemOf(entry).topicId === destination);
  const at = anchor === null ? Math.max(first, 0) : parentId === null ? blockEnd(rest, indexOf(anchor)) : indexOf(anchor) + 1;
  const next = { ...state, entries: settle([...rest.slice(0, at), ...block, ...rest.slice(at)]) };
  const saved = new Map<string | null, SavedOrder>(
    [...next.saved].map(([key, order]) => [key, topIds(state, key) === topIds(next, key) ? order : { ...order, stale: true }]),
  );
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

const topicOf = (unit: Unit): string | null => itemOf(unit.head).topicId;

/** 区切り `topicId` の単位だけを `ordered` の順に入れ直す。ほかの区切りの単位は、そのままの場所に残す */
function arranged(units: readonly Unit[], topicId: string | null, ordered: readonly Unit[]): readonly MemoEntry[] {
  let next = 0;
  return settle(
    units.flatMap((unit) => {
      if (topicOf(unit) !== topicId) return [unit.head, ...unit.rest];
      const placed = ordered[next++]!;
      return [withParent(placed.head, null), ...placed.rest];
    }),
  );
}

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
 * 区切り `topicId` の親なしの 1 件を並べ直す。子は親の下で置いた順のまま。ほかの区切りの順は変えない。
 * 並べ直しが続く間は、最初の並べ直しの前の順を持ち続ける（間に手で親なしの順を変えていたら、取り直す）。
 */
export function sortMemos(
  state: MemoState,
  { by, topicId }: { readonly by: SortKey; readonly topicId: string | null },
): MemoState {
  const units = unitsOf(state.entries);
  const mine = units.filter((unit) => topicOf(unit) === topicId);
  const sorted = [...mine].sort((a, b) => COMPARE[by](itemOf(a.head), itemOf(b.head)));
  const next = { ...state, entries: arranged(units, topicId, sorted) };
  if (sameShape(state, next)) return state;
  const current = state.saved.get(topicId);
  if (current !== undefined && !current.stale) return next;
  const saved = new Map(state.saved).set(topicId, { order: mine.map((unit) => itemOf(unit.head).id), stale: false });
  return { ...next, saved };
}

/** 控えの順に戻した並び。控えに無い 1 件は、今の順で後ろ */
function unsorted(state: MemoState, topicId: string | null, order: readonly string[]): MemoState {
  const units = unitsOf(state.entries);
  const rank = new Map(order.map((id, i) => [id, i]));
  const rankOf = (unit: Unit): number => rank.get(itemOf(unit.head).id) ?? order.length;
  const mine = units.filter((unit) => topicOf(unit) === topicId);
  return { ...state, entries: arranged(units, topicId, [...mine].sort((a, b) => rankOf(a) - rankOf(b))) };
}

/** 区切りの直前の並び（手で並べた順）に戻し、その控えを捨てる。控えが無ければ同じ参照 */
export function unsortMemos(state: MemoState, { topicId }: { readonly topicId: string | null }): MemoState {
  const current = state.saved.get(topicId);
  if (current === undefined) return state;
  const next = unsorted(state, topicId, current.order);
  const saved = new Map(state.saved);
  saved.delete(topicId);
  return { ...(sameShape(state, next) ? state : next), saved };
}

/** 戻すと並びが変わる区切り */
export function unsortableTopics(state: MemoState): readonly (string | null)[] {
  return [...state.saved].flatMap(([topicId, { order }]) =>
    sameShape(state, unsorted(state, topicId, order)) ? [] : [topicId],
  );
}

/**
 * 話題が消えた分を反映する。`live` は、いまある話題の `id`。そこに無い区切りの 1 件（消した 1 件の控えも）は、
 * **並びの末尾へ、元の区切りごとにまとめて、区切りの中はいまの順のまま**移してルーム全体にする（子は親と同じ区切りなので、
 * 一緒に移る）。区切りどうしの順は、並びに先に出た順。消えた区切りの控えは捨てる。ルーム全体の親なしの並びが変われば、
 * その控えは次の並べ直しで取り直す（区切りをまたぐ移動と同じ）。
 * 何も変わらなければ同じ参照
 */
export function releaseTopics(state: MemoState, live: ReadonlySet<string>): MemoState {
  const gone = (topicId: string | null): boolean => topicId !== null && !live.has(topicId);
  const kept = state.entries.filter((entry) => !gone(itemOf(entry).topicId));
  const saved = new Map([...state.saved].filter(([topicId]) => !gone(topicId)));
  if (kept.length === state.entries.length && saved.size === state.saved.size) return state;
  const lost = state.entries.filter((entry) => gone(itemOf(entry).topicId));
  const released = [...new Set(lost.map((entry) => itemOf(entry).topicId))].flatMap((key) =>
    lost.filter((entry) => itemOf(entry).topicId === key).map((entry) => withTopic(entry, null)),
  );
  const next = { ...state, entries: [...kept, ...released], saved };
  const room = saved.get(null);
  if (room !== undefined && topIds(state, null) !== topIds(next, null)) saved.set(null, { ...room, stale: true });
  return next;
}
