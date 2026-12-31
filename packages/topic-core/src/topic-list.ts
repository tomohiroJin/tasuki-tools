/**
 * お題の一覧の規則（#448）。
 *
 * **題の規則は {@link checkListTitle} の 1 か所だけに置く。** 足す・直すのどちらもここを通す。
 * 画面も同じ関数で、送る前に入らない行を見分ける。
 *
 * 状態が変わらない操作は**同じ参照を返す**（同期サーバーが「配るか」を参照の比較で決める）。
 */
import { err, ok, type Result } from "neverthrow";
import { MAX_LIST_ITEMS, MAX_LIST_TITLE } from "./limits.js";
import { setManualTopic, type TopicState } from "./topic.js";

export interface TopicListItem {
  readonly id: string;
  readonly title: string;
  /** 投票の順を戻したときの票数。戻していなければ null */
  readonly votes: number | null;
  /** 場に出したことがある。直す・動かすでは残る */
  readonly raised: boolean;
}

export interface TopicList {
  readonly items: readonly TopicListItem[];
  /** 次に採番する番号。**消しても戻さない**（古い画面の操作が別の話題に当たらないように） */
  readonly nextId: number;
}

/** `changed` は直すときだけ: 直し始めた時の題から、ほかの人が変えていた */
export type ListRejectReason = "blank" | "too-long" | "control" | "duplicate" | "full" | "changed";

export interface ListRejectedLine {
  readonly title: string;
  readonly reason: ListRejectReason;
}

/** 制御文字（C0 と DEL）。進行タイマーのステップ名と同じ範囲。 */
// eslint-disable-next-line no-control-regex -- 制御文字を拒むのが目的
const CONTROL_CHARS = /[\u0000-\u001F\u007F]/;

/**
 * 題が一覧に入れられるかを見て、入れる形（前後の空白を落とした字）を返す。
 * `exceptId` は直す対象（自分との重複は数えず、件数の上限も見ない）。
 */
export function checkListTitle(list: TopicList, raw: string, exceptId?: string): Result<string, ListRejectReason> {
  const title = raw.trim();
  if (title === "") return err("blank");
  if (CONTROL_CHARS.test(title)) return err("control");
  if (title.length > MAX_LIST_TITLE) return err("too-long");
  if (list.items.some((i) => i.id !== exceptId && i.title === title)) return err("duplicate");
  if (exceptId === undefined && list.items.length >= MAX_LIST_ITEMS) return err("full");
  return ok(title);
}

/**
 * 行頭の箇条書きの印。「・」「•」はそのまま、「-」「*」「1.」「1)」は後ろに空白があるときだけ
 * （「-1 の扱い」「3.5 の話」を削らない）。
 */
const LIST_MARKER = /^(?:[・•]|(?:[-*]|\d+[.)])\s)/;

/**
 * 貼り付けた字を 1 行 1 件に分ける。空行は捨て、前後の空白は落とし、行の中のタブは空白にする
 * （タブは制御文字なので、残すと拒まれる）。2 行以上なら行頭の箇条書きの印を 1 つ落とす
 * （1 行だけのときは、打った字をそのまま残す）。
 */
export function splitListLines(text: string): string[] {
  const lines = nonBlank(text.split(/\r\n|\r|\n/).map((line) => line.replace(/\t/g, " ")));
  return lines.length < 2 ? lines : nonBlank(lines.map((line) => line.replace(LIST_MARKER, "")));
}

const nonBlank = (lines: readonly string[]): string[] => lines.map((l) => l.trim()).filter((l) => l !== "");

/**
 * 入る行だけを足し、入らなかった行を理由つきで返す。`atIndex` を省けば末尾、範囲の外は端に丸める
 * （消した話題を元の位置へ戻すときに使う）。`votes` は `titles` と同じ並びで、足せた行にその行の票数を付ける。
 */
export function addToList(
  s: TopicState,
  titles: readonly string[],
  atIndex?: number,
  votes?: readonly (number | null)[],
): { state: TopicState; rejected: ListRejectedLine[] } {
  let list = s.list;
  let at = Math.min(Math.max(atIndex ?? list.items.length, 0), list.items.length);
  const rejected: ListRejectedLine[] = [];
  for (const [line, raw] of titles.entries()) {
    const checked = checkListTitle(list, raw);
    if (checked.isErr()) {
      rejected.push({ title: raw.trim(), reason: checked.error });
      continue;
    }
    const item: TopicListItem = { id: `t-${list.nextId}`, title: checked.value, votes: votes?.[line] ?? null, raised: false };
    list = { items: [...list.items.slice(0, at), item, ...list.items.slice(at)], nextId: list.nextId + 1 };
    at += 1;
  }
  return { state: list === s.list ? s : { ...s, list }, rejected };
}

