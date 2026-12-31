import { describe, expect, it } from "vitest";
import { baseFaces, outsideBase } from "@tasuki/test-css/font-base";
import { VOTE_ERROR_CODES, voteErrorMessageFor } from "../src/index.js";

/** 同期サーバーの正本（`apps/tasuki-sync/src/application/connection-errors.ts`）を書き写したもの。 */
const CONNECTION_TEXT = {
  INVALID_JSON: "JSON の形式が不正です",
  INVALID_COMMAND: "コマンドの形式が不正です",
  NOT_IN_ROOM: "ルームに参加していません",
  RATE_LIMITED: "しばらく待ってから操作してください",
  MESSAGE_TOO_LARGE: "メッセージが大きすぎます",
  INTERNAL_ERROR: "サーバー内部でエラーが発生しました",
} as const;

describe("投票のエラーの文言", () => {
  it("すべてのコードが空でない文言を持つ", () => {
    for (const code of VOTE_ERROR_CODES) {
      expect(voteErrorMessageFor(code).length).toBeGreaterThan(0);
    }
  });

  it("共通のコードは接続層と同じ文を返す", () => {
    for (const [code, text] of Object.entries(CONNECTION_TEXT)) {
      expect(voteErrorMessageFor(code as keyof typeof CONNECTION_TEXT)).toBe(text);
    }
  });

  it("文言は互いに違う", () => {
    const texts = VOTE_ERROR_CODES.map(voteErrorMessageFor);
    expect(new Set(texts).size).toBe(texts.length);
  });

  it("問いと選択肢の文言は上限の数を含む", () => {
    expect(voteErrorMessageFor("VOTE_INVALID_QUESTION")).toContain("120");
    // #765: 問いは空でもよい（「1〜」と書くと空を拒むように読める）
    expect(voteErrorMessageFor("VOTE_INVALID_QUESTION")).not.toContain("1〜");
    expect(voteErrorMessageFor("VOTE_INVALID_OPTIONS")).toContain("2〜10");
    expect(voteErrorMessageFor("VOTE_INVALID_OPTIONS")).toContain("40");
    expect(voteErrorMessageFor("VOTE_INVALID_DOTS")).toContain("1〜10");
    expect(voteErrorMessageFor("VOTE_INVALID_DOT_OPTIONS")).toContain("2〜30");
  });

  it("文言は書体の常用の層（base）に収まる", () => {
    expect([...baseFaces().keys()].sort()).toEqual([
      "zkgn-400-base.woff2",
      "zkgn-500-base.woff2",
      "zkgn-700-base.woff2",
    ]);
    expect(outsideBase(VOTE_ERROR_CODES.map(voteErrorMessageFor))).toEqual([]);
  });
});
