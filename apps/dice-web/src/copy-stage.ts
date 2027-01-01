/**
 * 舞台（3D の盤）の文言（#725）。**書体の base 層に収める**（`tests/copy-fits-font-base.test.ts` が測る）。
 * 数字・「？」・待ちの表示の文言は `NumbersStage`（`copy-result.ts`）が持つ。3D は代替の文を足さない。
 * 計画の候補（「軽い表示にする」「透明感と影を省きます」）は、書体の base 層へ「軽・透・感・影・省」を足した（2026-12-06）ので、そのまま使う。
 * 3D を出せない理由の文は、「応・描・絵」を足さず、今の言い回しのまま（足す字は実際に使う分だけ）。
 */

import type { DiceMaterial, DiceNumerals } from './stage/types';

/** ダイスの材質の選択（`select`）。「ふつう」は初めからの見た目・「クリスタル」は透きとおった色ガラス・「宝石」は中がきらめく・「金属」は磨き筋と稜の光・「石」は深い地に淡い筋（無色は白い大理石）・「木」は染めた木目・「骨」は淡く染めた骨 */
export const QUALITY_LABEL = 'ダイスの見た目';
export const MATERIAL_LABELS: Readonly<Record<DiceMaterial, string>> = {
  standard: 'ふつう',
  crystal: 'クリスタル',
  gem: '宝石',
  metal: '金属',
  stone: '石',
  wood: '木',
  bone: '骨',
};
/** ダイスの目の表記の選択（`select`。#914） */
export const NUMERALS_LABEL = 'ダイスの目';
export const NUMERALS_OPTIONS: Readonly<Record<DiceNumerals, string>> = {
  digits: '数字（1・2・3）',
  kanji: '漢数字（一・二・三）',
  daiji: '大字（壱・弐・参）',
  roman: 'ローマ数字（I・II・III）',
};
/** 軽い表示の入り切り。どの見た目とも組める（#913） */
export const LITE_LABEL = '軽い表示にする';
export const LITE_HINT = '動きが重いときに。透明感と影を省きます';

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
