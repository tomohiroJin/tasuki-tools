/**
 * サイトのフッター（`.ui-site-footer`・#738）と映す画面の取り合い。jsdom は寸法を測れないので、書いてある宣言そのものを見る。
 * 見え方（映す画面で Tab がフッターに届かない）は E2E（`e2e/specs/site-pages.spec.ts`）が見る。
 * @requirements #738 S7（全面を覆う画面でフッターを隠す）
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { outsideMedia, rules } from '@tasuki/test-css';
import { parseRoute, showsSiteFooter } from '../src/router';

describe('うちわけのサイトのフッターを置くか', () => {
  it('Given 映す画面の URL / When 置くかを問う / Then 置かない（CSS で隠すだけでは a[href] が DOM に残る）', () => {
    expect(showsSiteFooter(parseRoute('/track/', '?room=R1&view=display'))).toBe(false);
  });

  it('Given ルームの画面・端末の記録の画面 / When 置くかを問う / Then 置く', () => {
    expect(showsSiteFooter(parseRoute('/track/', '?room=R1'))).toBe(true);
    expect(showsSiteFooter(parseRoute('/track/', '?view=saved'))).toBe(true);
  });
});

const css =readFileSync(path.resolve(__dirname, '../src/index.css'), 'utf8');

describe('うちわけのサイトのフッター', () => {
  it('Given index.css / When 映す画面のときの規則を読む / Then data-hides-site-footer を持つ根の下の .ui-site-footer は display: none（@media の外）', () => {
    const bodies = rules(outsideMedia(css))
      .filter((r) => r.selector === ':root:has([data-hides-site-footer]) .ui-site-footer')
      .map((r) => r.body);
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).toMatch(/display:\s*none;/);
  });
});
