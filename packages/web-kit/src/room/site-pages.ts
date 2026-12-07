/**
 * 説明のページ（紹介・使い方・データの行方・お問い合わせ）の一覧（#738）。
 * 玄関の `Root` もフッターも、ここを正本にする（経路・題の写しを作らない）。
 */
export type SitePageId = 'about' | 'guide' | 'privacy' | 'contact';

export interface SitePage {
  readonly id: SitePageId;
  /** ページの題（フッターのリンクの字・h1・`document.title`）。書体の base 層に収める。 */
  readonly title: string;
  /** 末尾に `/` を付けた経路。 */
  readonly href: string;
}

export const SITE_PAGES: readonly SitePage[] = [
  { id: 'about', title: 'Tasuki について', href: '/about/' },
  { id: 'guide', title: '使い方', href: '/guide/' },
  { id: 'privacy', title: 'データの行方', href: '/privacy/' },
  { id: 'contact', title: 'お問い合わせ', href: '/contact/' },
];

/**
 * pathname からページを引く。`href` と、末尾の `/` を落とした字面の完全一致だけを見る
 * （大文字小文字は区別する。クエリ・ハッシュは pathname に入らない）。それ以外は null（玄関）。
 */
export function sitePageOf(pathname: string): SitePageId | null {
  for (const page of SITE_PAGES) {
    if (pathname === page.href || pathname === page.href.slice(0, -1)) return page.id;
  }
  return null;
}
