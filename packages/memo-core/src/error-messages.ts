import { MAX_BODY_LENGTH, MAX_ITEMS, MAX_KEYWORD_LENGTH } from "./limits.js";
import type { MemoErrorCode } from "./schemas.js";

/**
 * メモの接続へ返すエラーと、断った理由の文言（#956）。
 *
 * **画面に出す文なので、書体の常用の層（base）に収める**（`tests/error-messages.test.ts` が守る）。
 * 共通のコードは同期サーバーの正本（`apps/tasuki-sync/src/application/connection-errors.ts`）と同じ文にする。
 * 全コードの文言を `Record` で必須にして、コードを足したときの漏れを型で止める。
 */
const MEMO_ERROR_MESSAGES: Record<MemoErrorCode, string> = {
  INVALID_JSON: "JSON の形式が不正です",
  INVALID_COMMAND: "コマンドの形式が不正です",
  NOT_IN_ROOM: "ルームに参加していません",
  RATE_LIMITED: "しばらく待ってから操作してください",
  MESSAGE_TOO_LARGE: "メッセージが大きすぎます",
  INTERNAL_ERROR: "サーバー内部でエラーが発生しました",
  MEMO_EMPTY: "キーワードか内容を書いてください",
  MEMO_KEYWORD_TOO_LONG: `キーワードは ${MAX_KEYWORD_LENGTH} 字までです`,
  MEMO_BODY_TOO_LONG: `内容は ${MAX_BODY_LENGTH} 字までです`,
  MEMO_INVALID_CHARACTER: "使えない字が入っています",
  MEMO_FULL: `メモは ${MAX_ITEMS} 件までです`,
  MEMO_GONE: "そのメモはもうありません",
  MEMO_NESTING: "ぶら下げは一つ下までです",
  MEMO_PARENT_GONE: "下げる先がもうありません",
};

export function memoErrorMessageFor(code: MemoErrorCode): string {
  return MEMO_ERROR_MESSAGES[code];
}
