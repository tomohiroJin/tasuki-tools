import { parseReturnTo, withReturnTo } from '@tasuki/web-kit/room';

/**
 * 説明のページの中のリンクの行き先。ルームの中から開かれた（`?back=` がある）ときは、戻る先を持ったまま移る（#763・#767）。
 * 札から「使い方」の道具の節へ移っても、「ルームへ戻る」が元のルームを指し続ける。
 *
 * @param path 末尾に `/` を付けた経路（`/guide/`）
 * @param hash 移り先の節の id（`t-poker`）。`#` は付けない
 */
export function siteHref(path: string, hash?: string): string {
  const returnTo = parseReturnTo(window.location.search);
  const base = returnTo === null ? path : withReturnTo(path, returnTo);
  return hash === undefined ? base : `${base}#${hash}`;
}
