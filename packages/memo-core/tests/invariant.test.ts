/**
 * 性質テスト（#956・PR 1 の範囲）: 足した列の `id` が重ならず、件数の上限を超えず、断った操作では状態が変わらない。
 */
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { addMemo, checkMemo, INITIAL_MEMO_STATE, MAX_ITEMS, type MemoState } from "../src/index.js";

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
