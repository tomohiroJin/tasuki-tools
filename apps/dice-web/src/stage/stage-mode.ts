/**
 * 舞台の出し分け（#725 3D の Task 4）。純粋判断。3D を出すか、数字の盤（`NumbersStage`）へ戻すか。
 *
 * どれか 1 つでも当てはまれば数字の盤。**戻る理由は 1 つに決める**（`fallbackReasonOf`。上から先に当たったもの）。
 * - `reducedMotion`: 動きを減らす設定（利用者の選び。理由は知らせない）
 * - `webgl2`: WebGL2 が取れない
 * - `contextLost`: 描いている途中で文脈を失った（同じページの中では 3D に戻さない）
 * - `importFailed`: 3D の塊の読み込みに失敗した・描画で例外が出た
 * - `labelFailed`: 数字の割り付けに失敗した（数字の無いダイスで残すと、伏せた振りと見分けがつかなくなる）
 */
export type StageMode = 'numbers' | '3d';

export type FallbackReason = 'reducedMotion' | 'webgl2' | 'contextLost' | 'importFailed' | 'labelFailed';

export interface StageModeInput {
  readonly reducedMotion: boolean;
  /** WebGL2 が取れるか。取れない（`false`）で数字の盤 */
  readonly webgl2: boolean;
  readonly contextLost: boolean;
  readonly importFailed: boolean;
  readonly labelFailed: boolean;
}

/** 数字の盤へ戻る理由。3D のままなら null */
export function fallbackReasonOf(input: StageModeInput): FallbackReason | null {
  if (input.reducedMotion) return 'reducedMotion';
  if (!input.webgl2) return 'webgl2';
  if (input.contextLost) return 'contextLost';
  if (input.importFailed) return 'importFailed';
  if (input.labelFailed) return 'labelFailed';
  return null;
}

export function stageModeOf(input: StageModeInput): StageMode {
  return fallbackReasonOf(input) === null ? '3d' : 'numbers';
}
