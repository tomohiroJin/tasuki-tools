/**
 * 一覧の見せ方の判断（#956・純粋）。
 */
import type { MemoItem } from '@tasuki/memo-core';
import { ADDED_ONE, addedMany } from './copy';

/** 前に見た id に無い分 */
export function addedSince(seen: ReadonlySet<string>, items: readonly MemoItem[]): MemoItem[] {
  return items.filter((item) => !seen.has(item.id));
}

/** 自分が足した id を除いた分。表示名では見分けない（同じ名前の人がいる） */
export function byOthers(items: readonly MemoItem[], ownIds: ReadonlySet<string>): MemoItem[] {
  return items.filter((item) => !ownIds.has(item.id));
}

/** まとまりの知らせの文。1 件なら中身、2 件以上は件数 */
export function announcementFor(items: readonly MemoItem[]): string {
  const [first] = items;
  if (first === undefined) return '';
  if (items.length === 1) return ADDED_ONE(first.by, [first.keyword, first.body].filter((t) => t !== '').join(' '));
  return addedMany(items.length);
}

/** 末尾を見ているか。端数の倍率で残りが 0 にならないので、少しの余りは末尾とみなす */
export function isAtEnd({ scrollTop, clientHeight, scrollHeight }: { scrollTop: number; clientHeight: number; scrollHeight: number }): boolean {
  return scrollHeight - scrollTop - clientHeight <= 2;
}
