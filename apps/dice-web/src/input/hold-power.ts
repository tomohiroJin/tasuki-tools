/**
 * 「振る」を押し続けた時間から、強さの段を決める（#900）。純粋判断。
 */
import { ROLL_POWERS, type RollPower } from '@tasuki/dice-core';

/** 段が始まる、押し始めからの時間（ms）。「弱」より短いのは短く押した扱い */
export const HOLD_FROM_MS: Readonly<Record<RollPower, number>> = { soft: 300, normal: 900, strong: 1500 };

/** 押した時間の段。短く押した（どの段にも届かない）なら null */
export function holdPowerAt(elapsedMs: number): RollPower | null {
  return ROLL_POWERS.filter((power) => elapsedMs >= HOLD_FROM_MS[power]).at(-1) ?? null;
}
