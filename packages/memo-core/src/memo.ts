/**
 * メモの操作（#956・`docs/adr/0045`・設計 §3）。直接遷移関数＋`Result`（`docs/adr/0016`）。
 *
 * 操作が失敗したときは状態を作らない。時刻と名前は呼ぶ側が渡す（このパッケージは時計も名簿も知らない）。
 */
import { err, ok, type Result } from "neverthrow";
import type { MemoError } from "./errors.js";
import { MAX_BODY_LENGTH, MAX_ITEMS, MAX_KEYWORD_LENGTH } from "./limits.js";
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

/**
 * 足す前の判定。画面も送る前に同じものを使う（`count` は一覧のいまの件数）。
 * 通れば、整えた字を返す。
 */
export function checkMemo(count: number, keyword: string, body: string): Result<MemoText, MemoError> {
  if (count >= MAX_ITEMS) return err({ code: "MEMO_FULL" });
  const text = { keyword: normalize(keyword), body: normalize(body) };
  if (CONTROL.test(text.keyword) || CONTROL.test(text.body)) return err({ code: "MEMO_INVALID_CHARACTER" });
  if (text.keyword === "" && text.body === "") return err({ code: "MEMO_EMPTY" });
  if (text.keyword.length > MAX_KEYWORD_LENGTH) return err({ code: "MEMO_KEYWORD_TOO_LONG" });
  if (text.body.length > MAX_BODY_LENGTH) return err({ code: "MEMO_BODY_TOO_LONG" });
  return ok(text);
}

/** 末尾に 1 件足す。`at` はサーバーが受けた時刻、`by` はその時の表示名 */
export function addMemo(
  state: MemoState,
  { keyword, body, at, by }: MemoText & { readonly at: number; readonly by: string },
): Result<MemoState, MemoError> {
  return checkMemo(state.items.length, keyword, body).map((text) => ({
    items: [...state.items, { id: `m-${state.nextId}`, ...text, at, by }],
    nextId: state.nextId + 1,
  }));
}
