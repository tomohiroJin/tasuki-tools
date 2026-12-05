/**
 * ダイスの上限（#725）。値の正本はここ。
 */

/** 1 回に振るダイスの数。D100 は 10 の位と 1 の位で 2 個と数える。 */
export const MAX_PHYSICAL_DICE = 10;
/** 1 つの式に並べられる項（`NdM`）の数。 */
export const MAX_TERMS = 10;
/** 修正値の絶対値の上限。 */
export const MAX_MODIFIER_ABS = 999;
/** ルームに残す振りの履歴の件数。 */
export const LOG_LIMIT = 50;
/** 画面に同時に出すダイスの数（盤の合計）。D100 は 2 個と数える（`physicalCountOf` と同じ数え方）。 */
export const MAX_STAGE_DICE = 20;
/** 記法の文字列の長さの上限。これを超えたら読まずに拒む。 */
export const MAX_NOTATION_LENGTH = 64;
/** `dice.reveal` の `rollId` の長さの上限。巨大な文字列を検証の前に落とす。 */
export const MAX_ROLL_ID_LENGTH = 32;
