/**
 * 投票のエラーコード（#573・設計 §5.2）。
 *
 * **エラー値は判別子だけを持ち、文言を持たない**（`scripts/audit-domain-error-shape.mjs`）。
 */

export const VOTE_DOMAIN_ERROR_CODES = [
  "VOTE_ALREADY_OPEN",
  "VOTE_NO_POLL",
  "VOTE_CLOSED",
  "VOTE_INVALID_QUESTION",
  "VOTE_INVALID_OPTIONS",
  "VOTE_INVALID_CHOICES",
  "VOTE_INVALID_DOTS",
  "VOTE_INVALID_DOT_OPTIONS",
  "VOTE_INVALID_OPTION_KEYS",
  "VOTE_CANNOT_APPLY",
] as const;

export type VoteDomainErrorCode = (typeof VOTE_DOMAIN_ERROR_CODES)[number];

export interface VoteError<C extends VoteDomainErrorCode = VoteDomainErrorCode> {
  readonly code: C;
}
