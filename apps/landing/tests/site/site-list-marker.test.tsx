/**
 * 説明のページの箇条書きは、字の印（disc の「•」U+2022）を使わない（#767）。
 * U+2022 は書体の常用の層（base）に無く、拡張の層（`zkgn-400-ext`・約 210KB）にしか無い。文字を 110% 以上にして印を組み直すと
 * 拡張の層を取りに行き、字が遅れて入れ替わる。印は CSS の図形（`.site-list` の `::before` の菱形）で描く。
 * 実際の取得は E2E（`site-pages.spec.ts`）が、開いた後に字を 110・150・200% にして見る。ここは「印を字にしていない」ことを単体で見る。
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { rules } from '@tasuki/test-css';
import { AboutPage } from '../../src/site/AboutPage.js';
import { ContactPage } from '../../src/site/ContactPage.js';
import { GuidePage } from '../../src/site/GuidePage.js';
import { PrivacyPage } from '../../src/site/PrivacyPage.js';

afterEach(cleanup);

const css = readFileSync(path.resolve(__dirname, '../../src/site/site.css'), 'utf8');
const PAGES = [
  ['about', AboutPage],
  ['guide', GuidePage],
  ['privacy', PrivacyPage],
  ['contact', ContactPage],
] as const;

describe('説明のページの箇条書きの印', () => {
  it('Given site.css / When 中身を見る / Then 印の字（• U+2022）を書かず、.site-list は list-style: none で ::before の図形で描く', () => {
    expect(css).not.toMatch(/\\2022|•/);
    const base = rules(css).find((r) => r.selector === '.site-list');
    expect(base?.body).toMatch(/list-style:\s*none/);
    const marker = rules(css).find((r) => r.selector.startsWith('.site-list') && r.selector.endsWith('::before'));
    expect(marker?.body).toMatch(/content:\s*''/);
  });

  it.each(PAGES)('Given %s のページ / When すべての ul を見る / Then 印を持つ（site-list）か、印を出さない（list-style: none の規則のあるクラス）', (_id, Page) => {
    const { container } = render(<Page />);

    const noneClasses = new Set(
      rules(css)
        .filter((r) => /list-style(-type)?:\s*none/.test(r.body))
        .map((r) => r.selector.replace(/^\./, '').split(/[\s>:]/)[0]),
    );
    for (const ul of container.querySelectorAll('ul')) {
      const classes = [...ul.classList];
      expect(classes.some((c) => noneClasses.has(c)), `<ul class="${ul.className}"> に印を消す規則が無い（既定の disc は「•」を使う）`).toBe(true);
    }
  });
});
