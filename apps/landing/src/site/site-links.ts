/**
 * 説明のページのリンク先の正本（#738・#767）。
 *
 * - `CONTACT_EMAIL`: お問い合わせの窓口（メール）。ページは宛て先を字で出し、コピーと `mailto:` で送れるようにする（#767・利用者の決め 2026-12-09）。
 * - `SECURITY_URL`: `public/.well-known/security.txt` の `Contact` と同じ値（`tests/site/site-links.test.ts` が突き合わせる）。ページからは案内しない。
 */
export const REPO_URL = 'https://github.com/tomohiroJin/tasuki-tools';

/** お問い合わせの宛て先（メール）。 */
export const CONTACT_EMAIL = 'contact@niku9.click';

/** セキュリティの問題の知らせ方（`SECURITY.md`）。 */
export const SECURITY_URL = 'https://github.com/tomohiroJin/tasuki-tools/blob/main/SECURITY.md';
