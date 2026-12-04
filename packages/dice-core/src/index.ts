export {
  LOG_LIMIT,
  MAX_MODIFIER_ABS,
  MAX_NOTATION_LENGTH,
  MAX_PHYSICAL_DICE,
  MAX_TERMS,
} from "./limits.js";
export { DICE_COLORS, DICE_SIDES } from "./types.js";
export type { DiceColor, DiceSides, RollSpec, Term } from "./types.js";
export { DICE_DOMAIN_ERROR_CODES } from "./errors.js";
export type { DiceDomainErrorCode, DiceError } from "./errors.js";
export { formatExpr, physicalCountOf, rollDurationMs, validateSpec } from "./spec.js";
export { parseNotation } from "./notation.js";
