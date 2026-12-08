/**
 * あみだくじのエラーコード（#735）。
 *
 * **エラー値は判別子だけを持ち、文言を持たない**（`scripts/audit-domain-error-shape.mjs`）。文言は `error-messages.ts`。
 */

export const AMIDA_DOMAIN_ERROR_CODES = [
  "AMIDA_NO_DESTINATIONS",
  "AMIDA_INVALID_DESTINATION",
  "AMIDA_TOO_FEW_LINES",
  "AMIDA_TOO_MANY_LINES",
  "AMIDA_NO_MEMBERS",
  "AMIDA_DUPLICATE_MEMBER",
  "AMIDA_MEMBER_NOT_PRESENT",
  "AMIDA_ALREADY_PICKING",
  "AMIDA_NO_ROUND",
  "AMIDA_NOT_PICKING",
  "AMIDA_NOT_MEMBER",
  "AMIDA_LINE_OUT_OF_RANGE",
  "AMIDA_LINE_TAKEN",
  "AMIDA_QUOTA_REACHED",
  "AMIDA_NOT_YOUR_LINE",
  "AMIDA_NOT_REVEALED",
  "AMIDA_STILL_REVEALING",
  "AMIDA_SAME_SLOT",
  "AMIDA_INVALID_RANDOM",
] as const;

export type AmidaDomainErrorCode = (typeof AMIDA_DOMAIN_ERROR_CODES)[number];

export interface AmidaError<C extends AmidaDomainErrorCode = AmidaDomainErrorCode> {
  readonly code: C;
}
