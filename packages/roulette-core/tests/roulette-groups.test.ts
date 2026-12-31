/**
 * 「組に分ける」の遷移と wire の形（#940）。
 */
import { describe, expect, it } from "vitest";
import * as v from "valibot";
import {
  GROUP_HOLD_MS,
  INITIAL_ROULETTE_STATE,
  RouletteCommandSchema,
  RouletteFrameSchema,
  removeGuest,
  setGrouping,
  setMode,
  startSpin,
  toView,
  type Member,
  type RouletteState,
} from "../src/index.js";

const members: Member[] = ["a", "b", "c", "d"].map((id) => ({ id, name: id.toUpperCase(), present: true }));
const conflicts = () => false;
const spinInput = (now: number, over: Partial<{ members: Member[] }> = {}) => ({
  members,
  spunBy: "A",
  now,
  randomInt: (n: number) => Math.floor(n / 2),
  randomSettle: () => 0.5,
  conflicts,
  ...over,
});

const grouped = (): RouletteState => setMode(INITIAL_ROULETTE_STATE, "groups", 0)._unsafeUnwrap();
const pairsOf = (state: RouletteState): string[] =>
  state.grouped!.groups.map((g) => g.map((e) => e.id).sort().join("")).sort();

describe("組に分ける（startSpin）", () => {
  it("既定はペア。引くと全員が組に入り、盤の回転（lastSpin）は作らない", () => {
    const next = startSpin(grouped(), spinInput(1000))._unsafeUnwrap();
    expect(next.lastSpin).toBeNull();
    expect(next.grouped).toMatchObject({ seq: 1, repeated: 0, spunBy: "A", startedAt: 1000 });
    expect(pairsOf(next).join("")).toHaveLength(4);
  });

  it("もう一度引くと前回と違う組になり、通し番号が進む", () => {
    const first = startSpin(grouped(), spinInput(0))._unsafeUnwrap();
    const second = startSpin(first, spinInput(GROUP_HOLD_MS))._unsafeUnwrap();
    expect(second.grouped!.seq).toBe(2);
    expect(second.grouped!.repeated).toBe(0);
    for (const pair of pairsOf(second)) expect(pairsOf(first)).not.toContain(pair);
  });

  it("続けて押しても、演出の間は引き直さない（2 人が同時に押しても結果が入れ替わらない）", () => {
    const first = startSpin(grouped(), spinInput(1000))._unsafeUnwrap();
    expect(startSpin(first, spinInput(1000 + GROUP_HOLD_MS - 1))._unsafeUnwrapErr()).toEqual({ code: "ROULETTE_SPINNING" });
    expect(startSpin(first, spinInput(1000 + GROUP_HOLD_MS)).isOk()).toBe(true);
  });

  it("2 組に分けられない人数は拒む", () => {
    const three = members.slice(0, 3);
    expect(startSpin(grouped(), spinInput(0, { members: three }))._unsafeUnwrapErr()).toEqual({
      code: "ROULETTE_TOO_FEW_FOR_GROUPS",
    });
  });

  it("24 人を超えたら拒む", () => {
    const many = Array.from({ length: 25 }, (_, i) => ({ id: `p${i}`, name: `p${i}`, present: true }));
    expect(startSpin(grouped(), spinInput(0, { members: many }))._unsafeUnwrapErr()).toEqual({ code: "ROULETTE_TOO_MANY" });
  });

  it("引いた時点の名前で固める（抜けた人・改名・消したゲストがあっても結果は変わらない）", () => {
    const withGuest: RouletteState = { ...grouped(), guests: [{ id: "g-1", name: "G" }], nextGuestSeq: 2 };
    const drawn = startSpin(withGuest, spinInput(0, { members: members.slice(0, 3) }))._unsafeUnwrap();
    const after = removeGuest(drawn, "g-1");
    expect(after.grouped).toEqual(drawn.grouped);
  });

  it("ほかの決め方で回して戻っても、前回の組を覚えていて避ける", () => {
    const first = startSpin(grouped(), spinInput(0))._unsafeUnwrap();
    const once = setMode(first, "once", 10_000)._unsafeUnwrap();
    const spun = startSpin(once, spinInput(20_000))._unsafeUnwrap();
    const back = setMode(spun, "groups", 60_000)._unsafeUnwrap();
    const second = startSpin(back, spinInput(70_000))._unsafeUnwrap();
    for (const pair of pairsOf(second)) expect(pairsOf(first)).not.toContain(pair);
  });
});

describe("分け方を変える（setGrouping）", () => {
  it.each([
    ["size", 2],
    ["size", 5],
    ["count", 2],
    ["count", 6],
  ] as const)("%s=%i は受ける", (by, value) => {
    expect(setGrouping(INITIAL_ROULETTE_STATE, { by, value })._unsafeUnwrap().grouping).toEqual({ by, value });
  });

  it.each([
    ["size", 1],
    ["size", 6],
    ["size", 2.5],
    ["count", 1],
    ["count", 7],
  ] as const)("%s=%f は拒む", (by, value) => {
    expect(setGrouping(INITIAL_ROULETTE_STATE, { by, value })._unsafeUnwrapErr()).toEqual({ code: "INVALID_GROUPING" });
  });

  it("同じ値なら同じ参照（配り直さない）", () => {
    expect(setGrouping(INITIAL_ROULETTE_STATE, { by: "size", value: 2 })._unsafeUnwrap()).toBe(INITIAL_ROULETTE_STATE);
  });
});

describe("wire の形（toView）", () => {
  it("組に分ける間は、古い画面が読める mode=once のまま grouping を足して配る", () => {
    const state = startSpin(grouped(), spinInput(1000))._unsafeUnwrap();
    const view = toView(state, 1500);
    expect(view.mode).toBe("once");
    expect(view.grouping).toMatchObject({
      by: "size",
      value: 2,
      result: { seq: 1, repeated: 0, spunBy: "A", durationMs: GROUP_HOLD_MS, elapsedMs: 500 },
    });
    expect(view.grouping!.result!.groups).toEqual(state.grouped!.groups);
    expect(v.safeParse(RouletteFrameSchema, { type: "roulette", state: view }).success).toBe(true);
    expect(toView(state, 999_999).grouping!.result!.elapsedMs).toBe(GROUP_HOLD_MS);
  });

  it("ほかの決め方の間は grouping を載せない", () => {
    const state = startSpin(grouped(), spinInput(0))._unsafeUnwrap();
    const once = setMode(state, "once", 5000)._unsafeUnwrap();
    expect(toView(once, 6000)).not.toHaveProperty("grouping");
  });

  it("引く前は result が null", () => {
    expect(toView(grouped(), 0).grouping).toEqual({ by: "size", value: 2, result: null });
  });
});

describe("コマンドの境界", () => {
  const parse = (value: unknown) => v.safeParse(RouletteCommandSchema, value).success;

  it("決め方に groups を選べて、分け方を送れる", () => {
    expect(parse({ command: "roulette.mode.set", mode: "groups" })).toBe(true);
    expect(parse({ command: "roulette.group.set", by: "count", value: 3 })).toBe(true);
  });

  it("知らない by と余計なフィールドは拒む", () => {
    expect(parse({ command: "roulette.group.set", by: "people", value: 3 })).toBe(false);
    expect(parse({ command: "roulette.group.set", by: "size", value: 3, extra: 1 })).toBe(false);
  });
});