/** その話題がいま場に出ているか。状態に持たず、題で決める（題は一覧の中で重ならない） */
export function isOnStage(topic: { readonly title: string } | null, item: { readonly title: string }): boolean {
  return topic?.title === item.title;
}

/**
 * 題を直す。無い `id` と、今と同じ題への直しは同じ参照。票数と印は残す。
 * `from` は直し始めた時の題。今の題が違えば直さない（先の直しを黙って消さない）。
 * 場に出ている話題なら、場のお題の題も一緒に変える（本文と生成の帳簿は残す）。
 */
export function editInList(
  s: TopicState,
  id: string,
  title: string,
  from: string,
): Result<TopicState, ListRejectReason> {
  const target = s.list.items.find((i) => i.id === id);
  if (target === undefined || title.trim() === target.title) return ok(s);
  if (target.title !== from) return err("changed");
  return checkListTitle(s.list, title, id).map((next) => {
    const edited = withItems(s, s.list.items.map((i) => (i.id === id ? { ...i, title: next } : i)));
    return s.topic !== null && isOnStage(s.topic, target) ? { ...edited, topic: { ...s.topic, title: next } } : edited;
  });
}

export function removeFromList(s: TopicState, id: string): TopicState {
  const items = s.list.items.filter((i) => i.id !== id);
  return items.length === s.list.items.length ? s : withItems(s, items);
}

/** `toIndex` の位置へ動かす。範囲の外は端に丸める。 */
export function moveInList(s: TopicState, id: string, toIndex: number): TopicState {
  const from = s.list.items.findIndex((i) => i.id === id);
  if (from < 0) return s;
  const to = Math.min(Math.max(toIndex, 0), s.list.items.length - 1);
  if (to === from) return s;
  const items = [...s.list.items];
  const [item] = items.splice(from, 1);
  items.splice(to, 0, item!);
  return withItems(s, items);
}

/**
 * 渡された順と票数に並べ替える（#423）。話題は `id` で結び、無ければ同じ `title` で結ぶ（題は一覧の中で重ならない）。
 * **`id` で結ぶ分を先に全部決める**（題の一致で横取りしない）。渡されなかった話題は今の順で末尾に残して票数を外す。
 * 1 つも結べなければ何も変えない（前に付いた票数を消すだけの操作にしない）。
 * 変わるのは順と票数だけで、変わらなければ同じ参照。`unmatched` は結べなかった分の、`ranked` の中の添字。
 */
export function applyListOrder(
  s: TopicState,
  ranked: readonly { readonly id: string | null; readonly title: string; readonly votes: number }[],
): { state: TopicState; unmatched: number[] } {
  const rest = new Map(s.list.items.map((i) => [i.id, i]));
  const take = (item: TopicListItem | undefined): TopicListItem | undefined => {
    if (item !== undefined) rest.delete(item.id);
    return item;
  };
  const byId = ranked.map(({ id }) => (id === null ? undefined : take(rest.get(id))));
  const matched = ranked.map(({ title }, at) => byId[at] ?? take([...rest.values()].find((i) => i.title === title)));
  const head: TopicListItem[] = [];
  const unmatched: number[] = [];
  matched.forEach((item, at) => {
    const { votes } = ranked[at]!;
    if (item === undefined) unmatched.push(at);
    else head.push(item.votes === votes ? item : { ...item, votes });
  });
  if (head.length === 0) return { state: s, unmatched };
  const tail = [...rest.values()].map((i) => (i.votes === null ? i : { ...i, votes: null }));
  const items = [...head, ...tail];
  const same = items.every((item, at) => item === s.list.items[at]);
  return { state: same ? s : withItems(s, items), unmatched };
}

/** `ids` の話題をまとめて消す（押した人に見えていた話題だけ。同時に足された話題を、知らせずに消さない）。 */
export function clearList(s: TopicState, ids: readonly string[]): TopicState {
  const items = s.list.items.filter((i) => !ids.includes(i.id));
  return items.length === s.list.items.length ? s : withItems(s, items);
}

/**
 * 話題の題をいまのお題に写し（本文は空）、話題に「出した」を付ける。無い `id` は同じ参照。
 * その話題がもう場に出ていれば、お題には触れない（書き足した本文を消さない）。
 */
export function raiseFromList(s: TopicState, id: string): TopicState {
  const item = s.list.items.find((i) => i.id === id);
  if (item === undefined) return s;
  const marked = item.raised ? s : withItems(s, s.list.items.map((i) => (i.id === id ? { ...i, raised: true } : i)));
  return isOnStage(s.topic, item) ? marked : setManualTopic(marked, { title: item.title, body: "" });
}

function withItems(s: TopicState, items: readonly TopicListItem[]): TopicState {
  return { ...s, list: { ...s.list, items } };
}
