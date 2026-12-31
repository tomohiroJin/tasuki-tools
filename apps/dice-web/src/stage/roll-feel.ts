/**
 * 転がり 1 回ぶんの数を、振る強さ（#900）と材質（#913）から組む。純粋判断。
 * 強さの表（`ROLL_POWER`）と物理の表（`PHYSICS`）へ、材質の倍率（`MATERIAL_WEIGHT`）を掛けるだけ。出目・乱数の引き方・結果の時刻には触れない。
 */
import type { RollPower } from '@tasuki/dice-core';
import { MATERIAL_WEIGHT, PHYSICS, ROLL_POWER, type RollPowerParams } from './stage-params';
import type { DiceMaterial } from './types';

export interface RollFeel extends RollPowerParams {
  /** D4 の回転の倍率（ほかの形は `spinScale`） */
  readonly spinScaleD4: number;
  readonly gravity: number;
  readonly friction: number;
  readonly angularDamping: number;
}

export function feelOf(power: RollPower, material: DiceMaterial): RollFeel {
  const strength = ROLL_POWER[power];
  const weight = MATERIAL_WEIGHT[material];
  // 「弱」は元から勢いが無い。材質でさらに重くすると、ダイスどうしが寄りかかって傾いたまま止まり、選び直しが増える。重くする側の倍率は掛けない
  const soft = power === 'soft';
  const gravity = soft ? Math.min(1, weight.gravity) : weight.gravity;
  const bounce = soft ? Math.max(1, weight.bounce) : weight.bounce;
  const spin = soft ? Math.max(1, weight.spin) : weight.spin;
  return {
    speedScale: strength.speedScale * weight.speed,
    spinScale: strength.spinScale * spin,
    // D4 は元からほとんど回らない。材質で弱めると、投げ込んだ列のまま寄りかかって止まる
    spinScaleD4: strength.spinScale * Math.max(1, spin),
    height: strength.height,
    lift: strength.lift * weight.lift,
    restitution: strength.restitution * bounce,
    lateralRatio: strength.lateralRatio,
    gravity: PHYSICS.gravity * gravity,
    friction: PHYSICS.friction * weight.friction,
    angularDamping: PHYSICS.angularDamping * weight.spinDamping,
  };
}
