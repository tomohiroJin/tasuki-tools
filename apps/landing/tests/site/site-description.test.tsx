/**
 * 説明のページの `meta description`（#943）。検索の結果に出る一行が、4 ページとも玄関の紹介の写しにならないこと。
 * `index.html` は 1 枚なので、ページの側で差し替える。
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { AboutPage } from '../../src/site/AboutPage.js';
import { ContactPage } from '../../src/site/ContactPage.js';
import { GuidePage } from '../../src/site/GuidePage.js';
import { PrivacyPage } from '../../src/site/PrivacyPage.js';

const HOME = '玄関の紹介';

beforeEach(() => {
  const meta = document.createElement('meta');
  meta.name = 'description';
  meta.content = HOME;
  document.head.append(meta);
});

afterEach(() => {
  cleanup();
  document.head.innerHTML = '';
});

const descriptions = (): string[] =>
  [...document.head.querySelectorAll('meta[name="description"]')].map((meta) => meta.getAttribute('content') ?? '');

describe('説明のページの meta description', () => {
  it('Given index.html の紹介がある / When 4 ページを描く / Then 1 本のまま、ページごとに違う一行へ差し替わる', () => {
    const seen = [AboutPage, GuidePage, PrivacyPage, ContactPage].map((Page) => {
      render(<Page />);
      const found = descriptions();
      cleanup();
      expect(found).toHaveLength(1);
      return found[0]!;
    });

    expect(seen).not.toContain(HOME);
    expect(seen).not.toContain('');
    expect(new Set(seen).size).toBe(seen.length);
  });
});
