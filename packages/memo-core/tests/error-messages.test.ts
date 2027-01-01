import { describe, expect, it } from "vitest";
import { baseFaces, outsideBase } from "@tasuki/test-css/font-base";
import { MEMO_ERROR_CODES, memoErrorMessageFor } from "../src/index.js";

/** 同期サーバーの正本（`apps/tasuki-sync/src/application/connection-errors.ts`）を書き写したもの。 */
const CONNECTION_TEXT = {
  INVALID_JSON: "JSON の形式が不正です",
  INVALID_COMMAND: "コマンドの形式が不正です",
  NOT_IN_ROOM: "ルームに参加していません",
  RATE_LIMITED: "しばらく待ってから操作してください",
  MESSAGE_TOO_LARGE: "メッセージが大きすぎます",
  INTERNAL_ERROR: "サーバー内部でエラーが発生しました",
} as const;

describe("メモのエラーの文言", () => {
  it("すべてのコードが、空でなく互いに違う文言を持つ", () => {
    const texts = MEMO_ERROR_CODES.map(memoErrorMessageFor);
    expect(texts.every((t) => t.length > 0)).toBe(true);
    expect(new Set(texts).size).toBe(texts.length);
  });

  it("共通のコードは接続層と同じ文を返す", () => {
    for (const [code, text] of Object.entries(CONNECTION_TEXT)) {
      expect(memoErrorMessageFor(code as keyof typeof CONNECTION_TEXT)).toBe(text);
    }
  });

  it("上限の文言は上限の数を含む", () => {
    expect(memoErrorMessageFor("MEMO_KEYWORD_TOO_LONG")).toContain("40");
    expect(memoErrorMessageFor("MEMO_BODY_TOO_LONG")).toContain("200");
    expect(memoErrorMessageFor("MEMO_FULL")).toContain("200");
  });

  it("文言は書体の常用の層（base）に収まる", () => {
    expect([...baseFaces().keys()].sort()).toEqual([
      "zkgn-400-base.woff2",
      "zkgn-500-base.woff2",
      "zkgn-700-base.woff2",
    ]);
    expect(outsideBase(MEMO_ERROR_CODES.map(memoErrorMessageFor))).toEqual([]);
  });
});
