/**
 * 性質テスト（#956）: 操作した列の `id` が重ならず、件数の上限を超えず、断った操作では状態が変わらない。
 */
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  addMemo,
  checkMemo,
  editMemo,
  INITIAL_MEMO_STATE,
  MAX_ITEMS,
  MAX_REMOVED,
  moveMemo,
  pruneRemoved,
  REMOVED_TTL_MS,
  removeMemo,
  restoreMemo,
  sortMemos,
  unsortMemos,
  visibleItems,
  type MemoState,
} from "../src/index.js";

/** 認める字と断る字の両方が出るように、空・空白・制御文字・長い字を混ぜる */
const field = fc.oneof(
  fc.string({ maxLength: 8 }),
  fc.constantFrom("", " ", "\n", "a\u0000", "あ".repeat(41), "あ".repeat(201), "ok"),
);
const inputs = fc.array(fc.record({ keyword: field, body: field, at: fc.nat(), by: fc.string({ maxLength: 5 }) }), {
  maxLength: MAX_ITEMS + 40,
  size: "max",
});

/** 上限に近い状態から始めて、上限の枝も必ず通す */
const nearlyFull = (length: number): MemoState => {
  let state = INITIAL_MEMO_STATE;
  for (let i = 0; i < length; i += 1) state = addMemo(state, { keyword: "k", body: "", at: 0, by: "x" })._unsafeUnwrap();
  return state;
};

/** 見える並びは 1 段で、親の直後に子が続く */
const expectNested = (state: MemoState): void => {
  const items = visibleItems(state);
  let head: string | null = null;
  for (const item of items) {
    if (item.parentId === null) head = item.id;
    else expect(item.parentId).toBe(head);
  }
  // 控えを含む並びでも、子は親の直後の列に居る（戻した時に 2 段や飛び地にならない）
  let stored: string | null = null;
  for (const entry of state.entries) {
    const { id, parentId } = "item" in entry ? entry.item : entry.removed;
    if (parentId === null) stored = id;
    else expect(parentId).toBe(stored);
  }
};

