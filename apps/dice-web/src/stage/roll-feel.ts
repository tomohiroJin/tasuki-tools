/**
 * 転がり 1 回ぶんの数を、振る強さ（#900）と材質（#913）から組む。純粋判断。
 * 強さの表（`ROLL_POWER`）と物理の表（`PHYSICS`）へ、材質の倍率（`MATERIAL_WEIGHT`）を掛けるだけ。出目・乱数の引き方・結果の時刻には触れない。
 */
import type { RollPower } from '@tasuki/dice-core';
import { MATERIAL_WEIGHT, PHYSICS, ROLL_POWER, type RollPowerParams } from './stage-params';
import type { DiceMaterial } from './types';

export interface RollFeel extends RollPowerParams {
  readonly gravity: number;
  readonly friction: number;
  readonly angularDamping: number;
}

export function feelOf(power: RollPower, material: DiceMaterial): RollFeel {
  const strength = ROLL_POWER[power];
  const weight = MATERIAL_WEIGHT[material];
  // 「弱」は元から跳ねが小さい。さらに下げると、ダイスどうしが寄りかかって傾いたまま止まり、選び直しが増える
  const bounce = power === 'soft' ? Math.max(1, weight.bounce) : weight.bounce;
  return {
    speedScale: strength.speedScale * weight.speed,
    spinScale: strength.spinScale * weight.spin,
    height: strength.height,
    lift: strength.lift * weight.lift,
    restitution: strength.restitution * bounce,
    lateralRatio: strength.lateralRatio,
    gravity: PHYSICS.gravity * weight.gravity,
    friction: PHYSICS.friction * weight.friction,
    angularDamping: PHYSICS.angularDamping * weight.spinDamping,
  };
}
