/**
 * 見た目（材質 × 軽い表示）ごとの描画の設定（#725 3D の Task 4・#913 で「軽い」を材質と分けた）。
 */
import { DICE_COLORS } from '@tasuki/dice-core';
import { describe, expect, it } from 'vitest';
import { pixelRatioFor, plateInkOf, settingsOf } from '../src/stage/quality-settings';
import { DICE_MATERIALS } from '../src/stage/types';

const FULL = { antialias: true, maxPixelRatio: 2, shadows: true, transmission: true, blobShadow: false, labelPx: 256 };
const LITE = { antialias: false, maxPixelRatio: 1, shadows: false, transmission: false, blobShadow: true, labelPx: 128 };

describe('settingsOf', () => {
  it('Given 材質の一覧 / When 見る / Then ふつう・クリスタル・宝石・金属・石・木・骨', () => {
    expect([...DICE_MATERIALS]).toEqual(['standard', 'crystal', 'gem', 'metal', 'stone', 'wood', 'bone']);
  });

  it('Given ふつう / When settingsOf / Then アンチエイリアスあり・画素比 2 まで・影と透過あり・数字は面に貼る', () => {
    expect(settingsOf({ material: 'standard', lite: false })).toEqual({ ...FULL, material: 'standard', plate: false });
  });

  it('Given クリスタル / When settingsOf / Then ふつうと同じ描画の質で、数字は札に描く', () => {
    expect(settingsOf({ material: 'crystal', lite: false })).toEqual({ ...FULL, material: 'crystal', plate: true });
  });

  it('Given 宝石 / When settingsOf / Then ふつうと同じ描画の質で、数字は札に描く', () => {
    expect(settingsOf({ material: 'gem', lite: false })).toEqual({ ...FULL, material: 'gem', plate: true });
  });

  it('Given 金属 / When settingsOf / Then ふつうと同じ描画の質で、数字は札に描く', () => {
    expect(settingsOf({ material: 'metal', lite: false })).toEqual({ ...FULL, material: 'metal', plate: true });
  });

  it('Given 石 / When settingsOf / Then ふつうと同じ描画の質で、数字は札に描く', () => {
    expect(settingsOf({ material: 'stone', lite: false })).toEqual({ ...FULL, material: 'stone', plate: true });
  });

  it('Given 木 / When settingsOf / Then ふつうと同じ描画の質で、数字は札に描く', () => {
    expect(settingsOf({ material: 'wood', lite: false })).toEqual({ ...FULL, material: 'wood', plate: true });
  });

  it('Given 骨 / When settingsOf / Then ふつうと同じ描画の質で、数字は札に描く', () => {
    expect(settingsOf({ material: 'bone', lite: false })).toEqual({ ...FULL, material: 'bone', plate: true });
  });

  it('Given ふつう＋軽い表示 / When settingsOf / Then アンチエイリアスなし・画素比 1・影の地図なし・透過なし・暗い丸・テクスチャ 128（前の「軽い」と同じ）', () => {
    expect(settingsOf({ material: 'standard', lite: true })).toEqual({ ...LITE, material: 'standard', plate: false });
  });

  it.each(DICE_MATERIALS)('Given 材質 %s / When 軽い表示を入れる / Then 重い描き方（影の地図・透過・アンチエイリアス）を全部やめ、材質と数字の描き方は変えない', (material) => {
    const full = settingsOf({ material, lite: false });
    expect(settingsOf({ material, lite: true })).toEqual({ ...LITE, material, plate: full.plate });
  });

  it.each(DICE_MATERIALS)('Given 材質 %s / When 同じ見た目で 2 回引く / Then 同じ参照（描画器を作り直さない）', (material) => {
    expect(settingsOf({ material, lite: true })).toBe(settingsOf({ material, lite: true }));
    expect(settingsOf({ material, lite: false })).toBe(settingsOf({ material, lite: false }));
  });
});

describe('plateInkOf（札の字の濃淡）', () => {
  it('Given 透ける材質 / When 札の字を決める / Then どの色も象牙の字', () => {
    for (const material of ['crystal', 'gem'] as const) expect(DICE_COLORS.map((color) => plateInkOf(material, color, 'd6'))).toEqual(DICE_COLORS.map(() => 'light'));
  });

  it('Given 金属 / When 札の字を決める / Then 明るい緑・黄・無色（銀）は暗い字、赤・青・紫は象牙の字', () => {
    expect(DICE_COLORS.filter((color) => plateInkOf('metal', color, 'd6') === 'dark')).toEqual(['emerald', 'amber', 'clear']);
  });

  it.each(['d4', 'd6'] as const)('Given 石の %s / When 札の字を決める / Then 白い大理石（無色）だけ暗い字', (kind) => {
    expect(DICE_COLORS.filter((color) => plateInkOf('stone', color, kind) === 'dark')).toEqual(['clear']);
  });

  it.each(['d4', 'd6'] as const)('Given 木の %s / When 札の字を決める / Then 染めない木（無色）だけ暗い字', (kind) => {
    expect(DICE_COLORS.filter((color) => plateInkOf('wood', color, kind) === 'dark')).toEqual(['clear']);
  });

  it.each(['d4', 'd6'] as const)('Given 骨の %s / When 札の字を決める / Then どの色も縁なしの暗い字（出目を読む面がどれも明るい）', (kind) => {
    expect(DICE_COLORS.filter((color) => plateInkOf('bone', color, kind) === 'bare')).toEqual([...DICE_COLORS]);
  });

  it('Given 金属の D4 / When 札の字を決める / Then どの色も象牙の字（出目を読む側面は暗く沈む）', () => {
    expect(DICE_COLORS.filter((color) => plateInkOf('metal', color, 'd4') === 'dark')).toEqual([]);
  });
});

describe('pixelRatioFor', () => {
  it('Given 端末の画素比 3 / When ふつう・クリスタルと軽い表示 / Then 2・2 と 1 に抑える', () => {
    expect(pixelRatioFor(3, settingsOf({ material: 'standard', lite: false }))).toBe(2);
    expect(pixelRatioFor(3, settingsOf({ material: 'crystal', lite: false }))).toBe(2);
    expect(pixelRatioFor(3, settingsOf({ material: 'crystal', lite: true }))).toBe(1);
  });

  it('Given 端末の画素比 1.5 / When ふつう / Then そのまま', () => {
    expect(pixelRatioFor(1.5, settingsOf({ material: 'standard', lite: false }))).toBe(1.5);
  });

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])('Given 端末の画素比 %s / When 抑える / Then 1', (value) => {
    expect(pixelRatioFor(value, settingsOf({ material: 'standard', lite: false }))).toBe(1);
  });
});
