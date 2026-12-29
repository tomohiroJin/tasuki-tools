/**
 * 「振る」の強さ（#900）。見た目だけを変える項目で、出目・乱数の引き方・転がる長さには効かない。
 */
import * as v from "valibot";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_ROLL_POWER,
  DiceCommandSchema,
  DiceFrameSchema,
  INITIAL_DICE_STATE,
  ROLL_POWERS,
  roll,
  toView,
  type RollPower,
  type RollSpec,
} from "../src/index.js";

const alice = { id: "p-alice", name: "アリス" };
const spec: RollSpec = {
  terms: [
    { count: 2, sides: 6, color: "ruby" },
    { count: 1, sides: 100, color: "amber" },
  ],
  modifier: 1,
};

/** 引いた n を記録し、呼ぶたびに違う値を返す乱数源 */
const rollWith = (power: RollPower | undefined, secret = false) => {
  const asked: number[] = [];
  const state = roll(INITIAL_DICE_STATE, {
    by: alice,
    spec,
    secret,
    now: 0,
    randomInt: (n) => (asked.push(n), asked.length % n),
    ...(power === undefined ? {} : { power }),
  })._unsafeUnwrap();
  return { asked, state };
};

describe("振りの強さ", () => {
  it("一覧は弱い順の 3 つで、省略はふつう", () => {
    expect(ROLL_POWERS).toEqual(["soft", "normal", "strong"]);
    expect(DEFAULT_ROLL_POWER).toBe("normal");
    expect(rollWith(undefined).state.rolls[0]!.power).toBe("normal");
  });

  it.each(ROLL_POWERS)("%s を渡すと振りが持ち、全員の見え方に載る", (power) => {
    const { state } = rollWith(power);
    expect(toView(state, alice.id, 0).rolls[0]!.power).toBe(power);
    expect(toView(state, "p-bob", 0).rolls[0]!.power).toBe(power);
  });

  it("同じ乱数なら、強さが違っても出目・合計・乱数の引き方・転がる長さは同じ", () => {
    const results = ROLL_POWERS.map((power) => {
      const { asked, state } = rollWith(power);
      const view = toView(state, alice.id, 0).rolls[0]!;
      return { asked, dice: view.dice, total: view.total, durationMs: view.durationMs };
    });
    expect(results[0]).toEqual(results[1]);
    expect(results[2]).toEqual(results[1]);
  });

  it("他人の伏せた振りでも強さは配る（出目と合計のキーは作らない）", () => {
    const view = toView(rollWith("strong", true).state, "p-bob", 0).rolls[0]!;
    expect(view.power).toBe("strong");
    expect(JSON.stringify(view)).not.toMatch(/"value"|"total"/);
  });
});

describe("wire の境界", () => {
  const command = { command: "dice.roll", terms: spec.terms, modifier: 1, secret: false };

  it("dice.roll の power は任意で、知っている値だけを受ける", () => {
    expect(v.safeParse(DiceCommandSchema, command).success).toBe(true);
    for (const power of ROLL_POWERS) {
      expect(v.parse(DiceCommandSchema, { ...command, power })).toMatchObject({ power });
    }
    expect(v.safeParse(DiceCommandSchema, { ...command, power: "huge" }).success).toBe(false);
    expect(v.safeParse(DiceCommandSchema, { ...command, power: null }).success).toBe(false);
  });

  it("受ける枠は power が無くても通し（古いサーバー）、あれば落とさずに残す", () => {
    const view = toView(rollWith("soft").state, alice.id, 0);
    const parsed = v.parse(DiceFrameSchema, { type: "dice", state: view });
    expect(parsed.state.rolls[0]!.power).toBe("soft");
    const old = { ...view, rolls: view.rolls.map(({ power: _power, ...rest }) => rest) };
    expect(v.safeParse(DiceFrameSchema, { type: "dice", state: old }).success).toBe(true);
  });
});
