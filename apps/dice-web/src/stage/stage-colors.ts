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

/** 舞台が実行時に読む値（トークン）の一式。色は全部 `#rrggbb`。書体は `--font-display`（数字・ローマ数字）と `--font-body`（漢数字・大字。#914）の並び */
export interface StageTokens {
  /** 盤の地（`--felt-800`）と縁（`--felt-950`） */
  readonly floor: TokenColor;
  readonly wall: TokenColor;
  /** 数字の字（`--ivory`）と縁（`--coal`）。軽量版のダイスの下の暗い丸も `--coal` */
  readonly ink: TokenColor;
  readonly outline: TokenColor;
  readonly dice: Readonly<Record<DiceColor, TokenColor>>;
  readonly fontDisplay: string;
  readonly fontBody: string;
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

const channels = (rgb: number): readonly [number, number, number] => [(rgb >> 16) & 0xff, (rgb >> 8) & 0xff, rgb & 0xff];

/** WCAG の相対輝度（sRGB の `0xrrggbb`。0〜1） */
export function relativeLuminance(rgb: number): number {
  const [r, g, b] = channels(rgb).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG のコントラスト比（1〜21。順序に依らない） */
export function contrastRatio(a: number, b: number): number {
  const [high, low] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x) as [number, number];
  return (high + 0.05) / (low + 0.05);
}

/** `0xrrggbb` → `#rrggbb`（canvas の `fillStyle` 用） */
export function cssOfColor(rgb: number): string {
  return `#${rgb.toString(16).padStart(6, '0')}`;
}

/** 2 色の sRGB の線形補間（`t` は 0〜1。0 は `from`・1 は `to`） */
export function mixColor(from: number, to: number, t: number): number {
  const [a, b] = [channels(from), channels(to)];
  return (((Math.round(a[0] + (b[0] - a[0]) * t) & 0xff) << 16) | ((Math.round(a[1] + (b[1] - a[1]) * t) & 0xff) << 8) | (Math.round(a[2] + (b[2] - a[2]) * t) & 0xff)) >>> 0;
}

/** 数字と面の地のコントラスト比の目標（WCAG AA の 4.5 に余裕を足す。材質の元の色で測る。光の当たりで変わる分の余裕） */
export const FACE_CONTRAST_TARGET = 5;

/** 面の地と、字・縁の色 */
export interface FacePaint {
  readonly face: number;
  readonly ink: number;
  readonly outline: number;
}

/**
 * ダイスの色（`base`）から、数字が読める面の地と字・縁の色を決める。
 * 字は明るい色（`light` = `--ivory`）か暗い色（`dark` = `--coal`）で、**地を字と反対へ寄せて**コントラスト比が `FACE_CONTRAST_TARGET` に届くまで
 * 最小限に動かす（宝石の色の名前は変えず、濃さだけを変える）。明るい字・暗い字の両方を試し、地を動かす量が小さい方を採る。縁は字と反対の色。
 */
export function facePaintFor(base: number, light: number, dark: number): FacePaint {
  const attempt = (ink: number, towards: number): { paint: FacePaint; t: number } => {
    for (let step = 0; step <= 100; step++) {
      const t = step / 100;
      const face = mixColor(base, towards, t);
      if (contrastRatio(face, ink) >= FACE_CONTRAST_TARGET) return { paint: { face, ink, outline: ink === light ? dark : light }, t };
    }
    return { paint: { face: towards, ink, outline: ink === light ? dark : light }, t: 1 };
  };
  const withLight = attempt(light, dark);
  const withDark = attempt(dark, light);
  return withDark.t < withLight.t ? withDark.paint : withLight.paint;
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
  const fontBody = read('--font-body').trim();
  if (floor === null || wall === null || ink === null || outline === null || fontDisplay === '' || fontBody === '') return null;
  const entries: [DiceColor, TokenColor][] = [];
  for (const [color, token] of Object.entries(DIE_COLOR_TOKENS) as [DiceColor, `--dice-${DiceColor}`][]) {
    const parsed = tokenColor(read, token);
    if (parsed === null) return null;
    entries.push([color, parsed]);
  }
  return { floor, wall, ink, outline, dice: Object.fromEntries(entries) as Record<DiceColor, TokenColor>, fontDisplay, fontBody };
}
