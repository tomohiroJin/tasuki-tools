/**
 * メモの足し方の規則（#956・`docs/adr/0045`・設計 §3）。
 */
import { describe, expect, it } from "vitest";
import {
  addMemo,
  checkMemo,
  INITIAL_MEMO_STATE,
  visibleItems,
  MAX_BODY_LENGTH,
  MAX_ITEMS,
  MAX_KEYWORD_LENGTH,
  type MemoState,
} from "../src/index.js";

const codeOf = (keyword: string, body: string, count = 0): string => {
  const result = checkMemo(count, keyword, body);
  return result.isErr() ? result.error.code : "OK";
};

describe("checkMemo（送る前にも使う判定）", () => {
  it("Given 前後の空白と改行・タブ / When 検める / Then 落として、改行とタブは空白 1 つにする", () => {
    const result = checkMemo(0, "  認可\tの  ", "　1 行目\r\n\n2 行目\u2028終わり \n");
    expect(result._unsafeUnwrap()).toEqual({ keyword: "認可 の", body: "1 行目 2 行目 終わり" });
  });

  it("Given 片方だけ / When 検める / Then キーワードだけ・内容だけは認める", () => {
    expect(codeOf("概念", "")).toBe("OK");
    expect(codeOf("", "内容だけ")).toBe("OK");
  });

  it("Given 両方が空・空白だけ / When 検める / Then MEMO_EMPTY", () => {
    expect(codeOf("", "")).toBe("MEMO_EMPTY");
    expect(codeOf(" \t", "\n　")).toBe("MEMO_EMPTY");
  });

  it("Given 改行・タブ以外の制御文字 / When 検める / Then MEMO_INVALID_CHARACTER（どちらの欄でも）", () => {
    expect(codeOf("a\u0000b", "")).toBe("MEMO_INVALID_CHARACTER");
    expect(codeOf("", "a\u001bb")).toBe("MEMO_INVALID_CHARACTER");
    expect(codeOf("", "a\u007fb")).toBe("MEMO_INVALID_CHARACTER");
    expect(codeOf("", "a\u0085b")).toBe("MEMO_INVALID_CHARACTER");
  });

  it("Given 上限ちょうどと 1 字超え / When 検める / Then ちょうどは認め、超えは欄ごとの理由を返す（前後の空白は数えない）", () => {
    expect(codeOf(` ${"あ".repeat(MAX_KEYWORD_LENGTH)} `, "")).toBe("OK");
    expect(codeOf("あ".repeat(MAX_KEYWORD_LENGTH + 1), "")).toBe("MEMO_KEYWORD_TOO_LONG");
    expect(codeOf("", "あ".repeat(MAX_BODY_LENGTH))).toBe("OK");
    expect(codeOf("", "あ".repeat(MAX_BODY_LENGTH + 1))).toBe("MEMO_BODY_TOO_LONG");
  });

  it("Given 上限の件数 / When 検める / Then 中身が正しくても MEMO_FULL", () => {
    expect(codeOf("k", "b", MAX_ITEMS - 1)).toBe("OK");
    expect(codeOf("k", "b", MAX_ITEMS)).toBe("MEMO_FULL");
  });

  it("Given 上限の数 / When 読む / Then キーワード 40・内容 200・200 件", () => {
    expect([MAX_KEYWORD_LENGTH, MAX_BODY_LENGTH, MAX_ITEMS]).toEqual([40, 200, 200]);
  });
});

describe("addMemo", () => {
  const add = (state: MemoState, keyword: string, body: string, at = 1000, by = "あや") =>
    addMemo(state, { keyword, body, at, by });

  it("Given 空の状態 / When 2 件足す / Then 足した順に並び、id は m-1・m-2、時刻と名前は渡した値", () => {
    const first = add(INITIAL_MEMO_STATE, " A ", "1", 10, "あや")._unsafeUnwrap();
    const second = add(first, "", "2", 20, "けん")._unsafeUnwrap();
    expect(visibleItems(second)).toEqual([
      { id: "m-1", keyword: "A", body: "1", at: 10, by: "あや", parentId: null, topicId: null },
      { id: "m-2", keyword: "", body: "2", at: 20, by: "けん", parentId: null, topicId: null },
    ]);
    expect(second.nextId).toBe(3);
    expect(INITIAL_MEMO_STATE).toEqual({ entries: [], nextId: 1, saved: new Map() });
  });

  it("Given 断る中身 / When 足す / Then 理由を返し、状態は変わらない", () => {
    const state = add(INITIAL_MEMO_STATE, "a", "b")._unsafeUnwrap();
    const copy = structuredClone(state);
    expect(add(state, "", "")._unsafeUnwrapErr()).toEqual({ code: "MEMO_EMPTY" });
    expect(state).toEqual(copy);
  });

  it("Given 上限の件数の状態 / When 足す / Then MEMO_FULL", () => {
    let state = INITIAL_MEMO_STATE;
    for (let i = 0; i < MAX_ITEMS; i += 1) state = add(state, "k", "b")._unsafeUnwrap();
    expect(add(state, "k", "b")._unsafeUnwrapErr()).toEqual({ code: "MEMO_FULL" });
    expect(visibleItems(state)).toHaveLength(MAX_ITEMS);
  });
});
