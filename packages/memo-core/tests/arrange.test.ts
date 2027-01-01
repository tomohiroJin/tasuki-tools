/**
 * 子にする・動かす・並べ直す・直前の並びに戻す規則（#956・PR 3・設計 §9）。
 *
 * 形は `keyword` と字下げで表す（`shape`: 子は先頭に `-`）。
 */
import { describe, expect, it } from "vitest";
import {
  addMemo,
  INITIAL_MEMO_STATE,
  moveMemo,
  pruneRemoved,
  REMOVED_TTL_MS,
  removeMemo,
  restoreMemo,
  sortMemos,
  toView,
  unsortMemos,
  visibleItems,
  type MemoState,
} from "../src/index.js";

const add = (state: MemoState, keyword: string, parentId: string | null = null, at = 0): MemoState =>
  addMemo(state, { keyword, body: keyword === "" ? "x" : "", at, by: "x", parentId })._unsafeUnwrap();

/** `["A", "-a1", "B"]` のように、子を `-` で書いた形から作る。id は書いた順に m-1 から */
const build = (...rows: string[]): MemoState => {
  let state = INITIAL_MEMO_STATE;
  let parent = "";
  rows.forEach((row, i) => {
    const child = row.startsWith("-");
    state = add(state, child ? row.slice(1) : row, child ? parent : null, i);
    if (!child) parent = `m-${state.nextId - 1}`;
  });
  return state;
};

const shape = (state: MemoState): string[] => visibleItems(state).map((i) => `${i.parentId === null ? "" : "-"}${i.keyword}`);
const idOf = (state: MemoState, keyword: string): string => {
  const found = state.entries.map((e) => ("item" in e ? e.item : e.removed)).find((i) => i.keyword === keyword);
  if (found === undefined) throw new Error(`${keyword} がない`);
  return found.id;
};

const move = (state: MemoState, id: string, parent: string | null, after: string | null) =>
  moveMemo(state, { id: idOf(state, id), topicId: null, parentId: parent === null ? null : idOf(state, parent), afterId: after === null ? null : idOf(state, after) });
const moved = (state: MemoState, id: string, parent: string | null, after: string | null): MemoState =>
  move(state, id, parent, after)._unsafeUnwrap();
const remove = (state: MemoState, keyword: string, now = 0): MemoState =>
  removeMemo(state, { id: idOf(state, keyword), now })._unsafeUnwrap();
const restore = (state: MemoState, keyword: string, now = 0): MemoState =>
  restoreMemo(state, { id: idOf(state, keyword), now })._unsafeUnwrap();

describe("子を足す", () => {
  it("Given 子のある親と後ろの 1 件 / When 親の子として足す / Then その親の子の末尾に入る", () => {
    const state = build("A", "-a1", "B");
    expect(shape(add(state, "a2", idOf(state, "A")))).toEqual(["A", "-a1", "-a2", "B"]);
  });

  it("Given 子を親に指す / When 足す / Then その親の子にする（1 段のまま）", () => {
    const state = build("A", "-a1", "B");
    expect(shape(add(state, "a2", idOf(state, "a1")))).toEqual(["A", "-a1", "-a2", "B"]);
  });

  it("Given 無い親・消された親 / When 足す / Then MEMO_PARENT_GONE", () => {
    const state = remove(build("A", "B"), "A");
    for (const parentId of ["m-9", "m-1"]) {
      const result = addMemo(state, { keyword: "x", body: "", at: 0, by: "x", parentId });
      expect(result._unsafeUnwrapErr()).toEqual({ code: "MEMO_PARENT_GONE" });
    }
  });
});

