/**
 * 「Tasuki について」（#738）。道具の一覧は `tools.ts` から来る（写しを作らない）。
 */
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { AboutPage } from '../../src/site/AboutPage.js';
import { REPO_URL } from '../../src/site/site-links.js';
import { OFF_HAND_TOOLS, TOOLS } from '../../src/tools.js';

afterEach(cleanup);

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

  it('Given 紹介のページ / When 3 つの性質を読む / Then データの行方とお問い合わせへの内部リンクがある', () => {
    render(<AboutPage />);

    const main = screen.getByRole('main');
    expect(within(main).getByRole('link', { name: 'データの行方' })).toHaveAttribute('href', '/privacy/');
    expect(within(main).getByRole('link', { name: 'お問い合わせ' })).toHaveAttribute('href', '/contact/');
  });

  it('Given 紹介のページ / When 「ルームの中身は消えます」を読む / Then ファイルに書かない言い切りに、AI のお題だけは道具がディスクに記録を残すことがある但し書きが付く', () => {
    render(<AboutPage />);

    const text = screen.getByRole('main').textContent ?? '';
    expect(text).toContain('メモリにだけ置きます');
    expect(text).toContain('ただし、AI で作ったお題だけは別で、作るのに使う道具がサーバーのディスクに記録を残すことがあります');
  });
});
