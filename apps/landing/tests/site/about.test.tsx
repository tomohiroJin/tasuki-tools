/**
 * 「Tasuki について」（#738）。道具の一覧は `tools.ts` から来る（写しを作らない）。
 */
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { AboutPage } from '../../src/site/AboutPage.js';
import { REPO_URL, THIRD_PARTY_LICENSES_PATH } from '../../src/site/site-links.js';
import { OFF_HAND_TOOLS, TOOLS } from '../../src/tools.js';
import { ZONES } from '../../src/table/zones.js';

afterEach(() => {
  cleanup();
  window.history.replaceState(null, '', '/');
});

describe('紹介のページ', () => {
  it('Given TOOLS と OFF_HAND_TOOLS / When 紹介のページを描く / Then 道具の札が区画ごとに並び、名前・一行の説明・「使い方」の同じ道具の節へのリンクが全部そろう', () => {
    render(<AboutPage />);

    const section = screen.getByRole('heading', { level: 2, name: '道具の一覧' }).closest('section')!;
    const zones = within(section).getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
    expect(zones).toEqual(ZONES.map((z) => z.title));
    const cards = [...section.querySelectorAll<HTMLAnchorElement>('a.site-tool-card')];
    const tools = [...TOOLS, ...OFF_HAND_TOOLS];
    expect(cards).toHaveLength(tools.length);
    for (const tool of tools) {
      const card = cards.find((a) => a.getAttribute('href') === `/guide/#t-${tool.id}`);
      expect(card, `${tool.name} の札`).toBeDefined();
      expect(card!.querySelector('.site-tool-name')?.textContent).toBe(tool.name);
      expect(card!.querySelector('.site-tool-sum')?.textContent).toBe(tool.summary);
      // 札は、その道具の区画の中に置く
      const zoneTitle = card!.closest('section')!.querySelector('h3')!.textContent;
      expect(zoneTitle).toBe(ZONES.find((z) => z.id === tool.zone)!.title);
    }
  });

  it('Given ルームの中から開かれた（?back=） / When 札のリンクを見る / Then 戻る先を持ったまま使い方へ移る', () => {
    window.history.replaceState(null, '', '/about/?back=%2Fpoker%2F%3Froom%3DABC123');
    render(<AboutPage />);

    const card = [...document.querySelectorAll<HTMLAnchorElement>('a.site-tool-card')].find((a) => a.href.includes('t-poker'))!;
    expect(card.getAttribute('href')).toBe(`/guide/?back=${encodeURIComponent('/poker/?room=ABC123')}#t-poker`);
    window.history.replaceState(null, '', '/');
  });

  it('Given 紹介のページ / When リンクを見る / Then GitHub のリポジトリへのリンクが REPO_URL', () => {
    render(<AboutPage />);

    expect(screen.getByRole('link', { name: 'GitHub のリポジトリ' })).toHaveAttribute('href', REPO_URL);
  });

  it('Given 紹介のページ / When ライセンスを読む / Then MIT と書き、使っているソフトウェアと書体のライセンスへのリンクがある（#740）', () => {
    render(<AboutPage />);

    expect(screen.getByRole('main').textContent).toContain('MIT ライセンス');
    expect(screen.getByRole('link', { name: '使っているソフトウェアと書体のライセンス' })).toHaveAttribute('href', THIRD_PARTY_LICENSES_PATH);
  });

  it('Given 紹介のページ / When 3 つの性質を読む / Then データの扱いとお問い合わせへの内部リンクがある', () => {
    render(<AboutPage />);

    const main = screen.getByRole('main');
    expect(within(main).getByRole('link', { name: 'データの扱い' })).toHaveAttribute('href', '/privacy/');
    expect(within(main).getByRole('link', { name: 'お問い合わせ' })).toHaveAttribute('href', '/contact/');
  });

  it('Given ルームから開かれた（?back= がある） / When 本文のリンクを見る / Then データの扱い・お問い合わせへのリンクが同じ戻る先を持つ（説明のページの間で戻る先を保つ・#763 レビュー）', () => {
    const back = '/poker/?room=ABC123';
    window.history.replaceState(null, '', `/about/?back=${encodeURIComponent(back)}`);
    render(<AboutPage />);

    const main = screen.getByRole('main');
    const q = `back=${encodeURIComponent(back)}`;
    expect(within(main).getByRole('link', { name: 'データの扱い' })).toHaveAttribute('href', `/privacy/?${q}`);
    expect(within(main).getByRole('link', { name: 'お問い合わせ' })).toHaveAttribute('href', `/contact/?${q}`);
  });

  it('Given 紹介のページ / When 「ルームの中身は消えます」を読む / Then ファイルに書かない言い切りの中身にお題を含めず（お題はディスクに記録が残りうる）、AI のお題の説明は載せない（#763）', () => {
    render(<AboutPage />);

    const text = screen.getByRole('main').textContent ?? '';
    // 「データの扱い」の一部の AI の 1 行と食い違わないよう、言い切りに「ふだんは」を付ける（#763 レビュー）
    expect(text).toContain('ふだんはメモリにだけ置きます');
    expect(text).toContain('ルームの中身（名前・票・記録）');
    expect(text).not.toContain('名前・票・お題・記録');
    expect(text).not.toContain('AI で作ったお題');
    expect(text).not.toContain('ディスクに記録を残す');
  });
});
