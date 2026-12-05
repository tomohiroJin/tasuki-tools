/**
 * ダイスのエラーコード（#725）。
 *
 * **エラー値は判別子だけを持ち、文言を持たない**（`scripts/audit-domain-error-shape.mjs`）。
 */

export const DICE_DOMAIN_ERROR_CODES = [
  "DICE_INVALID_NOTATION",
  "DICE_EMPTY",
  "DICE_TOO_MANY",
  "DICE_INVALID_SIDES",
  "DICE_INVALID_COLOR",
  "DICE_INVALID_MODIFIER",
  "DICE_STILL_ROLLING",
  "DICE_INVALID_RANDOM",
  "ROLL_NOT_FOUND",
  "ROLL_NOT_YOURS",
] as const;

export type DiceDomainErrorCode = (typeof DICE_DOMAIN_ERROR_CODES)[number];

export interface DiceError<C extends DiceDomainErrorCode = DiceDomainErrorCode> {
  readonly code: C;
}
