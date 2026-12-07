/**
 * 説明のページ 4 つの枠（#738）。題・`document.title`・見出しの段・トップへの戻り・フッターの今のページ。
 */
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { SITE_PAGES } from '@tasuki/web-kit/room';
import { AboutPage } from '../../src/site/AboutPage.js';
import { ContactPage } from '../../src/site/ContactPage.js';
import { GuidePage } from '../../src/site/GuidePage.js';
import { PrivacyPage } from '../../src/site/PrivacyPage.js';

afterEach(cleanup);

const PAGES = [
  { id: 'about', Page: AboutPage },
  { id: 'guide', Page: GuidePage },
  { id: 'privacy', Page: PrivacyPage },
  { id: 'contact', Page: ContactPage },
] as const;

const titleOf = (id: string): string => SITE_PAGES.find((p) => p.id === id)!.title;

describe.each(PAGES)('説明のページ $id', ({ id, Page }) => {
  it('Given ページ / When 描く / Then h1 は 1 つでページの題・document.title は「<題> | Tasuki」・フッターの今のページに aria-current', () => {
    render(<Page />);

    const h1s = screen.getAllByRole('heading', { level: 1 });
    expect(h1s).toHaveLength(1);
    expect(h1s[0]).toHaveTextContent(titleOf(id));
    expect(document.title).toBe(`${titleOf(id)} | Tasuki`);
    const current = within(screen.getByRole('contentinfo'))
      .getAllByRole('link')
      .filter((a) => a.getAttribute('aria-current') === 'page');
    expect(current).toHaveLength(1);
    expect(current[0]).toHaveAttribute('href', `/${id}/`);
  });

  it('Given ページ / When 見出しを順に読む / Then h1 → h2 → h3 の段を飛ばさない', () => {
    render(<Page />);

    const levels = screen.getAllByRole('heading').map((h) => Number(h.tagName.slice(1)));
    expect(levels[0]).toBe(1);
    for (let i = 1; i < levels.length; i += 1) {
      expect(levels[i]! - levels[i - 1]!).toBeLessThanOrEqual(1);
    }
  });

  it('Given ページ / When 上端を見る / Then トップ（/）へのリンクが題字と「トップへ戻る」の 2 つある', () => {
    render(<Page />);

    const main = screen.getByRole('main');
    const top = within(main)
      .getAllByRole('link')
      .filter((a) => a.getAttribute('href') === '/');
    expect(top.map((a) => a.textContent)).toEqual(['Tasuki', 'トップへ戻る']);
  });
});
