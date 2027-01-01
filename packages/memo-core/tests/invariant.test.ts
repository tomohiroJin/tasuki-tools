/**
 * 性質テスト（#956）: 操作した列の `id` が重ならず、件数の上限を超えず、断った操作では状態が変わらない。
 */
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { addMemo, checkMemo, editMemo, INITIAL_MEMO_STATE, MAX_ITEMS, MAX_REMOVED, removeMemo, restoreMemo, visibleItems, type MemoState } from "../src/index.js";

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
