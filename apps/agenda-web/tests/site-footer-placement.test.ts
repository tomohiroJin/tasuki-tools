/**
 * サイトのフッター（`.ui-site-footer`・#738）と agenda の画面の取り合い。jsdom は @media を解かず寸法も測れないので、
 * 書いてある宣言そのものを見る。見え方（最下部で帯に隠れない・映す表示で Tab が届かない）は E2E（`e2e/specs/site-pages.spec.ts`）が見る。
 * @requirements #738 S7（全面を覆う画面でフッターを隠す）・agenda の固定の帯の下にフッターのリンクが隠れない
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { mediaBlocks, outsideMedia, rules } from '@tasuki/test-css';

const css = readFileSync(path.resolve(__dirname, '../src/run.css'), 'utf8');

const bodiesOf = (selector: string, source: string): string[] => rules(source).filter((r) => r.selector === selector).map((r) => r.body);

describe('agenda のサイトのフッター', () => {
  it('Given run.css / When 映す表示のときの規則を読む / Then data-hides-site-footer を持つ根の下の .ui-site-footer は display: none（@media の外）', () => {
    const bodies = bodiesOf(':root:has([data-hides-site-footer]) .ui-site-footer', outsideMedia(css));
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).toMatch(/display:\s*none;/);
  });

  it('Given run.css / When 64rem 未満の規則を読む / Then フッターの下の余白は帯の高さ（--run-controls-height）', () => {
    const narrow = mediaBlocks(css, '@media (width < 64rem)');
    const bodies = bodiesOf('html:has(.run-controls) .ui-site-footer', narrow);
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).toMatch(/margin-block-end:\s*var\(--run-controls-height\);/);
    // 64rem 以上は帯が流れの中なので、持ち上げない
    expect(bodiesOf('html:has(.run-controls) .ui-site-footer', outsideMedia(css))).toEqual([]);
  });
});
