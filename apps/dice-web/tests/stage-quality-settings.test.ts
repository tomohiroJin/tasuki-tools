/**
 * 見た目（ふつう・クリスタル・軽い）ごとの描画の設定（#725 3D の Task 4・2026-12-07 に 3 つへ）。
 */
import { describe, expect, it } from 'vitest';
import { pixelRatioFor, settingsOf } from '../src/stage/quality-settings';
import { STAGE_QUALITIES } from '../src/stage/types';

describe('settingsOf', () => {
  it('Given 見た目は 3 つ / When 一覧を見る / Then ふつう・クリスタル・軽い', () => {
    expect([...STAGE_QUALITIES]).toEqual(['standard', 'crystal', 'lite']);
  });

  it('Given standard / When settingsOf / Then アンチエイリアスあり・画素比 2 まで・影と透過あり・ガラスと札は無い・テクスチャ 256（前の既定と同じ）', () => {
    expect(settingsOf('standard')).toEqual({ antialias: true, maxPixelRatio: 2, shadows: true, transmission: true, glass: false, plates: false, blobShadow: false, labelPx: 256 });
  });

  it('Given crystal / When settingsOf / Then ふつうの描画の質に、ガラスと縁取りの数字の札が加わる。three の透過のパス（transmission）は使わない', () => {
    expect(settingsOf('crystal')).toEqual({ antialias: true, maxPixelRatio: 2, shadows: true, transmission: false, glass: true, plates: true, blobShadow: false, labelPx: 256 });
  });

  it('Given lite / When settingsOf / Then antialias 偽・画素比 1・影の地図なし・透過なし・暗い丸あり・テクスチャ 128', () => {
    expect(settingsOf('lite')).toEqual({ antialias: false, maxPixelRatio: 1, shadows: false, transmission: false, glass: false, plates: false, blobShadow: true, labelPx: 128 });
  });
});

describe('pixelRatioFor', () => {
  it('Given 端末の画素比 3 / When standard・crystal と lite / Then 2・2 と 1 に抑える', () => {
    expect(pixelRatioFor(3, settingsOf('standard'))).toBe(2);
    expect(pixelRatioFor(3, settingsOf('crystal'))).toBe(2);
    expect(pixelRatioFor(3, settingsOf('lite'))).toBe(1);
  });

  it('Given 端末の画素比 1.5 / When standard / Then そのまま', () => {
    expect(pixelRatioFor(1.5, settingsOf('standard'))).toBe(1.5);
  });

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])('Given 端末の画素比 %s / When 抑える / Then 1', (value) => {
    expect(pixelRatioFor(value, settingsOf('standard'))).toBe(1);
  });
});
