/**
 * お題の接続の境界スキーマ(#91・原則 IV)。
 *
 * **お題のコマンドはここにしか無い。** ハブ・timer・poker のスキーマに含めないことが、
 * 「お題を変えられるのはお題ツールの接続だけ」(spec T4)の仕組みそのものである。
 * 共通の処理(`handlers.ts`)にツール別の可否判定を戻さない(#95 S5b で撤去済み)。
 *
 * **エラーコードは文言を持たない**(`scripts/audit-domain-error-shape.mjs`)。
 * 文言は同じパッケージの `error-messages.ts` が持つ。
 */
import * as v from "valibot";
import {
  CATEGORIES,
  DIFFICULTIES,
  LANGUAGES,
  MAX_AI_UNLOCK_KEY,
  MAX_LIST_ADD_LINES,
  MAX_LIST_ID_LENGTH,
  MAX_LIST_ITEMS,
  MAX_LIST_RAW_TITLE,
  MAX_LIST_VOTES,
  MAX_TOPIC_BODY,
  MAX_TOPIC_TITLE,
} from "./limits.js";

/**
 * 空白だけのタイトルを拒む(見出しが空の札が全員の画面に出る)。
 *
 * `validate.ts` へ export する(AI 由来の下書きの検証で同じ制約を使い回すため)。
 * **`index.ts` からは公開しない**(`scripts/audit-*` の公開契約の検査が
 * 「自分しか使わない公開記号」を数える)。
 */
export const titleStr = v.pipe(
  v.string(),
  v.maxLength(MAX_TOPIC_TITLE),
  v.check((s) => s.trim().length > 0, "title must not be blank"),
);
export const bodyStr = v.pipe(v.string(), v.maxLength(MAX_TOPIC_BODY));

export const TopicSchema = v.object({
  title: titleStr,
  body: bodyStr,
  source: v.picklist(["manual", "ai", "fallback"]),
});

const TopicListItemSchema = v.pipe(
  v.object({ id: v.string(), title: v.string(), votes: v.nullable(v.number()), raised: v.boolean() }),
  v.readonly(),
);

const TopicListSchema = v.object({
  items: v.pipe(v.array(TopicListItemSchema), v.readonly()),
  nextId: v.number(),
});

export const TopicStateSchema = v.object({
  topic: v.nullable(TopicSchema),
  generating: v.boolean(),
  degraded: v.boolean(),
  aiUnlocked: v.boolean(),
  // **`list` の無いフレームは空の一覧として読む**（新しい画面 × 古いサーバー）。古い画面は読み飛ばす。
  list: v.optional(v.pipe(TopicListSchema, v.readonly()), () => ({ items: [], nextId: 1 })),
});

export const TopicFrameSchema = v.object({
  type: v.literal("topic"),
  state: TopicStateSchema,
});

const listRejectReason = v.picklist(["blank", "too-long", "control", "duplicate", "full", "changed"]);

/**
 * 一覧の受け取り（#448）。送った接続にだけ返す。`add` は足せなかった行、
 * `edit` は直せたか（`reason` が null）・拒んだ理由。
 */
export const TopicListReceiptSchema = v.variant("op", [
  v.object({
    type: v.literal("topic.list.receipt"),
    op: v.literal("add"),
    rejected: v.array(v.object({ title: v.string(), reason: listRejectReason })),
  }),
  v.object({
    type: v.literal("topic.list.receipt"),
    op: v.literal("edit"),
    id: v.string(),
    reason: v.nullable(listRejectReason),
  }),
]);

const listId = v.pipe(v.string(), v.minLength(1), v.maxLength(MAX_LIST_ID_LENGTH));
/** 一覧の 1 行。長さだけを境界で見る（40 字などの規則は行ごとにドメインが見る）。 */
const listLine = v.pipe(v.string(), v.maxLength(MAX_LIST_RAW_TITLE));

