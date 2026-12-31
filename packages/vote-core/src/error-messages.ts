import { MAX_DOT_OPTIONS, MAX_DOTS, MAX_OPTION_LENGTH, MAX_OPTIONS, MAX_QUESTION_LENGTH, MIN_OPTIONS } from "./limits.js";
import type { VoteErrorCode } from "./schemas.js";

/**
 * 投票の接続へ返すエラーの文言（#573）。
 *
 * **画面に出す文なので、書体の常用の層（base）に収める**（`tests/error-messages.test.ts` が守る）。
 * 共通のコードは同期サーバーの正本（`apps/tasuki-sync/src/application/connection-errors.ts`）と同じ文にする。
 * 全コードの文言を `Record` で必須にして、コードを足したときの漏れを型で止める。
 */
const VOTE_ERROR_MESSAGES: Record<VoteErrorCode, string> = {
  INVALID_JSON: "JSON の形式が不正です",
  INVALID_COMMAND: "コマンドの形式が不正です",
  NOT_IN_ROOM: "ルームに参加していません",
  RATE_LIMITED: "しばらく待ってから操作してください",
  MESSAGE_TOO_LARGE: "メッセージが大きすぎます",
  INTERNAL_ERROR: "サーバー内部でエラーが発生しました",
  // 「締」は base 層に無いので使わない（締め切る → 終える。「文」は 2026-12-08 に足した。言葉はそのまま）
  VOTE_ALREADY_OPEN: "投票中です。終えてから始めてください",
  VOTE_NO_POLL: "まだ投票が始まっていません",
  VOTE_CLOSED: "もう投票は終わっています",
  VOTE_INVALID_QUESTION: `問いは ${MAX_QUESTION_LENGTH} 字までです`,
  VOTE_INVALID_OPTIONS: `候補は ${MIN_OPTIONS}〜${MAX_OPTIONS} 個、それぞれ 1〜${MAX_OPTION_LENGTH} 字で、同じ候補を重ねずに書いてください`,
  VOTE_INVALID_CHOICES: "選び方が投票の型に合いません",
  VOTE_INVALID_DOTS: `持ち票は 1〜${MAX_DOTS} 票で、「いくつでも選ぶ」では使えません`,
  VOTE_INVALID_DOT_OPTIONS: `持ち票の候補は ${MIN_OPTIONS}〜${MAX_DOT_OPTIONS} 個、それぞれ 1〜${MAX_OPTION_LENGTH} 字で、同じ候補を重ねずに書いてください`,
  VOTE_INVALID_OPTION_KEYS: "候補とお題の一覧が合いません。画面を開き直して、もう一度始めてください",
  VOTE_CANNOT_APPLY: "この投票の順は、お題の一覧へ戻せません。一覧を候補にした持ち票の投票を終えてから押してください",
};

export function voteErrorMessageFor(code: VoteErrorCode): string {
  return VOTE_ERROR_MESSAGES[code];
}
