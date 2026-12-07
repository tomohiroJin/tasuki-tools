/**
 * 「お問い合わせ」（#738）。窓口は GitHub の Issues とセキュリティの案内だけ。メールアドレスは載せない。
 */
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { ContactPage } from '../../src/site/ContactPage.js';
import { NEW_ISSUE_URL, SECURITY_URL } from '../../src/site/site-links.js';

afterEach(cleanup);

describe('お問い合わせのページ', () => {
  it('Given お問い合わせのページ / When リンクを見る / Then NEW_ISSUE_URL と SECURITY_URL があり、mailto のリンクは無い', () => {
    render(<ContactPage />);

    const hrefs = screen.getAllByRole('link').map((a) => a.getAttribute('href'));
    expect(hrefs).toContain(NEW_ISSUE_URL);
    expect(hrefs).toContain(SECURITY_URL);
    expect(hrefs.filter((h) => h?.startsWith('mailto:'))).toEqual([]);
  });

  it('Given お問い合わせのページ / When 行き先のリンクを見る / Then 段落にリンクだけがあるので、押せる部品（ui-button）にして当たりを 44px 以上にする', () => {
    render(<ContactPage />);

    for (const url of [NEW_ISSUE_URL, SECURITY_URL]) {
      const link = screen.getAllByRole('link').find((a) => a.getAttribute('href') === url);
      expect(link?.className).toContain('ui-button');
    }
  });

  it('Given お問い合わせのページ / When 本文を読む / Then メールアドレスの形の字が無い', () => {
    render(<ContactPage />);

    expect(screen.getByRole('main').textContent).not.toMatch(/[\w.+-]+@[\w-]+\.[\w.-]+/);
  });
});
