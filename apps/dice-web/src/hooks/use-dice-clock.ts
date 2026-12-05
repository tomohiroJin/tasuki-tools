/**
 * 経過を進める画面の時計（#725）。フレームを受け取った時刻（`receivedAt`・`performance.now()`）からの時間を返す。
 *
 * - 転がっている振り、または止まって `TRAY_LINGER_MS` 未満の盤（閉じる時刻に描き直す）があるあいだだけ、
 *   間隔のタイマーで進める。全部止まって盤も閉じれば止める（無駄に描き直さない）。
 *   止まった盤が無ければ、フレームが届いても回さない（止まった盤の閉じる時刻は、盤の割り当て `plan` が覚えている）
 * - 純粋関数（`dice-view.ts`・`result/tray-plan.ts`）は時計を読まない。ここが読んで、引数として渡す
 * - 新しいフレームが届くと `receivedAt` が変わり、時間は 0 から数え直す（フレームの `elapsedMs` が新しい基準）。
 *   端末の時計そのもの（`receivedAt` ＋ 返す時間）は戻らない
 */
import { useEffect, useState } from 'react';
import type { DiceView } from '@tasuki/dice-core';
import { isSettled } from '../dice-view';
import { isTrayClosing } from '../result/tray-plan';
import type { TrayPlan } from '../result/tray-plan';

/** 描き直しの間隔（ms）。数字の出る瞬間のずれが目に付かない細かさ */
const TICK_MS = 100;

export function useDiceClock(view: DiceView | null, receivedAt: number, plan: TrayPlan): number {
  const [now, setNow] = useState(() => performance.now());
  const since = Math.max(0, now - receivedAt);
  // 転がっている（止まっていない）または止まって間もない（盤がまだ閉じられない）盤があれば進める
  const isTicking = view !== null && (view.rolls.some((roll) => !isSettled(roll, since)) || isTrayClosing(plan, receivedAt + since));

  useEffect(() => {
    if (!isTicking) return;
    const id = setInterval(() => setNow(performance.now()), TICK_MS);
    return () => clearInterval(id);
  }, [isTicking, receivedAt]);

  return since;
}
