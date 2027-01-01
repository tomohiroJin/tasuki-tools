/**
 * 一覧の見せ方の判断（#956・純粋）。
 */
import type { MemoItem, MemoNotice, MemoReleased } from '@tasuki/memo-core';
import { ADDED_ONE, addedMany, MOVED_MANY, movedBy, destinationChanged, releasedTo, sortedBy } from './copy';

/** 前に見た id に無い分 */
export function addedSince(seen: ReadonlySet<string>, items: readonly MemoItem[]): MemoItem[] {
  return items.filter((item) => !seen.has(item.id));
}

/** 自分が足した id を除いた分。表示名では見分けない（同じ名前の人がいる） */
export function byOthers(items: readonly MemoItem[], ownIds: ReadonlySet<string>): MemoItem[] {
  return items.filter((item) => !ownIds.has(item.id));
}

/** 知らせのうち、読み上げに使う分。`released` は話題が消えて移った件数 */
export type Happened =
  | (Pick<MemoNotice, 'name' | 'action'> & { readonly section?: string | undefined })
  | { readonly action: 'released'; readonly count: MemoReleased['count'] }
  /** 足す先が替わった。`title` は替わった後の先 */
  | { readonly action: 'stage'; readonly title: string };

/** 足した分の文。1 件なら中身、2 件以上は件数 */
function addedText(items: readonly MemoItem[]): string {
  const [first] = items;
  if (first === undefined) return '';
  if (items.length === 1) return ADDED_ONE(first.by, [first.keyword, first.body].filter((t) => t !== '').join(' '));
  return addedMany(items.length);
}

/** 動かした分は 1 文（同じ人なら名前を言う）、並べ直しは最後の 1 回だけ */
function noticeTexts(all: readonly Happened[]): string[] {
  const notices = all.flatMap((n) => (n.action === 'released' || n.action === 'stage' ? [] : [n]));
  const stage = all.flatMap((n) => (n.action === 'stage' ? [n.title] : [])).at(-1);
  const released = all.reduce((sum, n) => sum + (n.action === 'released' ? n.count : 0), 0);
  const movers = new Set(notices.filter((n) => n.action === 'move').map((n) => n.name));
  const [mover] = movers;
  const moved = mover === undefined ? '' : movers.size === 1 ? movedBy(mover) : MOVED_MANY;
  const last = notices.filter((n) => n.action !== 'move').at(-1);
  return [
    stage === undefined ? '' : destinationChanged(stage),
    released === 0 ? '' : releasedTo(released),
    moved,
    last === undefined || last.action === 'move' ? '' : sortedBy(last.name, last.action, last.section),
  ];
}

