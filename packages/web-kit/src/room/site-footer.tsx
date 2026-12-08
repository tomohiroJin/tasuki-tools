import type { MouseEvent } from 'react';
import { SITE_PAGES, returnTargetOf, withReturnTo, type SitePageId } from './site-pages.js';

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
  /**
   * 説明のページから「ルームへ戻る」で戻る先（検証済みの経路）。
   * - 渡さない（`undefined`）: リンクを押す・中クリックする瞬間の場所（`location`）が「ルームの中」（`?room=` がある）なら、その場所を付ける。
   *   玄関・道具の画面で使う。ルームの外ならそのまま（トップへ戻る）
   * - `null`: 戻る先を付けない
   * - 文字列: 4 つのリンクにその戻る先を付ける。説明のページの間を移っても戻る先を保つ（#763）
   */
  readonly returnTo?: string | null;
}

/**
 * 玄関と全道具の画面の下端に置く、説明のページへのリンク（#738）。見た目は部品層の `.ui-site-footer`。
 */
export function SiteFooter({ newTab = false, current, returnTo }: SiteFooterProps) {
  return (
    <footer className="ui-site-footer">
      <nav aria-label={SITE_FOOTER_TEXT.navLabel}>
        {SITE_PAGES.map((page) => (
          <a
            key={page.id}
            href={returnTo == null ? page.href : withReturnTo(page.href, returnTo)}
            onClick={returnTo === undefined ? (event) => attachReturnTo(event, page.href) : undefined}
            onAuxClick={returnTo === undefined ? (event) => attachReturnTo(event, page.href) : undefined}
            {...(newTab ? { target: '_blank', rel: 'noopener' } : {})}
            {...(current === page.id ? { 'aria-current': 'page' as const } : {})}
          >
            {page.title}
            {newTab ? <span className="ui-visually-hidden">{SITE_FOOTER_TEXT.newTabNote}</span> : null}
          </a>
        ))}
      </nav>
    </footer>
  );
}

/**
 * 押す瞬間の場所がルームの中なら、リンクの行き先に戻る先を付ける。
 * 玄関は作った後に URL を書き換える（`?room=` を足す）ので、描いたときの値でなく、押したときの場所を読む。
 */
function attachReturnTo(event: MouseEvent<HTMLAnchorElement>, href: string): void {
  const target = returnTargetOf(window.location);
  if (target !== null) event.currentTarget.href = withReturnTo(href, target);
}
