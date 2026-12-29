/**
 * 広い幅（64rem 以上）か。広い幅は盤の右に脇（タブとパターンの札）、積む幅は盤の下に札の 1 列とログのシート（#769）。
 * 幅の境目は `docs/adr/0025` 決定 1 の範囲構文。幅は実行中にも変わりうるので、変化を購読する。
 * `matchMedia` を持たない環境（jsdom）では積む幅として扱う。
 */
import { useMediaQuery } from '@tasuki/web-kit/room';

const QUERY = '(width >= 64rem)';

export function useWideRail(): boolean {
  return useMediaQuery(QUERY);
}