/** まとまりの知らせの文（足した・動かした・並べ直したを 1 つにする） */
export function announcementFor(items: readonly MemoItem[], notices: readonly Happened[] = []): string {
  return (
    [addedText(items), ...noticeTexts(notices)]
      .filter((text) => text !== '')
      // 中身が「。」で終わる時は、重ねない
      .reduce((all, text) => (all === '' ? text : `${all.replace(/。+$/, '')}。${text}`), '')
  );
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

/**
 * 区切り `topicId` の、両方にある 1 件の順か親が替わったか。区切りを出入りした 1 件があっても true。
 * 足す・消す・字を直すだけと、ほかの区切りの中だけの変化は false
 */
export function isRearranged(before: readonly MemoItem[], after: readonly MemoItem[], topicId: string | null): boolean {
  const was = new Map(before.map((item) => [item.id, item]));
  const mine = (items: readonly MemoItem[]): readonly MemoItem[] => items.filter((item) => item.topicId === topicId);
  return (
    isReordered(mine(before), mine(after)) ||
    after.some((item) => {
      const old = was.get(item.id);
      if (old === undefined || (old.topicId !== topicId && item.topicId !== topicId)) return false;
      return old.topicId !== item.topicId || old.parentId !== item.parentId;
    })
  );
}

/** 「末尾を見ている」の判断と、その時の送り位置 */
export interface EndState {
  readonly atEnd: boolean;
  readonly top: number;
}

/**
 * 判断のきっかけ。`observed` はいまの寸法を見ただけ（利用者が送った・大きさや中身が替わった）、
 * `revealed` は画面が行を送った後、`followed` は画面が末尾へ送った後、`adding` は初めて見る 1 件が入る直前、
 * `held` は区切りのある一覧で、末尾へ送らずに読んでいる所を保った後（開く・閉じる・上の区切りに足された）
 */
export type EndTrigger = 'observed' | 'revealed' | 'followed' | 'adding' | 'held';

/**
 * 「末尾を見ている」の次の判断。**この判断を替えるのは、ここだけである。**
 *
 * - 末尾へ送ったら、末尾を見ている
 * - 送り位置が控えと違えば、利用者が送った（画面が送った分は、送った直後にここへ通して控える）。いまの位置で決め直す
 * - 送り位置が同じなら大きさか中身が替わっただけなので、**前の判断をそのまま残す**（true へも上げない）
 * - 中身や枠が替わって前の位置が取れなくなり、ブラウザが端で丸めたのも同じで、前の判断を残す
 * - 画面が行を送った時は、実際に送ったら決め直し、送らなければ変えない
 * - 読んでいる所を保った後は、送り位置が変わらなくても中身が替わっているので、いまの寸法で決め直す
 * - 初めて見る 1 件が入る直前は、`observed` と同じに判断した上で、いまの寸法で端に居れば true
 *   （端では下へ送っても位置が動かず、ここで見ないと戻せない）
 *
 * `slack` は知らせで一時的に縮んでいる分で、画面が行を送った時と保った時の判断にだけ使う（`adding` も数えない）。
 */
export function judgeEnd(
  previous: EndState,
  now: { scrollTop: number; clientHeight: number; scrollHeight: number },
  trigger: EndTrigger,
  slack = 0,
): EndState {
  const top = now.scrollTop;
  const moved = top !== previous.top;
  if (trigger === 'followed') return { atEnd: true, top };
  if (trigger === 'held') return { atEnd: isAtEnd(now, slack), top };
  if (trigger === 'revealed') return { atEnd: moved ? isAtEnd(now, slack) : previous.atEnd, top };
  const limit = now.scrollHeight - now.clientHeight;
  // 前の位置がもう取れず、端に居るのは、ブラウザが丸めた分（端に居るかは 1px の端数を許す）
  const clamped = previous.top > limit && top >= limit - 1;
  const atEnd = moved && !clamped ? isAtEnd(now) : previous.atEnd;
  return { atEnd: atEnd || (trigger === 'adding' && isAtEnd(now)), top };
}

/**
 * 末尾へ送る時の送り先。**末尾へ送る所は、全部ここを通す。**
 *
 * - `slack`（知らせで一時的に縮んでいる分）は送らない
 * - 直している行がある時は、その行の上端が見える範囲の上端より上へ行くまでは送らない。
 *   `rowOffset` は、行の上端が見える範囲の上端からどれだけ下にあるか（行が無ければ null）
 * - 行がもう上へ外れている（利用者が自分で送った）時は、行へ引き戻さず末尾を追う
 * - いまの位置より戻す向きには送らない
 */
export function followTop(
  now: { scrollTop: number; clientHeight: number; scrollHeight: number },
  slack: number,
  rowOffset: number | null,
): number {
  // 知らせが無ければ scrollHeight を渡す（端はブラウザが決める。引き算すると端数が残る）
  const end = slack === 0 ? now.scrollHeight : now.scrollHeight - now.clientHeight - slack;
  // 1px 未満の上へのはみ出しは丸めの分
  const limit = rowOffset === null || rowOffset < -1 ? end : now.scrollTop + rowOffset;
  return Math.max(now.scrollTop, Math.min(end, limit));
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
