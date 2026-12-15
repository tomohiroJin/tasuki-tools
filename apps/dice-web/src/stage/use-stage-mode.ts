/**
 * 3D を出せる端末か（#725 3D の Task 7）。同期フックの層。
 *
 * WebGL2 の可否の**下調べは、型の有無だけ**（`WebGL2RenderingContext` があるか）。文脈は作らない:
 * ソフトウェア描画（GPU の無い・無効の端末。ヘッドレスの Chromium も）では、WebGL2 の文脈を作るだけで数秒かかり、
 * 下調べで作って捨てると、3D の舞台が作る分と合わせて同じ重さを 2 回払って本体のスレッドが止まる。
 * 実際に作れるかは、3D の舞台が自分の文脈を作るときに分かる（作れなければ `StageHost` が `webgl2` の理由で数字の盤へ戻す）。
 * 動きを減らす設定のときは 3D を出さないので、`StageHost` は塊を読まず、ここも文脈に触れない。
 */
import { useState } from 'react';

export function detectWebgl2(): boolean {
  // WebGL2 の型そのものが無い環境（古い端末・WebGL を持たない描画環境）は false。文脈は作らない
  return typeof WebGL2RenderingContext !== 'undefined';
}

/** 置かれたときに 1 度だけ確かめた、WebGL2 の型の有無 */
export function useWebgl2Support(): boolean {
  const [supported] = useState(detectWebgl2);
  return supported;
}
