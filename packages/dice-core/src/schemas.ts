/**
 * ダイスの接続の境界スキーマ（#725）。
 *
 * **このツールのコマンドはここにしか無い。** 他のツールのスキーマに含めないことが
 * 「ダイスを振れるのは dice の接続だけ」の仕組みそのものである。
 * **エラーコードは文言を持たない**（`scripts/audit-domain-error-shape.mjs`）。文言は `error-messages.ts`。
 */
import * as v from "valibot";
import { DICE_DOMAIN_ERROR_CODES } from "./errors.js";
import { MAX_MODIFIER_ABS, MAX_PHYSICAL_DICE, MAX_ROLL_ID_LENGTH, MAX_ROLL_NAME, MAX_TERMS } from "./limits.js";
import { DICE_COLORS, DICE_SIDES, ROLL_POWERS, TERM_COLORS } from "./types.js";

const termSchema = v.strictObject({
  count: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(MAX_PHYSICAL_DICE)),
  sides: v.picklist(DICE_SIDES),
  /** 色の名前か、おまかせ（`auto`）。受けるコマンドだけがおまかせを取る（配られるダイスは具体的な色） */
  color: v.picklist(TERM_COLORS),
});

/** 項の並び。**要素を調べる前に長さで落とす**（巨大な配列を走査させない） */
const termsSchema = v.pipe(
  v.array(v.unknown()),
  v.minLength(1),
  v.maxLength(MAX_TERMS),
  v.array(termSchema),
);

// **余計なフィールドは拒む**（`v.strictObject`）。`docs/adr/0011` 決定 2 S3 の MUST。
export const DiceCommandSchema = v.variant("command", [
  v.strictObject({
    command: v.literal("dice.roll"),
    terms: termsSchema,
    modifier: v.pipe(v.number(), v.integer(), v.minValue(-MAX_MODIFIER_ABS), v.maxValue(MAX_MODIFIER_ABS)),
    secret: v.boolean(),
    /** 転がりの強さ。無ければふつう */
    power: v.optional(v.picklist(ROLL_POWERS)),
    /** 振ったパターンの名前。長さはコードポイントで数える。文字の整え（表示名と同じ規則）はサーバーが行う */
    name: v.optional(v.pipe(v.string(), v.check((s) => [...s].length <= MAX_ROLL_NAME))),
  }),
  v.strictObject({
    command: v.literal("dice.reveal"),
    rollId: v.pipe(v.string(), v.minLength(1), v.maxLength(MAX_ROLL_ID_LENGTH)),
  }),
  /** ログのリセット（#909）。引数は無い。参加者の誰でも送れる */
  v.strictObject({ command: v.literal("dice.clear") }),
]);
export type DiceCommand = v.InferOutput<typeof DiceCommandSchema>;

// 受けるフレームは**非 strict**（サーバーが項目を足しても古い web がフレームごと捨てない）。
// `value`・`total` は伏せた振りでは来ないので任意。
const dieViewSchema = v.object({
  sides: v.picklist(DICE_SIDES),
  color: v.picklist(DICE_COLORS),
  value: v.optional(v.number()),
});

const rollViewSchema = v.object({
  id: v.string(),
  by: v.object({ id: v.string(), name: v.string() }),
  expr: v.string(),
  /** 名前の無い振り・伏せた振り・古いサーバーの枠には無い */
  name: v.optional(v.string()),
  dice: v.array(dieViewSchema),
  modifier: v.number(),
  total: v.optional(v.number()),
  secret: v.boolean(),
  revealed: v.boolean(),
  /** 古いサーバーの枠には無い */
  power: v.optional(v.picklist(ROLL_POWERS)),
  durationMs: v.number(),
  elapsedMs: v.number(),
});

const DiceViewSchema = v.object({
  you: v.string(),
  rolls: v.array(rollViewSchema),
});

export const DiceFrameSchema = v.object({
  type: v.literal("dice"),
  state: DiceViewSchema,
});

/** ドメインのコード ＋ 接続層の共通のコード（checkin の共通部分と同じ並び） */
export const DICE_ERROR_CODES = [
  "INVALID_JSON",
  "INVALID_COMMAND",
  "NOT_IN_ROOM",
  "RATE_LIMITED",
  "MESSAGE_TOO_LARGE",
  "INTERNAL_ERROR",
  ...DICE_DOMAIN_ERROR_CODES,
] as const;
export type DiceErrorCode = (typeof DICE_ERROR_CODES)[number];

export const DiceErrorFrameSchema = v.object({
  type: v.literal("error"),
  code: v.picklist(DICE_ERROR_CODES),
  message: v.string(),
});
