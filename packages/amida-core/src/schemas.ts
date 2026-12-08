/**
 * あみだくじの接続の境界スキーマ（#735・設計 §6.2）。
 *
 * **このツールのコマンドはここにしか無い。** 他のツールのスキーマに含めないことが
 * 「あみだを動かせるのは amida の接続だけ」の仕組みそのものである。
 * **エラーコードは文言を持たない**（`scripts/audit-domain-error-shape.mjs`）。文言は `error-messages.ts`。
 */
import * as v from "valibot";
import { AMIDA_DOMAIN_ERROR_CODES } from "./errors.js";
import { MAX_DESTINATION_LENGTH, MAX_LINES, MAX_MEMBER_ID_LENGTH, MAX_MEMBERS_PER_ROUND } from "./limits.js";

/** 縦線・行き先の番号 */
const indexSchema = v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(MAX_LINES - 1));

/** **要素を調べる前に長さで落とす**（巨大な配列を走査させない） */
const destinationsSchema = v.pipe(
  v.array(v.unknown()),
  v.minLength(1),
  v.maxLength(MAX_LINES),
  v.array(v.pipe(v.string(), v.maxLength(MAX_DESTINATION_LENGTH))),
);

const memberIdsSchema = v.pipe(
  v.array(v.unknown()),
  v.minLength(1),
  v.maxLength(MAX_MEMBERS_PER_ROUND),
  v.array(v.pipe(v.string(), v.minLength(1), v.maxLength(MAX_MEMBER_ID_LENGTH))),
);

// **余計なフィールドは拒む**（`v.strictObject`）。`docs/adr/0011` 決定 2 S3 の MUST。
export const AmidaCommandSchema = v.variant("command", [
  v.strictObject({
    command: v.literal("amida.start"),
    destinations: destinationsSchema,
    memberIds: memberIdsSchema,
    hidden: v.boolean(),
  }),
  v.strictObject({ command: v.literal("amida.claim"), line: indexSchema }),
  v.strictObject({ command: v.literal("amida.unclaim"), line: indexSchema }),
  v.strictObject({ command: v.literal("amida.fill") }),
  v.strictObject({ command: v.literal("amida.swap"), a: indexSchema, b: indexSchema }),
  v.strictObject({ command: v.literal("amida.reset") }),
]);
export type AmidaCommand = v.InferOutput<typeof AmidaCommandSchema>;

// 受けるフレームは**非 strict**（サーバーが項目を足しても古い web がフレームごと捨てない）。
const personSchema = v.object({ id: v.string(), name: v.string() });

const ladderViewSchema = v.object({
  rungs: v.array(v.object({ row: v.number(), left: v.number() })),
  rows: v.number(),
});

const resultViewSchema = v.object({
  permutation: v.array(v.number()),
  slots: v.array(v.number()),
  owners: v.array(v.string()),
  drawnOwners: v.array(v.string()),
  durationMs: v.number(),
  elapsedMs: v.number(),
});

const roundViewSchema = v.object({
  seq: v.number(),
  phase: v.picklist(["picking", "revealed"]),
  hidden: v.boolean(),
  lineCount: v.number(),
  quota: v.number(),
  members: v.array(personSchema),
  lines: v.array(v.object({ owner: v.nullable(v.string()) })),
  startedBy: personSchema,
  /** 横線。選ぶ段から来る */
  ladder: ladderViewSchema,
  /** 伏せていて選ぶ段のときは来ない */
  destinations: v.optional(v.array(v.nullable(v.string()))),
  /** 開いた後だけ来る */
  result: v.optional(resultViewSchema),
});

export const AmidaFrameSchema = v.object({
  type: v.literal("amida"),
  round: v.nullable(roundViewSchema),
  /** あみだを開いている参加者（始める画面で割り振る人を選ぶため） */
  present: v.array(personSchema),
});
export type AmidaFrame = v.InferOutput<typeof AmidaFrameSchema>;

/** ドメインのコード ＋ 接続層の共通のコード（dice・checkin の共通部分と同じ並び） */
export const AMIDA_ERROR_CODES = [
  "INVALID_JSON",
  "INVALID_COMMAND",
  "NOT_IN_ROOM",
  "RATE_LIMITED",
  "MESSAGE_TOO_LARGE",
  "INTERNAL_ERROR",
  ...AMIDA_DOMAIN_ERROR_CODES,
] as const;
export type AmidaErrorCode = (typeof AMIDA_ERROR_CODES)[number];

export const AmidaErrorFrameSchema = v.object({
  type: v.literal("error"),
  code: v.picklist(AMIDA_ERROR_CODES),
  message: v.string(),
});
