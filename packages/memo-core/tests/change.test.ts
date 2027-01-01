/**
 * メモの直し方・消し方・戻し方の規則（#956・PR 2・設計 §2 の 5・7）。
 * `now` は期限を測る単調時計の値（壁時計ではない）。
 */
import { describe, expect, it } from "vitest";
import {
  addMemo,
  editMemo,
  INITIAL_MEMO_STATE,
  MAX_ITEMS,
  MAX_REMOVED,
  pruneRemoved,
  REMOVED_TTL_MS,
  removeMemo,
  restoreMemo,
  toView,
  type MemoState,
} from "../src/index.js";

/** `keywords` の順に足した状態（id は m-1 から） */
const listOf = (...keywords: string[]): MemoState =>
  keywords.reduce(
    (state, keyword, i) => addMemo(state, { keyword, body: "", at: 100 + i, by: `p${i}` })._unsafeUnwrap(),
    INITIAL_MEMO_STATE,
  );

const ids = (state: MemoState): string[] => state.items.map((i) => i.id);
const edit = (state: MemoState, id: string, keyword: string, body = "") => editMemo(state, { id, keyword, body });
const remove = (state: MemoState, id: string, now = 0) => removeMemo(state, { id, now })._unsafeUnwrap();
const restore = (state: MemoState, id: string, now = 0) => restoreMemo(state, { id, now });
const add = (state: MemoState, keyword: string): MemoState =>
  addMemo(state, { keyword, body: "", at: 0, by: "x" })._unsafeUnwrap();

describe("editMemo", () => {
  it("Given 1 件 / When 直す / Then 字だけが整えて替わり、id・時刻・書いた人・並びは変わらない", () => {
    const state = listOf("a", "b", "c");
    const next = edit(state, "m-2", " B\n2 ", "中身")._unsafeUnwrap();
    expect(next.items[1]).toEqual({ id: "m-2", keyword: "B 2", body: "中身", at: 101, by: "p1" });
    expect(next.items.filter((_, i) => i !== 1)).toEqual(state.items.filter((_, i) => i !== 1));
    expect(next.nextId).toBe(state.nextId);
  });

  it("Given 整えると同じ字 / When 直す / Then 同じ参照を返す", () => {
    const state = listOf("a");
    expect(edit(state, "m-1", " a ")._unsafeUnwrap()).toBe(state);
  });

  it("Given 無い id / When 直す / Then MEMO_GONE", () => {
    expect(edit(listOf("a"), "m-9", "x")._unsafeUnwrapErr()).toEqual({ code: "MEMO_GONE" });
  });

  it.each([
    ["", "", "MEMO_EMPTY"],
    ["あ".repeat(41), "", "MEMO_KEYWORD_TOO_LONG"],
    ["", "あ".repeat(201), "MEMO_BODY_TOO_LONG"],
    ["a\u0000", "", "MEMO_INVALID_CHARACTER"],
  ])("Given 断る字（%j） / When 直す / Then 足す時と同じ理由を返す", (keyword, body, code) => {
    expect(edit(listOf("a"), "m-1", keyword, body)._unsafeUnwrapErr()).toEqual({ code });
  });

  it("Given 上限の件数 / When 直す / Then 件数の上限には掛からない", () => {
    let state = INITIAL_MEMO_STATE;
    for (let i = 0; i < MAX_ITEMS; i += 1) state = add(state, "k");
    expect(edit(state, "m-1", "x").isOk()).toBe(true);
  });
});

