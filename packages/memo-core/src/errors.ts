/**
 * メモのエラーコード（#956）。
 *
 * **エラー値は判別子だけを持ち、文言を持たない**（`scripts/audit-domain-error-shape.mjs`）。
 */

export const MEMO_DOMAIN_ERROR_CODES = [
  "MEMO_EMPTY",
  "MEMO_KEYWORD_TOO_LONG",
  "MEMO_BODY_TOO_LONG",
  "MEMO_INVALID_CHARACTER",
  "MEMO_FULL",
  "MEMO_GONE",
  "MEMO_NESTING",
  "MEMO_PARENT_GONE",
] as const;

export type MemoDomainErrorCode = (typeof MEMO_DOMAIN_ERROR_CODES)[number];

export interface MemoError {
  readonly code: MemoDomainErrorCode;
}
