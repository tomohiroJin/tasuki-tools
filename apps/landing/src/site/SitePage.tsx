import { useEffect, type ReactNode } from 'react';
import { SITE_PAGES, SiteFooter, parseReturnTo, withReturnTo, type SitePageId } from '@tasuki/web-kit/room';
import './site.css';
import './site-art.css';

/** 戻る操作の字（書体の base 層に収める。`tests/site/site-copy-fits-font-base.test.tsx`）。 */
export const SITE_RETURN_TEXT = { top: 'トップへ戻る', room: 'ルームへ戻る' } as const;

/**
 * 説明のページの中のリンクの行き先（#763・#767）。ルームの中から開かれた（`?back=` がある）ときは、戻る先を持ったまま移る。
 * 札から「使い方」の道具の節へ移っても、「ルームへ戻る」が元のルームを指し続ける。ページ間のリンクはここから作る（戻る先を付ける処理を 1 か所に寄せる）。
 *
 * @param path 末尾に `/` を付けた経路（`/guide/`）
 * @param hash 移り先の節の id（`t-poker`）。`#` は付けない
 */
export function siteHref(path: string, hash?: string): string {
  const returnTo = parseReturnTo(window.location.search);
  const base = returnTo === null ? path : withReturnTo(path, returnTo);
  return hash === undefined ? base : `${base}#${hash}`;
}

/**
 * 説明のページの経路（末尾に `/`）。`SITE_PAGES` が正本で、経路の文字列を直に書かない（#767）。
 * `siteHref(sitePath('guide'), 't-poker')` のように、戻る先を付ける `siteHref` の第 1 引数に渡す。
 */
export function sitePath(id: SitePageId): string {
  const page = SITE_PAGES.find((p) => p.id === id);
  if (!page) throw new Error(`知らないページです: ${id}`);
  return page.href;
}

/**
 * 検索の結果に出る一行（#943）。`index.html` は 1 枚で玄関の紹介を持つので、説明のページは描くときに差し替える。
 * 画面には出ない字なので、書体の base 層の決まりは掛からない。
 */
const SITE_DESCRIPTIONS: Record<SitePageId, string> = {
  about: 'Tasuki は、チームで集まって進める作業のための、ブラウザで使う道具の集まりです。登録は要りません。',
  guide: 'Tasuki の使い方。ルームを作り、参加用 URL を送り、道具の札を押すまでの手順と、道具ごとの使い方です。',
  privacy: 'Tasuki がどこに何を置き、いつ消えるかをまとめた、データの扱いの説明です。',
  contact: 'Tasuki への要望や困りごとを送る、お問い合わせの案内です。',
};

function setDescription(content: string): void {
  let meta = document.head.querySelector<HTMLMetaElement>('meta[name="description"]');
  if (meta === null) {
    meta = document.createElement('meta');
    meta.name = 'description';
    document.head.append(meta);
  }
  meta.content = content;
}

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
 *
 * **戻る先（#763）**: ルームの中の玄関・道具から開かれたときは、URL の `?back=`（同じオリジンの経路だけ。`parseReturnTo` が検証する）に
 * 元のルームの場所が入っている。題字と「ルームへ戻る」はそこへ戻り（合言葉を持ったまま入れる）、フッターのリンクも同じ戻る先を持って移る。
 * 無い・受け取れない形のときは今まで通りトップ（`/`）へ戻る。
 *
 * **器は既定（72rem）**（#767・`docs/adr/0025` の追記）。絵と段組みで読む画面なので、細い 1 段（`--prose`）にしない。
 */
export function SitePage({ id, children }: SitePageProps) {
  const page = SITE_PAGES.find((p) => p.id === id);
  if (!page) throw new Error(`知らないページです: ${id}`);

  const returnTo = parseReturnTo(window.location.search);

  useEffect(() => {
    document.title = `${page.title} | Tasuki`;
    setDescription(SITE_DESCRIPTIONS[id]);
  }, [id, page.title]);

  return (
    <div className="site-shell">
      <main className="ui-page site-page">
        <header className="site-page-head">
          <a className="site-brand" href={returnTo ?? '/'}>
            Tasuki
          </a>
          <a className="ui-button ui-button--quiet" href={returnTo ?? '/'}>
            {returnTo === null ? SITE_RETURN_TEXT.top : SITE_RETURN_TEXT.room}
          </a>
        </header>
        <h1 className="site-page-title">{page.title}</h1>
        {children}
      </main>
      <SiteFooter current={id} returnTo={returnTo} />
    </div>
  );
}