describe("動かす", () => {
  const state = build("A", "-a1", "-a2", "B", "-b1", "C");

  it("Given 親 / When 先頭・後ろへ動かす / Then 子ごと動く", () => {
    expect(shape(moved(state, "B", null, null))).toEqual(["B", "-b1", "A", "-a1", "-a2", "C"]);
    expect(shape(moved(state, "A", null, "B"))).toEqual(["B", "-b1", "A", "-a1", "-a2", "C"]);
    expect(shape(moved(state, "A", null, "C"))).toEqual(["B", "-b1", "C", "A", "-a1", "-a2"]);
  });

  it("Given 子 / When 同じ親の中・別の親・親なしへ動かす / Then その場所に入る", () => {
    expect(shape(moved(state, "a2", "A", null))).toEqual(["A", "-a2", "-a1", "B", "-b1", "C"]);
    expect(shape(moved(state, "a1", "B", "b1"))).toEqual(["A", "-a2", "B", "-b1", "-a1", "C"]);
    expect(shape(moved(state, "a1", null, "A"))).toEqual(["A", "-a2", "a1", "B", "-b1", "C"]);
  });

  it("Given 子の無い 1 件 / When 子にする / Then 子になる", () => {
    expect(shape(moved(state, "C", "B", "b1"))).toEqual(["A", "-a1", "-a2", "B", "-b1", "-C"]);
  });

  it("Given 何も変わらない移動 / When 当てる / Then 同じ参照", () => {
    expect(moved(state, "A", null, null)).toBe(state);
    expect(moved(state, "a2", "A", "a1")).toBe(state);
    expect(moved(state, "B", null, "A")).toBe(state);
  });

  it.each([
    ["無い 1 件", { id: "m-9", parentId: null, afterId: null }, "MEMO_GONE"],
    ["無い親", { id: "m-6", parentId: "m-9", afterId: null }, "MEMO_GONE"],
    ["無い afterId", { id: "m-6", parentId: null, afterId: "m-9" }, "MEMO_GONE"],
    ["その親の中に居ない afterId", { id: "m-6", parentId: "m-1", afterId: "m-5" }, "MEMO_GONE"],
    ["親なしの中に居ない afterId", { id: "m-6", parentId: null, afterId: "m-2" }, "MEMO_GONE"],
    ["子を持つ 1 件を子にする", { id: "m-1", parentId: "m-6", afterId: null }, "MEMO_NESTING"],
    ["子を親にする", { id: "m-6", parentId: "m-2", afterId: null }, "MEMO_NESTING"],
    ["自分を親にする", { id: "m-6", parentId: "m-6", afterId: null }, "MEMO_NESTING"],
    ["自分の後ろ", { id: "m-6", parentId: null, afterId: "m-6" }, "MEMO_NESTING"],
  ])("Given %s / When 動かす / Then %s で断る", (_, command, code) => {
    expect(moveMemo(state, { ...command, topicId: null })._unsafeUnwrapErr()).toEqual({ code });
  });
});

describe("親が消された時", () => {
  const state = build("A", "-a1", "-a2", "B");

  it("Given 子のある親を消す / When 見る / Then 子は親の位置へ上がり、戻すと元の形になる", () => {
    const removed = remove(state, "A");
    expect(shape(removed)).toEqual(["a1", "a2", "B"]);
    expect(shape(restore(removed, "A"))).toEqual(["A", "-a1", "-a2", "B"]);
    expect(restore(removed, "A")).toEqual(state);
  });

  it("Given 親の控えが期限で取り除かれた / When 捨てる / Then 子は本当に親なしになる", () => {
    const pruned = pruneRemoved(remove(state, "A"), REMOVED_TTL_MS + 1);
    expect(pruned.entries.map((e) => ("item" in e ? e.item.parentId : "removed"))).toEqual([null, null, null]);
  });

  it("Given 親の控えが 10 件超えで取り除かれた / When 次を消す / Then 子は本当に親なしになる", () => {
    let next = build("P", "-c", ...Array.from({ length: 10 }, (_, i) => `k${i}`));
    next = remove(next, "P", 0);
    for (let i = 0; i < 10; i += 1) next = remove(next, `k${i}`, i + 1);
    expect(next.entries.flatMap((e) => ("item" in e ? [e.item.parentId] : []))).toEqual([null]);
  });

  it("Given 上がった子を自分で動かした / When 親を戻す / Then 動かした子は戻らない", () => {
    const next = moved(remove(state, "A"), "a1", null, "B");
    expect(shape(next)).toEqual(["a2", "B", "a1"]);
    expect(shape(restore(next, "A"))).toEqual(["A", "-a2", "B", "a1"]);
  });

  it("Given 上がった子が子を受け取った / When 親を戻す / Then 2 段にならない", () => {
    const orphaned = remove(state, "A");
    for (const next of [moved(orphaned, "B", "a1", null), add(orphaned, "x", idOf(orphaned, "a1"))]) {
      expect(shape(restore(next, "A")).filter((row) => row.startsWith("-")).length).toBeLessThanOrEqual(2);
      expect(visibleItems(restore(next, "A")).find((i) => i.keyword === "a1")?.parentId).toBeNull();
    }
    expect(shape(add(orphaned, "x", idOf(orphaned, "a1")))).toEqual(["a1", "-x", "a2", "B"]);
  });

  it("Given 消した子だけを持つ親 / When その親を子にしてから子を戻す / Then 同じ親の子になる（2 段にならない）", () => {
    let next = remove(build("Q", "P", "-c"), "c");
    next = moved(next, "P", "Q", null);
    expect(shape(restore(next, "c"))).toEqual(["Q", "-P", "-c"]);
  });

  it("Given 消した子を持つ親 / When 動かしてから戻す / Then 親の下に戻る", () => {
    const next = moved(remove(build("P", "-c", "B"), "c"), "P", null, "B");
    expect(shape(restore(next, "c"))).toEqual(["B", "P", "-c"]);
  });
});

