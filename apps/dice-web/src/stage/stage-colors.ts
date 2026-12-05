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

/** 読んだトークンの色。`css` は canvas の `fillStyle` に、`value` は three の色に渡す */
export interface TokenColor {
  readonly css: string;
  readonly value: number;
}

/** 舞台が実行時に読む値（トークン）の一式。色は全部 `#rrggbb`。書体は `--font-display` の並び */
export interface StageTokens {
  /** 盤の地（`--felt-800`）と縁（`--felt-950`） */
  readonly floor: TokenColor;
  readonly wall: TokenColor;
  /** 数字の字（`--ivory`）と縁（`--coal`）。軽量版のダイスの下の暗い丸も `--coal` */
  readonly ink: TokenColor;
  readonly outline: TokenColor;
  readonly dice: Readonly<Record<DiceColor, TokenColor>>;
  readonly fontDisplay: string;
}

const HEX = /^#([0-9a-f]{6})$/i;

/**
 * トークンの値（実行時に読んだ文字列）を、three が読める色の数（`0xrrggbb`）にする。
 * `#rrggbb` でなければ null（呼ぶ側は別の色で代えず、舞台全体を数字の盤へ戻す）。前後の空白は許す。
 */
export function parseTokenColor(value: string): number | null {
  const match = HEX.exec(value.trim());
  return match === null ? null : Number.parseInt(match[1] as string, 16);
}

function tokenColor(read: (token: string) => string, token: string): TokenColor | null {
  const css = read(token).trim();
  const value = parseTokenColor(css);
  return value === null ? null : { css, value };
}

/**
 * トークンを読む関数（実行時に計算済みの様式から引く。呼ぶ側が渡す）から、舞台のトークンの一式を作る。
 * **どれか 1 つでも `#rrggbb` でなければ null**（黙って別の色にしない。呼ぶ側は数字の盤へ戻す）。書体が空でも null。
 */
export function stageTokensFrom(read: (token: string) => string): StageTokens | null {
  const floor = tokenColor(read, '--felt-800');
  const wall = tokenColor(read, '--felt-950');
  const ink = tokenColor(read, '--ivory');
  const outline = tokenColor(read, '--coal');
  const fontDisplay = read('--font-display').trim();
  if (floor === null || wall === null || ink === null || outline === null || fontDisplay === '') return null;
  const entries: [DiceColor, TokenColor][] = [];
  for (const [color, token] of Object.entries(DIE_COLOR_TOKENS) as [DiceColor, `--dice-${DiceColor}`][]) {
    const parsed = tokenColor(read, token);
    if (parsed === null) return null;
    entries.push([color, parsed]);
  }
  return { floor, wall, ink, outline, dice: Object.fromEntries(entries) as Record<DiceColor, TokenColor>, fontDisplay };
}
