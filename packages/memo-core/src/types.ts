/**
 * メモの状態（#956・`docs/adr/0045`・設計 §3）。
 */

/** メモの 1 件。書いた人は、足した時の表示名の写し（参加者 ID は持たない・決定 4） */
export interface MemoItem {
  /** `m-<番号>`。使い回さない */
  readonly id: string;
  /** 空でもよい */
  readonly keyword: string;
  /** 空なら、キーワードがある */
  readonly body: string;
  /** サーバーが受けた時刻（epoch ms） */
  readonly at: number;
  /** 足した時の表示名の写し */
  readonly by: string;
}

/**
 * 一覧の並びの 1 こま。消した 1 件は、戻せる間、**消した印（`removedAt`）をつけて元の並びに残す**
 * （どの順で消して戻しても、元の並びになる）。消した方は字の入った項目の名前が違うので、
 * 絞り込まずに取り出すと型で落ちる（配る形に載らない・`projection.ts`）。
 */
export type MemoEntry =
  | { readonly item: MemoItem }
  | {
      readonly removed: MemoItem;
      /** 消した時の単調時計の値（期限と、捨てる順の判定に使う） */
      readonly removedAt: number;
    };

/** 並びは配列の順。`nextId` は次に振る番号 */
export interface MemoState {
  readonly entries: readonly MemoEntry[];
  readonly nextId: number;
}

export const INITIAL_MEMO_STATE: MemoState = { entries: [], nextId: 1 };
