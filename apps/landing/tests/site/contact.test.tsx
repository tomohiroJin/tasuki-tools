/**
 * 「お問い合わせ」（#738・#767）。窓口はメール（`CONTACT_EMAIL`）。宛て先を字で出し、コピーと `mailto:` で送れる。
 * Issues・SECURITY.md への案内は載せない（利用者の決め 2026-12-09）。「すべて読んでいます」のような約束は書かない。
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ContactPage } from '../../src/site/ContactPage.js';
import { CONTACT_EMAIL } from '../../src/site/site-links.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('お問い合わせのページ', () => {
  it('Given お問い合わせのページ / When リンクを見る / Then CONTACT_EMAIL への mailto のリンクがあり、押せる部品（ui-button）である', () => {
    render(<ContactPage />);

    const mail = screen.getAllByRole('link').find((a) => a.getAttribute('href') === `mailto:${CONTACT_EMAIL}`);
    expect(mail, 'mailto のリンク').toBeDefined();
    expect(mail?.className).toContain('ui-button');
  });

  it('Given お問い合わせのページ / When 本文を読む / Then 宛て先が選んでコピーできる字で出る', () => {
    render(<ContactPage />);

    const main = screen.getByRole('main');
    expect(within(main).getByText(CONTACT_EMAIL)).toBeInTheDocument();
  });

  it('Given お問い合わせのページ / When リンクを見る / Then GitHub の Issues・SECURITY.md への案内は載せない', () => {
    render(<ContactPage />);

    const hrefs = screen.getAllByRole('link').map((a) => a.getAttribute('href') ?? '');
    expect(hrefs.filter((h) => h.includes('github.com'))).toEqual([]);
    expect(screen.getByRole('main').textContent).not.toMatch(/Issues|SECURITY/);
  });

  it('Given お問い合わせのページ / When 返事のことを読む / Then お返事できないこともあると書き、利用者が言っていない約束（すべて読んでいる）は書かない', () => {
    render(<ContactPage />);

    const text = screen.getByRole('main').textContent ?? '';
    expect(text).toContain('お返事できないこともあります');
    expect(text).not.toContain('すべて読んで');
  });

  it('Given クリップボードが使える / When 「アドレスをコピー」を押す / Then 宛て先を書き込み、知らせ（role=status）に「コピーしました」が出る', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { ...window.navigator, clipboard: { writeText } });
    render(<ContactPage />);

    fireEvent.click(screen.getByRole('button', { name: 'アドレスをコピー' }));

    await waitFor(() => expect(writeText).toHaveBeenCalledWith(CONTACT_EMAIL));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('コピーしました'));
    // ボタンの字は変えない
    expect(screen.getByRole('button', { name: 'アドレスをコピー' })).toBeInTheDocument();
  });
});
