/**
 * 盤 1 つに貼る字の割り付け（#725 3D の Task 6）。**伏せた出目を 3D から漏らさない判断**（Review Focus 1）を固定する。
 */
import { describe, expect, it } from 'vitest';
import { faceTextsOf, labelsForTray, type TrayFaces, type TrayLabels } from '../src/stage/face-labels';
import { physicalDiceOf } from '../src/stage/simulate';
import type { StageDie } from '../src/stage/types';

const die = (sides: StageDie['sides'], value: number | null): StageDie => ({ sides, color: 'ruby', value });

function facesOf(dice: readonly StageDie[], topIndices: readonly number[], previous?: TrayFaces): TrayFaces {
  return labelsForTray({ previous, dice, physical: physicalDiceOf(dice), topIndices });
}

/** 覚え（数）を、数字の表記の字にしたもの */
function labelsOf(dice: readonly StageDie[], topIndices: readonly number[]): TrayLabels {
  return faceTextsOf(facesOf(dice, topIndices), physicalDiceOf(dice), 'digits');
}

/** 物理のダイス `i` の、上の面（`top`）に貼る字 */
function topText(labels: TrayLabels, i: number, top: number): string | undefined {
  return labels.kind === 'labels' ? labels.perDie[i]?.[top]?.text : undefined;
}

describe('labelsForTray', () => {
  it('Given 札の value が null / When labelsForTray / Then none（数字を貼らない）', () => {
    expect(labelsOf([die(6, null), die(6, null)], [0, 0])).toEqual({ kind: 'none' });
  });

  it('Given 値つきと null が混ざる / When labelsForTray / Then none（1 つでも null なら貼らない）', () => {
    expect(labelsOf([die(6, 4), die(20, null)], [0, 0, 0])).toEqual({ kind: 'none' });
  });

  it('Given 数字なしで決めた盤 / When 全部の値が届く / Then 同じ上の面へ出目を割り付ける', () => {
    // Given
    const none = facesOf([die(6, null)], [2]);

    // When
    const faces = facesOf([die(6, 5)], [2], none);

    // Then
    expect(faces).toEqual(facesOf([die(6, 5)], [2]));
    expect(faces.kind).toBe('numbers');
  });

  it('Given 本人の伏せた振り（値つきの札） / When labelsForTray / Then labels で、上の面の字は値', () => {
    const labels = labelsOf([die(6, 4), die(6, 3)], [2, 5]);
    expect(labels.kind).toBe('labels');
    expect(topText(labels, 0, 2)).toBe('4');
    expect(topText(labels, 1, 5)).toBe('3');
  });

  it('Given 数字なしで決めた盤 / When 値が一部だけ届く / Then none のまま（半分だけ数字の盤を作らない）', () => {
    // Given
    const none = facesOf([die(6, null), die(6, null)], [0, 0]);

    // When
    const faces = facesOf([die(6, 4), die(6, null)], [0, 0], none);

    // Then
    expect(faces).toBe(none);
  });

  it('Given previous が数つき / When 別の topIndices で呼ぶ / Then previous と同じ参照（品質・区画・描き直しで面を変えない）', () => {
    const first = facesOf([die(20, 17)], [3]);
    expect(facesOf([die(20, 17)], [9], first)).toBe(first);
  });

  it('Given d10 の値 10 / When labelsForTray / Then 上の面の字は "0"', () => {
    expect(topText(labelsOf([die(10, 10)], [4]), 0, 4)).toBe('0');
  });

  it('Given d10 の 1〜9 / When labelsForTray / Then そのまま', () => {
    for (let value = 1; value <= 9; value++) expect(topText(labelsOf([die(10, value)], [1]), 0, 1)).toBe(String(value));
  });

  it.each([
    [100, '00', '0'],
    [7, '00', '7'],
    [10, '10', '0'],
    [47, '40', '7'],
    [90, '90', '0'],
    [91, '90', '1'],
  ])('Given D100 の %i / When labelsForTray / Then 十の位の字 %s と一の位の字 %s（物理のダイスは 2 個）', (value, tens, ones) => {
    const labels = labelsOf([die(100, value)], [0, 0]);
    expect(topText(labels, 0, 0)).toBe(tens);
    expect(topText(labels, 1, 0)).toBe(ones);
  });

  it('Given 範囲外の値（d6 の 7・0・小数・d100 の 101） / When labelsForTray / Then failed（黙って数字の無いダイスにしない）', () => {
    expect(labelsOf([die(6, 7)], [0]).kind).toBe('failed');
    expect(labelsOf([die(6, 0)], [0]).kind).toBe('failed');
    expect(labelsOf([die(6, 2.5)], [0]).kind).toBe('failed');
    expect(labelsOf([die(100, 101)], [0, 0]).kind).toBe('failed');
  });

  it('Given 上の置き場の数が足りない / When labelsForTray / Then failed', () => {
    expect(labelsOf([die(6, 1), die(6, 2)], [0]).kind).toBe('failed');
  });

  it('Given 1 桁の 6 と 9・2 桁の 16 / When labelsForTray / Then 下線は 1 桁の 6 と 9 だけ', () => {
    const underlineAt = (sides: StageDie['sides'], value: number, top: number): boolean | undefined => {
      const labels = labelsOf([die(sides, value)], [top]);
      return labels.kind === 'labels' ? labels.perDie[0]?.[top]?.underline : undefined;
    };
    expect(underlineAt(6, 6, 1)).toBe(true);
    expect(underlineAt(20, 9, 1)).toBe(true);
    expect(underlineAt(20, 16, 1)).toBe(false);
    expect(underlineAt(20, 19, 1)).toBe(false);
  });

  it('Given D4 / When labelsForTray / Then 頂点ごとの字（上の頂点の字が値）', () => {
    const labels = labelsOf([die(4, 3)], [1]);
    expect(labels.kind === 'labels' ? labels.perDie[0]?.length : 0).toBe(4);
    expect(topText(labels, 0, 1)).toBe('3');
  });

  it('Given 同じ入力 / When 値だけ違う 2 つの札で呼ぶ / Then 貼る字の並びの形（数）は同じで、none だけが字を持たない', () => {
    const withValue = labelsOf([die(8, 5)], [0]);
    const hidden = labelsOf([die(8, null)], [0]);
    expect(withValue.kind).toBe('labels');
    expect(hidden).toEqual({ kind: 'none' });
    expect(JSON.stringify(hidden)).not.toMatch(/[0-9]/);
  });
});
