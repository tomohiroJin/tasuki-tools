/**
 * 進行タイマーの接続の境界スキーマ（#429）。
 *
 * **進行タイマーのコマンドはここにしか無い。** 他のツールのスキーマに含めないことが
 * 「進行タイマーを操作できるのは agenda の接続だけ」の仕組みそのものである。
 * **エラーコードは文言を持たない**（`scripts/audit-domain-error-shape.mjs`）。文言は `error-messages.ts`。
 */
import * as v from "valibot";
import { AGENDA_DOMAIN_ERROR_CODES } from "./errors.js";
import { hasControlChars } from "./text.js";
import {
  EXTEND_MINUTES,
  MAX_ITEMS,
  MAX_PARKING_RAW_TEXT,
  MAX_PLANNED_STEPS,
  MAX_ROUNDS,
  MAX_SCENARIO_TITLE,
  MAX_STEP_NAME,
  MAX_TOTAL_SEC,
  MIN_ROUNDS,
  STEP_SEC_GRANULARITY,
  STEP_SEC_MAX,
  STEP_SEC_MIN,
} from "./limits.js";
import { plannedStepCount, scenarioTotalSec } from "./scenario.js";

const stepNameStr = v.pipe(
  v.string(),
  v.maxLength(MAX_STEP_NAME),
  v.check((s) => s.trim().length > 0, "step name must not be blank"),
  v.check((s) => !hasControlChars(s), "step name must not contain control characters"),
);

// 会の名前は空を許す
const scenarioTitleStr = v.pipe(
  v.string(),
  v.maxLength(MAX_SCENARIO_TITLE),
  v.check((s) => !hasControlChars(s), "title must not contain control characters"),
);

const timeoutBehavior = v.picklist(["wait", "advance"]);

const StepInputSchema = v.strictObject({
  name: stepNameStr,
  durationSec: v.pipe(
    v.number(),
    v.integer(),
    v.minValue(STEP_SEC_MIN),
    v.maxValue(STEP_SEC_MAX),
    v.check((n) => n % STEP_SEC_GRANULARITY === 0, "durationSec must be a multiple of the granularity"),
  ),
  onTimeout: timeoutBehavior,
});

export const ScenarioInputSchema = v.pipe(
  v.strictObject({
    title: scenarioTitleStr,
    steps: v.pipe(v.array(StepInputSchema), v.minLength(1), v.maxLength(MAX_ITEMS)),
    rounds: v.optional(v.pipe(v.number(), v.integer(), v.minValue(MIN_ROUNDS), v.maxValue(MAX_ROUNDS))),
  }),
  // 合計と区切りの数は回数を掛けた展開後で見る（回数が無いと数えられないのでオブジェクト全体で検査する）
  v.check((input) => scenarioTotalSec(input) <= MAX_TOTAL_SEC, "total duration too long"),
  v.check((input) => plannedStepCount(input) <= MAX_PLANNED_STEPS, "too many steps after expansion"),
);

const stepIdStr = v.pipe(v.string(), v.minLength(1), v.maxLength(16));

/** 進みの通番（`agenda.undo`・`agenda.back`・`agenda.next` が運ぶ）。0 以上の安全な整数。進むたびに 1 増えるので上限は数の限界で足りる */
const advanceSeqNum = v.pipe(v.number(), v.safeInteger(), v.minValue(0));

