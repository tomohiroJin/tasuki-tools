/**
 * 投票の上限（#573・設計 §4.1）。値の正本はここ。
 *
 * 文字数は書記素でなく **UTF-16 の長さ**（`String#length`）で数える（wire の上限と同じ物差し）。
 * 前後の空白を落とした後の長さで判定する。
 */

/** 問いの長さの上限（0〜120。空なら問い無し。#765） */
export const MAX_QUESTION_LENGTH = 120;
/** 選択肢 1 つの長さ（1〜40） */
export const MAX_OPTION_LENGTH = 40;
/** 選択肢の数の下限 */
export const MIN_OPTIONS = 2;
/** 選択肢の数の上限 */
export const MAX_OPTIONS = 10;
/** 持ち票（1 人が入れる票の数。1〜10）の上限（#423） */
export const MAX_DOTS = 10;
/** 持ち票の投票の、選択肢の数の上限（話題の一覧を候補にするので多い。#423） */
export const MAX_DOT_OPTIONS = 30;
/** 候補の鍵の長さ（1〜32）。鍵は呼び出し側の綴りで、何を指すかは vote-core は知らない（#423） */
export const MAX_OPTION_KEY_LENGTH = 32;
