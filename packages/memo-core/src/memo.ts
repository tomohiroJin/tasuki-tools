/**
 * メモの操作（#956・`docs/adr/0045`・設計 §3）。直接遷移関数＋`Result`（`docs/adr/0016`）。
 *
 * 操作が失敗したときは状態を作らない。時刻と名前は呼ぶ側が渡す（このパッケージは時計も名簿も知らない）。
 * 何も変わらない操作は、同じ参照を返す。
 */
import { err, ok, type Result } from "neverthrow";
import type { MemoError } from "./errors.js";
import { MAX_BODY_LENGTH, MAX_ITEMS, MAX_KEYWORD_LENGTH, MAX_REMOVED, REMOVED_TTL_MS } from "./limits.js";
import { blockEnd, itemOf, settle, visibleItems, withParent } from "./tree.js";
import type { MemoItem, MemoState } from "./types.js";

/** 整えた後の 2 つの欄の字 */
export interface MemoText {
  readonly keyword: string;
  readonly body: string;
}

/** 改行とタブの並び（1 件は 1 行なので、空白 1 つにする） */
const BREAKS = /[\t\n\r\u2028\u2029]+/g;
/** 上を置き換えた後に残る制御文字 */
const CONTROL = /\p{Cc}/u;

const normalize = (text: string): string => text.replace(BREAKS, " ").trim();

/** 2 つの欄の字の判定（直す前に画面も使う）。通れば、整えた字を返す */
export function checkMemoText(keyword: string, body: string): Result<MemoText, MemoError> {
  const text = { keyword: normalize(keyword), body: normalize(body) };
  if (CONTROL.test(text.keyword) || CONTROL.test(text.body)) return err({ code: "MEMO_INVALID_CHARACTER" });
  if (text.keyword === "" && text.body === "") return err({ code: "MEMO_EMPTY" });
  if (text.keyword.length > MAX_KEYWORD_LENGTH) return err({ code: "MEMO_KEYWORD_TOO_LONG" });
  if (text.body.length > MAX_BODY_LENGTH) return err({ code: "MEMO_BODY_TOO_LONG" });
  return ok(text);
}

/**
 * 足す前の判定。画面も送る前に同じものを使う（`count` は一覧のいまの件数）。
 * 通れば、整えた字を返す。
 */
export function checkMemo(count: number, keyword: string, body: string): Result<MemoText, MemoError> {
  return count >= MAX_ITEMS ? err({ code: "MEMO_FULL" }) : checkMemoText(keyword, body);
}

/**
 * 1 件足す。親の指定が無ければ末尾へ、あればその親の子の末尾へ。子を親に指したら、その親の子にする
 * （画面は親を送るが、古い画面に備える）。指した 1 件が無ければ `MEMO_PARENT_GONE`。
 * 区切りは `topicId`。**親があれば親の区切りが勝つ**。
 * `at` はサーバーが受けた時刻、`by` はその時の表示名。
 */
export function addMemo(
  state: MemoState,
  {
    keyword,
    body,
    at,
    by,
    parentId = null,
    topicId = null,
  }: MemoText & {
    readonly at: number;
    readonly by: string;
    readonly parentId?: string | null;
    readonly topicId?: string | null;
  },
): Result<MemoState, MemoError> {
  const visible = visibleItems(state);
  return checkMemo(visible.length, keyword, body).andThen((text) => {
    const item: MemoItem = { id: `m-${state.nextId}`, ...text, at, by, topicId, parentId: null };
    const nextId = state.nextId + 1;
    if (parentId === null) return ok({ ...state, entries: [...state.entries, { item }], nextId });
    const target = visible.find((candidate) => candidate.id === parentId);
    if (target === undefined) return err<MemoState, MemoError>({ code: "MEMO_PARENT_GONE" });
    const headId = target.parentId ?? target.id;
    // 消した親から上がった 1 件を親にするなら、ここで本当に親なしにする
    const entries = state.entries.map((entry) => (itemOf(entry).id === headId ? withParent(entry, null) : entry));
    const end = blockEnd(
      entries,
      entries.findIndex((entry) => itemOf(entry).id === headId),
    );
    const child = { item: { ...item, parentId: headId, topicId: target.topicId } };
    return ok({ ...state, entries: settle([...entries.slice(0, end), child, ...entries.slice(end)]), nextId });
  });
}

/** 直す。時刻と書いた人は、足した時のまま。字が変わらなければ同じ参照を返す */
export function editMemo(
  state: MemoState,
  { id, keyword, body }: MemoText & { readonly id: string },
): Result<MemoState, MemoError> {
  const current = visibleItems(state).find((item) => item.id === id);
  if (current === undefined) return err({ code: "MEMO_GONE" });
  return checkMemoText(keyword, body).map((text) =>
    text.keyword === current.keyword && text.body === current.body
      ? state
      : {
          ...state,
          entries: state.entries.map((entry) =>
            "item" in entry && entry.item.id === id ? { item: { ...entry.item, ...text } } : entry,
          ),
        },
  );
}

/** 期限の過ぎた消した 1 件を取り除く（持ち続けない・`docs/adr/0011`）。取り除くものが無ければ同じ参照を返す */
export function pruneRemoved(state: MemoState, now: number): MemoState {
  const entries = state.entries.filter((entry) => "item" in entry || now - entry.removedAt <= REMOVED_TTL_MS);
  return entries.length === state.entries.length ? state : { ...state, entries: settle(entries) };
}

/** 消した 1 件が {@link MAX_REMOVED} 件を超えたら、消した時の古いものから取り除く */
function capRemoved(state: MemoState): MemoState {
  const removed = state.entries.flatMap((entry) => ("removed" in entry ? [entry] : []));
  const excess = new Set([...removed].sort((a, b) => a.removedAt - b.removedAt).slice(0, -MAX_REMOVED));
  if (excess.size === 0) return state;
  return { ...state, entries: settle(state.entries.filter((entry) => !("removed" in entry && excess.has(entry)))) };
}

/** 消した印をつける（並びの中に残すので、戻すと元の場所になる）。`now` は単調時計 */
export function removeMemo(
  state: MemoState,
  { id, now }: { readonly id: string; readonly now: number },
): Result<MemoState, MemoError> {
  if (!visibleItems(state).some((item) => item.id === id)) return err({ code: "MEMO_GONE" });
  const pruned = pruneRemoved(state, now);
  const entries = pruned.entries.map((entry) =>
    "item" in entry && entry.item.id === id ? { removed: entry.item, removedAt: now } : entry,
  );
  return ok(capRemoved({ ...pruned, entries }));
}

/**
 * 消した印を外す（同じ `id`・時刻・書いた人・場所）。
 * **すでに見えていれば、何も変えない**（2 人が続けて戻しても 1 件）。
 */
export function restoreMemo(
  state: MemoState,
  { id, now }: { readonly id: string; readonly now: number },
): Result<MemoState, MemoError> {
  const visible = visibleItems(state);
  if (visible.some((item) => item.id === id)) return ok(state);
  const pruned = pruneRemoved(state, now);
  if (!pruned.entries.some((entry) => "removed" in entry && entry.removed.id === id)) return err({ code: "MEMO_GONE" });
  if (visible.length >= MAX_ITEMS) return err({ code: "MEMO_FULL" });
  const entries = pruned.entries.map((entry) =>
    "removed" in entry && entry.removed.id === id ? { item: entry.removed } : entry,
  );
  return ok({ ...pruned, entries });
}
