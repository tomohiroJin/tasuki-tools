/**
 * あみだくじの接続の境界スキーマ（#735・設計 §6.2）。
 *
 * **このツールのコマンドはここにしか無い。** 他のツールのスキーマに含めないことが
 * 「あみだを動かせるのは amida の接続だけ」の仕組みそのものである。
 * **エラーコードは文言を持たない**（`scripts/audit-domain-error-shape.mjs`）。文言は `error-messages.ts`。
 */
import * as v from "valibot";
import { AMIDA_DOMAIN_ERROR_CODES } from "./errors.js";
import {
  DRAFT_ROW_ID_PATTERN,
  GUEST_ID_PATTERN,
  MAX_DESTINATION_LENGTH,
  MAX_DRAFT_ROWS,
  MAX_GUEST_NAME_LENGTH,
  MAX_GUESTS,
  MAX_LINES,
  MAX_MEMBER_ID_LENGTH,
  MAX_DRAFT_SEQ,
  MAX_EXCLUDED,
  MAX_ROW_COUNT,
} from "./limits.js";

/** 縦線・行き先の番号 */
const indexSchema = v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(MAX_LINES - 1));

/**
 * 用意の 1 行（名前 × 回数）。名前は打っている途中の字なので、空でもよい（空の名前は始めるときに拒む）。
 * **余計なフィールドは拒む**（`v.strictObject`）
 */
const draftRowSchema = v.strictObject({
  id: v.pipe(v.string(), v.regex(DRAFT_ROW_ID_PATTERN)),
  name: v.pipe(v.string(), v.maxLength(MAX_DESTINATION_LENGTH)),
  count: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(MAX_ROW_COUNT)),
});

/** **要素を調べる前に長さで落とす**（巨大な配列を走査させない）。同じ id が 2 つある用意は拒む */
const draftRowsSchema = v.pipe(
  v.array(v.unknown()),
  v.maxLength(MAX_DRAFT_ROWS),
  v.array(draftRowSchema),
  v.check((rows) => new Set(rows.map((r) => r.id)).size === rows.length, "row ids must be unique"),
);

/**
 * ゲスト（ルームにいない人・#786）。ID は `g-` で始まる形（参加者の ID と衝突しない）、名前は 1 字以上。
 * 名前の規約（正規化・同名）はサーバーが表示名の規約で適用する。**要素を調べる前に長さで落とす**。同じ id が 2 つある用意は拒む
 */
const draftGuestSchema = v.strictObject({
  id: v.pipe(v.string(), v.regex(GUEST_ID_PATTERN)),
  name: v.pipe(v.string(), v.minLength(1), v.maxLength(MAX_GUEST_NAME_LENGTH)),
});
const draftGuestsSchema = v.pipe(
  v.array(v.unknown()),
  v.maxLength(MAX_GUESTS),
  v.array(draftGuestSchema),
  v.check((guests) => new Set(guests.map((g) => g.id)).size === guests.length, "guest ids must be unique"),
);

/** 外した人。**要素を調べる前に長さで落とす** */
const excludedSchema = v.pipe(
  v.array(v.unknown()),
  v.maxLength(MAX_EXCLUDED),
  v.array(v.pipe(v.string(), v.minLength(1), v.maxLength(MAX_MEMBER_ID_LENGTH))),
);

// **余計なフィールドは拒む**（`v.strictObject`）。`docs/adr/0011` 決定 2 S3 の MUST。
export const AmidaCommandSchema = v.variant("command", [
  // 用意を丸ごと置き換える（回が進んでいる間はサーバーが捨てる）。行き先・割り振る人（外した人）・伏せる設定をまとめて運ぶ
  v.strictObject({
    command: v.literal("amida.draft"),
    /** 送り手が付ける通し番号。サーバーは、どの `amida.draft` にも同じ番号の返事（`amida.ack`）を、送った人へちょうど 1 つ返す */
    seq: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(MAX_DRAFT_SEQ)),
    rows: draftRowsSchema,
    excluded: excludedSchema,
    guests: draftGuestsSchema,
    hidden: v.boolean(),
  }),
  // 共有の用意から始める。運ぶのは、画面に出ていた用意の版だけ
  v.strictObject({
    command: v.literal("amida.start"),
    rev: v.pipe(v.number(), v.integer(), v.minValue(0)),
    /** 始める人の画面に出ていた、割り振る人の ID の並び。サーバーが導いた顔ぶれと集合で比べ、違えば始めない。**要素を調べる前に長さで落とす** */
    members: v.pipe(v.array(v.unknown()), v.maxLength(MAX_EXCLUDED), v.array(v.pipe(v.string(), v.minLength(1), v.maxLength(MAX_MEMBER_ID_LENGTH)))),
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
  /** 行き先の名前の並び。選ぶ段からどちらの設定でも来る（名前は用意の段で全員に届いており、秘密でない） */
  destinations: v.array(v.nullable(v.string())),
  /** τ（`slots[下の位置]` = 行き先の番号）。伏せない回だけ来る */
  slots: v.optional(v.array(v.number())),
  /** 開いた後だけ来る */
  result: v.optional(resultViewSchema),
});

const draftViewSchema = v.object({
  rows: v.array(v.object({ id: v.string(), name: v.string(), count: v.number() })),
  excluded: v.array(v.string()),
  guests: v.array(personSchema),
  hidden: v.boolean(),
  rev: v.number(),
  editedBy: v.nullable(personSchema),
});

/**
 * 用意の書き換え（`amida.draft`）への返事。**どの書き換えにも、送った人へちょうど 1 つ**（当てたとき・何も変わらなかったとき・拒んだとき）。
 * 画面はこれで「送った書き換えの返事待ち」を下ろす（中身の一致では見分けない）。
 * 拒んだときの理由は、別の失敗のフレーム（`error`）で来る（回が進んでいる間は黙って捨てるので、返事だけ来る）
 */
export const AmidaAckFrameSchema = v.object({
  type: v.literal("amida.ack"),
  seq: v.number(),
  outcome: v.picklist(["applied", "unchanged", "rejected"]),
});
export type AmidaAckFrame = v.InferOutput<typeof AmidaAckFrameSchema>;

export const AmidaFrameSchema = v.object({
  type: v.literal("amida"),
  round: v.nullable(roundViewSchema),
  /** あみだを開いている参加者（始める画面で割り振る人を選ぶため） */
  present: v.array(personSchema),
  /** 共有の用意。回が無い（用意の段の）ときだけ来る */
  draft: v.optional(draftViewSchema),
});
export type AmidaFrame = v.InferOutput<typeof AmidaFrameSchema>;

/** ドメインのコード ＋ 接続層の共通のコード（dice・checkin の共通部分と同じ並び） */
export const AMIDA_ERROR_CODES = [
  "INVALID_JSON",
  "INVALID_COMMAND",
  "NOT_IN_ROOM",
  "RATE_LIMITED",
  // 用意の書き換え（`amida.draft`）だけが当たる枠切れ。ほかのコマンドの `RATE_LIMITED` と分け、画面が「書き換えが捨てられた」と見分けて送った値を下ろす
  "AMIDA_DRAFT_RATE_LIMITED",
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
