import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { DICE_SIDES, cutInKindOf, type DiceSides, type DieView } from "../src/index.js";

const die = (sides: DiceSides, value?: number): DieView => (value === undefined ? { sides, color: "ruby" } : { sides, color: "ruby", value });
const dice = (sides: DiceSides, values: number[]): DieView[] => values.map((v) => die(sides, v));

describe("cutInKindOf", () => {
  it("Given 2D6 の 6・6 / When 判定 / Then all-max", () => {
    expect(cutInKindOf(dice(6, [6, 6]))).toBe("all-max");
  });

  it("Given 2D6 の 1・1 / When 判定 / Then all-min（ゾロ目より先）", () => {
    expect(cutInKindOf(dice(6, [1, 1]))).toBe("all-min");
  });

  it("Given 1D4+1D6 の 4・6 / When 判定 / Then all-max（面が違っても各面の最大）", () => {
    expect(cutInKindOf([die(4, 4), die(6, 6)])).toBe("all-max");
  });

  it("Given 1D6+1D8 の 3・3 / When 判定 / Then null（面が違うのでゾロ目でない）", () => {
    expect(cutInKindOf([die(6, 3), die(8, 3)])).toBeNull();
  });

  it("Given 2D6 の 3・3 / When 判定 / Then doubles", () => {
    expect(cutInKindOf(dice(6, [3, 3]))).toBe("doubles");
  });

  it("Given 3D6 の 3・3・4 / When 判定 / Then null（全部が同じ出目ではない）", () => {
    expect(cutInKindOf(dice(6, [3, 3, 4]))).toBeNull();
  });

  it("Given 1D6 の 6 / When 判定 / Then null（1 個では判定しない）", () => {
    expect(cutInKindOf(dice(6, [6]))).toBeNull();
    expect(cutInKindOf([])).toBeNull();
  });

  it("Given 2D100 の 100・100 / When 判定 / Then all-max（D100 は 1〜100 の 1 個）", () => {
    expect(cutInKindOf(dice(100, [100, 100]))).toBe("all-max");
  });

  it("Given 値が欠けた入力（他人の伏せた振り） / When 判定 / Then null", () => {
    expect(cutInKindOf([die(6), die(6)])).toBeNull();
    expect(cutInKindOf([die(6, 6), die(6)])).toBeNull();
  });

  it("性質: 値の欠けた要素が 1 つでもあれば null", () => {
    const sidesArb = fc.constantFrom(...DICE_SIDES);
    fc.assert(
      fc.property(fc.array(sidesArb, { minLength: 2, maxLength: 10 }), fc.nat(), (sides, missing) => {
        const input = sides.map((s, i) => (i === missing % sides.length ? die(s) : die(s, s)));
        expect(cutInKindOf(input)).toBeNull();
      }),
    );
  });
});
