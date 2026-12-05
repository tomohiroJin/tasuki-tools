import { describe, expect, it } from "vitest";
import {
  INITIAL_DICE_STATE,
  reveal,
  roll,
  rollDurationMs,
  toView,
  type DiceState,
  type RollSpec,
} from "../src/index.js";

const alice = { id: "p-alice", name: "アリス" };
const spec: RollSpec = {
  terms: [
    { count: 2, sides: 6, color: "ruby" },
    { count: 1, sides: 100, color: "amber" },
  ],
  modifier: 4,
};
const dur = rollDurationMs(2 + 2);

const rolled = (secret: boolean): DiceState =>
  roll(INITIAL_DICE_STATE, { by: alice, spec, secret, now: 1000, randomInt: () => 2 })._unsafeUnwrap();

describe("toView", () => {
  it("自分の振りは伏せていても出目と合計が全部見える", () => {
    const v = toView(rolled(true), alice.id, 1000).rolls[0]!;
    expect(v.dice.map((d) => d.value)).toEqual([3, 3, 3]);
    expect(v.total).toBe(13);
    expect(v.secret).toBe(true);
    expect(v.revealed).toBe(false);
  });

  it("他人の伏せた未公開の振りは value・total のキーを作らない（式・面・色・修正値は出す）", () => {
    const v = toView(rolled(true), "p-bob", 1000).rolls[0]!;
    expect("total" in v).toBe(false);
    for (const d of v.dice) expect("value" in d).toBe(false);
    expect(v.dice.map((d) => [d.sides, d.color])).toEqual([[6, "ruby"], [6, "ruby"], [100, "amber"]]);
    expect(v.expr).toBe("2D6+1D100+4");
    expect(v.modifier).toBe(4);
    const text = JSON.stringify(v);
    expect(text).not.toContain("value");
    expect(text).not.toContain("total");
  });

  it("他人でも、伏せていない振り・公開済みの振りは全部見える", () => {
    expect(toView(rolled(false), "p-bob", 0).rolls[0]!.total).toBe(13);
    const opened = reveal(rolled(true), { rollId: "r1", by: alice.id, now: 1000 + dur })._unsafeUnwrap();
    const v = toView(opened, "p-bob", 0).rolls[0]!;
    expect(v.total).toBe(13);
    expect(v.dice.every((d) => d.value === 3)).toBe(true);
    expect(v.revealed).toBe(true);
  });

  it("名前を変えて振り直しても、投影の前の振りの by.name は振った時点のまま", () => {
    const first = rolled(true);
    const later = roll(first, { by: { id: alice.id, name: "アリス改" }, spec, secret: false, now: 1000 + dur, randomInt: () => 0 })._unsafeUnwrap();
    expect(toView(later, "p-bob", 1000 + dur).rolls.map((r) => r.by.name)).toEqual(["アリス", "アリス改"]);
  });

  it("部外者が公開しようとして失敗しても、伏せた振りは本人以外の投影で伏せたまま", () => {
    const s = rolled(true);
    const attempt = reveal(s, { rollId: "r1", by: "p-outsider", now: 1000 + dur });
    expect(attempt._unsafeUnwrapErr()).toEqual({ code: "ROLL_NOT_YOURS" });
    const v = toView(s, "p-bob", 1000 + dur).rolls[0]!;
    expect("total" in v).toBe(false);
    for (const d of v.dice) expect("value" in d).toBe(false);
    expect(v.revealed).toBe(false);
  });

  it("入力の状態は変えない", () => {
    const s = rolled(true);
    const before = JSON.stringify(s);
    toView(s, "p-bob", 5000);
    expect(JSON.stringify(s)).toBe(before);
  });

  it("elapsedMs は 0〜durationMs に収まり、小数は切り捨てる", () => {
    const s = rolled(false);
    const at = (now: number) => toView(s, "p-bob", now).rolls[0]!;
    expect(at(500).elapsedMs).toBe(0);
    expect(at(1000.9).elapsedMs).toBe(0);
    expect(at(1250.7).elapsedMs).toBe(250);
    expect(at(1000 + dur + 99999).elapsedMs).toBe(dur);
    expect(at(1000).durationMs).toBe(dur);
  });

  it("you は受け手の ID・空の状態は空の一覧", () => {
    expect(toView(INITIAL_DICE_STATE, "p-x", 0)).toEqual({ you: "p-x", rolls: [] });
  });
});
