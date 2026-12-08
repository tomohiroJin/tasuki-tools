/**
 * 説明のページ（紹介・使い方・データの扱い・お問い合わせ）の一覧（#738）。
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
  { id: 'privacy', title: 'データの扱い', href: '/privacy/' },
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

/**
 * 説明のページへ付ける、戻る先の引数の名前（`/privacy/?back=%2Fpoker%2F%3Froom%3DABC`）。
 * 玄関の `?from=<道具の ID>`（`@tasuki/room-core` の `RETURN_PARAM`・#638）とは別物（綴りも意味も違う）。
 */
export const SITE_BACK_PARAM = 'back';

/** 戻る先として受ける長さの上限（URL を膨らませない。ルームのコードを含む普通の経路は 100 字に届かない）。 */
const RETURN_MAX_LENGTH = 512;

/** 戻る先を検証するときの、基準のオリジン（外へ出たかどうかを見る物差し。実在しない名前）。 */
const RETURN_BASE = 'https://return.invalid';

/**
 * 戻る先として受け取れる**同じオリジンの経路（`/…`＋クエリ）**か。
 * 外のサイトへ飛ばす形（スキーム付き・`//`・バックスラッシュ・制御文字・符号化された制御文字や `\`・`..` で `//` に化ける経路）はすべて落とす（オープンリダイレクトにしない）。
 */
function isSameOriginPath(raw: string): boolean {
  if (raw.length === 0 || raw.length > RETURN_MAX_LENGTH) return false;
  if (!raw.startsWith('/') || raw.startsWith('//')) return false;
  if (raw.includes('\\')) return false;
  // 制御文字（改行・タブほか）と DEL。URL の構文解析は途中のタブ・改行を黙って捨てるので、`/\t/evil` が `//evil` に化ける
  for (const ch of raw) {
    const code = ch.codePointAt(0)!;
    if (code < 0x20 || code === 0x7f) return false;
  }
  if (/%(?:[01][0-9a-f]|7f|5c)/i.test(raw)) return false;
  let url: URL;
  try {
    url = new URL(raw, RETURN_BASE);
  } catch {
    return false;
  }
  if (url.origin !== RETURN_BASE) return false;
  // 正規化の結果（`/..//evil` は `//evil`）も、同じ条件を満たす
  const normalized = url.pathname + url.search;
  return normalized.startsWith('/') && !normalized.startsWith('//') && !normalized.includes('\\');
}

/**
 * `search`（`location.search`）の `?back=` を、戻る先として読む。受け取れない形なら null（トップへ戻る）。
 * 返すのは検証済みの経路（`/…`＋クエリ）で、そのまま `href` に使ってよい。
 */
export function parseReturnTo(search: string): string | null {
  const raw = new URLSearchParams(search).get(SITE_BACK_PARAM);
  if (raw === null || !isSameOriginPath(raw)) return null;
  const url = new URL(raw, RETURN_BASE);
  return url.pathname + url.search;
}

/** 説明のページの経路に、戻る先を付ける（`/privacy/` → `/privacy/?back=…`）。戻る先は検証済みの経路を渡す。 */
export function withReturnTo(href: string, returnTo: string): string {
  return `${href}?${SITE_BACK_PARAM}=${encodeURIComponent(returnTo)}`;
}

/**
 * いまの場所が「ルームの中」なら、戻る先（経路＋クエリ）を返す。ルームの中とは、URL に `?room=` がある場所（玄関も道具も同じ）。
 * ルームの外（`?room=` が無い・空）・説明のページ自身・戻る先として読めない場所は null（トップへ戻る）。
 */
export function returnTargetOf(location: { readonly pathname: string; readonly search: string }): string | null {
  const room = new URLSearchParams(location.search).get('room');
  if (room === null || room === '') return null;
  if (sitePageOf(location.pathname) !== null) return null;
  const target = location.pathname + location.search;
  return isSameOriginPath(target) ? target : null;
}
