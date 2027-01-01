/**
 * メモの接続の境界スキーマ（#956・設計 §4）。
 *
 * **このツールのコマンドはここにしか無い。** 他のツールのスキーマに含めないことが
 * 「メモへ書けるのは memo の接続だけ」の仕組みそのものである。
 * **エラーコードは文言を持たない**（`scripts/audit-domain-error-shape.mjs`）。文言は `error-messages.ts`。
 *
 * 文字の上限は、ドメインの 2 倍まで境界で通す。少し超えた 1 件はドメインが理由（`MEMO_*_TOO_LONG`）を返し、
 * 返事（`memo.ack`）に載せられる。それを超える大きさは境界で落とす。
 */
import * as v from "valibot";
import { MEMO_DOMAIN_ERROR_CODES } from "./errors.js";
import { MAX_BODY_LENGTH, MAX_KEYWORD_LENGTH } from "./limits.js";

/** 境界で受ける生の長さの上限 */
export const MAX_RAW_KEYWORD_LENGTH = MAX_KEYWORD_LENGTH * 2;
export const MAX_RAW_BODY_LENGTH = MAX_BODY_LENGTH * 2;

/** 画面が付ける通し番号。返事（`memo.ack`）を当てる相手を決める */
const seqNum = v.pipe(v.number(), v.safeInteger(), v.minValue(0));

// **余計なフィールドは拒む**（`v.strictObject`）。`docs/adr/0011` 決定 2 S3 の MUST。
// 書いた人・時刻は wire から受けない（名簿と壁時計から付ける）。
export const MemoCommandSchema = v.variant("command", [
  v.strictObject({
    command: v.literal("memo.add"),
    seq: seqNum,
    keyword: v.pipe(v.string(), v.maxLength(MAX_RAW_KEYWORD_LENGTH)),
    body: v.pipe(v.string(), v.maxLength(MAX_RAW_BODY_LENGTH)),
  }),
]);
export type MemoCommand = v.InferOutput<typeof MemoCommandSchema>;

/** 足せなかった理由のコード */
const REJECTED_OUTCOMES = [...MEMO_DOMAIN_ERROR_CODES, "RATE_LIMITED", "NOT_IN_ROOM"] as const;
export type MemoRejectedOutcome = (typeof REJECTED_OUTCOMES)[number];

/** 返事の中身: 足せた（`added`）か、断った理由のコード */
export const MEMO_ACK_OUTCOMES = ["added", ...REJECTED_OUTCOMES] as const;
export type MemoAckOutcome = (typeof MEMO_ACK_OUTCOMES)[number];

// 受けるフレームは**非 strict**（サーバーが項目を足しても古い web がフレームごと捨てない）。
const itemSchema = v.object({ id: v.string(), keyword: v.string(), body: v.string(), at: v.number(), by: v.string() });

export const MemoFrameSchema = v.object({ type: v.literal("memo"), state: v.object({ items: v.array(itemSchema) }) });

/**
 * 足すコマンドへの返事。**足せた返事だけが、足した 1 件の `id` を持つ**（画面は、自分が足した分を `id` で見分ける。
 * 表示名はルームの中で重なりうる）。
 */
export const MemoAckFrameSchema = v.variant("outcome", [
  v.object({ type: v.literal("memo.ack"), seq: v.number(), outcome: v.literal("added"), id: v.string() }),
  v.object({ type: v.literal("memo.ack"), seq: v.number(), outcome: v.picklist(REJECTED_OUTCOMES) }),
]);
export type MemoAckFrame = v.InferOutput<typeof MemoAckFrameSchema>;

/** ドメインのコード ＋ 接続層の共通のコード */
export const MEMO_ERROR_CODES = [
  "INVALID_JSON",
  "INVALID_COMMAND",
  "NOT_IN_ROOM",
  "RATE_LIMITED",
  "MESSAGE_TOO_LARGE",
  "INTERNAL_ERROR",
  ...MEMO_DOMAIN_ERROR_CODES,
] as const;
export type MemoErrorCode = (typeof MEMO_ERROR_CODES)[number];

export const MemoErrorFrameSchema = v.object({
  type: v.literal("error"),
  code: v.picklist(MEMO_ERROR_CODES),
  message: v.string(),
});
