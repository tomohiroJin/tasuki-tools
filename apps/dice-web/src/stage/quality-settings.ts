/**
 * 品質（クリスタル版・軽量版）ごとの描画の設定（#725 3D の Task 4）。純粋判断。
 *
 * 軽量版（設計 §4.7）は、透過なしの半透明の材質・影の地図なし・ダイスの下に暗い丸・アンチエイリアスなし・画素比 1。
 * アンチエイリアスは文脈を作るときの設定なので、品質を変えたら描画器を作り直す（`DiceStage3D`）。
 */
import type { StageQuality } from './types';

export interface RenderSettings {
  readonly antialias: boolean;
  /** 端末の画素比の上限 */
  readonly maxPixelRatio: number;
  readonly shadows: boolean;
  readonly transmission: boolean;
  /** 影の地図の代わりに、ダイスの下へ暗い丸を置く */
  readonly blobShadow: boolean;
  /** 面の数字のテクスチャ（1 面ぶんの大きさ。px） */
  readonly labelPx: 128 | 256;
}

const CRYSTAL: RenderSettings = { antialias: true, maxPixelRatio: 2, shadows: true, transmission: true, blobShadow: false, labelPx: 256 };
const LITE: RenderSettings = { antialias: false, maxPixelRatio: 1, shadows: false, transmission: false, blobShadow: true, labelPx: 128 };

export function settingsOf(quality: StageQuality): RenderSettings {
  return quality === 'lite' ? LITE : CRYSTAL;
}

/** 端末の画素比を、品質の上限で抑える（1 未満・非数は 1） */
export function pixelRatioFor(devicePixelRatio: number, settings: RenderSettings): number {
  if (!Number.isFinite(devicePixelRatio) || devicePixelRatio < 1) return 1;
  return Math.min(devicePixelRatio, settings.maxPixelRatio);
}
