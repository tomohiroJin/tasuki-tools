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
