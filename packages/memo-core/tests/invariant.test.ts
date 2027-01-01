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

/**
 * 状態を凍らせる。**当てる前の状態を書き換える操作は、ここで投げる**（ES モジュールは strict）。
 * 凍っている所は飛ばすので、1 手ごとに払うのは足された分と並びの 1 周だけ（全体を写して比べると件数の 2 乗になる）
 */
const freeze = <T>(value: T): T => {
  if (typeof value === "object" && value !== null && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
};

/** 中身が同じか。同じ参照の 1 件は比べない */
const sameContent = (a: MemoState, b: MemoState): boolean =>
  a.nextId === b.nextId &&
  a.entries.length === b.entries.length &&
  a.entries.every((entry, i) => entry === b.entries[i] || JSON.stringify(entry) === JSON.stringify(b.entries[i]));

const uniqueIds = (state: MemoState): boolean => new Set(visibleItems(state).map((i) => i.id)).size === visibleItems(state).length;

// 混んだ CI では手元の 25 倍かかり、既定の 5 秒を超えた。列の数を減らさず、制限を延ばす
describe("足し続けた列の性質", { timeout: 60_000 }, () => {
  it("Given 任意の入力の列 / When 順に足す / Then id は重ならず・上限を超えず・断った操作は状態を書き換えず・前の並びは変えない", () => {
    const starts = new Map([0, MAX_ITEMS - 3].map((length) => [length, freeze(nearlyFull(length))]));
    fc.assert(
      fc.property(fc.constantFrom(...starts.keys()), inputs, (start, list) => {
        let state = starts.get(start)!;
        let items = visibleItems(state);
        let appendedOnly = true;
        for (const input of list) {
          const result = addMemo(state, input);
          if (result.isErr()) continue;
          state = freeze(result.value);
          const next = visibleItems(state);
          // 足した 1 件のほかは、同じ 1 件が同じ順のまま
          appendedOnly &&= next.length === items.length + 1 && items.every((item, i) => next[i] === item);
          items = next;
        }
        expect(appendedOnly).toBe(true);
        expect(items.length).toBeLessThanOrEqual(MAX_ITEMS);
        expect(uniqueIds(state)).toBe(true);
      }),
      { numRuns: 60 },
    );
  });

  it("Given 足す・直す・消す・戻すの任意の列 / When 順に当てる / Then id は重ならず・上限を超えず・前の状態を書き換えず・何も変えない操作は同じ参照", () => {
    const pick = fc.nat({ max: 40 });
    const op = fc.oneof(
      fc.record({ kind: fc.constant("add" as const), keyword: field }),
      fc.record({ kind: fc.constant("edit" as const), n: pick, keyword: field }),
      fc.record({ kind: fc.constant("remove" as const), n: pick }),
      fc.record({ kind: fc.constant("restore" as const), n: pick }),
    );
    fc.assert(
      fc.property(fc.array(op, { maxLength: 80, size: "max" }), (ops) => {
        let state = freeze(INITIAL_MEMO_STATE);
        let held = true;
        for (const o of ops) {
          const before = state;
          const id = o.kind === "add" ? "" : `m-${(o.n % before.nextId) + 1}`;
          const result =
            o.kind === "add"
              ? addMemo(before, { keyword: o.keyword, body: "", at: 0, by: "x" })
              : o.kind === "edit"
                ? editMemo(before, { id, keyword: o.keyword, body: "" })
                : o.kind === "remove"
                  ? removeMemo(before, { id, now: 0 })
                  : restoreMemo(before, { id, now: 0 });
          if (result.isErr() || result.value === before) continue;
          state = freeze(result.value);
          held &&= !sameContent(before, state) && uniqueIds(state) && visibleItems(state).length <= MAX_ITEMS;
        }
        expect(held).toBe(true);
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
