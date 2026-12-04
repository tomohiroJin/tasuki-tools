/**
 * ダイスの見え方の純粋な判断（#725）。**時計は読まない**。経過は呼び出し側（画面の時計）が
 * 「フレームを受け取ってからの時間」（`sinceReceivedMs`）として引数で渡す。
 *
 * サーバーはフレームごとに `elapsedMs`（その時点の経過）を運ぶ。画面はそれに受け取ってからの時間を足して進める。
 */
import type { DiceView, RollView } from '@tasuki/dice-core';
import type { StageDie, StageTray } from './stage/types';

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
 * ログ（`RollLog`）と盤（`traysOf`）が同じ判定を使う。
 */
export function isHiddenRoll(roll: RollView, viewerId: string): boolean {
  return roll.total === undefined || (roll.secret && !roll.revealed && roll.by.id !== viewerId);
}

/**
 * 盤の区画。**転がっている振り**と、**各参加者の最新の振り**（止まった後も残る。止まったら見た目を変えない）を、
 * 古い順に並べる。区画の割り方・上限・狭い幅の扱いは画面の PR が入れる（設計 §4.5）。
 * 他人の伏せた未公開の振りは `value` が無いので `null`（数字を描かない）。
 */
export function traysOf(view: DiceView, sinceReceivedMs: number): StageTray[] {
  // `rolls` は古い順。参加者ごとの最新は、後ろから見て最初に出会った振り
  const latestIds = new Set<string>();
  const seenOwners = new Set<string>();
  for (let i = view.rolls.length - 1; i >= 0; i -= 1) {
    const roll = view.rolls[i]!;
    if (seenOwners.has(roll.by.id)) continue;
    seenOwners.add(roll.by.id);
    latestIds.add(roll.id);
  }
  return view.rolls
    .filter((roll) => latestIds.has(roll.id) || !isSettled(roll, sinceReceivedMs))
    .map((roll) => ({
      key: roll.id,
      owner: roll.by.name,
      dice: roll.dice.map(
        (die): StageDie => ({ sides: die.sides, color: die.color, value: isHiddenRoll(roll, view.you) ? null : (die.value ?? null) }),
      ),
      durationMs: roll.durationMs,
      elapsedMs: elapsedNow(roll, sinceReceivedMs),
    }));
}
