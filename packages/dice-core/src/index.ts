export {
  LOG_LIMIT,
  LOG_VIEW_LIMIT,
  MAX_MODIFIER_ABS,
  MAX_NOTATION_LENGTH,
  MAX_PHYSICAL_DICE,
  MAX_STAGE_DICE,
  MAX_ROLL_ID_LENGTH,
  MAX_ROLL_NAME,
  MAX_TERMS,
} from "./limits.js";
export { AUTO_COLOR, DEFAULT_ROLL_POWER, DICE_COLORS, DICE_SIDES, ROLL_POWERS, TERM_COLORS } from "./types.js";
export type { DiceColor, DiceSides, RollPower, RollSpec, Term, TermColor } from "./types.js";
export { DICE_DOMAIN_ERROR_CODES } from "./errors.js";
export type { DiceDomainErrorCode, DiceError } from "./errors.js";
export { assignDiceColors, formatExpr, physicalCountOf, rollDurationMs, validateSpec } from "./spec.js";
export { parseNotation } from "./notation.js";
export { INITIAL_DICE_STATE, clear, reveal, roll } from "./dice.js";
export type { DiceState, Roll, RolledDie } from "./dice.js";
export { toView } from "./projection.js";
export { formatStat, summarizeBySides } from "./summary.js";
export type { SidesSummary } from "./summary.js";
export { cutInKindOf } from "./cut-in.js";
export type { DiceCutInKind } from "./cut-in.js";
export type { DieView, DiceView, RollView } from "./projection.js";
export { DICE_ERROR_CODES, DiceCommandSchema, DiceErrorFrameSchema, DiceFrameSchema } from "./schemas.js";
export type { DiceCommand, DiceErrorCode } from "./schemas.js";
export { diceErrorMessageFor } from "./error-messages.js";
