/**
 * 結果の CSS の契約（ログの行の色の印）。設計 §4.9: ログの行は、項ごとに色の印と色の名前を持つ。
 * 色は下ごしらえ（0a）の `--dice-*` のトークンを読み、生の色の値を書かない。
 */
import { describe, expect, it } from 'vitest';
import { DICE_COLORS } from '@tasuki/dice-core';
import { foundBody, readFromCwd as read, rulesOf } from '@tasuki/test-css/css-rules';

const css = read('src/result.css');
const code = css.replace(/\/\*[\s\S]*?\*\//g, '');

describe('ログの見出しの行（#763）', () => {
  it('Given result.css / When 出力の箱の規則を読む / Then 外側の箱を作らず（display: contents）、ボタンを見出しと同じ行に並べる（高い箱の中央に見出しが落ちない）', () => {
    const body = foundBody(rulesOf(css, '.dice-log-export'), '.dice-log-export');
    expect(body).toMatch(/display:\s*contents;/);
  });

  it('Given result.css / When 狭い幅の規則を読む / Then 40rem 未満では見出しが 1 行を使う', () => {
    expect(code).toMatch(/@media\s*\(width\s*<\s*40rem\)\s*\{\s*\.dice-log-head\s*>\s*h2\s*\{\s*flex:\s*1 1 100%;/);
  });
});

describe('ログの行の色の印', () => {
  it.each(DICE_COLORS)('Given result.css / When %s の規則を集める / Then .dice-entry-die[data-color] にトークン var(--dice-%s) が当たる', (color) => {
    const body = foundBody(rulesOf(css, `.dice-entry-die[data-color='${color}']`), `.dice-entry-die[data-color='${color}']`);
    expect(body).toContain(`var(--dice-${color})`);
  });

  it('Given result.css / When 色の値を探す / Then 生の色（#・rgb・hsl・oklch）を書かない', () => {
    expect(code).not.toMatch(/#[0-9a-fA-F]{3,8}\b|\b(rgb|rgba|hsl|hsla|oklch)\(/);
  });

  it('Given ログの領域 / When 規則を読む / Then 自分の中でスクロールし、ブラウザの錨は切り、脇では残りの高さを取り（flex）、シートの中では dvh の式で抑える（生の px を書かない）', () => {
    const body = foundBody(rulesOf(css, '.dice-log-scroll'), '.dice-log-scroll');
    expect(body).toMatch(/overflow-y:\s*auto;/);
    expect(body).toMatch(/overflow-anchor:\s*none;/);
    expect(body).toMatch(/position:\s*relative;/);
    expect(body).toMatch(/flex:\s*1 1 auto;/);
    expect(body).toMatch(/min-block-size:\s*0;/);
    expect(body).not.toMatch(/max-block-size/);
    const sheet = foundBody(rulesOf(css, '.dice-log-sheet .dice-log-scroll'), '.dice-log-sheet .dice-log-scroll');
    expect(sheet).toMatch(/max-block-size:\s*60dvh;/);
    expect(code).not.toMatch(/(?:block-size|height):\s*[\d.]+px/);
  });

  it('Given ログの領域 / When 幅ごとの上書きを探す / Then 脇の高さを別の式で持たない（ログは手元の中ほどで残りの高さを取り、件数に依らず脇の箱を動かさない）', () => {
    expect(code).not.toMatch(/100dvh - 14rem/);
    expect(rulesOf(css, '.dice-log-scroll')).toHaveLength(1);
  });

  it('Given 色の印の本体 / When 規則を読む / Then 出目の札の枠線は変数 --dice-mark（トークンの色）で描き、札の中に出目の数字と面の種類の字が残る（色だけに頼らない）', () => {
    const body = foundBody(rulesOf(css, '.dice-entry-tile'), '.dice-entry-tile');
    expect(body).toMatch(/border:\s*2px solid var\(--dice-mark,\s*var\(--line-strong\)\);/);
    expect(rulesOf(css, '.dice-entry-die--hidden .dice-entry-tile')[0]).toMatch(/border-style:\s*dashed;/);
  });
});

describe('数字の盤の遷移', () => {
  it('Given 数字の盤 / When 規則を読む / Then 値の遷移を切る（動きを減らす設定の reset が遷移の長さを 0.01ms にしても、空の盤の余白と床が札の出たフレームに残らない。#743）', () => {
    const body = foundBody(rulesOf(css, '.dice-stage'), '.dice-stage');
    expect(body).toMatch(/transition-property:\s*none;/);
  });

  it('Given 数字の盤 / When 最初の規則（@media の外）を読む / Then 遷移を切る宣言はそこにある（幅で絞った規則へ移すと、広い画面で効かない）', () => {
    // `rulesOf` は `@media` の中の規則も集める。ファイルの順で最初の `.dice-stage` が、どの幅にも効く @media の外の規則
    const first = rulesOf(css, '.dice-stage')[0];
    expect(first).toMatch(/transition-property:\s*none;/);
    // 行頭から始まる規則（字下げが無い＝ @media の外）であること
    expect(css).toMatch(/^\.dice-stage \{/m);
  });
});
