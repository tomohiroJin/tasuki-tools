/**
 * 全画面の下端に置くフッター（`SiteFooter`・#738）。
 */
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { SITE_PAGES, SiteFooter } from '../src/room/index.js';

afterEach(cleanup);

describe('SiteFooter', () => {
  it('Given 既定のフッター / When 描く / Then contentinfo の中に「このサイトについて」の nav があり、4 つのリンクが SITE_PAGES の順と経路で並ぶ', () => {
    render(<SiteFooter />);
    const footer = screen.getByRole('contentinfo');
    const nav = within(footer).getByRole('navigation', { name: 'このサイトについて' });
    const links = within(nav).getAllByRole('link');
    expect(links.map((a) => a.textContent)).toEqual(SITE_PAGES.map((p) => p.title));
    expect(links.map((a) => a.getAttribute('href'))).toEqual(SITE_PAGES.map((p) => p.href));
  });

  it('Given 既定のフッター / When 描く / Then 箇条書き（list・listitem）を作らない（画面の listitem の数に 4 件を混ぜない）', () => {
    render(<SiteFooter />);
    expect(screen.queryAllByRole('listitem')).toHaveLength(0);
    expect(screen.queryAllByRole('list')).toHaveLength(0);
  });

  it('Given newTab / When 描く / Then 4 つのリンクが target=_blank・rel に noopener を持ち、名前に「（新しいタブで開きます）」を含む', () => {
    render(<SiteFooter newTab />);
    const links = within(screen.getByRole('contentinfo')).getAllByRole('link');
    expect(links).toHaveLength(4);
    for (const a of links) {
      expect(a.getAttribute('target')).toBe('_blank');
      expect(a.getAttribute('rel')).toContain('noopener');
      expect(a.textContent).toContain('（新しいタブで開きます）');
    }
  });

  it('Given newTab なし / When 描く / Then target を持たず、添え書きも無い', () => {
    render(<SiteFooter />);
    const links = within(screen.getByRole('contentinfo')).getAllByRole('link');
    for (const a of links) {
      expect(a.hasAttribute('target')).toBe(false);
      expect(a.textContent).not.toContain('新しいタブ');
    }
  });

  it('Given current=privacy / When 描く / Then データの扱いのリンクだけが aria-current=page', () => {
    render(<SiteFooter current="privacy" />);
    const links = within(screen.getByRole('contentinfo')).getAllByRole('link');
    const current = links.filter((a) => a.getAttribute('aria-current') === 'page');
    expect(current).toHaveLength(1);
    expect(current[0]?.getAttribute('href')).toBe('/privacy/');
  });
});
