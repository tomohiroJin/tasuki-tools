/**
 * 見た目（ふつう・クリスタル・軽い）ごとの描画の設定（#725 3D の Task 4・2026-12-07 に 3 つへ）。純粋判断。
 *
 * - ふつう（`standard`・既定）: 影の地図あり・色のついたダイス（透過は 0.4 で、ほとんど透けない）
 * - クリスタル（`crystal`）: 試作（設計 U5）の作りの移植。ふつうと同じ描画の質（アンチエイリアス・画素比 2・影）で、
 *   ダイスを透過の描画（`transmission` 1・屈折・分散・厚みの色・クリアコート・虹色）の色ガラスにし、ACES のトーン補正・暖色と寒色の光・
 *   自前の環境（きらめきの元になる光の板）を使う。面の数字は縁取りの字だけの札に描く。透過の描画は重い（重い端末のために「ふつう」「軽い」がある）
 * - 軽い（`lite`・設計 §4.7）: 透過なしの半透明の材質・影の地図なし・ダイスの下に暗い丸・アンチエイリアスなし・画素比 1
 * アンチエイリアスは文脈を作るときの設定なので、見た目を変えたら描画器を作り直す（`DiceStage3D`）。
 *
 * **見た目の選びはその人の端末だけのもの**（`storage/stage-quality.ts` が端末に覚える）。wire・サーバーには乗せず、ほかの人の画面には効かない
 * （A が振って B が見るとき、B の画面は B が選んだ見た目で描く。GPU の弱い人は軽く、強い人はきれいに）。
 */
import type { StageQuality } from './types';

export interface RenderSettings {
  readonly antialias: boolean;
  /** 端末の画素比の上限 */
  readonly maxPixelRatio: number;
  readonly shadows: boolean;
  /** ふつうの材質（透過 0.4）。クリスタルは `crystal` の材質を使うので偽 */
  readonly transmission: boolean;
  /** クリスタルの作り（透過 1 の材質・ACES のトーン補正・色つきの光・自前の環境・数字の札）。ほかの見た目の描き方は変えない */
  readonly crystal: boolean;
  /** 影の地図の代わりに、ダイスの下へ暗い丸を置く */
  readonly blobShadow: boolean;
  /** 面の数字のテクスチャ（1 面ぶんの大きさ。px） */
  readonly labelPx: 128 | 256;
}

const STANDARD: RenderSettings = { antialias: true, maxPixelRatio: 2, shadows: true, transmission: true, crystal: false, blobShadow: false, labelPx: 256 };
const CRYSTAL: RenderSettings = { ...STANDARD, transmission: false, crystal: true };
const LITE: RenderSettings = { antialias: false, maxPixelRatio: 1, shadows: false, transmission: false, crystal: false, blobShadow: true, labelPx: 128 };

export function settingsOf(quality: StageQuality): RenderSettings {
  if (quality === 'lite') return LITE;
  return quality === 'crystal' ? CRYSTAL : STANDARD;
}

/** 端末の画素比を、見た目の上限で抑える（1 未満・非数は 1） */
export function pixelRatioFor(devicePixelRatio: number, settings: RenderSettings): number {
  if (!Number.isFinite(devicePixelRatio) || devicePixelRatio < 1) return 1;
  return Math.min(devicePixelRatio, settings.maxPixelRatio);
}
