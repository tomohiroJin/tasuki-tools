/**
 * ダイスの色の読み方（#725 3D の Task 4）。純粋判断（トークンの値は呼ぶ側が実行時に読んで渡す）。
 *
 * ダイスの 6 色は `packages/ui/src/tokens/palette.css` の `--dice-*`（不透明な `#rrggbb`）を、
 * ログ・振る前の並びの印と共用する。舞台は値を写さずトークンを実行時に読み、three が読める数にする。
 */
import type { DiceColor } from '@tasuki/dice-core';

/** ダイスの色 → 読むトークンの名前。6 色とも別のトークン（ほかの色のトークンにしない） */
export const DIE_COLOR_TOKENS: Readonly<Record<DiceColor, `--dice-${DiceColor}`>> = {
  ruby: '--dice-ruby',
  sapphire: '--dice-sapphire',
  emerald: '--dice-emerald',
  amethyst: '--dice-amethyst',
  amber: '--dice-amber',
  clear: '--dice-clear',
};

const HEX = /^#([0-9a-f]{6})$/i;

/**
 * トークンの値（実行時に読んだ文字列）を、three が読める色の数（`0xrrggbb`）にする。
 * `#rrggbb` でなければ null（呼ぶ側は別の色で代えず、舞台全体を数字の盤へ戻す）。前後の空白は許す。
 */
export function parseTokenColor(value: string): number | null {
  const match = HEX.exec(value.trim());
  return match === null ? null : Number.parseInt(match[1] as string, 16);
}
