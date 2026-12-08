import { describe, expect, it } from "vitest";
import { outsideBase } from "@tasuki/test-css/font-base";
import { AMIDA_ERROR_CODES, MAX_DESTINATION_LENGTH, MAX_LINES, amidaErrorMessageFor } from "../src/index.js";

/** 同期サーバーの正本（`apps/tasuki-sync/src/application/connection-errors.ts`）を書き写したもの。 */
const CONNECTION_TEXT = {
  INVALID_JSON: "JSON の形式が不正です",
  INVALID_COMMAND: "コマンドの形式が不正です",
  NOT_IN_ROOM: "ルームに参加していません",
  RATE_LIMITED: "しばらく待ってから操作してください",
  MESSAGE_TOO_LARGE: "メッセージが大きすぎます",
  INTERNAL_ERROR: "サーバー内部でエラーが発生しました",
} as const;

describe("あみだくじのエラーの文言", () => {
  it("すべてのコードが空でない文言を持つ", () => {
    for (const code of AMIDA_ERROR_CODES) {
      expect(amidaErrorMessageFor(code).length).toBeGreaterThan(0);
    }
  });

  it("共通のコードは接続層と同じ文を返す", () => {
    for (const [code, text] of Object.entries(CONNECTION_TEXT)) {
      expect(amidaErrorMessageFor(code as keyof typeof CONNECTION_TEXT)).toBe(text);
    }
  });

  it("文言は互いに違う", () => {
    const texts = AMIDA_ERROR_CODES.map(amidaErrorMessageFor);
    expect(new Set(texts).size).toBe(texts.length);
  });

  it("上限の数は limits から作る", () => {
    expect(amidaErrorMessageFor("AMIDA_INVALID_DESTINATION")).toContain(String(MAX_DESTINATION_LENGTH));
    expect(amidaErrorMessageFor("AMIDA_TOO_MANY_LINES")).toContain(String(MAX_LINES));
  });

  it("文言の字は書体の常用の層に収まる", () => {
    expect(outsideBase(AMIDA_ERROR_CODES.map(amidaErrorMessageFor))).toEqual([]);
  });
});
