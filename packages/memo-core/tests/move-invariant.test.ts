/**
 * 性質テスト（#956・PR 3）: 子を足す・消す・戻す・動かす・並べ直す・直前に戻すを混ぜても、子は 1 段で親の直後に続く。
 *
 * 当てる前の状態は凍らせて渡す（書き換えれば投げる）。1 手ごとに全体を文字列にしない（時間切れになる）。
 */
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  addMemo,
  INITIAL_MEMO_STATE,
  moveMemo,
  pruneRemoved,
  releaseTopics,
  REMOVED_TTL_MS,
  removeMemo,
  restoreMemo,
  sortMemos,
  unsortMemos,
  visibleItems,
  type MemoItem,
  type MemoState,
} from "../src/index.js";

const deepFreeze = <T>(value: T): T => {
  if (typeof value === "object" && value !== null && !Object.isFrozen(value)) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
};

const idsOf = (items: readonly MemoItem[]): string => items.map((i) => i.id).join();

/** 壊れている所（無ければ空）。控えを含む並びでも、子は親の直後の列に居る（戻した時に 2 段や飛び地にならない） */
const broken = (state: MemoState): string[] => {
  const found: string[] = [];
  for (const list of [visibleItems(state), state.entries.map((e) => ("item" in e ? e.item : e.removed))]) {
    let head: string | null = null;
    for (const { id, parentId } of list) {
      if (parentId === null) head = id;
      else if (parentId !== head) found.push(id);
    }
  }
  return found;
};

const pick = fc.nat({ max: 20 });
const topic = fc.constantFrom(null, "t-1", "t-2", "t-3");
const TOPICS = ["t-1", "t-2", "t-3"];
const maybe = fc.option(pick, { nil: null });
const op = fc.oneof(
  { weight: 4, arbitrary: fc.record({ kind: fc.constant("add" as const), topic, parent: maybe, keyword: fc.constantFrom("", "a", "b", "あ", "10", "2") }) },
  { weight: 2, arbitrary: fc.record({ kind: fc.constant("remove" as const), n: pick }) },
  { weight: 2, arbitrary: fc.record({ kind: fc.constant("restore" as const), n: pick }) },
  { weight: 6, arbitrary: fc.record({ kind: fc.constant("move" as const), topic, n: pick, parent: maybe, after: maybe }) },
  { weight: 2, arbitrary: fc.record({ kind: fc.constant("sort" as const), by: fc.constantFrom("time" as const, "keyword" as const), topic }) },
  { weight: 1, arbitrary: fc.record({ kind: fc.constant("unsort" as const), topic }) },
  { weight: 2, arbitrary: fc.record({ kind: fc.constant("release" as const), live: fc.subarray(TOPICS) }) },
  { weight: 1, arbitrary: fc.record({ kind: fc.constant("prune" as const) }) },
);

// 混んだ CI では手元の 25 倍かかり、既定の 5 秒を超えた。列の数を減らさず、制限を延ばす
describe("親子と並びの性質", { timeout: 60_000 }, () => {
  it("Given 任意の操作の列 / When 順に当てる / Then 1 段・子は親の直後・並べ替えで増減しない・消してすぐ戻すと元の形", () => {
    fc.assert(
      fc.property(fc.array(op, { maxLength: 30, size: "max" }), (ops) => {
        let state = deepFreeze(INITIAL_MEMO_STATE);
        let now = 0;
        for (const o of ops) {
          const before = state;
          const idAt = (n: number): string => `m-${(n % before.nextId) + 1}`;
          const optional = (n: number | null): string | null => (n === null ? null : idAt(n));
          now += 1;
          let next: MemoState;
          if (o.kind === "add") {
            next = addMemo(before, { keyword: o.keyword, body: "x", at: now % 3, by: "x", parentId: optional(o.parent), topicId: o.topic }).unwrapOr(before);
          } else if (o.kind === "remove") next = removeMemo(before, { id: idAt(o.n), now }).unwrapOr(before);
          else if (o.kind === "restore") next = restoreMemo(before, { id: idAt(o.n), now }).unwrapOr(before);
          else if (o.kind === "move") {
            next = moveMemo(before, { id: idAt(o.n), parentId: optional(o.parent), afterId: optional(o.after), topicId: o.topic }).unwrapOr(before);
          } else if (o.kind === "sort") next = sortMemos(before, { by: o.by, topicId: o.topic });
          else if (o.kind === "unsort") next = unsortMemos(before, { topicId: o.topic });
          else if (o.kind === "release") next = releaseTopics(before, new Set(o.live));
          else next = pruneRemoved(before, now + REMOVED_TTL_MS + 1);
          state = deepFreeze(next);

          expect(broken(state)).toEqual([]);
          // 子の区切りは、控えも含めて親と同じ
          const all = state.entries.map((e) => ("item" in e ? e.item : e.removed));
          const topicById = new Map(all.map((i) => [i.id, i.topicId]));
          expect(all.filter((i) => i.parentId !== null && topicById.get(i.parentId) !== i.topicId)).toEqual([]);
          if (o.kind === "release") {
            const live = new Set<string | null>([null, ...o.live]);
            expect([...all.map((i) => i.topicId), ...state.saved.keys()].filter((id) => !live.has(id))).toEqual([]);
            expect(visibleItems(state).map((i) => i.id).sort()).toEqual(visibleItems(before).map((i) => i.id).sort());
          }
          // 並べ直す・戻すは、ほかの区切りの順を変えない
          if (o.kind === "sort" || o.kind === "unsort") {
            const others = (s: MemoState): string => idsOf(visibleItems(s).filter((i) => i.topicId !== o.topic));
            expect(others(state)).toBe(others(before));
          }
          const seen = visibleItems(state).map((i) => i.id);
          expect(new Set(seen).size).toBe(seen.length);
          if (o.kind === "move" || o.kind === "sort" || o.kind === "unsort") {
            expect([...seen].sort().join()).toBe(visibleItems(before).map((i) => i.id).sort().join());
          }
        }
        const last = visibleItems(state).at(-1);
        if (last === undefined) return;
        const removed = removeMemo(state, { id: last.id, now })._unsafeUnwrap();
        const back = restoreMemo(removed, { id: last.id, now })._unsafeUnwrap();
        expect(idsOf(visibleItems(back))).toBe(idsOf(visibleItems(state)));
        expect(visibleItems(back).map((i) => i.parentId)).toEqual(visibleItems(state).map((i) => i.parentId));
        expect(visibleItems(back).map((i) => i.topicId)).toEqual(visibleItems(state).map((i) => i.topicId));
      }),
      { numRuns: 200 },
    );
  });
});
