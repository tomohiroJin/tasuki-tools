import { describe, expect, it } from "vitest";
import { DICE_ERROR_CODES, diceErrorMessageFor } from "../src/index.js";

/** 同期サーバーの正本（`apps/tasuki-sync/src/application/connection-errors.ts`）を書き写したもの。 */
const CONNECTION_TEXT = {
  INVALID_JSON: "JSON の形式が不正です",
  INVALID_COMMAND: "コマンドの形式が不正です",
  NOT_IN_ROOM: "ルームに参加していません",
  RATE_LIMITED: "しばらく待ってから操作してください",
  MESSAGE_TOO_LARGE: "メッセージが大きすぎます",
  INTERNAL_ERROR: "サーバー内部でエラーが発生しました",
} as const;

describe("ダイスのエラーの文言", () => {
  it("すべてのコードが空でない文言を持つ", () => {
    for (const code of DICE_ERROR_CODES) {
      expect(diceErrorMessageFor(code).length).toBeGreaterThan(0);
    }
  });

  it("共通のコードは接続層と同じ文を返す", () => {
    for (const [code, text] of Object.entries(CONNECTION_TEXT)) {
      expect(diceErrorMessageFor(code as keyof typeof CONNECTION_TEXT)).toBe(text);
    }
  });

  it("文言は互いに違う", () => {
    const texts = DICE_ERROR_CODES.map(diceErrorMessageFor);
    expect(new Set(texts).size).toBe(texts.length);
  });

  it("DICE_STILL_ROLLING は待つことを伝える", () => {
    expect(diceErrorMessageFor("DICE_STILL_ROLLING")).toBe("前のダイスが止まるまで待ってください");
  });
});
