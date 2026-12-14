import { MAX_DESTINATION_LENGTH, MAX_LINES, MIN_LINES } from "./limits.js";
import type { AmidaErrorCode } from "./schemas.js";

/**
 * あみだくじの接続へ返すエラーの文言（#735）。
 *
 * **画面に出す文なので、短く平易に・一般的な常用の字にとどめる。**
 * 共通のコードは同期サーバーの正本（`apps/tasuki-sync/src/application/connection-errors.ts`）と同じ文にする。
 * 全コードの文言を `Record` で必須にして、コードを足したときの漏れを型で止める。
 */
const AMIDA_ERROR_MESSAGES: Record<AmidaErrorCode, string> = {
  INVALID_JSON: "JSON の形式が不正です",
  INVALID_COMMAND: "コマンドの形式が不正です",
  NOT_IN_ROOM: "ルームに参加していません",
  RATE_LIMITED: "しばらく待ってから操作してください",
  MESSAGE_TOO_LARGE: "メッセージが大きすぎます",
  INTERNAL_ERROR: "サーバー内部でエラーが発生しました",
  AMIDA_NO_DESTINATIONS: "行き先を 1 つ以上入れてください",
  AMIDA_INVALID_DESTINATION: `行き先は 1 字以上 ${MAX_DESTINATION_LENGTH} 字までで入れてください`,
  AMIDA_TOO_FEW_LINES: `行き先と割り振る人は、多い方を ${MIN_LINES} 以上にしてください`,
  AMIDA_TOO_MANY_LINES: `行き先と割り振る人は、それぞれ ${MAX_LINES} までです`,
  AMIDA_NO_MEMBERS: "割り振る人を 1 人以上選んでください",
  AMIDA_DUPLICATE_MEMBER: "同じ人が 2 回選ばれています",
  AMIDA_MEMBER_NOT_PRESENT: "あみだを開いていない人は選べません",
  AMIDA_DRAFT_CHANGED: "始める前に、ほかの人が用意を変えました。内容を見てから、もう一度押してください",
  AMIDA_INVALID_DRAFT: "用意の内容が正しくありません",
  AMIDA_ALREADY_PICKING: "選んでいる途中のあみだがあります",
  AMIDA_NO_ROUND: "あみだが始まっていません",
  AMIDA_NOT_PICKING: "もう選べません",
  AMIDA_NOT_MEMBER: "割り振る人だけが選べます",
  AMIDA_LINE_OUT_OF_RANGE: "ここは選べません",
  AMIDA_LINE_TAKEN: "ここはもう選ばれています",
  AMIDA_QUOTA_REACHED: "選べる数に達しています",
  AMIDA_NOT_YOUR_LINE: "自分が選んだところだけ外せます",
  AMIDA_NOT_REVEALED: "結果が出てから入れ替えられます",
  AMIDA_STILL_REVEALING: "たどり終わるまで待ってください",
  AMIDA_SAME_SLOT: "別々の 2 行を選んでください",
  AMIDA_INVALID_RANDOM: "くじを引けませんでした。もう一度試してください",
};

export function amidaErrorMessageFor(code: AmidaErrorCode): string {
  return AMIDA_ERROR_MESSAGES[code];
}
