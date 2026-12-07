/**
 * 舞台（3D の盤）の文言（#725）。**書体の base 層に収める**（`tests/copy-fits-font-base.test.ts` が測る）。
 * 数字・「？」・待ちの表示の文言は `NumbersStage`（`copy-result.ts`）が持つ。3D は代替の文を足さない。
 * 計画の候補（「軽い表示にする」「透明感と影を省きます」）は、書体の base 層へ「軽・透・感・影・省」を足した（2026-12-06）ので、そのまま使う。
 * 3D を出せない理由の文は、「応・描・絵」を足さず、今の言い回しのまま（足す字は実際に使う分だけ）。
 */

import type { StageQuality } from './stage/types';

/** ダイスの見た目の選択（3 つ。`select`）。「ふつう」は前の既定の見た目・「クリスタル」は透きとおったダイス・「軽い」は前の軽い表示 */
export const QUALITY_LABEL = 'ダイスの見た目';
export const QUALITY_OPTION_LABELS: Readonly<Record<StageQuality, string>> = {
  standard: 'ふつう',
  crystal: 'クリスタル',
  lite: '軽い',
};
export const QUALITY_HINT = '動きが重いときは「軽い」に。透明感と影を省きます';

/**
 * 3D を出せず、数字だけの盤へ戻した理由（利用者に見せる一言）。
 * 動きを減らす設定は利用者自身の選びなので、理由を出さない（この表に無い）。
 */
export const FALLBACK_NOTES = {
  webgl2: '3D で出せないため、数字だけで表示しています',
  contextLost: '3D 表示が止まってしまったため、数字だけで表示しています',
  importFailed: '3D 表示を読み込めなかったため、数字だけで表示しています',
  labelFailed: '面に数字を出せなかったため、数字だけで表示しています',
} as const;
