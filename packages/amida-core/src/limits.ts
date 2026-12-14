/**
 * あみだくじの上限（#735）。値の正本はここ。
 */

/** 縦線の本数の下限。1 本ではくじにならない。 */
export const MIN_LINES = 2;
/** 縦線の本数の上限（= 行き先の数・割り振る人の数のどちらの上限でもある）。 */
export const MAX_LINES = 30;
/** 1 回に割り振る人の数の上限。縦線の本数を超えて割り振る人はいられない。 */
export const MAX_MEMBERS_PER_ROUND = MAX_LINES;
/** 行き先の名前の長さの上限（前後の空白を落とした後の UTF-16 の長さ）。 */
export const MAX_DESTINATION_LENGTH = 40;
/** wire で受ける参加者の ID の長さの上限。巨大な文字列を検証の前に落とす。 */
export const MAX_MEMBER_ID_LENGTH = 64;
/** たどる演出の長さの下限と上限（ms）。正本の計算は `revealDurationMs`。 */
export const REVEAL_BASE_MS = 2000;
export const REVEAL_PER_LINE_MS = 200;
export const MAX_REVEAL_MS = 8000;
/** 用意の行の数の上限（全部消すは 0 行。1 行は回数 1 以上なので、行の数が縦線の数を超えることは無い）。 */
export const MAX_DRAFT_ROWS = MAX_LINES;
/** 1 行の回数の上限（列の上限を超える回数は送れない）。 */
export const MAX_ROW_COUNT = MAX_LINES;
/** 用意の行の識別子の形（画面が作る。React の key と、打っている欄の引き当てに使う）。 */
export const DRAFT_ROW_ID_PATTERN = /^[A-Za-z0-9_-]{1,16}$/;
