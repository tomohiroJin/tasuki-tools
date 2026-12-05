/**
 * 3D を出せる端末か（#725 3D の Task 7）。同期フックの層（`document` の canvas に触れる）。
 *
 * WebGL2 の可否を、canvas で **一度だけ**確かめる（部品が置かれたときの 1 回。結果は変えない）。確かめるための文脈は、
 * 確かめたらすぐ手放す（本番の描画器が使う文脈と数を競わせない）。取れない・投げる環境は `false`。
 */
import { useState } from 'react';

export function detectWebgl2(): boolean {
  // WebGL2 の型そのものが無い環境（古い端末・WebGL を持たない描画環境）は、文脈を作らずに false
  if (typeof WebGL2RenderingContext === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('webgl2');
    if (context === null || context === undefined) return false;
    context.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}

/** 置かれたときに 1 度だけ確かめた、WebGL2 の可否 */
export function useWebgl2Support(): boolean {
  const [supported] = useState(detectWebgl2);
  return supported;
}
