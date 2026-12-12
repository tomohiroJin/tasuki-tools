/**
 * ダイスの見え方の純粋な判断（#725）。**時計は読まない**。経過は呼び出し側（画面の時計）が
 * 「フレームを受け取ってからの時間」（`sinceReceivedMs`）として引数で渡す。
 *
 * サーバーはフレームごとに `elapsedMs`（その時点の経過）を運ぶ。画面はそれに受け取ってからの時間を足して進める。
 */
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
 * ログ（`RollLog`）が使う判定。盤は公開の後も他人の伏せた振りを隠すので、別の `isHiddenOnStage` を使う。
 */
export function isHiddenRoll(roll: RollView, viewerId: string): boolean {
  return roll.total === undefined || (roll.secret && !roll.revealed && roll.by.id !== viewerId);
}

/**
 * 盤に数字を描いてはいけないか。値が無い・または他人の伏せた振り（**公開の後も**。設計 §4.4・§12.4）。
 * ログの `isHiddenRoll`（公開されたら出す）とは別の判定。
 */
export function isHiddenOnStage(roll: RollView, viewerId: string): boolean {
  return roll.total === undefined || (roll.secret && roll.by.id !== viewerId);
}

// 盤の区画の割り当て（どの振りをどの `slot` に置くか）と、盤の札の組み立ては `result/tray-plan.ts`（`planTrays`・`traysFromPlan`）。

/**
 * ログに出す（止まった）振りを、新しい順に返す（#769）。ログの行・タブの件数・直前の札が同じ判断を使う。
 * 動きを減らす設定では、受け取った直後（転がっている間）から出す。入力は古い順（サーバーの並び）。
 */
export function shownRollsOf(rolls: readonly RollView[], sinceReceivedMs: number, reducedMotion: boolean): RollView[] {
  return [...rolls].reverse().filter((roll) => reducedMotion || isSettled(roll, sinceReceivedMs));
}
