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

/** 1 件の `id`（`m-<番号>`）。長さだけを見る（有無はサーバーの一覧が決める） */
const memoId = v.pipe(v.string(), v.maxLength(32));
/** 区切り（お題の話題の `id`。null はルーム全体）。長さだけを見る（有無はサーバーのお題の一覧が決める） */
const topicId = v.nullable(v.pipe(v.string(), v.maxLength(32)));
const keywordField = v.pipe(v.string(), v.maxLength(MAX_RAW_KEYWORD_LENGTH));
const bodyField = v.pipe(v.string(), v.maxLength(MAX_RAW_BODY_LENGTH));

// **余計なフィールドは拒む**（`v.strictObject`）。`docs/adr/0011` 決定 2 S3 の MUST。
// 書いた人・時刻は wire から受けない（名簿と壁時計から付ける）。
export const MemoCommandSchema = v.variant("command", [
  v.strictObject({
    command: v.literal("memo.add"),
    seq: seqNum,
    keyword: keywordField,
    body: bodyField,
    // この 1 件の子にする（省くか null は親なし）
    parentId: v.optional(v.nullable(memoId)),
    // 足す先の区切り（省くか null はルーム全体。親を指した時は親の区切り）
    topicId: v.optional(topicId),
  }),
  v.strictObject({ command: v.literal("memo.edit"), seq: seqNum, id: memoId, keyword: keywordField, body: bodyField }),
  v.strictObject({ command: v.literal("memo.remove"), seq: seqNum, id: memoId }),
  v.strictObject({ command: v.literal("memo.restore"), seq: seqNum, id: memoId }),
  // `id` を、親 `parentId`（null は親なし）の中の `afterId`（null は先頭）の後ろへ。位置では指さない
  v.strictObject({
    command: v.literal("memo.move"),
    seq: seqNum,
    id: memoId,
    parentId: v.nullable(memoId),
    afterId: v.nullable(memoId),
    topicId,
  }),
  // 並べ直すと戻すは、区切りの中だけ
  v.strictObject({ command: v.literal("memo.sort"), seq: seqNum, by: v.picklist(["time", "keyword"]), topicId }),
  v.strictObject({ command: v.literal("memo.unsort"), seq: seqNum, topicId }),
  // 直し始めた（`id`）・終えた（null）の知らせ。返事は返さないので、通し番号を持たない
  v.strictObject({ command: v.literal("memo.editing"), id: v.nullable(memoId) }),
]);
export type MemoCommand = v.InferOutput<typeof MemoCommandSchema>;

/**
 * 直す・消す・戻す・動かす・並べ直すが通ったときの返事（`id` は持たない。画面は送った番号で分かる）。
 * `unchanged` は、並べ直す・戻すで並びが変わらなかった時
 */
const DONE_OUTCOMES = ["saved", "removed", "restored", "moved", "sorted", "unsorted", "unchanged"] as const;

/** 断った理由のコード */
const REJECTED_OUTCOMES = [...MEMO_DOMAIN_ERROR_CODES, "RATE_LIMITED", "NOT_IN_ROOM"] as const;
export type MemoRejectedOutcome = (typeof REJECTED_OUTCOMES)[number];

/** 返事の中身: 足せた（`added`）・直せた・消せた・戻せた・動かせた・並べ直せた・戻した・断った理由のコード */
export const MEMO_ACK_OUTCOMES = ["added", ...DONE_OUTCOMES, ...REJECTED_OUTCOMES] as const;
export type MemoAckOutcome = (typeof MEMO_ACK_OUTCOMES)[number];

// 受けるフレームは**非 strict**（サーバーが項目を足しても古い web がフレームごと捨てない）。
const itemSchema = v.object({
  id: v.string(),
  keyword: v.string(),
  body: v.string(),
  at: v.number(),
  by: v.string(),
  parentId: v.nullable(v.string()),
  topicId: v.nullable(v.string()),
});

export const MemoFrameSchema = v.object({
  type: v.literal("memo"),
  state: v.object({ items: v.array(itemSchema), unsortable: v.array(v.nullable(v.string())) }),
});

/**
 * ほかの人が動かした・並べ直した・直前の並びに戻した知らせ。**だれが・何を、を 1 つのフレームで送る**
 * （画面は配った一覧の差から推し量らない・#784）。送り主の接続には返事があるので送らない。参加者 ID は持たない。
 */
export const MemoNoticeFrameSchema = v.object({
  type: v.literal("memo.notice"),
  name: v.string(),
  action: v.picklist(["move", "time", "keyword", "unsort"]),
  // 並べ直した・戻した区切り。任意（古い同期サーバーの知らせには無い）。動かした知らせには付けない
  topicId: v.optional(topicId),
});
export type MemoNotice = v.InferOutput<typeof MemoNoticeFrameSchema>;

/**
 * お題の話題が消えて、その話題の 1 件がルーム全体へ移った知らせ。**件数だけ**を持つ（だれが消したかは言わない）。
 * 画面は配った一覧の差から推し量らない（#784）
 */
export const MemoReleasedFrameSchema = v.object({
  type: v.literal("memo.released"),
  count: v.pipe(v.number(), v.safeInteger(), v.minValue(1)),
});
export type MemoReleased = v.InferOutput<typeof MemoReleasedFrameSchema>;

/** 編集中の 1 人（どの 1 件を・いまの表示名）。参加者 ID は配らない */
const editorSchema = v.object({ id: v.string(), name: v.string() });
export type MemoEditor = v.InferOutput<typeof editorSchema>;

/** 編集中の知らせ。**受け手ごと**に、自分の分を除いて送る。一覧（`memo`）とは別のフレーム */
export const MemoEditingFrameSchema = v.object({ type: v.literal("memo.editing"), editors: v.array(editorSchema) });

/**
 * コマンドへの返事。**足せた返事だけが、足した 1 件の `id` を持つ**（画面は、自分が足した分を `id` で見分ける。
 * 表示名はルームの中で重なりうる）。
 */
export const MemoAckFrameSchema = v.variant("outcome", [
  v.object({ type: v.literal("memo.ack"), seq: v.number(), outcome: v.literal("added"), id: v.string() }),
  v.object({ type: v.literal("memo.ack"), seq: v.number(), outcome: v.picklist(DONE_OUTCOMES) }),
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
