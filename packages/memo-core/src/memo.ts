/**
 * メモの操作（#956・`docs/adr/0045`・設計 §3）。直接遷移関数＋`Result`（`docs/adr/0016`）。
 *
 * 操作が失敗したときは状態を作らない。時刻と名前は呼ぶ側が渡す（このパッケージは時計も名簿も知らない）。
 * 何も変わらない操作は、同じ参照を返す。
 */
import { err, ok, type Result } from "neverthrow";
import type { MemoError } from "./errors.js";
import { MAX_BODY_LENGTH, MAX_ITEMS, MAX_KEYWORD_LENGTH, MAX_REMOVED, REMOVED_TTL_MS } from "./limits.js";
import type { MemoState } from "./types.js";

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

/** 末尾に 1 件足す。`at` はサーバーが受けた時刻、`by` はその時の表示名 */
export function addMemo(
  state: MemoState,
  { keyword, body, at, by }: MemoText & { readonly at: number; readonly by: string },
): Result<MemoState, MemoError> {
  return checkMemo(state.items.length, keyword, body).map((text) => ({
    ...state,
    items: [...state.items, { id: `m-${state.nextId}`, ...text, at, by }],
    nextId: state.nextId + 1,
  }));
}

/** 直す。時刻と書いた人は、足した時のまま。字が変わらなければ同じ参照を返す */
export function editMemo(
  state: MemoState,
  { id, keyword, body }: MemoText & { readonly id: string },
): Result<MemoState, MemoError> {
  const current = state.items.find((item) => item.id === id);
  if (current === undefined) return err({ code: "MEMO_GONE" });
  return checkMemoText(keyword, body).map((text) =>
    text.keyword === current.keyword && text.body === current.body
      ? state
      : { ...state, items: state.items.map((item) => (item.id === id ? { ...item, ...text } : item)) },
  );
}

/** 期限の過ぎた控えを捨てる（持ち続けない・`docs/adr/0011`）。捨てるものが無ければ同じ参照を返す */
export function pruneRemoved(state: MemoState, now: number): MemoState {
  const alive = state.removed.filter((entry) => now - entry.removedAt <= REMOVED_TTL_MS);
  return alive.length === state.removed.length ? state : { ...state, removed: alive };
}

/** 消して、戻せるように控える。控えは直近 {@link MAX_REMOVED} 件まで。`now` は単調時計 */
export function removeMemo(
  state: MemoState,
  { id, now }: { readonly id: string; readonly now: number },
): Result<MemoState, MemoError> {
  const index = state.items.findIndex((item) => item.id === id);
  const item = state.items[index];
  if (item === undefined) return err({ code: "MEMO_GONE" });
  const entry = { item, afterId: state.items[index - 1]?.id ?? null, index, removedAt: now };
  return ok({
    ...state,
    items: state.items.filter((_, i) => i !== index),
    removed: [...pruneRemoved(state, now).removed, entry].slice(-MAX_REMOVED),
  });
}

/**
 * 消した 1 件を、同じ `id`・時刻・書いた人で戻す。場所は、消す前の直前の 1 件の後ろ。それが無ければ、
 * 元の添字（一覧の長さに丸める）。**すでに一覧にあれば、何も変えない**（2 人が続けて戻しても 1 件）。
 */
export function restoreMemo(
  state: MemoState,
  { id, now }: { readonly id: string; readonly now: number },
): Result<MemoState, MemoError> {
  if (state.items.some((item) => item.id === id)) return ok(state);
  const pruned = pruneRemoved(state, now);
  const entry = pruned.removed.find((r) => r.item.id === id);
  if (entry === undefined) return err({ code: "MEMO_GONE" });
  if (state.items.length >= MAX_ITEMS) return err({ code: "MEMO_FULL" });
  const previous = state.items.findIndex((item) => item.id === entry.afterId);
  const at = previous >= 0 ? previous + 1 : Math.min(entry.index, state.items.length);
  return ok({
    ...pruned,
    items: [...state.items.slice(0, at), entry.item, ...state.items.slice(at)],
    removed: pruned.removed.filter((r) => r !== entry),
  });
}
