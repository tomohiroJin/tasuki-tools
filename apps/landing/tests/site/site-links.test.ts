/**
 * お問い合わせのリンク先の突き合わせ（#738・#767）。`security.txt` の連絡先は `SECURITY_URL`（ページからは案内しないが、公開の窓口として残す）。
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { findRepoRoot } from '../support/repo-root.js';
import { describe, expect, it } from 'vitest';
import { CONTACT_EMAIL, REPO_URL, SECURITY_URL, THIRD_PARTY_LICENSES_PATH } from '../../src/site/site-links.js';

const securityTxt = readFileSync(join(findRepoRoot(), 'apps/landing/public/.well-known/security.txt'), 'utf8');

describe('site-links', () => {
  it('Given public/.well-known/security.txt / When Contact を読む / Then SECURITY_URL と等しく、REPO_URL で始まる', () => {
    const m = securityTxt.match(/^Contact:\s*(\S+)$/m);
    expect(m, 'security.txt に Contact が見つからない').not.toBeNull();
    expect(m![1]).toBe(SECURITY_URL);
    expect(SECURITY_URL.startsWith(`${REPO_URL}/`)).toBe(true);
  });

  it('Given THIRD_PARTY_LICENSES_PATH / When public の実体を読む / Then 書体（OFL）と依存（MIT）の文がある（#740）', () => {
    const text = readFileSync(join(findRepoRoot(), 'apps/landing/public', THIRD_PARTY_LICENSES_PATH), 'utf8');
    expect(text).toContain('SIL OPEN FONT LICENSE Version 1.1');
    expect(text).toContain('react (MIT)');
  });

  it('Given CONTACT_EMAIL / When 見る / Then 利用者が決めた窓口のアドレス', () => {
    expect(CONTACT_EMAIL).toBe('contact@niku9.click');
  });
});
