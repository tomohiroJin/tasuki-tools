/**
 * 「Tasuki について」（#738）。道具の一覧は `tools.ts` から来る（写しを作らない）。
 */
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { AboutPage } from '../../src/site/AboutPage.js';
import { REPO_URL } from '../../src/site/site-links.js';
import { OFF_HAND_TOOLS, TOOLS } from '../../src/tools.js';

afterEach(() => {
  cleanup();
  window.history.replaceState(null, '', '/');
});

describe('紹介のページ', () => {
  it('Given TOOLS と OFF_HAND_TOOLS / When 紹介のページを描く / Then 道具の一覧の名前と一行の説明が同じ順・同じ字で並ぶ', () => {
    render(<AboutPage />);

    const section = screen.getByRole('heading', { level: 2, name: '道具の一覧' }).closest('section')!;
    const names = [...section.querySelectorAll('dt')].map((e) => e.textContent);
    const summaries = [...section.querySelectorAll('dd')].map((e) => e.textContent);
    const tools = [...TOOLS, ...OFF_HAND_TOOLS];
    expect(names).toEqual(tools.map((t) => t.name));
    expect(summaries).toEqual(tools.map((t) => t.summary));
  });

  it('Given 紹介のページ / When リンクを見る / Then GitHub のリポジトリへのリンクが REPO_URL', () => {
    render(<AboutPage />);

    expect(screen.getByRole('link', { name: 'GitHub のリポジトリ' })).toHaveAttribute('href', REPO_URL);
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
