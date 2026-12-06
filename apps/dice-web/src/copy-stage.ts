/**
 * 舞台（3D の盤）の文言（#725）。**書体の base 層に収める**（`tests/copy-fits-font-base.test.ts` が測る）。
 * 数字・「？」・待ちの表示の文言は `NumbersStage`（`copy-result.ts`）が持つ。3D は代替の文を足さない。
 * 計画の候補（「軽い表示にする」「透明感と影を省きます」ほか）は、書体の base 層に無い字（軽・透・感・影・省・応・描・目・絵）を含むので言い換えた。
 */

/** 軽量版の切り替え（チェックボックス 1 つ） */
export const QUALITY_LITE_LABEL = 'シンプル表示にする';
export const QUALITY_LITE_HINT = '動きが重いときに。ガラスふうの表示と、かげをなくします';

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
