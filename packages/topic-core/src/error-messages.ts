import { MAX_LIST_ITEMS, MAX_LIST_TITLE } from "./limits.js";
import type { TopicErrorCode } from "./schemas.js";
import type { ListRejectReason } from "./topic-list.js";

/**
 * お題の接続へ返すエラーの文言(#91)。
 *
 * **お題ツールが画面に出す文なので、書体の常用の層（base）に収める**
 * （`apps/topic-web/tests/copy-fits-font-base.test.ts` が守る）。PR 1 では「timer に同じコードが
 * あるものは timer と同じ文にする」としていたが、timer の `RATE_LIMITED` / `AI_UNLOCK_FAILED` は
 * base 層に無い字を含むので、#91 PR 2 で揃えるのをやめた。timer の `AI_UNLOCK_FAILED` は #91 PR 3 で
 * 解錠の経路ごと消えた。`RATE_LIMITED` は timer に残る（`room.join` の枠など）が、文は揃えない。
 * 接続層のコード（`INVALID_JSON` / `INVALID_COMMAND` / `MESSAGE_TOO_LARGE` / `INTERNAL_ERROR`）は、
 * 同期サーバーの正本（`apps/tasuki-sync/src/application/connection-errors.ts`）と同じ文にする。
 * topic-core は `@tasuki/*` に依存しないので正本を取り込めない。**一致は
 * `apps/tasuki-sync/test/connection-error-text-sources.test.ts` が守る**（#362）。
 */
const TOPIC_ERROR_MESSAGES: Record<TopicErrorCode, string> = {
  INVALID_JSON: "JSON の形式が不正です",
  INVALID_COMMAND: "コマンドの形式が不正です",
  NOT_IN_ROOM: "ルームに参加していません",
  RATE_LIMITED: "続けて失敗しました。しばらく待ってから再試行してください。",
  AI_UNLOCK_FAILED: "合言葉が正しくありません。",
  GENERATION_COOLDOWN: "しばらく待ってから、もう一度作ってください。",
  // 送るときは理由ごとの文（`topicListRejectMessageFor`）に差し替える
  TOPIC_LIST_REJECTED: "話題を直せませんでした。題を変えて、もう一度送ってください。",
  MESSAGE_TOO_LARGE: "メッセージが大きすぎます",
  INTERNAL_ERROR: "サーバー内部でエラーが発生しました",
};

export function topicErrorMessageFor(code: TopicErrorCode): string {
  return TOPIC_ERROR_MESSAGES[code];
}

/** 一覧に足せなかった理由の文（#448）。理由と次の一手を書く。書体の常用の層に収める。 */
const LIST_REJECT_MESSAGES: Record<ListRejectReason, string> = {
  blank: "話題を書いてください。",
  "too-long": `話題は ${MAX_LIST_TITLE} 字までです。短くしてください。`,
  control: "使えない文字が入っています。消してから送ってください。",
  duplicate: "同じ話題がもう一覧にあります。別の題にしてください。",
  full: `一覧は ${MAX_LIST_ITEMS} 件までです。どれかを消してから足してください。`,
};

export function topicListRejectMessageFor(reason: ListRejectReason): string {
  return LIST_REJECT_MESSAGES[reason];
}
