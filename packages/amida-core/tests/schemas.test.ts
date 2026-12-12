import * as v from "valibot";
import { describe, expect, it } from "vitest";
import {
  AMIDA_DOMAIN_ERROR_CODES,
  AMIDA_ERROR_CODES,
  AmidaCommandSchema,
  AmidaErrorFrameSchema,
  AmidaFrameSchema,
  INITIAL_AMIDA_STATE,
  MAX_DESTINATION_LENGTH,
  MAX_LINES,
  MAX_MEMBER_ID_LENGTH,
  MAX_MEMBERS_PER_ROUND,
  fill,
  start,
  toView,
} from "../src/index.js";
import { alice, bob, zero } from "./support.js";

const startCmd = { command: "amida.start", destinations: ["朝会", "レビュー"], memberIds: ["p-a"], hidden: true };
const ok = (x: unknown): boolean => v.safeParse(AmidaCommandSchema, x).success;

describe("AmidaCommandSchema", () => {
  it("6 つのコマンドを受ける", () => {
    expect(ok(startCmd)).toBe(true);
    expect(ok({ command: "amida.claim", line: 0 })).toBe(true);
    expect(ok({ command: "amida.unclaim", line: MAX_LINES - 1 })).toBe(true);
    expect(ok({ command: "amida.fill" })).toBe(true);
    expect(ok({ command: "amida.swap", a: 0, b: 1 })).toBe(true);
    expect(ok({ command: "amida.reset" })).toBe(true);
  });

  it("余計なキーは拒む", () => {
    expect(ok({ ...startCmd, extra: 1 })).toBe(false);
    expect(ok({ command: "amida.claim", line: 0, by: "p-a" })).toBe(false);
    expect(ok({ command: "amida.fill", random: 1 })).toBe(false);
    expect(ok({ command: "amida.reset", seq: 1 })).toBe(false);
  });

  it("知らないコマンド・他の道具のコマンドは拒む", () => {
    expect(ok({ command: "dice.roll" })).toBe(false);
    expect(ok({ command: "amida.reveal" })).toBe(false);
    expect(ok(null)).toBe(false);
  });

  it("縦線と行き先の番号は 0〜MAX_LINES-1 の整数", () => {
    for (const line of [-1, MAX_LINES, 0.5, "1", Number.NaN]) {
      expect(ok({ command: "amida.claim", line }), String(line)).toBe(false);
      expect(ok({ command: "amida.unclaim", line }), String(line)).toBe(false);
      expect(ok({ command: "amida.swap", a: line, b: 0 }), String(line)).toBe(false);
      expect(ok({ command: "amida.swap", a: 0, b: line }), String(line)).toBe(false);
    }
  });

  it("行き先は 1〜MAX_LINES 件・各 MAX_DESTINATION_LENGTH 字まで", () => {
    expect(ok({ ...startCmd, destinations: [] })).toBe(false);
    expect(ok({ ...startCmd, destinations: Array.from({ length: MAX_LINES }, () => "a") })).toBe(true);
    expect(ok({ ...startCmd, destinations: Array.from({ length: MAX_LINES + 1 }, () => "a") })).toBe(false);
    expect(ok({ ...startCmd, destinations: ["x".repeat(MAX_DESTINATION_LENGTH)] })).toBe(true);
    expect(ok({ ...startCmd, destinations: ["x".repeat(MAX_DESTINATION_LENGTH + 1)] })).toBe(false);
    expect(ok({ ...startCmd, destinations: [1] })).toBe(false);
  });

  it("割り振る人は 1〜MAX_MEMBERS_PER_ROUND 件・ID は 1〜MAX_MEMBER_ID_LENGTH 字", () => {
    expect(ok({ ...startCmd, memberIds: [] })).toBe(false);
    expect(ok({ ...startCmd, memberIds: Array.from({ length: MAX_MEMBERS_PER_ROUND }, (_, i) => `p${i}`) })).toBe(true);
    expect(ok({ ...startCmd, memberIds: Array.from({ length: MAX_MEMBERS_PER_ROUND + 1 }, (_, i) => `p${i}`) })).toBe(false);
    expect(ok({ ...startCmd, memberIds: [""] })).toBe(false);
    expect(ok({ ...startCmd, memberIds: ["x".repeat(MAX_MEMBER_ID_LENGTH)] })).toBe(true);
    expect(ok({ ...startCmd, memberIds: ["x".repeat(MAX_MEMBER_ID_LENGTH + 1)] })).toBe(false);
  });

  it("hidden は真偽値", () => {
    expect(ok({ ...startCmd, hidden: "true" })).toBe(false);
  });

  it("巨大な配列は要素を調べる前に長さで落とす", () => {
    const huge = Array.from({ length: 100_000 }, () => 1);
    for (const key of ["destinations", "memberIds"]) {
      const r = v.safeParse(AmidaCommandSchema, { ...startCmd, [key]: huge });
      expect(r.success).toBe(false);
      expect(r.issues).toHaveLength(1);
      expect(r.issues![0]!.type).toBe("max_length");
    }
  });
});

describe("AmidaFrameSchema", () => {
  const present = [alice, bob];
  const picking = start(INITIAL_AMIDA_STATE, { destinations: ["a", "b"], memberIds: [alice.id, bob.id], hidden: true }, { by: alice, present, random: zero })._unsafeUnwrap();

  it("回が無い・選ぶ段・開いた後の写しを受ける", () => {
    const opened = fill(picking, { random: zero, nowMs: 0 })._unsafeUnwrap();
    for (const s of [INITIAL_AMIDA_STATE, picking, opened]) {
      const frame = { type: "amida", round: toView(s, alice.id, 10), present };
      expect(v.safeParse(AmidaFrameSchema, frame).success).toBe(true);
    }
  });

  it("フレームは非 strict（サーバーが項目を足しても受ける）", () => {
    const frame = { type: "amida", round: { ...toView(picking, alice.id, 0), extra: 1 }, present, extra: 1 };
    expect(v.safeParse(AmidaFrameSchema, frame).success).toBe(true);
  });

  it("形の崩れたフレームは拒む", () => {
    expect(v.safeParse(AmidaFrameSchema, { type: "amida", round: null }).success).toBe(false);
    expect(v.safeParse(AmidaFrameSchema, { type: "dice", round: null, present }).success).toBe(false);
    expect(v.safeParse(AmidaFrameSchema, { type: "amida", round: { seq: 1 }, present }).success).toBe(false);
    expect(
      v.safeParse(AmidaFrameSchema, { type: "amida", round: { ...toView(picking, alice.id, 0), phase: "done" }, present }).success,
    ).toBe(false);
  });
});

describe("AmidaErrorFrameSchema", () => {
  it("ドメインのコードと接続層の共通のコードを受ける", () => {
    expect(AMIDA_ERROR_CODES).toEqual(expect.arrayContaining([...AMIDA_DOMAIN_ERROR_CODES, "INVALID_COMMAND", "RATE_LIMITED"]));
    for (const code of AMIDA_ERROR_CODES) {
      expect(v.safeParse(AmidaErrorFrameSchema, { type: "error", code, message: "x" }).success).toBe(true);
    }
    expect(v.safeParse(AmidaErrorFrameSchema, { type: "error", code: "DICE_EMPTY", message: "x" }).success).toBe(false);
  });
});
