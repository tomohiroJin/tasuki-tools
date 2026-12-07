/**
 * お問い合わせのリンク先の突き合わせ（#738）。`security.txt` の連絡先と、ページのリンクが同じ所を指す。
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { findRepoRoot } from '../support/repo-root.js';
import { describe, expect, it } from 'vitest';
import { NEW_ISSUE_URL, REPO_URL, SECURITY_URL } from '../../src/site/site-links.js';

const securityTxt = readFileSync(join(findRepoRoot(), 'apps/landing/public/.well-known/security.txt'), 'utf8');

describe('site-links', () => {
  it('Given public/.well-known/security.txt / When Contact を読む / Then SECURITY_URL と等しく、REPO_URL で始まる', () => {
    const m = securityTxt.match(/^Contact:\s*(\S+)$/m);
    expect(m, 'security.txt に Contact が見つからない').not.toBeNull();
    expect(m![1]).toBe(SECURITY_URL);
    expect(SECURITY_URL.startsWith(`${REPO_URL}/`)).toBe(true);
  });

  it('Given NEW_ISSUE_URL / When 見る / Then 同じリポジトリの Issues の新規作成を指す', () => {
    expect(NEW_ISSUE_URL).toBe(`${REPO_URL}/issues/new/choose`);
  });
});
