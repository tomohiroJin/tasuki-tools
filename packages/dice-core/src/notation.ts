/**
 * ダイスの記法（`2D6+1D4+2`）の読み取り（#725）。
 *
 * 大文字・小文字と空白は区別しない。全角は受けない。
 */

import { err, type Result } from "neverthrow";
import type { DiceError } from "./errors.js";
import { MAX_NOTATION_LENGTH } from "./limits.js";
import { validateSpec } from "./spec.js";
import { DICE_COLORS, type DiceSides, type RollSpec } from "./types.js";

const TERM = "[0-9]*D[0-9]+";
/** 項を `+` でつなぎ、末尾に修正値を 1 つまで。 */
const NOTATION = new RegExp(`^(${TERM}(?:\\+${TERM})*)([+-][0-9]+)?$`);

const invalid = (): Result<RollSpec, DiceError> => err({ code: "DICE_INVALID_NOTATION" });

/** 記法の文字列を読む。例外は投げない。 */
export function parseNotation(text: string): Result<RollSpec, DiceError> {
  if (text.length > MAX_NOTATION_LENGTH) return invalid();

  const compact = text.replace(/[ \t\r\n]+/g, "").toUpperCase();
  const m = NOTATION.exec(compact);
  if (m === null) return invalid();

  const terms: RollSpec["terms"][number][] = [];
  for (const [i, part] of (m[1] ?? "").split("+").entries()) {
    const [countText = "", sidesText = ""] = part.split("D");
    const count = countText === "" ? 1 : Number(countText);
    const sides = Number(sidesText);
    if (!Number.isSafeInteger(count) || !Number.isSafeInteger(sides)) return invalid();
    terms.push({
      count,
      sides: sides as DiceSides,
      color: DICE_COLORS[i % DICE_COLORS.length] ?? "ruby",
    });
  }

  let modifier = 0;
  if (m[2] !== undefined) {
    modifier = Number(m[2]);
    if (!Number.isSafeInteger(modifier)) return invalid();
    // -0 を 0 に正す。
    if (modifier === 0) modifier = 0;
  }

  return validateSpec({ terms, modifier });
}