describe("removeMemo と restoreMemo", () => {
  it("Given 3 件 / When 真ん中を消す / Then 一覧から消え、配る形には消した 1 件が載らない", () => {
    const next = remove(listOf("a", "b", "c"), "m-2");
    expect(ids(next)).toEqual(["m-1", "m-3"]);
    expect(toView(next)).toEqual({ items: next.items });
  });

  it("Given 無い id / When 消す / Then MEMO_GONE", () => {
    expect(removeMemo(listOf("a"), { id: "m-9", now: 0 })._unsafeUnwrapErr()).toEqual({ code: "MEMO_GONE" });
  });

  it.each(["m-1", "m-2", "m-3"])("Given 3 件 / When %s を消してすぐ戻す / Then 元と同じ並び・同じ中身", (id) => {
    const state = listOf("a", "b", "c");
    expect(restore(remove(state, id), id)._unsafeUnwrap().items).toEqual(state.items);
  });

  it("Given 消した後にほかの人が足した / When 戻す / Then 元の位置へ入り、足した分は後ろに残る", () => {
    const state = add(remove(listOf("a", "b", "c"), "m-2"), "d");
    expect(ids(restore(state, "m-2")._unsafeUnwrap())).toEqual(["m-1", "m-2", "m-3", "m-4"]);
  });

  it("Given 消した後に、直前でない 1 件が消された / When 戻す / Then 直前の 1 件の後ろへ入る", () => {
    // d を戻す。直前は c。前の方の a が消えて、元の添字（3）とは食い違う
    const state = remove(remove(listOf("a", "b", "c", "d", "e"), "m-4"), "m-1");
    expect(ids(restore(state, "m-4")._unsafeUnwrap())).toEqual(["m-2", "m-3", "m-4", "m-5"]);
  });

  it("Given 直前の 1 件も消された / When 戻す / Then 元の位置に丸めて入る", () => {
    const state = remove(remove(listOf("a", "b", "c", "d"), "m-3"), "m-2");
    expect(ids(restore(state, "m-3")._unsafeUnwrap())).toEqual(["m-1", "m-4", "m-3"]);
    const emptied = remove(remove(listOf("a", "b"), "m-2"), "m-1");
    expect(ids(restore(emptied, "m-2")._unsafeUnwrap())).toEqual(["m-2"]);
  });

  it("Given 戻した 1 件 / When もう一度戻す / Then 同じ参照を返す（二重に入れない）", () => {
    const restored = restore(remove(listOf("a", "b"), "m-1"), "m-1")._unsafeUnwrap();
    expect(restore(restored, "m-1")._unsafeUnwrap()).toBe(restored);
  });

  it("Given 消した覚えの無い id / When 戻す / Then MEMO_GONE", () => {
    expect(restore(listOf("a"), "m-9")._unsafeUnwrapErr()).toEqual({ code: "MEMO_GONE" });
  });

  it("Given 消してから 60 秒ちょうどと、それを過ぎた時 / When 戻す / Then ちょうどは戻り、過ぎたら MEMO_GONE", () => {
    const state = remove(listOf("a"), "m-1", 1_000);
    expect(restore(state, "m-1", 1_000 + REMOVED_TTL_MS).isOk()).toBe(true);
    expect(restore(state, "m-1", 1_001 + REMOVED_TTL_MS)._unsafeUnwrapErr()).toEqual({ code: "MEMO_GONE" });
    expect(REMOVED_TTL_MS).toBe(60_000);
  });

  it("Given 上限の件数 / When 戻す / Then MEMO_FULL", () => {
    let state = INITIAL_MEMO_STATE;
    for (let i = 0; i < MAX_ITEMS; i += 1) state = add(state, "k");
    state = add(remove(state, "m-1"), "k");
    expect(restore(state, "m-1")._unsafeUnwrapErr()).toEqual({ code: "MEMO_FULL" });
  });

  it("Given 11 件を消した / When 戻す / Then 持つのは直近の 10 件だけ", () => {
    let state = listOf(...Array.from({ length: 11 }, (_, i) => `k${i}`));
    for (let i = 1; i <= 11; i += 1) state = remove(state, `m-${i}`);
    expect(state.removed).toHaveLength(MAX_REMOVED);
    expect(MAX_REMOVED).toBe(10);
    expect(restore(state, "m-1")._unsafeUnwrapErr()).toEqual({ code: "MEMO_GONE" });
    expect(restore(state, "m-2").isOk()).toBe(true);
  });
});

describe("pruneRemoved（期限の過ぎた控えを持ち続けない）", () => {
  it("Given 期限の過ぎた控えと残る控え / When 捨てる / Then 過ぎた分だけが消える", () => {
    const state = remove(remove(listOf("a", "b"), "m-1", 0), "m-2", 30_000);
    const next = pruneRemoved(state, REMOVED_TTL_MS + 1);
    expect(next.removed.map((r) => r.item.id)).toEqual(["m-2"]);
    expect(next.items).toBe(state.items);
  });

  it("Given 捨てるものが無い / When 捨てる / Then 同じ参照を返す", () => {
    const state = remove(listOf("a"), "m-1", 0);
    expect(pruneRemoved(state, REMOVED_TTL_MS)).toBe(state);
  });

  it("Given 期限の過ぎた控え / When 次に消す / Then その操作で捨てる", () => {
    const state = remove(remove(listOf("a", "b"), "m-1", 0), "m-2", REMOVED_TTL_MS + 1);
    expect(state.removed.map((r) => r.item.id)).toEqual(["m-2"]);
  });
});
