import { describe, expect, it } from "vitest";
import { outsideBase } from "@tasuki/test-css/font-base";
import { DICE_ERROR_CODES, MAX_MODIFIER_ABS, diceErrorMessageFor } from "../src/index.js";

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

  it("DICE_INVALID_MODIFIER は足す側・引く側の上限（±）を MAX_MODIFIER_ABS から作る", () => {
    expect(diceErrorMessageFor("DICE_INVALID_MODIFIER")).toBe(`修正値は ±${MAX_MODIFIER_ABS} までです`);
    expect(diceErrorMessageFor("DICE_INVALID_MODIFIER")).toContain("±999");
  });

  it("DICE_INVALID_MODIFIER の字（「±」を含む）は書体の常用の層に収まる", () => {
    expect(outsideBase([diceErrorMessageFor("DICE_INVALID_MODIFIER")])).toEqual([]);
  });

  it("DICE_INVALID_COLOR の文言は「色」を使い、書体の常用の層に収まる", () => {
    expect(diceErrorMessageFor("DICE_INVALID_COLOR")).toBe("このダイスの色は使えません");
    expect(outsideBase([diceErrorMessageFor("DICE_INVALID_COLOR")])).toEqual([]);
  });

  it("DICE_STILL_ROLLING は待つことを伝える", () => {
    expect(diceErrorMessageFor("DICE_STILL_ROLLING")).toBe("前のダイスが止まるまで待ってください");
  });
});
