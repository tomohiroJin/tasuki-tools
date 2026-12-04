import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  DICE_COLORS,
  DICE_SIDES,
  MAX_NOTATION_LENGTH,
  formatExpr,
  parseNotation,
  validateSpec,
  type RollSpec,
} from "../src/index.js";

const codeOf = (text: string): string | undefined => {
  const r = parseNotation(text);
  return r.isErr() ? r.error.code : undefined;
};

describe("parseNotation の例示", () => {
  it("2D6+1D4+2 を読む（色は先頭から割り当てる）", () => {
    const r = parseNotation("2D6+1D4+2");
    expect(r._unsafeUnwrap()).toEqual({
      terms: [
        { count: 2, sides: 6, color: "ruby" },
        { count: 1, sides: 4, color: "sapphire" },
      ],
      modifier: 2,
    });
  });

  it("D20 は 1D20・小文字と空白を区別しない", () => {
    expect(parseNotation("D20")._unsafeUnwrap().terms[0]).toMatchObject({ count: 1, sides: 20 });
    expect(formatExpr(parseNotation(" 2d6 + 1 D 4 - 3 ")._unsafeUnwrap())).toBe("2D6+1D4-3");
  });

  it("修正値は 1 つまで・負も読む", () => {
    expect(parseNotation("1D20-1")._unsafeUnwrap().modifier).toBe(-1);
    expect(parseNotation("1D20+0")._unsafeUnwrap().modifier).toBe(0);
  });

  it("修正値 0 は -0 にならず、式にも出ない（1D20-0・1D20+0）", () => {
    for (const text of ["1D20-0", "1D20+0"]) {
      const spec = parseNotation(text)._unsafeUnwrap();
      expect(Object.is(spec.modifier, 0)).toBe(true);
      expect(formatExpr(spec)).toBe("1D20");
    }
  });

  it("7 項目で色は先頭へ戻る", () => {
    const r = parseNotation("1D4+1D4+1D4+1D4+1D4+1D4+1D4")._unsafeUnwrap();
    expect(r.terms[6]?.color).toBe("ruby");
    expect(r.terms[5]?.color).toBe("clear");
  });

  it("上限ちょうど（5D100・10D6）は通る", () => {
    expect(codeOf("5D100")).toBeUndefined();
    expect(codeOf("10D6")).toBeUndefined();
    expect(codeOf("1D4+1D4+1D4+1D4+1D4+1D4+1D4+1D4+1D4+1D4")).toBeUndefined();
    expect(codeOf("2D6+999")).toBeUndefined();
  });

  it.each([
    ["0D6", "DICE_EMPTY"],
    ["2D7", "DICE_INVALID_SIDES"],
    ["11D6", "DICE_TOO_MANY"],
    ["6D100", "DICE_TOO_MANY"],
    ["1D4+1D4+1D4+1D4+1D4+1D4+1D4+1D4+1D4+1D4+1D4", "DICE_TOO_MANY"],
    ["2D6+1000", "DICE_INVALID_MODIFIER"],
    ["2D6-1000", "DICE_INVALID_MODIFIER"],
    ["2D6+3+4", "DICE_INVALID_NOTATION"],
    ["2D6++3", "DICE_INVALID_NOTATION"],
    ["3+2D6", "DICE_INVALID_NOTATION"],
    ["1e3D6", "DICE_INVALID_NOTATION"],
    ["-2D6", "DICE_INVALID_NOTATION"],
    ["D", "DICE_INVALID_NOTATION"],
    ["", "DICE_INVALID_NOTATION"],
    ["   ", "DICE_INVALID_NOTATION"],
    ["２Ｄ６", "DICE_INVALID_NOTATION"],
    ["2Ｄ6", "DICE_INVALID_NOTATION"],
    ["2D6+", "DICE_INVALID_NOTATION"],
    ["+2D6", "DICE_INVALID_NOTATION"],
    ["2D6+1D", "DICE_INVALID_NOTATION"],
    ["99999999999999999999D6", "DICE_INVALID_NOTATION"],
    ["2D6+99999999999999999999", "DICE_INVALID_NOTATION"],
    ["2D99999999999999999999", "DICE_INVALID_NOTATION"],
  ])("%j は %s", (text, code) => {
    expect(codeOf(text)).toBe(code);
  });

  it("MAX_NOTATION_LENGTH を超える文字列は読まずに拒む", () => {
    expect(codeOf("1D6".padEnd(MAX_NOTATION_LENGTH + 1, " "))).toBe("DICE_INVALID_NOTATION");
    expect(codeOf("1D6".padEnd(MAX_NOTATION_LENGTH, " "))).toBeUndefined();
  });
});

describe("parseNotation の性質", () => {
  const termArb = fc.record({
    count: fc.integer({ min: 1, max: 5 }),
    sides: fc.constantFrom(...DICE_SIDES),
    color: fc.constantFrom(...DICE_COLORS),
  });
  const specArb = fc.record({
    terms: fc.array(termArb, { minLength: 1, maxLength: 3 }),
    modifier: fc.integer({ min: -999, max: 999 }),
  });

  it("formatExpr の結果を読み戻すと、色を除いて元の式に戻る", () => {
    fc.assert(
      fc.property(specArb, (spec: RollSpec) => {
        fc.pre(validateSpec(spec).isOk());
        const back = parseNotation(formatExpr(spec))._unsafeUnwrap();
        const strip = (s: RollSpec) => ({
          modifier: s.modifier,
          terms: s.terms.map((t) => ({ count: t.count, sides: t.sides })),
        });
        expect(strip(back)).toEqual(strip(spec));
      }),
    );
  });

  it("任意の文字列で例外を投げず、通れば validateSpec も通る", () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 100 }), (text) => {
        const r = parseNotation(text);
        if (r.isOk()) expect(validateSpec(r.value).isOk()).toBe(true);
      }),
    );
    fc.assert(
      fc.property(fc.stringMatching(/^[0-9dD+\- ]{0,40}$/), (text) => {
        parseNotation(text);
      }),
    );
  });
});
