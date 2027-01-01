/**
 * 一覧の見せ方の判断（#956・純粋）。
 */
import type { MemoItem, MemoNotice } from '@tasuki/memo-core';
import { ADDED_ONE, addedMany, MOVED_MANY, movedBy, sortedBy } from './copy';

/** 前に見た id に無い分 */
export function addedSince(seen: ReadonlySet<string>, items: readonly MemoItem[]): MemoItem[] {
  return items.filter((item) => !seen.has(item.id));
}

/** 自分が足した id を除いた分。表示名では見分けない（同じ名前の人がいる） */
export function byOthers(items: readonly MemoItem[], ownIds: ReadonlySet<string>): MemoItem[] {
  return items.filter((item) => !ownIds.has(item.id));
}

/** 知らせのうち、読み上げに使う分 */
export type Happened = Pick<MemoNotice, 'name' | 'action'>;

/** 足した分の文。1 件なら中身、2 件以上は件数 */
function addedText(items: readonly MemoItem[]): string {
  const [first] = items;
  if (first === undefined) return '';
  if (items.length === 1) return ADDED_ONE(first.by, [first.keyword, first.body].filter((t) => t !== '').join(' '));
  return addedMany(items.length);
}

/** 動かした分は 1 文（同じ人なら名前を言う）、並べ直しは最後の 1 回だけ */
function noticeTexts(notices: readonly Happened[]): string[] {
  const movers = new Set(notices.filter((n) => n.action === 'move').map((n) => n.name));
  const [mover] = movers;
  const moved = mover === undefined ? '' : movers.size === 1 ? movedBy(mover) : MOVED_MANY;
  const last = notices.filter((n) => n.action !== 'move').at(-1);
  return [moved, last === undefined || last.action === 'move' ? '' : sortedBy(last.name, last.action)];
}

/** まとまりの知らせの文（足した・動かした・並べ直したを 1 つにする） */
export function announcementFor(items: readonly MemoItem[], notices: readonly Happened[] = []): string {
  return [addedText(items), ...noticeTexts(notices)].filter((text) => text !== '').join('。');
}

/** 親の直後に子が続く並びを、入れ子にする */
export interface Node {
  readonly item: MemoItem;
  readonly children: MemoItem[];
}

export function treeOf(items: readonly MemoItem[]): Node[] {
  const nodes: Node[] = [];
  for (const item of items) {
    const head = nodes.at(-1);
    if (item.parentId !== null && head?.item.id === item.parentId) head.children.push(item);
    else nodes.push({ item, children: [] });
  }
  return nodes;
}

/** 両方にある 1 件の順が替わったか（足した・消しただけでは替わらない） */
export function isReordered(before: readonly MemoItem[], after: readonly MemoItem[]): boolean {
  const kept = new Set(after.map((item) => item.id));
  const was = new Set(before.map((item) => item.id));
  const a = before.filter((item) => kept.has(item.id));
  const b = after.filter((item) => was.has(item.id));
  return a.some((item, i) => item.id !== b[i]?.id);
}

/**
 * 並びが替わった時に「動いた」と見なす 1 件。順を保った最長の列に入らない分で、半分より多ければ選ばない
 * （並べ直しでは、見えている 1 件をそのまま目印にする）。
 */
export function movedIds(before: readonly MemoItem[], after: readonly MemoItem[]): ReadonlySet<string> {
  const rank = new Map(before.map((item, i) => [item.id, i]));
  const common = after.filter((item) => rank.has(item.id)).map((item) => item.id);
  const runs: string[][] = [];
  common.forEach((id, i) => {
    let best: string[] = [];
    for (let j = 0; j < i; j += 1) {
      if (rank.get(common[j]!)! < rank.get(id)! && runs[j]!.length > best.length) best = runs[j]!;
    }
    runs.push([...best, id]);
  });
  const steady = new Set(runs.reduce((a, b) => (b.length > a.length ? b : a), []));
  const moved = common.filter((id) => !steady.has(id));
  return new Set(moved.length * 2 > common.length ? [] : moved);
}

/** 末尾を見ているか。端数の倍率で残りが 0 にならないので、少しの余りは末尾とみなす */
export function isAtEnd(
  { scrollTop, clientHeight, scrollHeight }: { scrollTop: number; clientHeight: number; scrollHeight: number },
  /** いま一時的に縮んでいる分（知らせが消えれば戻る） */
  slack = 0,
): boolean {
  return scrollHeight - scrollTop - (clientHeight + slack) <= 2;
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
