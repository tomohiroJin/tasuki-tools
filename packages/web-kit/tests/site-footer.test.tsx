/**
 * 全画面の下端に置くフッター（`SiteFooter`・#738）。
 */
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { SITE_PAGES, SiteFooter } from '../src/room/index.js';

afterEach(() => {
  cleanup();
  // フッターは描く時点の URL から戻る先を作る（#763）。URL を変えた試験の後に戻し、順に依らず同じ結果にする
  window.history.replaceState(null, '', '/');
});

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

  it('Given returnTo を渡す / When 描く / Then 4 つのリンクが ?back=（符号化した戻る先）を持つ（説明のページの間で戻る先を保つ・#763）', () => {
    render(<SiteFooter returnTo="/poker/?room=ABC123" />);
    const links = within(screen.getByRole('contentinfo')).getAllByRole('link');
    expect(links.map((a) => a.getAttribute('href'))).toEqual(
      SITE_PAGES.map((p) => `${p.href}?back=%2Fpoker%2F%3Froom%3DABC123`),
    );
  });

  it('Given returnTo=null / When 描いて押す / Then 戻る先を付けない（ルームの外のまま）', () => {
    window.history.replaceState(null, '', '/?room=ABC123');
    render(<SiteFooter returnTo={null} />);
    const link = within(screen.getByRole('contentinfo')).getByRole('link', { name: 'データの扱い' });
    fireEvent.click(link);
    expect(link.getAttribute('href')).toBe('/privacy/');
  });

  it('Given returnTo を渡さない・ルームの中の場所 / When リンクを押す / Then その場所を ?back= に付けてから移る（新しいタブでも同じルームへ戻れる）', () => {
    window.history.replaceState(null, '', '/poker/?room=ABC123');
    render(<SiteFooter newTab />);
    const link = within(screen.getByRole('contentinfo')).getByRole('link', { name: /^データの扱い/ });
    fireEvent.click(link);
    expect(link.getAttribute('href')).toBe('/privacy/?back=%2Fpoker%2F%3Froom%3DABC123');
  });

  it('Given 道具のルームの中 / When 押さずに href 属性だけ読む（右クリックの「新しいタブで開く」・「リンクをコピー」と同じ） / Then 戻る先がもう入っている（#763 レビュー）', () => {
    window.history.replaceState(null, '', '/poker/?room=ABC123');
    render(<SiteFooter newTab />);
    const links = within(screen.getByRole('contentinfo')).getAllByRole('link');
    expect(links.map((a) => a.getAttribute('href'))).toEqual(
      SITE_PAGES.map((p) => `${p.href}?back=%2Fpoker%2F%3Froom%3DABC123`),
    );
  });

  it('Given 描いた後に URL が玄関のルームへ書き換わる / When 右クリック（contextmenu）・フォーカス・ポインターが乗る / Then href が今の場所に追従する', () => {
    window.history.replaceState(null, '', '/');
    render(<SiteFooter />);
    const link = within(screen.getByRole('contentinfo')).getByRole('link', { name: 'データの扱い' });
    expect(link.getAttribute('href')).toBe('/privacy/');
    window.history.replaceState(null, '', '/?room=ABC123');
    fireEvent.contextMenu(link);
    expect(link.getAttribute('href')).toBe('/privacy/?back=%2F%3Froom%3DABC123');
    window.history.replaceState(null, '', '/?room=ZZZ999');
    fireEvent.focus(link);
    expect(link.getAttribute('href')).toBe('/privacy/?back=%2F%3Froom%3DZZZ999');
    window.history.replaceState(null, '', '/');
    fireEvent.pointerEnter(link);
    expect(link.getAttribute('href')).toBe('/privacy/');
  });

  it('Given returnTo を渡さない・ルームの外の場所 / When リンクを押す / Then 戻る先を付けない', () => {
    window.history.replaceState(null, '', '/poker/');
    render(<SiteFooter newTab />);
    const link = within(screen.getByRole('contentinfo')).getByRole('link', { name: /^データの扱い/ });
    fireEvent.click(link);
    expect(link.getAttribute('href')).toBe('/privacy/');
  });

  it('Given 中クリック（auxclick） / When 押す / Then 戻る先を付けてから新しいタブで開く', () => {
    window.history.replaceState(null, '', '/dice/?room=ABC123');
    render(<SiteFooter newTab />);
    const link = within(screen.getByRole('contentinfo')).getByRole('link', { name: /^使い方/ });
    fireEvent(link, new MouseEvent('auxclick', { bubbles: true, button: 1 }));
    expect(link.getAttribute('href')).toBe('/guide/?back=%2Fdice%2F%3Froom%3DABC123');
  });
});
