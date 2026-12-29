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

/** 数字の盤でも出目は 3D の盤と変わらないことを、どの理由の知らせにも添える（#898） */
const SAME_RESULT = '出目はほかの人と同じです';

/**
 * 数字だけの盤になっていることと、その理由（#898）。**動きを減らす設定も含む**（OS の設定を忘れている人・会社の端末で初めから入っている人が気づけるように）。
 */
export const FALLBACK_NOTES = {
  reducedMotion: `端末の「動きを減らす」設定により、数字だけで表示しています。${SAME_RESULT}`,
  webgl2: `3D で出せないため、数字だけで表示しています。${SAME_RESULT}`,
  contextLost: `3D 表示が止まってしまったため、数字だけで表示しています。${SAME_RESULT}`,
  importFailed: `3D 表示を読み込めなかったため、数字だけで表示しています。${SAME_RESULT}`,
  labelFailed: `面に数字を出せなかったため、数字だけで表示しています。${SAME_RESULT}`,
} as const;

/** 知らせを閉じるボタンの名前（見える字は `copy.ts` の `CLOSE_BUTTON`。失敗の一言の「閉じる」と聞き分けられる名前にする） */
export const STAGE_NOTE_CLOSE_LABEL = '知らせを閉じる';
