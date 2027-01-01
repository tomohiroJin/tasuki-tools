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

/** 一覧の 1 件の位置（一覧の上端からの距離） */
export interface RowBox {
  readonly id: string;
  readonly top: number;
  readonly bottom: number;
}

/** 読んでいる位置の目印。上端から下で始まる行が先、途中から見えている行は後 */
export function anchorsOf(rows: readonly RowBox[]): RowBox[] {
  const below = rows.filter((row) => row.bottom > 0);
  return [...below.filter((row) => row.top >= 0), ...below.filter((row) => row.top < 0)];
}

/** 中身が替わった後に、送り位置をずらす量。残っている最初の目印を、元の所へ戻す */
export function shiftFor(anchors: readonly RowBox[], tops: ReadonlyMap<string, number>): number {
  for (const anchor of anchors) {
    const top = tops.get(anchor.id);
    if (top !== undefined) return top - anchor.top;
  }
  return 0;
}
