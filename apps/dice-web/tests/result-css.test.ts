/**
 * 結果の CSS の契約（ログの行の色の印）。設計 §4.9: ログの行は、項ごとに色の印と色の名前を持つ。
 * 色は下ごしらえ（0a）の `--dice-*` のトークンを読み、生の色の値を書かない。
 */
import { describe, expect, it } from 'vitest';
import { DICE_COLORS } from '@tasuki/dice-core';
import { foundBody, readFromCwd as read, rulesOf } from '@tasuki/test-css/css-rules';

const css = read('src/result.css');
const code = css.replace(/\/\*[\s\S]*?\*\//g, '');

describe('ログの行の色の印', () => {
  it.each(DICE_COLORS)('Given result.css / When %s の規則を集める / Then .dice-entry-die[data-color] にトークン var(--dice-%s) が当たる', (color) => {
    const body = foundBody(rulesOf(css, `.dice-entry-die[data-color='${color}']`), `.dice-entry-die[data-color='${color}']`);
    expect(body).toContain(`var(--dice-${color})`);
  });

  it('Given result.css / When 色の値を探す / Then 生の色（#・rgb・hsl・oklch）を書かない', () => {
    expect(code).not.toMatch(/#[0-9a-fA-F]{3,8}\b|\b(rgb|rgba|hsl|hsla|oklch)\(/);
  });

  it('Given ログの領域 / When 規則を読む / Then 自分の中でスクロールし、ブラウザの錨は切り、高さは dvh の式で抑える（生の px を書かない）', () => {
    const body = foundBody(rulesOf(css, '.dice-log-scroll'), '.dice-log-scroll');
    expect(body).toMatch(/overflow-y:\s*auto;/);
    expect(body).toMatch(/overflow-anchor:\s*none;/);
    expect(body).toMatch(/position:\s*relative;/);
    expect(body).toMatch(/max-block-size:\s*70dvh;/);
    expect(code).toMatch(/max-block-size:\s*calc\(100dvh - 14rem\);/);
    expect(code).not.toMatch(/(?:block-size|height):\s*[\d.]+px/);
  });

  it('Given 色の印の本体 / When 規則を読む / Then 印はトークンの変数を背景に当て、色の名前（文字）は残す', () => {
    const body = foundBody(rulesOf(css, '.dice-entry-die::before'), '.dice-entry-die::before');
    expect(body).toMatch(/background-color:\s*var\(--dice-mark\);/);
  });
});
