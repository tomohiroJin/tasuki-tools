/**
 * 品質ごとの描画の設定（#725 3D の Task 4）。
 */
import { describe, expect, it } from 'vitest';
import { pixelRatioFor, settingsOf } from '../src/stage/quality-settings';

describe('settingsOf', () => {
  it('Given crystal / When settingsOf / Then アンチエイリアスあり・画素比 2 まで・影と透過あり・テクスチャ 256', () => {
    expect(settingsOf('crystal')).toEqual({ antialias: true, maxPixelRatio: 2, shadows: true, transmission: true, blobShadow: false, labelPx: 256 });
  });

  it('Given lite / When settingsOf / Then antialias 偽・画素比 1・影の地図なし・透過なし・暗い丸あり・テクスチャ 128', () => {
    expect(settingsOf('lite')).toEqual({ antialias: false, maxPixelRatio: 1, shadows: false, transmission: false, blobShadow: true, labelPx: 128 });
  });
});

describe('pixelRatioFor', () => {
  it('Given 端末の画素比 3 / When crystal と lite / Then 2 と 1 に抑える', () => {
    expect(pixelRatioFor(3, settingsOf('crystal'))).toBe(2);
    expect(pixelRatioFor(3, settingsOf('lite'))).toBe(1);
  });

  it('Given 端末の画素比 1.5 / When crystal / Then そのまま', () => {
    expect(pixelRatioFor(1.5, settingsOf('crystal'))).toBe(1.5);
  });

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])('Given 端末の画素比 %s / When 抑える / Then 1', (value) => {
    expect(pixelRatioFor(value, settingsOf('crystal'))).toBe(1);
  });
});