// **余計なフィールドは拒む**（`v.strictObject`）。`docs/adr/0011` 決定 2 S3 の MUST。
export const AgendaCommandSchema = v.variant("command", [
  v.strictObject({ command: v.literal("agenda.scenario.set"), scenario: ScenarioInputSchema }),
  v.strictObject({ command: v.literal("agenda.start") }),
  // `seq` は押した時点の進みの通番（#833）。省略できるのは、古い画面（通番を知らない）の「次へ」を受けるため。省略時は `stepId` だけで判断する
  v.strictObject({ command: v.literal("agenda.next"), stepId: stepIdStr, seq: v.optional(advanceSeqNum) }),
  v.strictObject({ command: v.literal("agenda.pause") }),
  v.strictObject({ command: v.literal("agenda.resume") }),
  v.strictObject({
    command: v.literal("agenda.extend"),
    stepId: stepIdStr,
    minutes: v.picklist(EXTEND_MINUTES),
  }),
  v.strictObject({ command: v.literal("agenda.skip"), stepId: stepIdStr, skipped: v.boolean() }),
  v.strictObject({ command: v.literal("agenda.reset") }),
  // 直前の進み（次へ・自動で次へ・終了）の取り消し。`toId` は進んだ先のステップ ID（終了は null）、`seq` はその進みの通番。
  // どちらかが合わなければサーバーが何もしない（#771）
  v.strictObject({ command: v.literal("agenda.undo"), toId: v.nullable(stepIdStr), seq: advanceSeqNum }),
  // 済んだステップへ戻る。`toId` は戻り先のステップ ID、`seq` は押した時点の進みの通番（合わなければサーバーが何もしない。#771）
  v.strictObject({ command: v.literal("agenda.back"), toId: stepIdStr, seq: advanceSeqNum }),
  // 「あとで話す」置き場（#942）。字の規則（空・長さ・制御文字・件数）は理由つきで断るためにドメインが見る。ここは生の字の長さだけ
  v.strictObject({ command: v.literal("agenda.parking.add"), text: v.pipe(v.string(), v.maxLength(MAX_PARKING_RAW_TEXT)) }),
  v.strictObject({ command: v.literal("agenda.parking.remove"), id: stepIdStr }),
  v.strictObject({ command: v.literal("agenda.sync") }),
]);
export type AgendaCommand = v.InferOutput<typeof AgendaCommandSchema>;

/**
 * フレームの時間切れの振る舞いは**開いた文字列**で受ける（最終レビュー M-2・ADR 0027）。新しいサーバーが振る舞いを
 * 足しても、古い web がフレームごと捨てて盤が止まらないように。知らない値は「押すまで待つ」として読む
 * （画面が勝手に進めたり鳴らしたりしない側へ倒す）。コマンドとシナリオの入力は列挙のまま。
 */
const frameTimeoutBehavior = v.pipe(
  v.string(),
  v.transform((s): "wait" | "advance" => (s === "advance" ? "advance" : "wait")),
);

// 受けるフレームは**非 strict**（サーバーが項目を足しても古い web がフレームごと捨てない）。
const stepViewSchema = v.object({
  id: v.string(),
  round: v.optional(v.number(), 1),
  name: v.string(),
  durationSec: v.number(),
  onTimeout: frameTimeoutBehavior,
  skipped: v.boolean(),
  extensionSec: v.number(),
  spentMs: v.nullable(v.number()),
});

const AgendaViewSchema = v.object({
  phase: v.picklist(["idle", "running", "paused", "finished"]),
  title: v.string(),
  rounds: v.optional(v.number(), 1),
  steps: v.array(stepViewSchema),
  currentId: v.nullable(v.string()),
  runElapsedMs: v.number(),
  stepTimerMs: v.number(),
  stepSpentMs: v.number(),
  // 取り消せる進みが無い・古いサーバー（項目が無い）は null として読む（#771。`rounds` と同じ読み方）
  undo: v.optional(v.nullable(v.object({ toId: v.nullable(v.string()), seq: v.number(), remainingMs: v.number() })), null),
  // 古いサーバー（項目が無い）は 0 として読む（#771）
  advanceSeq: v.optional(v.number(), 0),
  // 古いサーバー（項目が無い）は置き場が空として読む（#942）
  parking: v.optional(v.array(v.object({ id: v.string(), text: v.string() })), []),
});

export const AgendaFrameSchema = v.object({
  type: v.literal("agenda"),
  state: AgendaViewSchema,
});

/** ドメインのコード ＋ 接続層の共通のコード（ルーレットの共通部分と同じ並び） */
export const AGENDA_ERROR_CODES = [
  "INVALID_JSON",
  "INVALID_COMMAND",
  "NOT_IN_ROOM",
  "RATE_LIMITED",
  "MESSAGE_TOO_LARGE",
  "INTERNAL_ERROR",
  ...AGENDA_DOMAIN_ERROR_CODES,
] as const;
export type AgendaErrorCode = (typeof AGENDA_ERROR_CODES)[number];

export const AgendaErrorFrameSchema = v.object({
  type: v.literal("error"),
  code: v.picklist(AGENDA_ERROR_CODES),
  message: v.string(),
});
