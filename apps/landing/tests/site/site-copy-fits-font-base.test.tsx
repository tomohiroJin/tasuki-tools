/**
 * 説明のページ 4 つとフッターの字は、書体の常用の層（base）に収める（#738・S8・`packages/ui/README.md`）。
 * 外れると、その字が出た瞬間に ext 層（約 210KB）を取りに行き、700 の太さには ext 層が無いので見出しは代替の書体で出る。
 * 足りない字を base 層へ足すのは運用者の作業（`scripts/fonts/build-base-fonts.py`）。2026-12-08 に「扱」ほかを足して、
 * 言い換えていた語を戻した（設計 `2026-12-07-site-pages-design.md` §2.4 の改定）。
 * 描いた textContent を測るので、`tools.ts`・`device-storage.ts` から差し込まれる字も入る。
 */
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { outsideBase } from '@tasuki/test-css/font-base';
import { SITE_RETURN_TEXT } from '../../src/site/SitePage.js';
import { AboutPage } from '../../src/site/AboutPage.js';
import { COPY_NOTICE, ContactPage } from '../../src/site/ContactPage.js';
import { GuidePage } from '../../src/site/GuidePage.js';
import { PrivacyPage } from '../../src/site/PrivacyPage.js';

afterEach(cleanup);

const PAGES = [
  ['about', AboutPage],
  ['guide', GuidePage],
  ['privacy', PrivacyPage],
  ['contact', ContactPage],
] as const;

describe('説明のページの字は書体の常用の層に収まる', () => {
  it('Given 常用の層の外の字 / When 当てる / Then 外れる字として返る（対照）', () => {
    expect(outsideBase(['𠮷'])).not.toEqual([]);
  });

  it.each(PAGES)('Given %s のページ（フッター込み）/ When 描いて textContent を常用の層に当てる / Then 外れる字は無い', (_id, Page) => {
    const { container } = render(<Page />);

    const text = container.textContent ?? '';
    // 字が少なすぎるときは赤にする（描けていないまま緑にならない）
    expect(text.length).toBeGreaterThan(150);
    // 外れた字を一覧で出す（文全体を当てると、どの字が外れたか読み取れない）
    const outside = [...new Set(text)].filter((ch) => outsideBase([ch]).length > 0);
    expect(outside).toEqual([]);
  });

  it('Given 戻る操作の字（ルームの中から開いたとき） / When 常用の層に当てる / Then 外れる字は無い（#763）', () => {
    const texts = Object.values(SITE_RETURN_TEXT);
    expect(texts).toEqual(['トップへ戻る', 'ルームへ戻る']);
    expect(outsideBase(texts)).toEqual([]);
  });

  it('Given コピーの結果の知らせ（初回の描画に出ない字） / When 常用の層に当てる / Then 外れる字は無い（#767）', () => {
    const texts = Object.values(COPY_NOTICE);
    expect(texts.length).toBe(2);
    for (const text of texts) expect(text.length).toBeGreaterThan(5);
    expect(outsideBase(texts)).toEqual([]);
  });
});
