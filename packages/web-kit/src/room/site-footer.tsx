import type { SyntheticEvent } from 'react';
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
   * - 渡さない（`undefined`）: 描く時点の場所（`location`）が「ルームの中」（`?room=` がある）なら、`href` にその場所を付ける。
   *   描いた後に URL が変わる玄関に追従するため、ポインターが乗る・フォーカス・右クリック・押す・中クリックでも付け直す。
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
  // 描く時点の場所から、戻る先を `href` に入れる（右クリックの「新しいタブで開く」「リンクをコピー」・キーボードのメニューは `href` 属性を読むので、押す前に入っている必要がある）
  const followsLocation = returnTo === undefined;
  const target = followsLocation ? currentReturnTarget() : returnTo;
  return (
    <footer className="ui-site-footer">
      <nav aria-label={SITE_FOOTER_TEXT.navLabel}>
        {SITE_PAGES.map((page) => (
          <a
            key={page.id}
            href={target == null ? page.href : withReturnTo(page.href, target)}
            {...(followsLocation ? refreshHandlers(page.href) : {})}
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

/** いまの場所の戻る先（ルームの中なら経路＋クエリ・外なら null）。描く側が `window` を持たない環境では null。 */
function currentReturnTarget(): string | null {
  return typeof window === 'undefined' ? null : returnTargetOf(window.location);
}

/**
 * リンクに触れる直前・押す瞬間に、`href` を今の場所で付け直す。
 * 玄関は描いた後に URL を書き換える（`?room=` を足す）ので、描いたときの値だけでは古くなる。
 * ポインターが乗る・フォーカスが来る・右クリック（キーボードのメニューも）・押す・中クリックのどれでも読み直す。
 */
function refreshHandlers(href: string) {
  const refresh = (event: SyntheticEvent<HTMLAnchorElement>): void => {
    const target = currentReturnTarget();
    event.currentTarget.href = target === null ? href : withReturnTo(href, target);
  };
  return {
    onPointerEnter: refresh,
    onFocus: refresh,
    onContextMenu: refresh,
    onClick: refresh,
    onAuxClick: refresh,
  };
}
