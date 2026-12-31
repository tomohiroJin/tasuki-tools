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

/** 並びは足した順（配列の順）。`nextId` は次に振る番号 */
export interface MemoState {
  readonly items: readonly MemoItem[];
  readonly nextId: number;
}

export const INITIAL_MEMO_STATE: MemoState = { items: [], nextId: 1 };