// **余計なフィールドは拒む**（`v.strictObject`）。`docs/adr/0011` 決定 2 S3 の MUST
// 「未知 type・余剰フィールド・サイズ超過は即拒否」。poker と `room.check` は既に揃えてある
// （`packages/room-core/src/wire.ts` の注釈）。`v.object` は未知キーを黙って落として通す。
export const TopicCommandSchema = v.variant("command", [
  v.strictObject({ command: v.literal("topic.set"), title: titleStr, body: bodyStr }),
  v.strictObject({ command: v.literal("topic.clear") }),
  v.strictObject({
    command: v.literal("topic.generate"),
    mode: v.picklist(["ai", "fallback"]),
    // `docs/adr/0012` D10 の列挙検証。**ここを `v.string()` に戻すと、プロンプトへ
    // 任意の文字列が届く**(2026-08-13 に持ち出し経路が本番で成立した入口)。
    language: v.picklist(LANGUAGES),
    difficulty: v.picklist(DIFFICULTIES),
    // 種類も同じ列挙検証を通す（#634。プロンプトの選択に使い、値は埋め込まない）。
    // **省いたら TDD として読む** —— 種類を足す前の画面（配布の切り替えの間に開いたままのタブ）は
    // 種類を送らないので、拒むと「定型から選ぶ」が読み込み直すまで失敗し続ける。
    category: v.optional(v.picklist(CATEGORIES), "tdd"),
  }),
  v.strictObject({
    command: v.literal("ai.unlock"),
    // 空文字は合言葉として無効(かつての timer-core の AiUnlockCommand と同じ。あちらは #91 PR 3 で撤去)。
    key: v.pipe(v.string(), v.minLength(1), v.maxLength(MAX_AI_UNLOCK_KEY)),
  }),
  v.pipe(
    v.strictObject({
      command: v.literal("topic.list.add"),
      titles: v.pipe(v.array(listLine), v.minLength(1), v.maxLength(MAX_LIST_ADD_LINES)),
      // 入れる位置。省けば末尾（範囲の外はドメインが端に丸める）
      atIndex: v.optional(v.pipe(v.number(), v.integer())),
      // 行ごとの票数（消した話題を戻すときに添える・#423）。`titles` と同じ長さ・同じ並び
      votes: v.optional(
        v.pipe(v.array(v.nullable(v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(MAX_LIST_VOTES)))), v.maxLength(MAX_LIST_ADD_LINES)),
      ),
    }),
    v.check((c) => c.votes === undefined || c.votes.length === c.titles.length, "票数は行と同じ数だけ添える"),
  ),
  // `from` は直し始めた時の題（ほかの人の直しを黙って上書きしない）
  v.strictObject({ command: v.literal("topic.list.edit"), id: listId, title: listLine, from: listLine }),
  v.strictObject({ command: v.literal("topic.list.remove"), id: listId }),
  v.strictObject({ command: v.literal("topic.list.move"), id: listId, toIndex: v.pipe(v.number(), v.integer()) }),
  // `ids` は押した人に見えていた話題（同時に足された話題は消さない）
  v.strictObject({
    command: v.literal("topic.list.clear"),
    ids: v.pipe(v.array(listId), v.minLength(1), v.maxLength(MAX_LIST_ITEMS)),
  }),
  v.strictObject({ command: v.literal("topic.list.raise"), id: listId }),
]);
export type TopicCommand = v.InferOutput<typeof TopicCommandSchema>;

export const TOPIC_ERROR_CODES = [
  "INVALID_JSON",
  "INVALID_COMMAND",
  "NOT_IN_ROOM",
  "RATE_LIMITED",
  "AI_UNLOCK_FAILED",
  "GENERATION_COOLDOWN",
  "MESSAGE_TOO_LARGE",
  // 接続層(ws-adapter.ts)がハンドラの同期例外・reject を隔離した結果を伝えるコード。
  // 文言は同期サーバーの正本(connection-errors.ts)と同じにする(error-messages.ts・#362)。
  "INTERNAL_ERROR",
] as const;
const TopicErrorCodeSchema = v.picklist(TOPIC_ERROR_CODES);
export type TopicErrorCode = (typeof TOPIC_ERROR_CODES)[number];

export const TopicErrorFrameSchema = v.object({
  type: v.literal("error"),
  code: TopicErrorCodeSchema,
  message: v.string(),
});
