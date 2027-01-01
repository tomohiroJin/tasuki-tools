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

/** 消した 1 件の控え（戻すために持つ。**配る形には載せない**） */
export interface RemovedMemo {
  readonly item: MemoItem;
  /** 消す前の直前の 1 件の `id`。先頭だったら null */
  readonly afterId: string | null;
  /** 消す前の添字。直前の 1 件が無くなっていた時の戻し先 */
  readonly index: number;
  /** 消した時の単調時計の値（期限の判定に使う） */
  readonly removedAt: number;
}

/** 並びは配列の順。`nextId` は次に振る番号。`removed` は消した順（新しいものが末尾） */
export interface MemoState {
  readonly items: readonly MemoItem[];
  readonly nextId: number;
  readonly removed: readonly RemovedMemo[];
}

export const INITIAL_MEMO_STATE: MemoState = { items: [], nextId: 1, removed: [] };
