/**
 * 盤とログ（振りの結果）の文言（#725）。**書体の base 層に収める**（`tests/copy-fits-font-base.test.ts` が測る）。
 * 画面（`.tsx`）に文言を直書きしない。名前などを差し込む関数は純粋に保つ（文字列と数だけを引数にとる）。
 * 共通の文言（見出し・色の名前・面の表記）は `copy.ts`。
 */

// ── 盤 ───────────────────────────────────────────────────────
export const STAGE_LABEL = 'ダイスの数字';
export const STAGE_EMPTY = 'まだ振られていません';
/** 転がっている間の札の数字の代わり（止まったら数字になる） */
export const PENDING_VALUE = '…';
/** 他人の伏せた未公開の振りの札 */
export const HIDDEN_VALUE = '？';

// ── ログ ─────────────────────────────────────────────────────
export const LOG_HEADING = 'ログ';
export const LOG_EMPTY = 'まだ振られていません';
export const SECRET_ROLL_TEXT = 'ふせて振った';
/** 自分の伏せた未公開の振りの印（出目は本人には見える） */
export const SECRET_MARK = 'ふせ中';
export const TOTAL_LABEL = '合計';

/** 修正値の表記（`+1`・`-2`）。0 は出さない呼び出し側の判断 */
export const modifierLabel = (modifier: number): string => (modifier >= 0 ? `+${modifier}` : `${modifier}`);

/** 盤・ログの 1 件の見出し（名前と式） */
export const rollLabel = (name: string, expr: string): string => `${name} ${expr}`;
