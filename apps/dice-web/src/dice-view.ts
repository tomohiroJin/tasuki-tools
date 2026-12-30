/**
 * ダイスの見え方の純粋な判断（#725）。**時計は読まない**。経過は呼び出し側（画面の時計）が
 * 「フレームを受け取ってからの時間」（`sinceReceivedMs`）として引数で渡す。
 *
 * サーバーはフレームごとに `elapsedMs`（その時点の経過）を運ぶ。画面はそれに受け取ってからの時間を足して進める。
 */
import { LOG_VIEW_LIMIT } from '@tasuki/dice-core';
import type { RollView } from '@tasuki/dice-core';

/** いまの経過（`durationMs` で頭打ち。負の時間は 0 として受け取った経過より戻さない） */
export function elapsedNow(roll: RollView, sinceReceivedMs: number): number {
  return Math.min(roll.durationMs, roll.elapsedMs + Math.max(0, sinceReceivedMs));
}

/** 止まったか（経過が `durationMs` に届いた） */
export function isSettled(roll: RollView, sinceReceivedMs: number): boolean {
  return elapsedNow(roll, sinceReceivedMs) >= roll.durationMs;
}

/**
 * 出目と合計を描いてはいけない振りか。**どちらかが真なら隠す**:
 * - サーバーが投影で落とした（`total` が無い）
 * - 他人の伏せた未公開の振り（サーバーの投影が誤って値を載せてきても、画面は出さない）
 * 盤（`traysFromPlan`）・直前の札・ログが同じ判断を使う。公開した後は、盤にも出す。
 */
export function isHiddenRoll(roll: RollView, viewerId: string): boolean {
  return roll.total === undefined || (roll.secret && !roll.revealed && roll.by.id !== viewerId);
}

/** 自分が伏せて、まだ公開していない振りか（「伏せ中」の印を出す） */
export function isOwnSecretUnrevealed(roll: RollView, viewerId: string): boolean {
  return roll.by.id === viewerId && roll.secret && !roll.revealed;
}

/** 「みんなに見せる」を出せる振りか（自分の伏せた未公開で、実際の時計で止まった） */
export function isRevealable(roll: RollView, viewerId: string, sinceReceivedMs: number): boolean {
  return isOwnSecretUnrevealed(roll, viewerId) && isSettled(roll, sinceReceivedMs);
}

// 盤の区画の割り当て（どの振りをどの `slot` に置くか）と、盤の札の組み立ては `result/tray-plan.ts`（`planTrays`・`traysFromPlan`）。

/**
 * ログに出す（止まった）振りを、新しい順に `LOG_VIEW_LIMIT` 件まで返す（#769・#896）。ログの行・タブの件数・直前の札・
 * 書き出し（`logExportRowsOf`）が同じ判断を使う。
 * 動きを減らす設定では、受け取った直後（転がっている間）から出す。入力は古い順（サーバーの並び）。
 * 切るのは止まった行を選んだ後（先に切ると、転がっている分だけ件数が減る）。
 */
export function shownRollsOf(rolls: readonly RollView[], sinceReceivedMs: number, reducedMotion: boolean): RollView[] {
  return [...rolls]
    .reverse()
    .filter((roll) => reducedMotion || isSettled(roll, sinceReceivedMs))
    .slice(0, LOG_VIEW_LIMIT);
}

/** ログの行と書き出しに出す範囲（全員 / 自分の振りだけ・#899） */
export type LogScope = 'all' | 'mine';

/** その振りを範囲に含めるか。`shownRollsOf` の結果に掛ける（先に絞ると、全員分では出ない古い自分の振りが出る） */
export function isInLogScope(roll: RollView, scope: LogScope, viewerId: string): boolean {
  return scope === 'all' || roll.by.id === viewerId;
}

/** 上限まで残りがこの件数以下になったら、古い振りが消える前に知らせる */
const LOG_NOTICE_REMAINING = 20;

/** ログの件数の知らせの種類。`count` はいま見えている行の数。知らせが要らなければ null */
export function logNoticeOf(count: number): 'full' | 'near' | null {
  if (count >= LOG_VIEW_LIMIT) return 'full';
  return count >= LOG_VIEW_LIMIT - LOG_NOTICE_REMAINING ? 'near' : null;
}
