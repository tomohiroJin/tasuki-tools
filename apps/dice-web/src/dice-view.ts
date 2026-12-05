/**
 * ダイスの見え方の純粋な判断（#725）。**時計は読まない**。経過は呼び出し側（画面の時計）が
 * 「フレームを受け取ってからの時間」（`sinceReceivedMs`）として引数で渡す。
 *
 * サーバーはフレームごとに `elapsedMs`（その時点の経過）を運ぶ。画面はそれに受け取ってからの時間を足して進める。
 */
import type { DiceView, RollView } from '@tasuki/dice-core';
import { slotCountOf } from './stage/types';
import type { StageDie, StageLayout, StageSlot, StageTray } from './stage/types';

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

/** 盤の数の上限（`slotCountOf('quad')`）。5 つ以上になったら新しい方だけを出す */
const MAX_TRAYS = slotCountOf('quad');

/** 盤の数から割り方を決める（1 → single・2 → pair・3〜4 → quad） */
function layoutFor(trayCount: number): StageLayout {
  if (trayCount <= 1) return 'single';
  return trayCount === 2 ? 'pair' : 'quad';
}

/**
 * 盤の区画。**転がっている振り**と、**各参加者の最新の振り**（止まった後も残る。止まったら見た目を変えない）を、
 * 古い順に並べ、`slot` を 0 から振る。数で `layout` を決め、4 つを超えたら新しい方の 4 つだけを出す。
 * 他人の伏せた振りは、公開の後も `value` が `null`（数字を描かない）。
 *
 * **まだ保証しないこと**（結果の PR の `planTrays` が入れる）: 古い順に詰めるだけなので、振り直しで他人の `slot` が
 * 変わりうる。5 人目が振ると、転がっている最も古い盤が外れうる。
 */
export function traysOf(view: DiceView, sinceReceivedMs: number): { trays: StageTray[]; layout: StageLayout } {
  // `rolls` は古い順。参加者ごとの最新は、後ろから見て最初に出会った振り
  const latestIds = new Set<string>();
  const seenOwners = new Set<string>();
  for (let i = view.rolls.length - 1; i >= 0; i -= 1) {
    const roll = view.rolls[i]!;
    if (seenOwners.has(roll.by.id)) continue;
    seenOwners.add(roll.by.id);
    latestIds.add(roll.id);
  }
  const shown = view.rolls.filter((roll) => latestIds.has(roll.id) || !isSettled(roll, sinceReceivedMs)).slice(-MAX_TRAYS);
  const trays = shown.map((roll, index) => ({
    key: roll.id,
    owner: roll.by.name,
    dice: roll.dice.map(
      (die): StageDie => ({ sides: die.sides, color: die.color, value: isHiddenOnStage(roll, view.you) ? null : (die.value ?? null) }),
    ),
    durationMs: roll.durationMs,
    elapsedMs: elapsedNow(roll, sinceReceivedMs),
    slot: index as StageSlot,
  }));
  return { trays, layout: layoutFor(trays.length) };
}
