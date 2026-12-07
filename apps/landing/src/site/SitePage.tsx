import { useEffect, type ReactNode } from 'react';
import { SITE_PAGES, SiteFooter, type SitePageId } from '@tasuki/web-kit/room';
import './site.css';

export interface SitePageProps {
  readonly id: SitePageId;
  /** 本文（h2 から始める。h1 は枠が出す）。 */
  readonly children?: ReactNode;
}

/**
 * 説明のページの枠（#738）。上端に題字（`/` へのリンク）と「トップへ戻る」、ページの題（h1）、本文、下端にフッター。
 *
 * **ルームに接続しない**（`Root` が `App` より前に分けるので、ここには同期フックが無い）。
 * ページの間・トップへの移動は素の `<a href>`（全体の読み込み。ルーターを足さない）。
 */
export function SitePage({ id, children }: SitePageProps) {
  const page = SITE_PAGES.find((p) => p.id === id);
  if (!page) throw new Error(`知らないページです: ${id}`);

  useEffect(() => {
    document.title = `${page.title} | Tasuki`;
  }, [page.title]);

  return (
    <div className="site-shell">
      <main className="ui-page ui-page--prose site-page">
        <header className="site-page-head">
          <a className="site-brand" href="/">
            Tasuki
          </a>
          <a className="ui-button ui-button--quiet" href="/">
            トップへ戻る
          </a>
        </header>
        <h1 className="site-page-title">{page.title}</h1>
        {children}
      </main>
      <SiteFooter current={id} />
    </div>
  );
}
