/**
 * @requirements #919 振りに付ける任意の名前（保存したパターンの名前）。無い・空はキーごと持たず、
 * 伏せた未公開の振りでは本人以外へ送らない
 */
import * as v from "valibot";
import { describe, expect, it } from "vitest";
import {
  DiceCommandSchema,
  DiceFrameSchema,
  INITIAL_DICE_STATE,
  MAX_ROLL_NAME,
  reveal,
  roll,
  rollDurationMs,
  toView,
  type DiceState,
  type RollSpec,
} from "../src/index.js";

const alice = { id: "p-alice", name: "アリス" };
const spec: RollSpec = { terms: [{ count: 1, sides: 20, color: "ruby" }], modifier: 5 };
const dur = rollDurationMs(1);

const rolled = (name: string | undefined, secret = false): DiceState =>
  roll(INITIAL_DICE_STATE, { by: alice, spec, secret, name, now: 0, randomInt: () => 2 })._unsafeUnwrap();

describe("振りの名前", () => {
  it("名前を付けて振ると、全員の写しに同じ名前が載る", () => {
    // Given
    const s = rolled("命中");
    // When
    const mine = toView(s, alice.id, 0).rolls[0]!;
    const theirs = toView(s, "p-bob", 0).rolls[0]!;
    // Then
    expect(mine.name).toBe("命中");
    expect(theirs.name).toBe("命中");
  });

  it.each([undefined, ""])("名前が %j なら、状態にも写しにも name のキーが無い", (name) => {
    // Given
    const s = rolled(name);
    // When
    const view = toView(s, "p-bob", 0).rolls[0]!;
    // Then
    expect("name" in s.rolls[0]!).toBe(false);
    expect("name" in view).toBe(false);
  });

  it("伏せた未公開の振りは、本人には名前が届き、ほかの人へは name のキーごと届かない", () => {
    // Given
    const s = rolled("呪いの一撃", true);
    // When
    const mine = toView(s, alice.id, 0).rolls[0]!;
    const theirs = toView(s, "p-bob", 0).rolls[0]!;
    // Then
    expect(mine.name).toBe("呪いの一撃");
    expect("name" in theirs).toBe(false);
    expect(JSON.stringify(theirs)).not.toContain("呪いの一撃");
  });

  it("伏せた振りを見せた後は、ほかの人にも名前が届く", () => {
    // Given
    const s = reveal(rolled("呪いの一撃", true), { rollId: "r1", by: alice.id, now: dur })._unsafeUnwrap();
    // When
    const theirs = toView(s, "p-bob", dur).rolls[0]!;
    // Then
    expect(theirs.name).toBe("呪いの一撃");
  });

  it("名前は出目・乱数を引く回数と順・転がる長さに効かない", () => {
    // Given
    const draws = (name: string | undefined) => {
      const asked: number[] = [];
      const s = roll(INITIAL_DICE_STATE, {
        by: alice,
        spec,
        secret: false,
        name,
        now: 0,
        randomInt: (n) => {
          asked.push(n);
          return 2;
        },
      })._unsafeUnwrap();
      const { name: _name, ...rest } = toView(s, "p-bob", 0).rolls[0]!;
      return { asked, rest };
    };
    // When
    const named = draws("命中");
    const unnamed = draws(undefined);
    // Then
    expect(named).toEqual(unnamed);
  });
});

describe("振りの名前の境界", () => {
  const command = (over: Record<string, unknown>) => ({
    command: "dice.roll",
    terms: [{ count: 1, sides: 20, color: "ruby" }],
    modifier: 0,
    secret: false,
    ...over,
  });
  const ok = (x: unknown): boolean => v.safeParse(DiceCommandSchema, x).success;

  it("上限は 20 字", () => {
    // Given（定数そのものを確かめる）
    // When
    const max = MAX_ROLL_NAME;
    // Then
    expect(max).toBe(20);
  });

  it.each([
    ["name なし", {}, true],
    ["空の name", { name: "" }, true],
    ["上限ちょうど", { name: "あ".repeat(20) }, true],
    ["上限ちょうど（サロゲートペアはコードポイントで数える）", { name: "🎲".repeat(20) }, true],
    ["上限を超える", { name: "あ".repeat(21) }, false],
    ["上限を超える（サロゲートペア）", { name: "🎲".repeat(21) }, false],
    ["数", { name: 1 }, false],
    ["null", { name: null }, false],
    ["配列", { name: ["a"] }, false],
    ["余計な項目", { name: "命中", nickname: "x" }, false],
  ])("%s → 受けるか %s", (_label, over, expected) => {
    // Given
    const input = command(over);
    // When
    const accepted = ok(input);
    // Then
    expect(accepted).toBe(expected);
  });

  it.each([{}, { name: "命中" }])("配る枠は name が無くても（古いサーバー）あっても受ける: %j", (over) => {
    // Given
    const frame = {
      type: "dice",
      state: {
        you: "p",
        rolls: [{ id: "r1", by: { id: "p", name: "n" }, expr: "1D20", dice: [{ sides: 20, color: "ruby" }], modifier: 0, secret: false, revealed: false, durationMs: 1, elapsedMs: 0, ...over }],
      },
    };
    // When
    const parsed = v.safeParse(DiceFrameSchema, frame);
    // Then
    expect(parsed.success).toBe(true);
    expect(parsed.success ? parsed.output.state.rolls[0] : null).toMatchObject(over);
  });
});
