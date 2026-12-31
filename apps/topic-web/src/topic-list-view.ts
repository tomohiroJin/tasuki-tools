/**
 * お題の一覧の画面の判断（#448・`docs/adr/0015` MUST 1）。React にも I/O にも依存しない。
 *
 * 題の規則は topic-core の関数を通す（画面に写しを持たない）。画面が先に確かめるのは、
 * 1 行の誤りで全体が落ちないように、入る行だけを送るためである。
 */
import {
  addToList,
  checkListTitle,
  INITIAL_TOPIC_STATE,
  splitListLines,
  topicListRejectMessageFor,
  type ListRejectedLine,
  type ListRejectReason,
  type TopicList,
  type TopicListItem,
} from '@tasuki/topic-core';
import { LIST_NOW_TITLE_PREFIX, LIST_NOW_TITLE_SUFFIX } from './copy';

/** 主の区画の面。 */
export type Face = 'write' | 'list';

/**
 * 最初に出す面。一覧に話題があり、書きかけが無いときは一覧（ほかの人が出した話題に気づけるように）。
 * 呼ぶのは最初の一覧が届いた時だけ。その後は、ほかの人の操作で切り替えない。
 */
export function initialFace(list: TopicList, draftBlank: boolean): Face {
  return list.items.length > 0 && draftBlank ? 'list' : 'write';
}

/** 足せなかった行を、欄に残す行と、もう一覧にある行の数に分ける（もうある題は欄に戻さない） */
function sortRejected(rejected: readonly ListRejectedLine[]): { keep: ListRejectedLine[]; listed: number } {
  const keep = rejected.filter((line) => line.reason !== 'duplicate');
  return { keep, listed: rejected.length - keep.length };
}

/** 貼り付けた字から、送る行、欄に残す行（理由つき）、もう一覧にある行の数を決める。 */
export function planAdd(list: TopicList, text: string): { send: string[]; keep: ListRejectedLine[]; listed: number } {
  const { state, rejected } = addToList({ ...INITIAL_TOPIC_STATE, list }, splitListLines(text));
  return { send: state.list.items.slice(list.items.length).map((i) => i.title), ...sortRejected(rejected) };
}

/** 戻す行を欄の先頭へ置く。待つ間に書いた字は消さない。 */
export function restoreLines(current: string, lines: readonly string[]): string {
  return [...lines, current].filter((line) => line !== '').join('\n');
}

/**
 * 足す欄。`sent` は返事を待っている行（待っていなければ null）。`rejected` は理由を出して欄に残した行、
 * `listed` はもう一覧にあったので除いた行の数。
 */
export interface AddState {
  readonly text: string;
  readonly sent: readonly string[] | null;
  readonly rejected: readonly ListRejectedLine[];
  readonly listed: number;
}

export const IDLE_ADD: AddState = { text: '', sent: null, rejected: [], listed: 0 };

/** 「足す」を押した。返事を待つ間と、入る行が無いときは送らない（`send` が null）。 */
export function submitAdd(state: AddState, list: TopicList): { state: AddState; send: readonly string[] | null } {
  if (state.sent !== null) return { state, send: null };
  const { send, keep, listed } = planAdd(list, state.text);
  if (send.length === 0 && keep.length === 0 && listed === 0) return { state, send: null };
  const text = keep.map((line) => line.title).join('\n');
  const sent = send.length === 0 ? null : send;
  return { state: { text, sent, rejected: keep, listed }, send: sent };
}

/**
 * 返事が届いた。`refused` はサーバーが足せなかった行（受け取り）で、null は失敗か入り直し（控えた行を全部戻す）。
 * 届いた一覧にすでにある題は戻さない（足せていた行を、もう一度送らせない）。
 */
export function settleAdd(state: AddState, refused: readonly ListRejectedLine[] | null, list: TopicList): AddState {
  if (state.sent === null) return state;
  const { keep, listed } = sortRejected(refused ?? []);
  const titles = new Set(list.items.map((i) => i.title));
  const back = refused === null ? state.sent.filter((title) => !titles.has(title)) : keep.map((line) => line.title);
  return {
    text: restoreLines(state.text, back),
    sent: null,
    rejected: [...keep, ...state.rejected],
    listed: state.listed + listed,
  };
}

/** ほかの操作の失敗のコード。これ以外の失敗が届いたら、一覧の操作も通らなかったとみなす。 */
const OTHER_FAILURES: ReadonlySet<string> = new Set([
  'AI_UNLOCK_FAILED',
  'RATE_LIMITED',
  'GENERATION_COOLDOWN',
  // 入り直しの拒否。操作が通ったかは、入れた後に届く一覧で決める
  'JOIN_RATE_LIMITED',
]);

export function failsList(code: string): boolean {
  return !OTHER_FAILURES.has(code);
}

/**
 * 直している話題。`from` は直し始めた時の題（ほかの人の直しを黙って上書きしない）、
 * `sent` は送った題（返事が来るまで欄を閉じない）。
 */
export interface EditState {
  readonly id: string;
  readonly from: string;
  readonly draft: string;
  readonly error: string | null;
  readonly sent: string | null;
}

export function startEdit(id: string, title: string): EditState {
  return { id, from: title, draft: title, error: null, sent: null };
}

/** 「保存」を押した。`state` が null なら欄を閉じる（打ち替えていないときも）。 */
export function submitEdit(list: TopicList, state: EditState): { state: EditState | null; send: string | null } {
  if (state.sent !== null) return { state, send: null };
  const checked = checkListTitle(list, state.draft, state.id);
  if (checked.isErr()) return { state: { ...state, error: topicListRejectMessageFor(checked.error) }, send: null };
  const title = checked.value;
  const current = list.items.find((i) => i.id === state.id)?.title;
  if (title === state.from || title === current) return { state: null, send: null };
  return { state: { ...state, error: null, sent: title }, send: title };
}

/**
 * 直した返事が届いた。null なら欄を閉じる。待つ間に打ち足した字があれば閉じない。
 * `changed` は今の題を `from` にする（もう一度「保存」を押すと上書きする）。
 */
export function settleEdit(state: EditState, reason: ListRejectReason | null, current: string): EditState | null {
  if (reason === null) {
    const sent = state.sent ?? state.from;
    return state.draft.trim() === sent ? null : { ...state, from: sent, sent: null, error: null };
  }
  const message = topicListRejectMessageFor(reason);
  if (reason !== 'changed') return { ...state, sent: null, error: message };
  return { ...state, from: current, sent: null, error: `${message}${LIST_NOW_TITLE_PREFIX}${current}${LIST_NOW_TITLE_SUFFIX}` };
}

/** 消した後にフォーカスを置く行（次の行、無ければ前の行、無ければ null = 足す欄）。 */
export function focusAfterRemove(items: readonly TopicListItem[], id: string): string | null {
  const at = items.findIndex((i) => i.id === id);
  return items[at + 1]?.id ?? items[at - 1]?.id ?? null;
}
