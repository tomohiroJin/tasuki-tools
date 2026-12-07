import { SITE_PAGES, type SitePageId } from './site-pages.js';

/** フッターの文言（書体の base 層に収める。`tests/site-footer-copy-fits-font-base.test.ts`）。 */
export const SITE_FOOTER_TEXT = {
  navLabel: 'このサイトについて',
  newTabNote: '（新しいタブで開きます）',
} as const;

export interface SiteFooterProps {
  /** 道具の画面では true。新しいタブで開き、道具の接続を保つ。 */
  readonly newTab?: boolean;
  /** 説明のページでだけ渡す。そのリンクに `aria-current="page"` を付ける。 */
  readonly current?: SitePageId;
}

/**
 * 玄関と全道具の画面の下端に置く、説明のページへのリンク（#738）。見た目は部品層の `.ui-site-footer`。
 */
export function SiteFooter({ newTab = false, current }: SiteFooterProps) {
  return (
    <footer className="ui-site-footer">
      <nav aria-label={SITE_FOOTER_TEXT.navLabel}>
        <ul>
          {SITE_PAGES.map((page) => (
            <li key={page.id}>
              <a
                href={page.href}
                {...(newTab ? { target: '_blank', rel: 'noopener' } : {})}
                {...(current === page.id ? { 'aria-current': 'page' as const } : {})}
              >
                {page.title}
                {newTab ? <span className="ui-visually-hidden">{SITE_FOOTER_TEXT.newTabNote}</span> : null}
              </a>
            </li>
          ))}
        </ul>
      </nav>
    </footer>
  );
}
