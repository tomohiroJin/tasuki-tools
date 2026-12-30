/**
 * ダイスの上限（#725）。値の正本はここ。
 */

/** 1 回に振るダイスの数。D100 は 10 の位と 1 の位で 2 個と数える。 */
export const MAX_PHYSICAL_DICE = 10;
/** 1 つの式に並べられる項（`NdM`）の数。 */
export const MAX_TERMS = 10;
/** 修正値の絶対値の上限。 */
export const MAX_MODIFIER_ABS = 999;
/** 画面がログに見せる、止まった振りの件数（#896）。 */
export const LOG_VIEW_LIMIT = 200;
/**
 * 同時に転がりうる分の余白。転がっている振りは画面が行にしないので、サーバーがちょうど見せる件数だけ持つと、
 * 振るたびに件数が減る。ルームの人数の明示の上限は無いので、21 人以上が同時に振った時だけ件数が一時的に減る、という割り切り。
 */
const LOG_ROLLING_SPARE = 20;
/** サーバーがルームに残す振りの履歴の件数。 */
export const LOG_LIMIT = LOG_VIEW_LIMIT + LOG_ROLLING_SPARE;
/** 画面に同時に出すダイスの数（盤の合計）。D100 は 2 個と数える（`physicalCountOf` と同じ数え方）。 */
export const MAX_STAGE_DICE = 10;
/**
 * 振りに付ける名前（保存したパターンの名前・#919）の上限（コードポイント）。
 * 画面の保存の上限（`apps/dice-web` の `MAX_PATTERN_NAME`）と同じ値で、試験が固定している。
 */
export const MAX_ROLL_NAME = 20;
/** 記法の文字列の長さの上限。これを超えたら読まずに拒む。 */
export const MAX_NOTATION_LENGTH = 64;
/** `dice.reveal` の `rollId` の長さの上限。巨大な文字列を検証の前に落とす。 */
export const MAX_ROLL_ID_LENGTH = 32;