describe("並べ直す", () => {
  const sorted = (state: MemoState, by: "time" | "keyword") => sortMemos(state, { by, topicId: null });

  it("Given 親と子 / When キーワードの順 / Then 親なしだけが並び替わり、子は置いた順のまま親の下", () => {
    expect(shape(sorted(build("う", "-z", "-a", "あ", "い"), "keyword"))).toEqual(["あ", "い", "う", "-z", "-a"]);
  });

  it("Given 時刻の違う 1 件 / When 時刻の順 / Then 古い順。同じ時刻は id の番号の順", () => {
    let state = INITIAL_MEMO_STATE;
    for (const [k, at] of [["c", 5], ["a", 1], ["b", 1]] as const) state = add(state, k, null, at);
    state = moved(state, "b", null, null);
    expect(shape(sorted(state, "time"))).toEqual(["a", "b", "c"]);
    let many = INITIAL_MEMO_STATE;
    for (let i = 1; i <= 11; i += 1) many = add(many, `k${i}`, null, 0);
    const reversed = moved(many, "k11", null, null);
    expect(shape(sorted(reversed, "time"))).toEqual(Array.from({ length: 11 }, (_, i) => `k${i + 1}`));
  });

  it("Given 数字・かな・キーワードなし / When キーワードの順 / Then 日本語の照合で数は大きさの順、なしは末尾で今の順", () => {
    // 同じ期待を同期サーバーの試験（Bun）でも見る
    let state = INITIAL_MEMO_STATE;
    for (const [i, k] of ["", "かき", "10番", "アオ", "", "2番", "apple", "あお"].entries()) {
      state = addMemo(state, { keyword: k, body: `b${i}`, at: i, by: "x" })._unsafeUnwrap();
    }
    const result = visibleItems(sorted(state, "keyword")).map((i) => (i.keyword === "" ? i.body : i.keyword));
    expect(result).toEqual(["2番", "10番", "apple", "アオ", "あお", "かき", "b0", "b4"]);
  });

  it("Given もう並んでいる / When 並べ直す / Then 同じ参照で、戻せるにならない", () => {
    const state = build("a", "b");
    expect(sorted(state, "keyword")).toBe(state);
    expect(toView(state).unsortable).toEqual([]);
  });

  it("Given 手で並べた順 / When 2 回並べ直して戻す / Then 最初の並べ直しの前へ戻り、控えは捨てる", () => {
    const state = build("c", "a", "b");
    const twice = sorted(sorted(state, "keyword"), "time");
    expect(shape(twice)).toEqual(["c", "a", "b"]);
    // 今の並びが控えと同じなら、戻せるにしない
    expect(toView(twice).unsortable).toEqual([]);
    const again = sorted(twice, "keyword");
    expect(toView(again).unsortable).toEqual([null]);
    const back = unsortMemos(again, { topicId: null });
    expect(shape(back)).toEqual(["c", "a", "b"]);
    expect(toView(back).unsortable).toEqual([]);
    expect(unsortMemos(back, { topicId: null })).toBe(back);
  });

  it("Given 並べ直した後に手で動かした / When また並べ直して戻す / Then 手で動かした後の順へ戻る", () => {
    const first = sorted(build("c", "a", "b"), "keyword");
    const other = moved(first, "a", null, "c");
    expect(toView(other).unsortable).toEqual([null]);
    expect(shape(unsortMemos(sorted(other, "keyword"), { topicId: null }))).toEqual(["b", "c", "a"]);
  });

  it("Given 並べ直した後に子の順だけを変えた / When また並べ直して戻す / Then 最初の順のまま", () => {
    const first = sorted(build("c", "-x", "-y", "a"), "keyword");
    const childMoved = moved(first, "y", "c", null);
    const again = sorted(sorted(childMoved, "time"), "keyword");
    expect(shape(unsortMemos(again, { topicId: null }))).toEqual(["c", "-y", "-x", "a"]);
  });

  it("Given 並べ直した後に足した・子になった・親なしになった / When 戻す / Then 控えの順の後ろに今の順で並ぶ", () => {
    let state = sorted(build("d", "-k", "c", "b", "a"), "keyword");
    state = moved(state, "k", null, null);
    state = add(state, "0");
    state = moved(state, "b", "c", null);
    expect(shape(state)).toEqual(["k", "a", "c", "-b", "d", "0"]);
    expect(shape(unsortMemos(state, { topicId: null }))).toEqual(["d", "c", "-b", "a", "k", "0"]);
  });

  it("Given 消した 1 件がある / When 並べ直して戻してから、消した分を戻す / Then 手で並べた位置に戻る", () => {
    const state = remove(build("c", "a", "b"), "a");
    const back = unsortMemos(sorted(state, "keyword"), { topicId: null });
    expect(shape(restore(back, "a"))).toEqual(["c", "a", "b"]);
    // 並べ直したまま戻すと、並べ直した位置に入る
    expect(shape(restore(sorted(state, "keyword"), "a"))).toEqual(["a", "b", "c"]);
  });

  it("Given 親が消されて上がった子 / When 並べ直す / Then 上がった子も並び替わる", () => {
    const state = remove(build("M", "-z", "-a", "k"), "M");
    const next = sorted(state, "keyword");
    expect(shape(next)).toEqual(["a", "k", "z"]);
    expect(shape(restore(next, "M"))).toEqual(["a", "k", "M", "z"]);
    expect(visibleItems(restore(next, "M")).filter((i) => i.parentId !== null)).toEqual([]);
  });

  it("Given 並べ直した状態 / When 配る形を見る / Then 戻せるかだけを載せ、控えの順は載せない", () => {
    const view = toView(sorted(build("b", "a"), "keyword"));
    expect(Object.keys(view).sort()).toEqual(["items", "unsortable"]);
    expect(view.unsortable).toEqual([null]);
  });
});

describe("親子とも消した後の並べ直し", () => {
  it("Given 子を消してから親を消した / When キーワードの順にして両方戻す / Then 子は親の下に戻る", () => {
    const add = (state: MemoState, keyword: string, parentId: string | null = null): MemoState =>
      addMemo(state, { keyword, body: "x", at: 0, by: "x", parentId })._unsafeUnwrap();
    let state = add(add(add(add(INITIAL_MEMO_STATE, "い"), "う", "m-1"), "え"), "あ");
    for (const id of ["m-2", "m-1"]) state = removeMemo(state, { id, now: 0 })._unsafeUnwrap();
    state = sortMemos(state, { by: "keyword", topicId: null });
    for (const id of ["m-1", "m-2"]) state = restoreMemo(state, { id, now: 0 })._unsafeUnwrap();
    expect(visibleItems(state).map((i) => [i.id, i.parentId])).toEqual([
      ["m-4", null],
      ["m-1", null],
      ["m-2", "m-1"],
      ["m-3", null],
    ]);
  });
});
