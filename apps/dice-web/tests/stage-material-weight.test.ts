/**
 * 材質ごとの重さの感じ（#913 の 8）。変えるのは見た目（転がりの計算）だけ。「はっきり」の差は利用者が試作で決めた（2027-01-01）。
 */
import { describe, expect, it } from 'vitest';
import { ROLL_POWERS, type RollPower } from '@tasuki/dice-core';
import { feelOf } from '../src/stage/roll-feel';
import { createSimulation, simulate, type DieSpec, type Recording } from '../src/stage/simulate';
import { MATERIAL_WEIGHT, PHYSICS, RECORD, ROLL_POWER } from '../src/stage/stage-params';
import { DICE_MATERIALS, type DiceMaterial } from '../src/stage/types';
import { seeded } from './support/stage-states';

const TWO_D6: readonly DieSpec[] = [{ kind: 'd6' }, { kind: 'd6' }];
const FLOATS = RECORD.floatsPerDie;

/** ダイス 1 個が床などで跳ねた回数（中心の高さが下がってから上がる所。1 コマ 0.004 未満の揺れは数えない） */
function bouncesOf({ frames }: Recording, die: number): number {
  const heights = frames.map((frame) => frame[die * FLOATS + 1] as number);
  return heights.filter((y, k) => k > 0 && k < heights.length - 1 && y < heights[k - 1]! - 0.004 && heights[k + 1]! > y + 0.004).length;
}

/** ダイス 1 個の、コマ間の向きの変化（ラジアン）の合計 */
function turnedOf({ frames }: Recording, die: number): number {
  let turned = 0;
  for (let k = 1; k < frames.length; k++) {
    let dot = 0;
    for (let j = 3; j < FLOATS; j++) dot += frames[k]![die * FLOATS + j]! * frames[k - 1]![die * FLOATS + j]!;
    turned += 2 * Math.acos(Math.min(1, Math.abs(dot)));
  }
  return turned;
}

/** 2D6 を種を変えて振った平均（1 個あたり） */
function motionOf(material: DiceMaterial, power: RollPower): { readonly bounces: number; readonly turned: number } {
  const trials = 40;
  let bounces = 0;
  let turned = 0;
  for (let seed = 1; seed <= trials; seed++) {
    const recording = simulate(TWO_D6, seeded(seed), PHYSICS.limitMs, power, material);
    bounces += bouncesOf(recording, 0) + bouncesOf(recording, 1);
    turned += turnedOf(recording, 0) + turnedOf(recording, 1);
  }
  return { bounces: bounces / (2 * trials), turned: turned / (2 * trials) };
}

describe('材質ごとの重さの感じ', () => {
  it('Given ふつうの材質 / When 倍率を読む / Then 全部 1（いまの転がりを変えない）', () => {
    expect(Object.values(MATERIAL_WEIGHT.standard)).toEqual(Object.values(MATERIAL_WEIGHT.standard).map(() => 1));
  });

  it.each(ROLL_POWERS)('Given ふつうの材質と強さ %s / When 転がりの数を組む / Then 強さの表と物理の表のまま', (power) => {
    // When
    const feel = feelOf(power, 'standard');

    // Then
    expect(feel).toEqual({
      ...ROLL_POWER[power],
      gravity: PHYSICS.gravity,
      friction: PHYSICS.friction,
      angularDamping: PHYSICS.angularDamping,
    });
  });

  it('Given 金属とふつうの強さ / When 転がりの数を組む / Then どの数にも、対応する倍率が 1 つずつ掛かる', () => {
    // Given: 7 つの倍率がどれも違うので、掛ける相手を取り違えると分かる
    const strength = ROLL_POWER.normal;
    const weight = MATERIAL_WEIGHT.metal;
    expect(new Set(Object.values(weight)).size).toBe(Object.keys(weight).length);

    // When
    const feel = feelOf('normal', 'metal');

    // Then
    expect(feel).toEqual({
      height: strength.height,
      lateralRatio: strength.lateralRatio,
      speedScale: strength.speedScale * weight.speed,
      spinScale: strength.spinScale * weight.spin,
      lift: strength.lift * weight.lift,
      restitution: strength.restitution * weight.bounce,
      gravity: PHYSICS.gravity * weight.gravity,
      friction: PHYSICS.friction * weight.friction,
      angularDamping: PHYSICS.angularDamping * weight.spinDamping,
    });
  });

  it('Given 材質を省略 / When 計算する / Then ふつうの材質と全コマ一致し、石とは違う', () => {
    // Given
    const run = (material?: DiceMaterial): Recording => simulate(TWO_D6, seeded(901), PHYSICS.limitMs, 'normal', material);

    // When
    const omitted = run();

    // Then
    expect(omitted).toEqual(run('standard'));
    expect(omitted).not.toEqual(run('stone'));
  });

  it('Given 7 つの材質 / When ふつうの強さの転がりの数を組む / Then どの 2 つも同じでない', () => {
    // When
    const feels = DICE_MATERIALS.map((material) => JSON.stringify(feelOf('normal', material)));

    // Then
    expect(new Set(feels).size).toBe(DICE_MATERIALS.length);
  });

  it('Given 材質 / When 2D6 を振る / Then 跳ねる回数は 石 < 金属 < ふつう < 骨 < 木、回る量は 石 < 金属 < ふつう < 宝石', () => {
    // When
    const motion = Object.fromEntries(DICE_MATERIALS.map((material) => [material, motionOf(material, 'normal')])) as Record<DiceMaterial, ReturnType<typeof motionOf>>;

    // Then
    const bounces = (['stone', 'metal', 'standard', 'bone', 'wood'] as const).map((m) => motion[m].bounces);
    const turned = (['stone', 'metal', 'standard', 'gem'] as const).map((m) => motion[m].turned);
    expect(bounces).toEqual([...bounces].sort((a, b) => a - b));
    expect(new Set(bounces).size).toBe(bounces.length);
    expect(turned).toEqual([...turned].sort((a, b) => a - b));
  });

  it.each(DICE_MATERIALS)('Given %s / When 3 つの強さで振る / Then 回る量は 弱 < ふつう < 強（強さの差が残る）', (material) => {
    // When
    const [soft, normal, strong] = ROLL_POWERS.map((power) => motionOf(material, power).turned) as [number, number, number];

    // Then
    expect(soft).toBeLessThan(normal);
    expect(normal).toBeLessThan(strong);
  });

  it.each(DICE_MATERIALS)('Given %s / When 弱で振る / Then 跳ね返りは強さの表より下がらない（跳ねないと、寄りかかって傾いたまま止まる）', (material) => {
    expect(feelOf('soft', material).restitution).toBeGreaterThanOrEqual(ROLL_POWER.soft.restitution);
  });

  it('Given 石 / When ふつう・強で振る / Then 跳ね返りは強さの表より下がる（弱だけの決まりが、ほかの強さに及ばない）', () => {
    expect(feelOf('normal', 'stone').restitution).toBeLessThan(ROLL_POWER.normal.restitution);
    expect(feelOf('strong', 'stone').restitution).toBeLessThan(ROLL_POWER.strong.restitution);
  });

  it('Given 7 つの材質 / When 乱数を引く回数を数える / Then どれも同じ（材質は乱数の列をずらさない）', () => {
    // Given
    const countFor = (material: DiceMaterial): number => {
      let count = 0;
      const random = seeded(3);
      createSimulation(TWO_D6, () => (count++, random()), PHYSICS.limitMs, 'normal', material);
      return count;
    };

    // When
    const counts = DICE_MATERIALS.map(countFor);

    // Then
    expect(new Set(counts).size).toBe(1);
  });
});
