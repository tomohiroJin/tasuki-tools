/** 利用者の入れる字の共通の規則（#429・#942）。 */

/** C0 制御文字と DEL */
// eslint-disable-next-line no-control-regex -- 制御文字を拒むのが目的
const CONTROL_CHARS = /[\u0000-\u001F\u007F]/;

/**
 * 制御文字（C0 と DEL）を含むか。**境界のスキーマ・置き場の規則・画面の検証（作る画面・端末の保存）が同じ規則を使う**ための正本。
 */
export function hasControlChars(s: string): boolean {
  return CONTROL_CHARS.test(s);
}
