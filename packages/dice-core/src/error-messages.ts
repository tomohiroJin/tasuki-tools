import { MAX_MODIFIER_ABS } from "./limits.js";
import type { DiceErrorCode } from "./schemas.js";

/**
 * ダイスの接続へ返すエラーの文言（#725）。
 *
 * **画面に出す文なので、短く平易に・一般的な常用の字にとどめる。**
 * 共通のコードは同期サーバーの正本（`apps/tasuki-sync/src/application/connection-errors.ts`）と同じ文にする。
 * 全コードの文言を `Record` で必須にして、コードを足したときの漏れを型で止める。
 */
const DICE_ERROR_MESSAGES: Record<DiceErrorCode, string> = {
  INVALID_JSON: "JSON の形式が不正です",
  INVALID_COMMAND: "コマンドの形式が不正です",
  NOT_IN_ROOM: "ルームに参加していません",
  RATE_LIMITED: "しばらく待ってから操作してください",
  MESSAGE_TOO_LARGE: "メッセージが大きすぎます",
  INTERNAL_ERROR: "サーバー内部でエラーが発生しました",
  DICE_INVALID_NOTATION: "ダイスの式が読めません",
  DICE_EMPTY: "振るダイスを選んでください",
  DICE_TOO_MANY: "ダイスが多すぎます",
  DICE_INVALID_SIDES: "このダイスは使えません",
  DICE_INVALID_COLOR: "このダイスのいろは使えません",
  DICE_INVALID_MODIFIER: `足す数・引く数は ${MAX_MODIFIER_ABS} までです`,
  DICE_STILL_ROLLING: "前のダイスが止まるまで待ってください",
  DICE_INVALID_RANDOM: "ダイスを振れませんでした。もう一度試してください",
  ROLL_NOT_FOUND: "この振りは見つかりません",
  ROLL_NOT_YOURS: "自分の振りだけ見せられます",
};

export function diceErrorMessageFor(code: DiceErrorCode): string {
  return DICE_ERROR_MESSAGES[code];
}
