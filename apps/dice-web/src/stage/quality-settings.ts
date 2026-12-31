/**
 * 見た目（材質 × 軽い表示）ごとの描画の設定（#725 3D の Task 4・#913 で「軽い」を材質と分けた）。純粋判断。
 *
 * - 材質（`material`）: ふつう（既定）・クリスタル・宝石・金属・石・木・骨。見え方は `die-looks.ts` の表が持つ。ここは材質の名前と、字を札に描くかだけを決める。
 *   クリスタルの透過の描画と、宝石の中の光を追う計算は重い
 * - 軽い表示（`lite`・設計 §4.7）: どの材質とも組める。透過の描画なし・影の地図なし・ダイスの下に暗い丸・アンチエイリアスなし・画素比 1
 * アンチエイリアスは文脈を作るときの設定なので、見た目を変えたら描画器を作り直す（`DiceStage3D`）。
 *
 * **見た目の選びはその人の端末だけのもの**（`storage/stage-quality.ts` が端末に覚える）。wire・サーバーには乗せず、ほかの人の画面には効かない
 * （A が振って B が見るとき、B の画面は B が選んだ見た目で描く。GPU の弱い人は軽く、強い人はきれいに）。
 */
import type { DiceColor } from '@tasuki/dice-core';
import type { PlateInk } from './face-atlas';
import type { ShapeKind } from './shapes';
import type { DiceMaterial, StageQuality } from './types';

export interface RenderSettings {
  readonly antialias: boolean;
  /** 端末の画素比の上限 */
  readonly maxPixelRatio: number;
  readonly shadows: boolean;
  /** 透過の描画・中の光を追う計算（重い）を使ってよいか。軽い表示は使わず、どの材質も軽い材質で代える */
  readonly transmission: boolean;
  /** ダイスの材質 */
  readonly material: DiceMaterial;
  /** 面の数字を、面に貼らず、字だけの札に描くか（地の透ける材質・模様のある材質） */
  readonly plate: boolean;
  /** 影の地図の代わりに、ダイスの下へ暗い丸を置く */
  readonly blobShadow: boolean;
  /** 面の数字のテクスチャ（1 面ぶんの大きさ。px） */
  readonly labelPx: 128 | 256;
}

type Drawing = Omit<RenderSettings, 'material' | 'plate'>;
const FULL: Drawing = { antialias: true, maxPixelRatio: 2, shadows: true, transmission: true, blobShadow: false, labelPx: 256 };
const LITE: Drawing = { antialias: false, maxPixelRatio: 1, shadows: false, transmission: false, blobShadow: true, labelPx: 128 };

const settingsPair = (material: DiceMaterial, plate: boolean): { readonly full: RenderSettings; readonly lite: RenderSettings } => ({
  full: { ...FULL, material, plate },
  lite: { ...LITE, material, plate },
});

/** 先に全部を作っておく（同じ見た目には同じ参照を返す。参照が変わると描画器を作り直す） */
const SETTINGS: Readonly<Record<DiceMaterial, ReturnType<typeof settingsPair>>> = {
  standard: settingsPair('standard', false),
  crystal: settingsPair('crystal', true),
  gem: settingsPair('gem', true),
  metal: settingsPair('metal', true),
  stone: settingsPair('stone', true),
  wood: settingsPair('wood', true),
  bone: settingsPair('bone', true),
};

/** 札に、象牙の縁の暗い字で描く色（地が明るく、象牙の字が埋もれる組）。骨は縁が無いので、ここでなく `plateInkOf` が決める */
const DARK_INK: Readonly<Partial<Record<DiceMaterial, readonly DiceColor[]>>> = {
  metal: ['emerald', 'amber', 'clear'],
  stone: ['clear'],
  wood: ['clear'],
};

/** 札の字の濃淡と縁の有無（`PlateInk`）。表にも分岐にも無い組は、象牙の字に暗い縁。主スレッドの 2D と Worker の格子の鍵が、同じこの関数で決める */
export function plateInkOf(material: DiceMaterial, color: DiceColor, kind: ShapeKind): PlateInk {
  // 金属の D4 は、出目を読む側面に光が当たらず暗く沈む（上を向く面が無い）。どの色も象牙の字にする
  if (material === 'metal' && kind === 'd4') return 'light';
  // 骨は、出目を読む面がどの色も明るく、縁が無くても読める。刻んだ字に見せる
  if (material === 'bone') return 'bare';
  return DARK_INK[material]?.includes(color) === true ? 'dark' : 'light';
}

export function settingsOf({ material, lite }: StageQuality): RenderSettings {
  return lite ? SETTINGS[material].lite : SETTINGS[material].full;
}

/** 端末の画素比を、見た目の上限で抑える（1 未満・非数は 1） */
export function pixelRatioFor(devicePixelRatio: number, settings: RenderSettings): number {
  if (!Number.isFinite(devicePixelRatio) || devicePixelRatio < 1) return 1;
  return Math.min(devicePixelRatio, settings.maxPixelRatio);
}
