/**
 * 転がりの選び方（#725 3D の Task 3）。純粋判断（時計は `measureMs` で引数に受ける）。
 *
 * 計算は **1 フレームに 1 回の試行ずつ**進める（主スレッドを続けて止めない）。1 回試して、
 * 全部が水平に止まり、`durationMs` に合わせる再生の速めが限りの内なら採る（rolled。`isAcceptable`）。外れたら次の状態へ。
 * 回数（`RETRY.maxAttempts`）か、計算に使った時間の合計（`RETRY.maxSpentMs`）を超えたら、置いた状態から出す（placed）。
 * **値を受け取らない**（伏せた振りの姿勢が値に依らない。Review Focus 1）。
 */
import { placedPose } from './place';
import { isWithinSpeedUp } from './playback';
import { PHYSICS, RETRY } from './stage-params';
import { simulate, type DieSpec, type Recording } from './simulate';

export type ChosenRoll =
  | { readonly kind: 'rolled'; readonly recording: Recording; readonly attempts: number }
  | { readonly kind: 'placed'; readonly pose: Float32Array; readonly topIndices: readonly number[] };

/** 選ぶ途中の状態（試行の回数と、計算に使った時間の合計） */
export interface ChoiceProgress {
  readonly attempts: number;
  readonly spentMs: number;
}

export const START_CHOICE: ChoiceProgress = { attempts: 0, spentMs: 0 };

export interface StepChoiceInput {
  readonly dice: readonly DieSpec[];
  readonly durationMs: number;
  readonly random: () => number;
  /** 計算を 1 回流し、使った時間（ミリ秒）と合わせて返す。時計は呼ぶ側のもの（ここは時計に触れない） */
  readonly measureMs: (run: () => Recording) => { readonly recording: Recording; readonly ms: number };
}

/**
 * 記録を採れるか: 止まり終え、全部が水平で、再生を速める倍率が限り（`PLAYBACK.maxSpeedUp`）の内。
 * 止まる時刻は `durationMs` と切り離した計算の上限（`PHYSICS.limitMs`）で決まり、再生が `durationMs` に合わせて伸縮する（`playbackRate`）
 */
export function isAcceptable(recording: Recording, durationMs: number): boolean {
  return recording.settledAtMs !== null && isWithinSpeedUp(recording.settledAtMs, durationMs) && !recording.tilted;
}

/** 1 回だけ試す。採れれば rolled。外れたら次の状態。上限（回数・時間の合計）を超えたら placed */
export function stepChoice(progress: ChoiceProgress, input: StepChoiceInput): { done: ChosenRoll } | { next: ChoiceProgress } {
  const { dice, durationMs, random, measureMs } = input;
  const { recording, ms } = measureMs(() => simulate(dice, random, PHYSICS.limitMs));
  const attempts = progress.attempts + 1;
  if (isAcceptable(recording, durationMs)) return { done: { kind: 'rolled', recording, attempts } };
  const next: ChoiceProgress = { attempts, spentMs: progress.spentMs + ms };
  if (next.attempts >= RETRY.maxAttempts || next.spentMs > RETRY.maxSpentMs) {
    return { done: { kind: 'placed', ...placedPose(dice, random) } };
  }
  return { next };
}
