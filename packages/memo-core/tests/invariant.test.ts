/**
 * 性質テスト（#956）: 操作した列の `id` が重ならず、件数の上限を超えず、断った操作では状態が変わらない。
 */
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { addMemo, checkMemo, editMemo, INITIAL_MEMO_STATE, MAX_ITEMS, removeMemo, restoreMemo, type MemoState } from "../src/index.js";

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
          expect(state.items).toHaveLength(before.items.length + 1);
          // 足しても前の並びは変えない
          expect(state.items.slice(0, -1)).toEqual(before.items);
        }
        expect(state.items.length).toBeLessThanOrEqual(MAX_ITEMS);
        expect(new Set(state.items.map((i) => i.id)).size).toBe(state.items.length);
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
          expect(new Set(state.items.map((i) => i.id)).size).toBe(state.items.length);
          expect(state.items.length).toBeLessThanOrEqual(MAX_ITEMS);
        }
      }),
    );
  });

  it("Given 消した 1 件の直前が残る任意の操作 / When 戻す / Then 残っている 1 件どうしの並びは、元の並びのまま", () => {
    const removals = fc.array(fc.nat({ max: 20 }), { maxLength: 5 });
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 12 }), fc.nat(), removals, fc.nat({ max: 5 }), (size, at, others, added) => {
        const original = nearlyFull(size);
        const order = original.items.map((i) => i.id);
        const target = at % size;
        let state = removeMemo(original, { id: order[target]!, now: 0 })._unsafeUnwrap();
        for (const n of others) {
          const candidates = state.items.filter((i) => i.id !== order[target - 1]);
          if (candidates.length === 0) break;
          state = removeMemo(state, { id: candidates[n % candidates.length]!.id, now: 0 })._unsafeUnwrap();
        }
        for (let i = 0; i < added; i += 1) state = addMemo(state, { keyword: "n", body: "", at: 0, by: "x" })._unsafeUnwrap();
        // 控えから押し出されない件数（直近 10 件）に収めてある
        const after = restoreMemo(state, { id: order[target]!, now: 0 })._unsafeUnwrap().items.map((i) => i.id);
        const survivors = after.filter((id) => order.includes(id));
        // 直前が無い（先頭を消した）ときは、元の添字 0 へ入る
        expect(survivors).toEqual(order.filter((id) => survivors.includes(id)));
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
