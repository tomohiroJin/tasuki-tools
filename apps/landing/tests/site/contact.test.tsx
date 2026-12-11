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

  it('Given お問い合わせのページ / When 返事のことを読む / Then お返事できるとは限らないと書き、利用者が言っていない約束（すべて読んでいる）は書かない', () => {
    render(<ContactPage />);

    const text = screen.getByRole('main').textContent ?? '';
    expect(text).toContain('お返事できるとは限りません');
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

  it('Given お問い合わせのページ / When 宛て先の字を見る / Then @ の直後に折り返しの位置（wbr）があり、字そのものは変わらない（語の途中で折れない）', () => {
    render(<ContactPage />);

    const text = document.querySelector('.site-address-text')!;
    expect(text.textContent).toBe(CONTACT_EMAIL);
    const wbr = text.querySelector('wbr');
    expect(wbr, '@ の後ろの wbr').not.toBeNull();
    expect(wbr!.previousSibling?.textContent).toMatch(/@$/);
    expect(wbr!.nextSibling?.textContent).toBe(CONTACT_EMAIL.split('@')[1]);
  });

  it('Given お問い合わせのページ / When 返事のことを読む / Then 感謝と、お返事できるとは限らないことを組み合わせた文で書く', () => {
    render(<ContactPage />);

    const text = screen.getByRole('main').textContent ?? '';
    expect(text).toContain('ご意見・ご要望をいただき、ありがとうございます。');
    expect(text).toContain('個人が空いた時間で動かしているため、すべてのお問い合わせにお返事できるとは限りません。');
  });

  it('Given 知らせの領域 / When まだ何も押していない / Then 空で、見える字を持たない', () => {
    render(<ContactPage />);

    expect(screen.getByRole('status').textContent).toBe('');
  });

  it('Given すでに「コピーしました」が出ている / When もう一度コピーして同じ結果になる / Then 知らせはいったん空になってから入り直す（読み上げに二度目が届く）', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { ...window.navigator, clipboard: { writeText } });
    render(<ContactPage />);
    const button = screen.getByRole('button', { name: 'アドレスをコピー' });
    fireEvent.click(button);
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('コピーしました'));

    const seen: string[] = [];
    const observer = new MutationObserver(() => seen.push(screen.getByRole('status').textContent ?? ''));
    observer.observe(screen.getByRole('status'), { childList: true, characterData: true, subtree: true });
    fireEvent.click(button);
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('コピーしました'));
    await Promise.resolve();
    observer.disconnect();

    expect(seen, '空になってから入り直す').toEqual(['', 'コピーしました。']);
  });

  it('Given コピーできない / When 続けて 2 回押す / Then 二度目も知らせが空を経て入り直す', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('denied'));
    vi.stubGlobal('navigator', { ...window.navigator, clipboard: { writeText } });
    Object.defineProperty(document, 'execCommand', { value: vi.fn(() => false), configurable: true });
    render(<ContactPage />);
    const button = screen.getByRole('button', { name: 'アドレスをコピー' });
    fireEvent.click(button);
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('コピーできません'));

    const seen: string[] = [];
    const observer = new MutationObserver(() => seen.push(screen.getByRole('status').textContent ?? ''));
    observer.observe(screen.getByRole('status'), { childList: true, characterData: true, subtree: true });
    fireEvent.click(button);
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(seen.length).toBeGreaterThanOrEqual(2));
    observer.disconnect();

    expect(seen[0]).toBe('');
    expect(seen.at(-1)).toContain('コピーできません');
  });
});
