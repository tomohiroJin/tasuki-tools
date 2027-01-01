/**
 * 送ったが、足せたと分かっていない 1 件の一覧（#956・純粋）。**字を失わせない**ための控えである。
 *
 * 返事（`memo.ack`）は通し番号で当てる（届いた一覧の中身から推論しない・#784）。`failure` が null の間は返事待ちで、
 * 送ってすぐは画面に出さない。返事が遅い 1 件（`slow`）は「送っています」と字を出し、理由が付いた 1 件は
 * 「欄に戻す」を添えて残す（字がどこにも無い間を作らない）。
 */
import { memoErrorMessageFor, type MemoRejectedOutcome } from '@tasuki/memo-core';

export interface Unsent {
  readonly seq: number;
  readonly keyword: string;
  readonly body: string;
  /** 足せなかった（確かめられなかった）理由。null は返事待ち */
  readonly failure: string | null;
  /** 返事が遅い（画面に出して待つ） */
  readonly slow: boolean;
  /** ぶら下げる先。一覧の 1 件の id か、返事を待っている足すコマンドの番号 */
  readonly parent?: string | number;
  /** 送った時に見えていた先の区切り。この 1 件の下にぶら下げる時の先の表示に使う */
  readonly topicId: string | null;
}

export const sending = (
  list: readonly Unsent[],
  seq: number,
  keyword: string,
  body: string,
  parent?: string | number,
  topicId: string | null = null,
): readonly Unsent[] => [
  ...list,
  { seq, keyword, body, failure: null, slow: false, topicId, ...(parent !== undefined && { parent }) },
];

/** 番号で待っていた先が足せた。id に置き換える */
export const adopted = (list: readonly Unsent[], seq: number, id: string): readonly Unsent[] =>
  list.map((u) => (u.parent === seq ? { ...u, parent: id } : u));

/** 返事待ちの指定した番号に、理由を付ける */
export const failSome = (list: readonly Unsent[], seqs: ReadonlySet<number>, reason: string): readonly Unsent[] =>
  list.map((u) => (seqs.has(u.seq) && u.failure === null ? { ...u, failure: reason } : u));

export const without = (list: readonly Unsent[], seq: number): readonly Unsent[] => list.filter((u) => u.seq !== seq);

/** 返事がまだ無い 1 件に、遅れの印を付ける。当てる相手が無ければ同じ参照を返す */
export function markSlow(list: readonly Unsent[], seq: number): readonly Unsent[] {
  if (!list.some((u) => u.seq === seq && u.failure === null)) return list;
  return list.map((u) => (u.seq === seq ? { ...u, slow: true } : u));
}

/** 画面に出す 1 件: 理由が付いたものと、返事が遅いもの */
export const shown = (list: readonly Unsent[]): readonly Unsent[] => list.filter((u) => u.failure !== null || u.slow);

/** 返事を当てる。足せていたら控えを捨て、断られたら理由を付ける */
export function acked(list: readonly Unsent[], seq: number, outcome: 'added' | MemoRejectedOutcome): readonly Unsent[] {
  if (outcome === 'added') return without(list, seq);
  return list.map((u) => (u.seq === seq ? { ...u, failure: memoErrorMessageFor(outcome) } : u));
}

/** 返事を待っている全部に理由を付ける（切断など）。無ければ同じ参照を返す */
export function failPending(list: readonly Unsent[], reason: string): readonly Unsent[] {
  if (!list.some((u) => u.failure === null)) return list;
  return list.map((u) => (u.failure === null ? { ...u, failure: reason } : u));
}
