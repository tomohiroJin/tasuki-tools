/**
 * メモの上限（#956・設計 §2 の 9）。値の正本はここ。
 *
 * 文字数は **UTF-16 の長さ**（`String#length`）で数える（投票と同じ物差し・wire の上限と同じ）。
 * 前後の空白を落とし、改行とタブを空白 1 つにした後の長さで判定する。
 */

/** キーワードの長さの上限 */
export const MAX_KEYWORD_LENGTH = 40;
/** 内容の長さの上限 */
export const MAX_BODY_LENGTH = 200;
/** 1 つのルームが持てる件数の上限 */
export const MAX_ITEMS = 200;
/** 消した 1 件をサーバーが持っておく件数の上限（ルームごと・新しい方から） */
export const MAX_REMOVED = 10;
/** 消した 1 件を戻せる時間（ミリ秒）。画面の「元に戻す」も同じ時間で下ろす */
export const REMOVED_TTL_MS = 60_000;