describe("足し続けた列の性質", () => {
  it("Given 任意の入力の列 / When 順に足す / Then id は重ならず・上限を超えず・断った操作では状態が同じ参照のまま", () => {
    fc.assert(
      fc.property(fc.constantFrom(0, MAX_ITEMS - 3), inputs, (start, list) => {
        let state = nearlyFull(start);
        for (const input of list) {
          const before = state;
          const snapshot = JSON.stringify(before);
          const result = addMemo(before, input);
          if (result.isErr()) {
            expect(state).toBe(before);
            expect(JSON.stringify(before)).toBe(snapshot);
            continue;
          }
          state = result.value;
          expect(visibleItems(state)).toHaveLength(visibleItems(before).length + 1);
          // 足しても前の並びは変えない
          expect(visibleItems(state).slice(0, -1)).toEqual(visibleItems(before));
        }
        expect(visibleItems(state).length).toBeLessThanOrEqual(MAX_ITEMS);
        expect(new Set(visibleItems(state).map((i) => i.id)).size).toBe(visibleItems(state).length);
      }),
      { numRuns: 60 },
    );
  });

  it("Given 足す・直す・消す・戻すの任意の列 / When 順に当てる / Then id は重ならず・上限を超えず・断った操作と何も変えない操作は同じ参照", () => {
    const pick = fc.nat({ max: 40 });
    const op = fc.oneof(
      fc.record({ kind: fc.constant("add" as const), keyword: field }),
      fc.record({ kind: fc.constant("edit" as const), n: pick, keyword: field }),
      fc.record({ kind: fc.constant("remove" as const), n: pick }),
      fc.record({ kind: fc.constant("restore" as const), n: pick }),
    );
    fc.assert(
      fc.property(fc.array(op, { maxLength: 80, size: "max" }), (ops) => {
        let state = INITIAL_MEMO_STATE;
        for (const o of ops) {
          const before = state;
          const snapshot = JSON.stringify(before);
          const id = o.kind === "add" ? "" : `m-${(o.n % before.nextId) + 1}`;
          const result =
            o.kind === "add"
              ? addMemo(before, { keyword: o.keyword, body: "", at: 0, by: "x" })
              : o.kind === "edit"
                ? editMemo(before, { id, keyword: o.keyword, body: "" })
                : o.kind === "remove"
                  ? removeMemo(before, { id, now: 0 })
                  : restoreMemo(before, { id, now: 0 });
          // 当てる前の状態は書き換えない
          expect(JSON.stringify(before)).toBe(snapshot);
          if (result.isErr()) continue;
          state = result.value;
          if (JSON.stringify(state) === snapshot) expect(state).toBe(before);
          expect(new Set(visibleItems(state).map((i) => i.id)).size).toBe(visibleItems(state).length);
          expect(visibleItems(state).length).toBeLessThanOrEqual(MAX_ITEMS);
        }
      }),
    );
  });

  it("Given 足す・子を足す・直す・消す・戻す・動かす・並べ直す・直前に戻すの任意の列 / When 順に当てる / Then 1 段・子は親の直後・id は重ならず・上限を超えない", () => {
    const pick = fc.nat({ max: 40 });
    const maybe = fc.option(pick, { nil: null });
    const op = fc.oneof(
      { weight: 4, arbitrary: fc.record({ kind: fc.constant("add" as const), parent: maybe, keyword: field }) },
      { weight: 1, arbitrary: fc.record({ kind: fc.constant("edit" as const), n: pick, keyword: field }) },
      { weight: 2, arbitrary: fc.record({ kind: fc.constant("remove" as const), n: pick }) },
      { weight: 2, arbitrary: fc.record({ kind: fc.constant("restore" as const), n: pick }) },
      { weight: 6, arbitrary: fc.record({ kind: fc.constant("move" as const), n: pick, parent: maybe, after: maybe }) },
      { weight: 2, arbitrary: fc.record({ kind: fc.constant("sort" as const), by: fc.constantFrom("time" as const, "keyword" as const) }) },
      { weight: 1, arbitrary: fc.record({ kind: fc.constant("unsort" as const) }) },
      { weight: 1, arbitrary: fc.record({ kind: fc.constant("prune" as const) }) },
    );
    fc.assert(
      fc.property(fc.array(op, { maxLength: 60, size: "max" }), (ops) => {
        let state = INITIAL_MEMO_STATE;
        let now = 0;
        for (const o of ops) {
          const before = state;
          const snapshot = JSON.stringify(before);
          const idAt = (n: number): string => `m-${(n % before.nextId) + 1}`;
          const optional = (n: number | null): string | null => (n === null ? null : idAt(n));
          now += 1;
          if (o.kind === "add") {
            const result = addMemo(before, { keyword: o.keyword, body: "", at: now, by: "x", parentId: optional(o.parent) });
            if (result.isOk()) state = result.value;
          } else if (o.kind === "edit") state = editMemo(before, { id: idAt(o.n), keyword: o.keyword, body: "" }).unwrapOr(before);
          else if (o.kind === "remove") state = removeMemo(before, { id: idAt(o.n), now }).unwrapOr(before);
          else if (o.kind === "restore") state = restoreMemo(before, { id: idAt(o.n), now }).unwrapOr(before);
          else if (o.kind === "move") {
            state = moveMemo(before, { id: idAt(o.n), parentId: optional(o.parent), afterId: optional(o.after) }).unwrapOr(before);
          } else if (o.kind === "sort") state = sortMemos(before, { by: o.by });
          else if (o.kind === "unsort") state = unsortMemos(before);
          else state = pruneRemoved(before, now + REMOVED_TTL_MS + 1);
          expect(JSON.stringify(before)).toBe(snapshot);
          expectNested(state);
          const seen = visibleItems(state).map((i) => i.id);
          expect(new Set(seen).size).toBe(seen.length);
          expect(seen.length).toBeLessThanOrEqual(MAX_ITEMS);
          // 並べ直し・戻す・動かすで、1 件が増えも減りもしない
          if (o.kind === "move" || o.kind === "sort" || o.kind === "unsort") {
            expect([...seen].sort()).toEqual(visibleItems(before).map((i) => i.id).sort());
          }
          // どの状態でも、消してすぐ戻すと元の見え方になる
          const last = seen.at(-1);
          if (last !== undefined) {
            const back = restoreMemo(removeMemo(state, { id: last, now })._unsafeUnwrap(), { id: last, now })._unsafeUnwrap();
            expect(visibleItems(back)).toEqual(visibleItems(state));
          }
        }
      }),
      { numRuns: 300 },
    );
  });

  it("Given 任意の数件を任意の順で消し、間にほかの人が足す / When 任意の順で戻す / Then 元の並びで、足した分は後ろ", () => {
    const scenario = fc.integer({ min: 1, max: 14 }).chain((size) => {
      const order = Array.from({ length: size }, (_, i) => `m-${i + 1}`);
      return fc.shuffledSubarray(order, { minLength: 1, maxLength: Math.min(size, MAX_REMOVED) }).chain((removing) =>
        fc.record({
          size: fc.constant(size),
          removing: fc.constant(removing),
          restoring: fc.shuffledSubarray(removing, { minLength: removing.length }),
          added: fc.nat({ max: 3 }),
        }),
      );
    });
    fc.assert(
      fc.property(scenario, ({ size, removing, restoring, added }) => {
        let state = nearlyFull(size);
        const order = visibleItems(state).map((i) => i.id);
        removing.forEach((id, now) => {
          state = removeMemo(state, { id, now })._unsafeUnwrap();
        });
        for (let i = 0; i < added; i += 1) state = addMemo(state, { keyword: "n", body: "", at: 0, by: "x" })._unsafeUnwrap();
        for (const id of restoring) {
          state = restoreMemo(state, { id, now: removing.length })._unsafeUnwrap();
          // 戻る途中も、見えている 1 件どうしの順は変わらない
          const seen = visibleItems(state).map((i) => i.id);
          expect(seen.slice(0, seen.length - added)).toEqual(order.filter((x) => seen.includes(x)));
        }
        expect(visibleItems(state).map((i) => i.id).slice(0, size)).toEqual(order);
        expect(visibleItems(state)).toHaveLength(size + added);
      }),
    );
  });

  it("Given 任意の 2 つの字 / When 整えて通った字をもう一度検める / Then 同じ字が返る", () => {
    fc.assert(
      fc.property(field, field, (keyword, body) => {
        const first = checkMemo(0, keyword, body);
        if (first.isErr()) return;
        const again = checkMemo(0, first.value.keyword, first.value.body);
        expect(again._unsafeUnwrap()).toEqual(first.value);
      }),
    );
  });
});
