/**
 * 送ったが、足せたと分かっていない 1 件の一覧（#956・純粋）。**字を失わせない**ための控えである。
 *
 * 返事（`memo.ack`）は通し番号で当てる（届いた一覧の中身から推論しない・#784）。`failure` が null の間は返事待ちで、
 * 画面には出さない。理由が付いた 1 件だけが、欄のそばに「欄に戻す」を添えて残る。
 */
import { memoErrorMessageFor, type MemoAckOutcome } from '@tasuki/memo-core';

export interface Unsent {
  readonly seq: number;
  readonly keyword: string;
  readonly body: string;
  /** 足せなかった（確かめられなかった）理由。null は返事待ち */
  readonly failure: string | null;
}

export const sending = (list: readonly Unsent[], seq: number, keyword: string, body: string): readonly Unsent[] => [
  ...list,
  { seq, keyword, body, failure: null },
];

export const without = (list: readonly Unsent[], seq: number): readonly Unsent[] => list.filter((u) => u.seq !== seq);

/** 返事を当てる。足せていたら控えを捨て、断られたら理由を付ける */
export function acked(list: readonly Unsent[], seq: number, outcome: MemoAckOutcome): readonly Unsent[] {
  if (outcome === 'added') return without(list, seq);
  return list.map((u) => (u.seq === seq ? { ...u, failure: memoErrorMessageFor(outcome) } : u));
}

/** 返事を待っている全部に理由を付ける（切断など）。無ければ同じ参照を返す */
export function failPending(list: readonly Unsent[], reason: string): readonly Unsent[] {
  if (!list.some((u) => u.failure === null)) return list;
  return list.map((u) => (u.failure === null ? { ...u, failure: reason } : u));
}
