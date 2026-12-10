import type { ReactNode } from 'react';
import { SITE_PAGES, parseReturnTo, withReturnTo, type SitePageId } from '@tasuki/web-kit/room';

export interface SiteLinkProps {
  /** 行き先の説明のページ。経路は `SITE_PAGES` から引く（写しを作らない）。 */
  readonly page: SitePageId;
  readonly children: ReactNode;
}

/**
 * 説明のページの本文から別の説明のページへ進むリンク（#763）。
 * 戻る先（`?back=`）を持って開かれたページでは、進んだ先にも同じ戻る先を持たせ、「ルームへ戻る」が元のルームのままになるようにする。
 * 戻る先が無い・受け取れない形なら、素の経路（トップへ戻る）。
 */
export function SiteLink({ page, children }: SiteLinkProps) {
  const entry = SITE_PAGES.find((p) => p.id === page);
  if (!entry) throw new Error(`知らないページです: ${page}`);
  const back = parseReturnTo(window.location.search);
  return <a href={back === null ? entry.href : withReturnTo(entry.href, back)}>{children}</a>;
}
