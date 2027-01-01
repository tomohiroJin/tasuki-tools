/**
 * ログに出す語彙の定義。**`publicText` の主たる呼び出し場所**（ADR 0012 D1）。
 *
 * 呼び出し側（handlers・delegation 等）がここの定数を引くことで、抜け道が
 * 事前に列挙できる語彙へ収まる。新しい語彙を足すときはここへ足す。
 *
 * **唯一の場所ではない。** 例外の `name`（`Error` / `TypeError` 等）は事前に
 * 列挙できないため、`server.ts` と `adapters/ws/error-log.ts` でも許可マーカー付きで
 * `publicText` を呼ぶ（`log-safe.ts` の docstring と
 * `scripts/audit-log-hygiene.mjs` の ALLOWED_FILES を参照）。
 */
import type { AcceptedProtocol } from "../tool-id.js";
import { publicText, type LogSafe } from "./log-safe.js";

/** AI 生成をスキップした理由（`AiLimiter.tryAcquire` の `reason` と 1 対 1）。 */
export const AI_SKIP_REASONS = {
  concurrent: publicText("concurrent"), // log-hygiene:allow 語彙定義
  cooldown: publicText("cooldown"), // log-hygiene:allow 語彙定義
  daily: publicText("daily"), // log-hygiene:allow 語彙定義
} as const satisfies Record<string, LogSafe>;

/**
 * AI 生成が失敗した理由の分類。自由文（例外メッセージ）は載せない。
 *
 * `ProviderFailureReason`（`ports/server-topic-provider.ts`）と 1 対 1。
 * `outputTooLarge` / `processError` は 2026-08-13 のレビューで追加。実際の
 * 失敗理由を洗い出したところ「出力サイズ超過」と「claude -p の非 0 終了」が
 * timeout/invalid/spawnFailed のどれとも異なる固有の失敗モードだったため、
 * `other` へ潰さず区別できるようにした。
 */
export const AI_FAILURE_REASONS = {
  timeout: publicText("timeout"), // log-hygiene:allow 語彙定義
  invalid: publicText("invalid"), // log-hygiene:allow 語彙定義
  spawnFailed: publicText("spawn-failed"), // log-hygiene:allow 語彙定義
  outputTooLarge: publicText("output-too-large"), // log-hygiene:allow 語彙定義
  processError: publicText("process-error"), // log-hygiene:allow 語彙定義
  other: publicText("other"), // log-hygiene:allow 語彙定義
} as const satisfies Record<string, LogSafe>;

/**
 * WebSocket 接続を拒否した理由（#103 敵対的レビュー P-2）。
 * 入場の門（`adapters/ws/connection-gate.ts` の `admit`）が拒否する経路（クライアント鍵なし・
 * Origin 不許可・許可リストに無いツール宣言（`tool`。#95 S5c・#249））と
 * 1 対 1。本番構成でこれらが無言のままだと、Caddy 側の X-Forwarded-For 転送が
 * 壊れて利用者全員が入れなくなっても journal からは気づけない
 * （クライアント鍵なし・Origin 不許可は再レビューが実測）。
 */
export const CONN_REJECT_REASONS = {
  clientAddress: publicText("client-address"), // log-hygiene:allow 語彙定義
  origin: publicText("origin"), // log-hygiene:allow 語彙定義
  tool: publicText("tool"), // log-hygiene:allow 語彙定義
} as const satisfies Record<string, LogSafe>;

/**
 * 例外の名前のうち、例外を介さずに出す必要があるもの（#364）。
 *
 * roulette の乱数源の契約違反は、かつてドメインが `RangeError` を投げ、接続層が
 * `on-message-error name=RangeError` を残していた。ドメインが `Result` を返すようになった後も
 * **同じ行を残す**ため、ハンドラがこの語彙で同じ名前を出す（`roulette-handlers.ts`）。
 * #382 以降、`INVALID_RANDOM` は監視を 1 本で拾うための `roulette-random-violation reason=invalid-random` と
 * 合わせて **error が 2 行**になる（`RANDOM_VIOLATION_REASONS`）。
 */
export const ERROR_NAMES = {
  rangeError: publicText("RangeError"), // log-hygiene:allow 語彙定義
} as const satisfies Record<string, LogSafe>;

/**
 * ルーレットの乱数源が契約を破った理由（#382）。`roulette-random-violation` の `reason` に載せる。
 *
 * `INVALID_RANDOM`（`randomInt` の範囲外）は例外だった頃の行（`on-message-error name=RangeError`）を
 * 保ち（`ERROR_NAMES`）、監視が 1 本で拾えるようこの行も足す。`INVALID_SETTLE`（`randomSettle` の範囲外）は
 * 元から行が無かったため、この行だけで残す。自由文・例外メッセージ・乱数源の返した値は載せない。
 */
export const RANDOM_VIOLATION_REASONS = {
  invalidRandom: publicText("invalid-random"), // log-hygiene:allow 語彙定義
  invalidSettle: publicText("invalid-settle"), // log-hygiene:allow 語彙定義
} as const satisfies Record<string, LogSafe>;

/**
 * `on-message-error` に添える、どの接続の失敗かを示す名前（`protocol` 項目。#381）。
 * 受け口の表（`ws-adapter.ts` の `buildChannels`。生テキストの道具は `ws/raw-tools.ts`）の鍵と 1 対 1 の固定の語彙で、自由文は載せない。
 * 項目は手で足す（`publicText` の呼び出しは行ごとに許可マーカーが要るので、一覧から生成しない）。
 * 鍵の網羅は `AcceptedProtocol`（`tool-id.ts` の `TOOL_IDS` から導かれる）の型の制約が要求するので、
 * 道具を足して語彙を足し忘れると型検査が落ちる。並びは `hub` → `TOOL_IDS` の順。
 */
export const PROTOCOL_LOG_NAMES = {
  hub: publicText("hub"), // log-hygiene:allow 語彙定義
  timer: publicText("timer"), // log-hygiene:allow 語彙定義
  poker: publicText("poker"), // log-hygiene:allow 語彙定義
  topic: publicText("topic"), // log-hygiene:allow 語彙定義
  roulette: publicText("roulette"), // log-hygiene:allow 語彙定義
  agenda: publicText("agenda"), // log-hygiene:allow 語彙定義
  checkin: publicText("checkin"), // log-hygiene:allow 語彙定義
  track: publicText("track"), // log-hygiene:allow 語彙定義
  dice: publicText("dice"), // log-hygiene:allow 語彙定義
  vote: publicText("vote"), // log-hygiene:allow 語彙定義
  amida: publicText("amida"), // log-hygiene:allow 語彙定義
  memo: publicText("memo"), // log-hygiene:allow 語彙定義
} as const satisfies Record<AcceptedProtocol, LogSafe>;
