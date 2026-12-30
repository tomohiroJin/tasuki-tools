/**
 * お題の一覧の CSS の約束（#448）。描いた高さは jsdom で測れないので、規則の字を読む。
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const css = readFileSync(resolve(import.meta.dirname, '../src/index.css'), 'utf8');

describe('お題の一覧の CSS', () => {
  it('Given 背の低い画面（拡大した画面・文字の大きい横向き） / When 規則を読む / Then 下端の帯を留めず、移った先の余白も取らない', () => {
    const low = css.match(/@media \(height < 24rem\) \{[\s\S]*?\n\}/)?.[0] ?? '';
    expect(low).toMatch(/\.topic-list-bar:not\(\.ui-visually-hidden\)\s*\{\s*position:\s*static;/);
    expect(low).toMatch(/\.topic-list :is\(button, \.ui-input\)\s*\{\s*scroll-margin-block-end:\s*0;/);
    // 留める規則と余白の規則より後ろに書く（同じ詳細度で後ろが勝つ）
    expect(css.indexOf('@media (height < 24rem)')).toBeGreaterThan(css.indexOf('scroll-margin-block-end: 7rem;'));
  });

  it('Given 一覧を触っている / When 規則を読む / Then ブラウザのスクロールアンカーを切りっぱなしにしない', () => {
    expect(css).not.toMatch(/overflow-anchor\s*:/);
  });

  it('Given 下ろした直後の帯 / When 規則を読む / Then 帯の場所が押下を受け止める', () => {
    expect(css).toMatch(/\.topic-list-bar\[data-guard\]\s*\{\s*pointer-events:\s*auto;/);
  });

  it('Given 続けて押す操作のボタン（上へ・下へ） / When 規則を読む / Then スマホの 2 度打ちの拡大を起こさない', () => {
    expect(css).toMatch(/\.topic-list-actions \.ui-button\s*\{[^}]*touch-action:\s*manipulation;/);
  });
});
