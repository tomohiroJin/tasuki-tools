/**
 * 見た目（ふつう・クリスタル・軽い）ごとの描画の設定（#725 3D の Task 4・2026-12-07 に 3 つへ）。純粋判断。
 *
 * - ふつう（`standard`・既定）: 影の地図あり・色のついたダイス（透過は 0.4 で、ほとんど透けない）
 * - クリスタル（`crystal`）: ふつうと同じ描画の質で、ダイスを色ガラスにする（`glass`。半透明の材質を裏の面・表の面の 2 つの網で重ねる。
 *   three の透過のパス〈`transmission`〉は使わない）。面の数字は縁取りの字だけの札に描く（`plates`）。網が 2 倍で、やや重い
 * - 軽い（`lite`・設計 §4.7）: 透過なしの半透明の材質・影の地図なし・ダイスの下に暗い丸・アンチエイリアスなし・画素比 1
 * アンチエイリアスは文脈を作るときの設定なので、見た目を変えたら描画器を作り直す（`DiceStage3D`）。
 */
import type { StageQuality } from './types';

export interface RenderSettings {
  readonly antialias: boolean;
  /** 端末の画素比の上限 */
  readonly maxPixelRatio: number;
  readonly shadows: boolean;
  readonly transmission: boolean;
  /** 色ガラスのダイス（半透明の材質を、裏の面と表の面の 2 つの網で重ねる。`transmission` は使わない） */
  readonly glass: boolean;
  /** 面の数字を、縁取りの字だけの札（地も下地も無い）に描く（ガラスの面でも数字が読める。`glass` と同じ） */
  readonly plates: boolean;
  /** 影の地図の代わりに、ダイスの下へ暗い丸を置く */
  readonly blobShadow: boolean;
  /** 面の数字のテクスチャ（1 面ぶんの大きさ。px） */
  readonly labelPx: 128 | 256;
}

const STANDARD: RenderSettings = { antialias: true, maxPixelRatio: 2, shadows: true, transmission: true, glass: false, plates: false, blobShadow: false, labelPx: 256 };
const CRYSTAL: RenderSettings = { ...STANDARD, transmission: false, glass: true, plates: true };
const LITE: RenderSettings = { antialias: false, maxPixelRatio: 1, shadows: false, transmission: false, glass: false, plates: false, blobShadow: true, labelPx: 128 };

export function settingsOf(quality: StageQuality): RenderSettings {
  if (quality === 'lite') return LITE;
  return quality === 'crystal' ? CRYSTAL : STANDARD;
}

/** 端末の画素比を、見た目の上限で抑える（1 未満・非数は 1） */
export function pixelRatioFor(devicePixelRatio: number, settings: RenderSettings): number {
  if (!Number.isFinite(devicePixelRatio) || devicePixelRatio < 1) return 1;
  return Math.min(devicePixelRatio, settings.maxPixelRatio);
}
