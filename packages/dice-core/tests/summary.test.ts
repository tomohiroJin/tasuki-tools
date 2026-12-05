import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { DICE_SIDES, summarizeBySides, formatStat, type DiceSides, type DieView } from "../src/index.js";

const die = (sides: DiceSides, value?: number): DieView => (value === undefined ? { sides, color: "ruby" } : { sides, color: "ruby", value });
const dice = (sides: DiceSides, values: number[]): DieView[] => values.map((v) => die(sides, v));

describe("summarizeBySides", () => {
  it("Given 3D6 の 4・4・5 / When 集計 / Then 平均 4.3・中央値 4・最大 5・最小 4", () => {
    expect(summarizeBySides(dice(6, [4, 4, 5]))).toEqual([{ sides: 6, count: 3, mean: 4.3, median: 4, max: 5, min: 4 }]);
  });

  it("Given 2D6 の 3・4 / When 集計 / Then 平均 3.5・中央値 3.5（偶数個は中の 2 つの平均）", () => {
    const [s] = summarizeBySides(dice(6, [3, 4]));
    expect(s).toMatchObject({ mean: 3.5, median: 3.5, max: 4, min: 3 });
  });

  it("Given 平均が 5 を切る値 / When 集計 / Then 小数第 1 位で四捨五入（切り捨てにしない）", () => {
    // 1・1・2 の平均は 1.333… → 1.3、2・2・1 の平均は 1.666… → 1.7
    expect(summarizeBySides(dice(6, [1, 1, 2]))[0]?.mean).toBe(1.3);
    expect(summarizeBySides(dice(6, [2, 2, 1]))[0]?.mean).toBe(1.7);
  });

  it("Given 2D6+2D6（同じ面の 2 つの項） / When 集計 / Then 6 面 4 個の集計が 1 つ", () => {
    const result = summarizeBySides([...dice(6, [1, 2]), ...dice(6, [3, 6])]);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ sides: 6, count: 4, mean: 3, median: 2.5, max: 6, min: 1 });
  });

  it("Given 3D6+1D20 / When 集計 / Then 6 面だけ（1 個の面は出さない）", () => {
    const result = summarizeBySides([...dice(6, [1, 2, 3]), die(20, 14)]);
    expect(result.map((s) => s.sides)).toEqual([6]);
  });

  it("Given 1 個だけの振り / When 集計 / Then 空", () => {
    expect(summarizeBySides(dice(6, [3]))).toEqual([]);
  });

  it("Given 面が式の初出の順に並ぶ振り / When 集計 / Then 初出の順", () => {
    const result = summarizeBySides([...dice(20, [3, 4]), ...dice(6, [1, 2]), ...dice(20, [5])]);
    expect(result.map((s) => s.sides)).toEqual([20, 6]);
    expect(result[0]?.count).toBe(3);
  });

  it("Given 1D100+1D10 / When 集計 / Then 空（面が違えば 1 個ずつ）", () => {
    expect(summarizeBySides([die(100, 70), die(10, 3)])).toEqual([]);
  });

  it("Given 2D100 / When 集計 / Then D100 は 1 個の値（1〜100）として数える", () => {
    expect(summarizeBySides(dice(100, [20, 100]))[0]).toMatchObject({ sides: 100, count: 2, mean: 60, max: 100, min: 20 });
  });

  it("Given 値が 1 つでも欠けた入力（他人の伏せた振り） / When 集計 / Then 空", () => {
    expect(summarizeBySides([die(6), die(6)])).toEqual([]);
    expect(summarizeBySides([die(6, 3), die(6)])).toEqual([]);
    expect(summarizeBySides([die(6, 3), die(6, 4), die(20)])).toEqual([]);
  });

  it("Given 空の入力 / When 集計 / Then 空", () => {
    expect(summarizeBySides([])).toEqual([]);
  });

  const sidesArb = fc.constantFrom(...DICE_SIDES);
  const fullDieArb = sidesArb.chain((sides) => fc.integer({ min: 1, max: sides }).map((value) => die(sides, value)));
  const fullDiceArb = fc.array(fullDieArb, { minLength: 0, maxLength: 10 });

  it("性質: 値の欠けた要素が 1 つでもあれば空", () => {
    fc.assert(
      fc.property(fullDiceArb, fc.nat(), sidesArb, (full, at, sides) => {
        const withGap = [...full];
        withGap.splice(at % (withGap.length + 1), 0, die(sides));
        expect(summarizeBySides(withGap)).toEqual([]);
      }),
    );
  });

  it("性質: 平均は小数第 1 位で丸まっていて、min ≤ median ≤ max・min ≤ mean ≤ max", () => {
    fc.assert(
      fc.property(fullDiceArb, (input) => {
        for (const s of summarizeBySides(input)) {
          expect(Math.round(s.mean * 10) / 10).toBe(s.mean);
          expect(s.min).toBeLessThanOrEqual(s.median);
          expect(s.median).toBeLessThanOrEqual(s.max);
          expect(s.min).toBeLessThanOrEqual(s.mean);
          expect(s.mean).toBeLessThanOrEqual(s.max);
        }
      }),
    );
  });

  it("性質: count の和は、2 個以上ある面のダイスの数に等しい", () => {
    fc.assert(
      fc.property(fullDiceArb, (input) => {
        const perSides = new Map<number, number>();
        for (const d of input) perSides.set(d.sides, (perSides.get(d.sides) ?? 0) + 1);
        const expected = [...perSides.values()].filter((c) => c >= 2).reduce((a, b) => a + b, 0);
        expect(summarizeBySides(input).reduce((sum, s) => sum + s.count, 0)).toBe(expected);
      }),
    );
  });

  it("性質: ダイスの並びを入れ替えても、面ごとの集計は同じ", () => {
    fc.assert(
      fc.property(fullDiceArb, (input) => {
        const reversed = [...input].reverse();
        const bySides = (rows: ReturnType<typeof summarizeBySides>) => [...rows].sort((a, b) => a.sides - b.sides);
        expect(bySides(summarizeBySides(reversed))).toEqual(bySides(summarizeBySides(input)));
      }),
    );
  });
});

describe("formatStat", () => {
  it("Given 整数 / When 書く / Then 小数を付けない", () => {
    expect(formatStat(3)).toBe("3");
    expect(formatStat(0)).toBe("0");
  });

  it("Given 小数 / When 書く / Then 小数第 1 位", () => {
    expect(formatStat(3.5)).toBe("3.5");
    expect(formatStat(4.3)).toBe("4.3");
  });
});
