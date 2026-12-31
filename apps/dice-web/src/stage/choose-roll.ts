/**
 * 転がりの選び方（#725 3D の Task 3）。純粋判断（時計は `measureMs` で引数に受ける）。
 *
 * 計算は **1 フレームに `COMPUTE.frameBudgetMs` だけ**進める（主スレッドを続けて止めない。1 回の試行は 20 個で 100〜270ms かかるので、
 * 試行そのものを何フレームにも分ける）。1 回試して、
 * 全部が水平に止まり、`durationMs` に合わせる再生の速めが限りの内なら採る（rolled。`isAcceptable`）。外れたら次の状態へ。
 * 回数（`RETRY.maxAttempts`）か、計算に使った時間の合計（`RETRY.maxSpentMs`）を超えたら、置いた状態から出す（placed）。
 * **値を受け取らない**（伏せた振りの姿勢が値に依らない。Review Focus 1）。
 */
import type { RollPower } from '@tasuki/dice-core';
import { placedPose } from './place';
import { isWithinSpeedUp } from './playback';
import { PHYSICS, RETRY, COMPUTE } from './stage-params';
import { createSimulation, type DieSpec, type Recording, type Simulation } from './simulate';
import type { DiceMaterial } from './types';

export type ChosenRoll =
  | { readonly kind: 'rolled'; readonly recording: Recording; readonly attempts: number }
  | { readonly kind: 'placed'; readonly pose: Float32Array; readonly topIndices: readonly number[] };

/**
 * 選ぶ途中の状態（終えた試行の回数と、計算に使った時間の合計）。
 * `running` は、いま計算している試行の途中の状態（1 回の試行を何フレームにも分けて進めるあいだだけ持つ。外れたら捨てる）。
 */
export interface ChoiceProgress {
  readonly attempts: number;
  readonly spentMs: number;
  readonly running?: Simulation;
}

export const START_CHOICE: ChoiceProgress = { attempts: 0, spentMs: 0 };

export interface StepChoiceInput {
  readonly dice: readonly DieSpec[];
  readonly durationMs: number;
  /** 転がりの強さ。新しい試行を始めるときに読む */
  readonly power: RollPower;
  /** ダイスの材質（重さの感じ）。新しい試行を始めるときに読む */
  readonly material: DiceMaterial;
  readonly random: () => number;
  /**
   * 計算を、呼ぶ側の時間の予算の内で進める。`run` は 1 回呼ぶと少し（`COMPUTE.sliceSteps` 刻み）進み、試行が終われば記録を・
   * まだなら null を返す。呼ぶ側は、予算（`COMPUTE.frameBudgetMs`）に達するか記録が出るまで `run` を繰り返し、使った時間（ミリ秒）と返す。
   * 時計は呼ぶ側のもの（ここは時計に触れない）。記録が null なら、次のフレームで続きを進める
   */
  readonly measureMs: (run: () => Recording | null) => { readonly recording: Recording | null; readonly ms: number };
}

/**
 * 記録を採れるか: 止まり終え、全部が水平で、再生を速める倍率が限り（`PLAYBACK.maxSpeedUp`）の内。
 * 止まる時刻は `durationMs` と切り離した計算の上限（`PHYSICS.limitMs`）で決まり、再生が `durationMs` に合わせて伸縮する（`playbackRate`）
 */
export function isAcceptable(recording: Recording, durationMs: number): boolean {
  return recording.settledAtMs !== null && isWithinSpeedUp(recording.settledAtMs, durationMs) && !recording.tilted;
}

/**
 * 1 フレームぶん進める。試行の計算が終わらなければ、途中の状態を持って次の状態を返す（続きは次のフレーム）。
 * 試行が終われば、採れれば rolled。外れたら次の試行へ。上限（回数・時間の合計）を超えたら placed。
 * 時間の合計の上限は、試行が終わった時点で見る（途中で切って、採れる記録を捨てない。1 試行は `PHYSICS.limitMs` で止まる）
 */
export function stepChoice(progress: ChoiceProgress, input: StepChoiceInput): { done: ChosenRoll } | { next: ChoiceProgress } {
  const { dice, durationMs, power, material, random, measureMs } = input;
  const simulation = progress.running ?? createSimulation(dice, random, PHYSICS.limitMs, power, material);
  const { recording, ms } = measureMs(() => (simulation.advance(COMPUTE.sliceSteps) ? simulation.finish() : null));
  if (recording === null) return { next: { attempts: progress.attempts, spentMs: progress.spentMs + ms, running: simulation } };
  const attempts = progress.attempts + 1;
  if (isAcceptable(recording, durationMs)) return { done: { kind: 'rolled', recording, attempts } };
  const next: ChoiceProgress = { attempts, spentMs: progress.spentMs + ms };
  if (next.attempts >= RETRY.maxAttempts || next.spentMs > RETRY.maxSpentMs) {
    return { done: { kind: 'placed', ...placedPose(dice, random) } };
  }
  return { next };
}
