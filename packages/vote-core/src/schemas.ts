/**
 * 投票の接続の境界スキーマ（#573・設計 §5.2）。
 *
 * **このツールのコマンドはここにしか無い。** 他のツールのスキーマに含めないことが
 * 「投票を操作できるのは vote の接続だけ」の仕組みそのものである。
 * **エラーコードは文言を持たない**（`scripts/audit-domain-error-shape.mjs`）。文言は `error-messages.ts`。
 *
 * 文の上限は**受けた文の長さ（前後の空白を落とす前）**で、ドメインと同じ数を使う（agenda-core の `stepNameStr` と同じ。
 * 上限の数の正本を `limits.ts` の 1 か所に保つ）。空・個数の下限・重複・選び方の型はドメインが `VOTE_INVALID_*` で返す
 * （理由を画面に出すため。境界は大きさだけを止める）。
 */
import * as v from "valibot";
import { VOTE_DOMAIN_ERROR_CODES } from "./errors.js";
import {
  MAX_DOT_OPTIONS,
  MAX_DOTS,
  MAX_OPTION_KEY_LENGTH,
  MAX_OPTION_LENGTH,
  MAX_OPTIONS,
  MAX_QUESTION_LENGTH,
} from "./limits.js";
import { VISIBILITIES } from "./types.js";

/** 投票の番号（1 から） */
const seqNum = v.pipe(v.number(), v.integer(), v.minValue(1));

/** 並び。**要素を調べる前に長さで落とす**（巨大な配列を走査させない。dice-core の `termsSchema` と同じ） */
const boundedArray = <T extends v.GenericSchema>(item: T, max: number) =>
  v.pipe(v.array(v.unknown()), v.maxLength(max), v.array(item));

// 型（持ち票かどうか）で違う上限は、境界では大きいほうを通す。型ごとの上限はドメインが理由を付けて拒む
/** 1 人の選び方の長さ: 複数選択は候補の数まで、持ち票は票の数まで */
const MAX_CHOICES = Math.max(MAX_OPTIONS, MAX_DOTS);

const questionStr = v.pipe(v.string(), v.maxLength(MAX_QUESTION_LENGTH));
const optionStr = v.pipe(v.string(), v.maxLength(MAX_OPTION_LENGTH));
const optionKey = v.nullable(v.pipe(v.string(), v.maxLength(MAX_OPTION_KEY_LENGTH)));
const choiceNum = v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(MAX_DOT_OPTIONS - 1));

// **余計なフィールドは拒む**（`v.strictObject`）。`docs/adr/0011` 決定 2 S3 の MUST。
// 参加者の ID・名前は wire から受けない（接続 ID から名簿で引く）。
export const VoteCommandSchema = v.variant("command", [
  v.strictObject({
    command: v.literal("vote.open"),
    question: questionStr,
    options: boundedArray(optionStr, MAX_DOT_OPTIONS),
    multiple: v.boolean(),
    visibility: v.picklist(VISIBILITIES),
    dots: v.optional(v.number()),
    optionKeys: v.optional(boundedArray(optionKey, MAX_DOT_OPTIONS)),
  }),
  v.strictObject({ command: v.literal("vote.cast"), seq: seqNum, choices: boundedArray(choiceNum, MAX_CHOICES) }),
  v.strictObject({ command: v.literal("vote.close"), seq: seqNum }),
  v.strictObject({ command: v.literal("vote.applyOrder"), seq: seqNum }),
]);
export type VoteCommand = v.InferOutput<typeof VoteCommandSchema>;

// 受けるフレームは**非 strict**（サーバーが項目を足しても古い web がフレームごと捨てない）。
const voterViewSchema = v.object({ id: v.string(), name: v.string(), voted: v.boolean() });

const tallyViewSchema = v.object({
  count: v.number(),
  names: v.optional(v.array(v.string())),
  voters: v.optional(v.array(v.object({ name: v.string(), count: v.number() }))),
});

const pollViewSchema = v.object({
  seq: v.number(),
  question: v.string(),
  options: v.array(v.string()),
  multiple: v.boolean(),
  dots: v.optional(v.number()),
  visibility: v.picklist(VISIBILITIES),
  openedByName: v.string(),
  status: v.picklist(["open", "closed"]),
  voters: v.array(voterViewSchema),
  votedCount: v.number(),
  voterCount: v.number(),
  yourChoices: v.nullable(v.array(v.number())),
  result: v.optional(v.object({ ballots: v.number(), tallies: v.array(tallyViewSchema) })),
  canApply: v.optional(v.boolean()),
  applied: v.optional(v.boolean()),
  skipped: v.optional(boundedArray(choiceNum, MAX_DOT_OPTIONS)),
});

const VoteViewSchema = v.object({ you: v.string(), poll: v.nullable(pollViewSchema) });

export const VoteFrameSchema = v.object({ type: v.literal("vote"), state: VoteViewSchema });

/** ドメインのコード ＋ 接続層の共通のコード（checkin・dice の共通部分と同じ並び） */
export const VOTE_ERROR_CODES = [
  "INVALID_JSON",
  "INVALID_COMMAND",
  "NOT_IN_ROOM",
  "RATE_LIMITED",
  "MESSAGE_TOO_LARGE",
  "INTERNAL_ERROR",
  ...VOTE_DOMAIN_ERROR_CODES,
] as const;
export type VoteErrorCode = (typeof VOTE_ERROR_CODES)[number];

export const VoteErrorFrameSchema = v.object({
  type: v.literal("error"),
  code: v.picklist(VOTE_ERROR_CODES),
  message: v.string(),
});
