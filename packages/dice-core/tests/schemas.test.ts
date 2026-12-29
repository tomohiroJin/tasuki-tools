import * as v from "valibot";
import { describe, expect, it } from "vitest";
import {
  DICE_DOMAIN_ERROR_CODES,
  DICE_ERROR_CODES,
  DiceCommandSchema,
  DiceErrorFrameSchema,
  DiceFrameSchema,
  MAX_MODIFIER_ABS,
  MAX_PHYSICAL_DICE,
  MAX_ROLL_ID_LENGTH,
  MAX_TERMS,
} from "../src/index.js";

const term = { count: 2, sides: 6, color: "ruby" };
const roll = { command: "dice.roll", terms: [term], modifier: 1, secret: false };
const ok = (x: unknown): boolean => v.safeParse(DiceCommandSchema, x).success;

describe("DiceCommandSchema", () => {
  it("正しい dice.roll・dice.reveal・dice.clear を受ける", () => {
    expect(ok(roll)).toBe(true);
    expect(ok({ command: "dice.reveal", rollId: "r1" })).toBe(true);
    expect(ok({ command: "dice.clear" })).toBe(true);
  });

  it("余計なキーは拒む（コマンドも項も）", () => {
    expect(ok({ ...roll, extra: 1 })).toBe(false);
    expect(ok({ ...roll, terms: [{ ...term, extra: 1 }] })).toBe(false);
    expect(ok({ command: "dice.reveal", rollId: "r1", extra: 1 })).toBe(false);
    expect(ok({ command: "dice.clear", rollId: "r1" })).toBe(false);
  });

  it("知らないコマンド・他のツールのコマンドは拒む", () => {
    expect(ok({ command: "checkin.reveal", seq: 1 })).toBe(false);
    expect(ok({ command: "dice.nope" })).toBe(false);
    expect(ok(null)).toBe(false);
  });

  it("項は 1〜MAX_TERMS 件", () => {
    expect(ok({ ...roll, terms: [] })).toBe(false);
    expect(ok({ ...roll, terms: Array.from({ length: MAX_TERMS }, () => ({ ...term, count: 1 })) })).toBe(true);
    expect(ok({ ...roll, terms: Array.from({ length: MAX_TERMS + 1 }, () => ({ ...term, count: 1 })) })).toBe(false);
  });

  it("巨大な配列は要素を調べる前に長さで落とす（要素が不正でも長さの問題だけが出る）", () => {
    const huge = Array.from({ length: 100_000 }, () => "junk");
    const r = v.safeParse(DiceCommandSchema, { ...roll, terms: huge });
    expect(r.success).toBe(false);
    expect(r.issues).toHaveLength(1);
    expect(r.issues![0]!.type).toBe("max_length");
  });

  it("count は 1〜MAX_PHYSICAL_DICE の整数", () => {
    for (const count of [0, MAX_PHYSICAL_DICE + 1, 1.5, "2", Number.NaN]) {
      expect(ok({ ...roll, terms: [{ ...term, count }] }), String(count)).toBe(false);
    }
    expect(ok({ ...roll, terms: [{ ...term, count: MAX_PHYSICAL_DICE }] })).toBe(true);
  });

  it("sides・color は picklist", () => {
    expect(ok({ ...roll, terms: [{ ...term, sides: 7 }] })).toBe(false);
    expect(ok({ ...roll, terms: [{ ...term, color: "pink" }] })).toBe(false);
    expect(ok({ ...roll, terms: [{ ...term, sides: 100, color: "clear" }] })).toBe(true);
  });

  it("color はおまかせ（auto）も取る", () => {
    expect(ok({ ...roll, terms: [{ ...term, color: "auto" }] })).toBe(true);
  });

  it("modifier は絶対値 MAX_MODIFIER_ABS までの整数", () => {
    for (const modifier of [MAX_MODIFIER_ABS + 1, -MAX_MODIFIER_ABS - 1, 0.5, "1", Number.NaN]) {
      expect(ok({ ...roll, modifier }), String(modifier)).toBe(false);
    }
    expect(ok({ ...roll, modifier: MAX_MODIFIER_ABS })).toBe(true);
    expect(ok({ ...roll, modifier: -MAX_MODIFIER_ABS })).toBe(true);
  });

  it("secret は真偽値", () => {
    expect(ok({ ...roll, secret: "true" })).toBe(false);
    expect(ok({ ...roll, secret: undefined })).toBe(false);
  });

  it("rollId は 1〜MAX_ROLL_ID_LENGTH 字の文字列", () => {
    expect(ok({ command: "dice.reveal", rollId: "" })).toBe(false);
    expect(ok({ command: "dice.reveal", rollId: "r".repeat(MAX_ROLL_ID_LENGTH) })).toBe(true);
    expect(ok({ command: "dice.reveal", rollId: "r".repeat(MAX_ROLL_ID_LENGTH + 1) })).toBe(false);
    expect(ok({ command: "dice.reveal", rollId: 1 })).toBe(false);
  });
});

describe("DiceFrameSchema", () => {
  const rollView = {
    id: "r1",
    by: { id: "p", name: "n" },
    expr: "1D6",
    dice: [{ sides: 6, color: "ruby" }],
    modifier: 0,
    secret: true,
    revealed: false,
    durationMs: 1850,
    elapsedMs: 0,
  };
  const frame = (r: unknown) => ({ type: "dice", state: { you: "p", rolls: [r] } });

  it("伏せた振り（value・total なし）も、見える振り（あり）も受ける", () => {
    expect(v.safeParse(DiceFrameSchema, frame(rollView)).success).toBe(true);
    const shown = { ...rollView, total: 4, dice: [{ sides: 6, color: "ruby", value: 4 }] };
    expect(v.safeParse(DiceFrameSchema, frame(shown)).success).toBe(true);
  });

  it("サーバーが足した項目は捨てない（非 strict）", () => {
    expect(v.safeParse(DiceFrameSchema, { ...frame(rollView), future: 1 }).success).toBe(true);
  });

  it("配られるダイスの色は具体的な色だけ（おまかせは来ない）", () => {
    expect(v.safeParse(DiceFrameSchema, frame({ ...rollView, dice: [{ sides: 6, color: "auto" }] })).success).toBe(false);
  });

  it("型の違うフレームは拒む", () => {
    expect(v.safeParse(DiceFrameSchema, { type: "checkin", state: {} }).success).toBe(false);
    expect(v.safeParse(DiceFrameSchema, frame({ ...rollView, total: "4" })).success).toBe(false);
  });
});

describe("DiceErrorFrameSchema・DICE_ERROR_CODES", () => {
  it("共通のコードにドメインのコードが続く", () => {
    expect(DICE_ERROR_CODES.slice(0, 6)).toEqual([
      "INVALID_JSON",
      "INVALID_COMMAND",
      "NOT_IN_ROOM",
      "RATE_LIMITED",
      "MESSAGE_TOO_LARGE",
      "INTERNAL_ERROR",
    ]);
    expect(DICE_ERROR_CODES.slice(6)).toEqual([...DICE_DOMAIN_ERROR_CODES]);
  });

  it("知っているコードだけを受ける", () => {
    expect(v.safeParse(DiceErrorFrameSchema, { type: "error", code: "DICE_STILL_ROLLING", message: "x" }).success).toBe(true);
    expect(v.safeParse(DiceErrorFrameSchema, { type: "error", code: "CHECKIN_REVEALED", message: "x" }).success).toBe(false);
  });
});
