import { describe, expect, it } from "vitest";
import {
  DICE_COLORS,
  DICE_SIDES,
  MAX_MODIFIER_ABS,
  MAX_PHYSICAL_DICE,
  MAX_STAGE_DICE,
  MAX_TERMS,
  formatExpr,
  physicalCountOf,
  rollDurationMs,
  validateSpec,
  type DiceColor,
  type DiceSides,
  type RollSpec,
} from "../src/index.js";

const term = (count: number, sides: DiceSides, color: DiceColor = "ruby") => ({
  count,
  sides,
  color,
});

const specOf = (terms: RollSpec["terms"], modifier = 0): RollSpec => ({ terms, modifier });

const codeOf = (spec: unknown): string | undefined => {
  const r = validateSpec(spec as RollSpec);
  return r.isErr() ? r.error.code : undefined;
};

describe("上限の値", () => {
  it("設計どおりの値である", () => {
    expect(MAX_PHYSICAL_DICE).toBe(10);
    expect(MAX_TERMS).toBe(10);
    expect(MAX_MODIFIER_ABS).toBe(999);
    expect(MAX_STAGE_DICE).toBe(20);
  });
});

describe("physicalCountOf", () => {
  it("D100 の 1 個は 2 個と数える", () => {
    expect(physicalCountOf(specOf([term(1, 100)]))).toBe(2);
    expect(physicalCountOf(specOf([term(2, 6), term(3, 100)]))).toBe(8);
  });
  it("項が無ければ 0", () => {
    expect(physicalCountOf(specOf([]))).toBe(0);
  });
});

describe("formatExpr", () => {
  it("項を + でつなぎ、正の修正値は +K", () => {
    expect(formatExpr(specOf([term(2, 6), term(1, 4)], 2))).toBe("2D6+1D4+2");
  });
  it("負の修正値は -K", () => {
    expect(formatExpr(specOf([term(1, 20)], -1))).toBe("1D20-1");
  });
  it("修正値 0 は書かない・色は出さない", () => {
    expect(formatExpr(specOf([term(3, 8, "emerald")]))).toBe("3D8");
  });
});

describe("rollDurationMs", () => {
  it("1900 + 150 × min(個数, 8)", () => {
    expect(rollDurationMs(1)).toBe(2050);
    expect(rollDurationMs(2)).toBe(2200);
    expect(rollDurationMs(8)).toBe(3100);
  });
  it("8 個を超えても伸びない（上限は 3100ms）", () => {
    expect(rollDurationMs(9)).toBe(3100);
    expect(rollDurationMs(10)).toBe(3100);
    expect(rollDurationMs(40)).toBe(3100);
  });
  it("8 個までは個数で単調に増え、その先は同じ。どれも整数である", () => {
    for (let n = 1; n < 8; n++) expect(rollDurationMs(n + 1)).toBeGreaterThan(rollDurationMs(n));
    for (let n = 8; n < 20; n++) expect(rollDurationMs(n + 1)).toBe(rollDurationMs(n));
    for (let n = 1; n <= 20; n++) expect(Number.isInteger(rollDurationMs(n))).toBe(true);
  });
});

describe("validateSpec", () => {
  it("正しい式は通す（同じ値を返す）", () => {
    const spec = specOf([term(2, 6), term(1, 100, "clear")], -3);
    const r = validateSpec(spec);
    expect(r.isOk()).toBe(true);
    expect(r._unsafeUnwrap()).toEqual(spec);
  });

  it("上限ちょうど（10D6・5D100・10 項・修正値 ±999）は通す", () => {
    expect(codeOf(specOf([term(10, 6)]))).toBeUndefined();
    expect(codeOf(specOf([term(5, 100)]))).toBeUndefined();
    expect(codeOf(specOf(Array.from({ length: 10 }, () => term(1, 6))))).toBeUndefined();
    expect(codeOf(specOf([term(1, 6)], 999))).toBeUndefined();
    expect(codeOf(specOf([term(1, 6)], -999))).toBeUndefined();
  });

  it("1 個超えは DICE_TOO_MANY", () => {
    expect(codeOf(specOf([term(11, 6)]))).toBe("DICE_TOO_MANY");
    expect(codeOf(specOf([term(6, 100)]))).toBe("DICE_TOO_MANY");
    expect(codeOf(specOf([term(5, 100), term(1, 4)]))).toBe("DICE_TOO_MANY");
    expect(codeOf(specOf(Array.from({ length: 11 }, () => term(1, 6))))).toBe("DICE_TOO_MANY");
  });

  it("項が無い・個数 0 は DICE_EMPTY", () => {
    expect(codeOf(specOf([]))).toBe("DICE_EMPTY");
    expect(codeOf(specOf([term(0, 6)]))).toBe("DICE_EMPTY");
  });

  it("個数が整数でない・負は拒む", () => {
    expect(codeOf(specOf([term(1.5, 6)]))).toBe("DICE_EMPTY");
    expect(codeOf(specOf([term(-1, 6)]))).toBe("DICE_EMPTY");
    expect(codeOf(specOf([term(Number.NaN, 6)]))).toBe("DICE_EMPTY");
    expect(codeOf(specOf([term(Number.POSITIVE_INFINITY, 6)]))).toBe("DICE_EMPTY");
  });

  it("面が一覧に無ければ DICE_INVALID_SIDES", () => {
    expect(codeOf(specOf([{ count: 1, sides: 7 as DiceSides, color: "ruby" }]))).toBe(
      "DICE_INVALID_SIDES",
    );
    expect(codeOf(specOf([{ count: 1, sides: "6" as unknown as DiceSides, color: "ruby" }]))).toBe(
      "DICE_INVALID_SIDES",
    );
  });

  it("色が一覧に無ければ DICE_INVALID_COLOR", () => {
    expect(codeOf(specOf([{ count: 1, sides: 6, color: "pink" as DiceColor }]))).toBe(
      "DICE_INVALID_COLOR",
    );
  });

  it("修正値が範囲外・整数でなければ DICE_INVALID_MODIFIER", () => {
    expect(codeOf(specOf([term(1, 6)], 1000))).toBe("DICE_INVALID_MODIFIER");
    expect(codeOf(specOf([term(1, 6)], -1000))).toBe("DICE_INVALID_MODIFIER");
    expect(codeOf(specOf([term(1, 6)], 1.5))).toBe("DICE_INVALID_MODIFIER");
    expect(codeOf(specOf([term(1, 6)], Number.NaN))).toBe("DICE_INVALID_MODIFIER");
    expect(codeOf(specOf([term(1, 6)], "3" as unknown as number))).toBe("DICE_INVALID_MODIFIER");
  });

  it("形が壊れた値でも例外を投げない", () => {
    expect(codeOf(null)).toBe("DICE_EMPTY");
    expect(codeOf({})).toBe("DICE_EMPTY");
    expect(codeOf({ terms: "x", modifier: 0 })).toBe("DICE_EMPTY");
    expect(codeOf({ terms: [null], modifier: 0 })).toBe("DICE_EMPTY");
  });

  it("DICE_SIDES と DICE_COLORS を正本の値で持つ", () => {
    expect([...DICE_SIDES]).toEqual([4, 6, 8, 10, 12, 20, 100]);
    expect([...DICE_COLORS]).toEqual(["ruby", "sapphire", "emerald", "amethyst", "amber", "clear"]);
  });
});
