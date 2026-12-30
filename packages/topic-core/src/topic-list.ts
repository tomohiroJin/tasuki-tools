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
}

export interface TopicList {
  readonly items: readonly TopicListItem[];
  /** 次に採番する番号。**消しても戻さない**（古い画面の操作が別の話題に当たらないように） */
  readonly nextId: number;
}

export type ListRejectReason = "blank" | "too-long" | "control" | "duplicate" | "full";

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

/** 入る行だけを末尾へ足し、入らなかった行を理由つきで返す。 */
export function addToList(
  s: TopicState,
  titles: readonly string[],
): { state: TopicState; rejected: ListRejectedLine[] } {
  let list = s.list;
  const rejected: ListRejectedLine[] = [];
  for (const raw of titles) {
    const checked = checkListTitle(list, raw);
    if (checked.isErr()) {
      rejected.push({ title: raw.trim(), reason: checked.error });
      continue;
    }
    const item: TopicListItem = { id: `t-${list.nextId}`, title: checked.value, votes: null };
    list = { items: [...list.items, item], nextId: list.nextId + 1 };
  }
  return { state: list === s.list ? s : { ...s, list }, rejected };
}

/** 題を直す。無い `id` と、同じ題への直しは同じ参照。票数は残す。 */
export function editInList(s: TopicState, id: string, title: string): Result<TopicState, ListRejectReason> {
  const target = s.list.items.find((i) => i.id === id);
  if (target === undefined) return ok(s);
  return checkListTitle(s.list, title, id).map((next) =>
    next === target.title
      ? s
      : withItems(s, s.list.items.map((i) => (i.id === id ? { ...i, title: next } : i))),
  );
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

export function clearList(s: TopicState): TopicState {
  return s.list.items.length === 0 ? s : withItems(s, []);
}

/** 話題の題をいまのお題に写す（本文は空）。一覧は変えない。無い `id` は同じ参照。 */
export function raiseFromList(s: TopicState, id: string): TopicState {
  const item = s.list.items.find((i) => i.id === id);
  return item === undefined ? s : setManualTopic(s, { title: item.title, body: "" });
}

function withItems(s: TopicState, items: readonly TopicListItem[]): TopicState {
  return { ...s, list: { ...s.list, items } };
}
