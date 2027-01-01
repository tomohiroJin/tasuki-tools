/**
 * 性質テスト（#956・PR 1 の範囲）: 足した列の `id` が重ならず、件数の上限を超えず、前の状態を書き換えない。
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

/**
 * 状態を凍らせる（書き換えたら投げる）。1 手ごとに全部を文字列にして比べると、件数の 2 乗で遅くなる。
 * 前の 1 件は前の手で凍らせてあるので、足された末尾だけでよい。
 */
const frozen = (state: MemoState): MemoState => {
  Object.freeze(state.items.at(-1));
  Object.freeze(state.items);
  return Object.freeze(state);
};

/** 上限に近い状態から始めて、上限の枝も必ず通す */
const nearlyFull = (length: number): MemoState => {
  let state = frozen({ ...INITIAL_MEMO_STATE, items: [] });
  for (let i = 0; i < length; i += 1) state = frozen(addMemo(state, { keyword: "k", body: "", at: 0, by: "x" })._unsafeUnwrap());
  return state;
};

describe("足し続けた列の性質", () => {
  it("Given 任意の入力の列 / When 順に足す / Then id は重ならず・上限を超えず・前の状態を書き換えない", () => {
    fc.assert(
      fc.property(fc.constantFrom(0, MAX_ITEMS - 3), inputs, (start, list) => {
        let state = nearlyFull(start);
        for (const input of list) {
          const before = state;
          // 凍らせた状態を渡すので、断る時も足す時も、前の状態を書き換えればここで投げる
          const result = addMemo(before, input);
          if (result.isErr()) continue;
          state = frozen(result.value);
          // 1 件だけ増え、前の並びは同じ 1 件（参照）のまま
          const kept = state.items.length === before.items.length + 1 && before.items.every((item, i) => state.items[i] === item);
          if (!kept) expect(state.items.slice(0, -1)).toEqual(before.items);
          expect(kept).toBe(true);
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
