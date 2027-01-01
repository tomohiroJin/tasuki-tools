/**
 * 3D の舞台の数字の割り付け（#725 3D の Task 2）。全部の形 × 全部の上の面 × 全部の値を回す。
 */
import { describe, expect, it } from 'vitest';
import { canonicalLabels, faceText, faceValueOf, labelingFor, splitD100 } from '../src/stage/labeling';
import { labelAnchors, type ShapeKind } from '../src/stage/shapes';
import { dot, type Vec3 } from '../src/stage/vec3';

const KINDS: readonly ShapeKind[] = ['d4', 'd6', 'd8', 'd10', 'd12', 'd20'];
/** 形ごとの数字の範囲（d10 は面の表記 0〜9。設計 §4.1） */
const RANGE: Readonly<Record<ShapeKind, readonly [number, number]>> = {
  d4: [1, 4],
  d6: [1, 6],
  d8: [1, 8],
  d10: [0, 9],
  d12: [1, 12],
  d20: [1, 20],
};
const OPPOSITE_SUM: Readonly<Partial<Record<ShapeKind, number>>> = { d6: 7, d8: 9, d10: 9, d12: 13, d20: 21 };

const valuesOf = (kind: ShapeKind): number[] => {
  const [min, max] = RANGE[kind];
  return Array.from({ length: max - min + 1 }, (_, i) => min + i);
};

/** 向かい合う置き場（法線が逆向き）の組を集める */
function oppositePairs(kind: ShapeKind): [number, number][] {
  const anchors = labelAnchors(kind);
  const pairs: [number, number][] = [];
  anchors.forEach((a, i) => {
    anchors.forEach((b, j) => {
      if (i < j && dot(a, b) < -0.999999) pairs.push([i, j]);
    });
  });
  return pairs;
}

/**
 * @requirements #725 設計 §6.4（本物のダイスの並び）
 */
describe('canonicalLabels', () => {
  it.each(KINDS)('Given %s / When 既定の並び / Then 1 つずつ（d10 は 0〜9）で重ならず、全部の数字が 1 回ずつ', (kind) => {
    const labels = canonicalLabels(kind);
    expect([...labels].sort((a, b) => a - b)).toEqual(valuesOf(kind));
  });

  it.each(['d6', 'd8', 'd10', 'd12', 'd20'] as const)('Given %s / When 向かい合う面の和を見る / Then 決まりの和', (kind) => {
    const labels = canonicalLabels(kind);
    const pairs = oppositePairs(kind);
    expect(pairs).toHaveLength(labels.length / 2);
    for (const [i, j] of pairs) expect(labels[i]! + labels[j]!).toBe(OPPOSITE_SUM[kind]);
  });

  it('Given d4 / When 既定の並び / Then 頂点の数字は 1〜4', () => {
    expect([...canonicalLabels('d4')].sort()).toEqual([1, 2, 3, 4]);
  });
});

/**
 * @requirements #725 設計 §2 の失敗の形 2（画面の上の面とサーバーの出目の食い違い）
 */
describe('labelingFor', () => {
  it.each(KINDS)('Given %s・どの上の面・どの値 / When labelingFor / Then 上の面の値はその値で、数字は 1 回ずつ、向かい合う面の和の決まりを保つ', (kind) => {
    const anchors = labelAnchors(kind);
    for (let top = 0; top < anchors.length; top++) {
      for (const value of valuesOf(kind)) {
        const labels = labelingFor(kind, top, value);
        expect(labels, `${kind} 上 ${top} 値 ${value}`).not.toBeNull();
        expect(labels![top]).toBe(value);
        expect([...labels!].sort((a, b) => a - b)).toEqual(valuesOf(kind));
        const sum = OPPOSITE_SUM[kind];
        if (sum !== undefined) for (const [i, j] of oppositePairs(kind)) expect(labels![i]! + labels![j]!).toBe(sum);
      }
    }
  });

  it.each(KINDS)('Given %s / When 割り付けを既定の並びと比べる / Then 回転で写したもの（隣り合う面の組が保たれる）', (kind) => {
    // 回転で写すなら、面どうしの隣り合い（法線の内積）の組と数字の組が既定の並びと同じ集合になる
    const anchors = labelAnchors(kind);
    const canonical = canonicalLabels(kind);
    const pairKey = (labels: readonly number[]): string[] => {
      const keys: string[] = [];
      for (let i = 0; i < anchors.length; i++) {
        for (let j = i + 1; j < anchors.length; j++) {
          const a = labels[i]!;
          const b = labels[j]!;
          keys.push(`${Math.min(a, b)}-${Math.max(a, b)}:${dot(anchors[i] as Vec3, anchors[j] as Vec3).toFixed(4)}`);
        }
      }
      return keys.sort();
    };
    const expected = pairKey(canonical);
    for (const value of valuesOf(kind)) {
      expect(pairKey(labelingFor(kind, 0, value)!)).toEqual(expected);
    }
  });

  it('Given d6・上の面 0・値 7 / When labelingFor / Then null（呼ぶ側は舞台全体を数字の盤へ戻す）', () => {
    expect(labelingFor('d6', 0, 7)).toBeNull();
    expect(labelingFor('d6', 0, 0)).toBeNull();
  });

  it('Given 範囲外の上の面・小数の値 / When labelingFor / Then null', () => {
    expect(labelingFor('d6', 6, 1)).toBeNull();
    expect(labelingFor('d6', -1, 1)).toBeNull();
    expect(labelingFor('d6', 0, 1.5)).toBeNull();
    expect(labelingFor('d6', 0.5, 1)).toBeNull();
  });

  it('Given d10 / When 値 0〜9 と 10 / Then 0〜9 は割り付けられ、10 は面の表記に無いので null（呼ぶ前に faceValueOf で 0 へ写す）', () => {
    for (let v = 0; v <= 9; v++) expect(labelingFor('d10', 0, v)).not.toBeNull();
    expect(labelingFor('d10', 0, 10)).toBeNull();
  });

  it.each(KINDS)('Given %s / When 同じ入力を 2 回 / Then 同じ並び（決定的）', (kind) => {
    const [min] = RANGE[kind];
    expect(labelingFor(kind, 1, min)).toEqual(labelingFor(kind, 1, min));
  });

  it.each(KINDS)('Given %s / When 値が既定の並びで上にある面と同じ / Then 既定の並びのまま（恒等の回転が先頭）', (kind) => {
    const canonical = canonicalLabels(kind);
    expect(labelingFor(kind, 2, canonical[2]!)).toEqual([...canonical]);
  });
});

describe('faceValueOf', () => {
  it('Given d10 の値 10 / When faceValueOf / Then 0（上の面の字は 0）', () => {
    expect(faceValueOf(10, 'd10')).toBe(0);
  });

  it('Given d10 の 1〜9 / When faceValueOf / Then そのまま', () => {
    for (let v = 1; v <= 9; v++) expect(faceValueOf(v, 'd10')).toBe(v);
  });

  it('Given d10 の 0 と 11・d6 の 7 / When faceValueOf / Then null', () => {
    expect(faceValueOf(0, 'd10')).toBeNull();
    expect(faceValueOf(11, 'd10')).toBeNull();
    expect(faceValueOf(7, 'd6')).toBeNull();
    expect(faceValueOf(0, 'd6')).toBeNull();
  });

  it('Given d20 の 20 / When faceValueOf / Then 20（d10 だけを写す）', () => {
    expect(faceValueOf(20, 'd20')).toBe(20);
    expect(faceValueOf(21, 'd20')).toBeNull();
  });

  it.each(KINDS)('Given %s の全部の出目 / When faceValueOf して labelingFor / Then 全部が割り付けられる（写しと割り付けが食い違わない）', (kind) => {
    const max = kind === 'd10' ? 10 : RANGE[kind][1];
    for (let value = 1; value <= max; value++) {
      const faceValue = faceValueOf(value, kind);
      expect(faceValue, `${kind} ${value}`).not.toBeNull();
      expect(labelingFor(kind, 0, faceValue!), `${kind} ${value}`).not.toBeNull();
    }
    // 逆写像が一意: 出目 → 面の字が 1 対 1
    const mapped = Array.from({ length: max }, (_, i) => faceValueOf(i + 1, kind));
    expect(new Set(mapped).size).toBe(max);
  });

  it('Given 小数・負の値 / When faceValueOf / Then null', () => {
    expect(faceValueOf(1.5, 'd6')).toBeNull();
    expect(faceValueOf(-1, 'd6')).toBeNull();
    expect(faceValueOf(Number.NaN, 'd6')).toBeNull();
  });
});

/**
 * @requirements #725 設計 §4.1（D100 は十の位と一の位の 2 個）
 */
describe('splitD100', () => {
  it.each([
    [1, 0, 1],
    [7, 0, 7],
    [10, 1, 0],
    [47, 4, 7],
    [90, 9, 0],
    [91, 9, 1],
    [99, 9, 9],
    [100, 0, 0],
  ])('Given %i / When splitD100 / Then 十の位 %i・一の位 %i', (value, tens, ones) => {
    expect(splitD100(value)).toEqual({ tens, ones });
  });

  it('Given 0 と 101・小数 / When splitD100 / Then null', () => {
    expect(splitD100(0)).toBeNull();
    expect(splitD100(101)).toBeNull();
    expect(splitD100(1.5)).toBeNull();
    expect(splitD100(-5)).toBeNull();
  });

  it('Given 1〜100 の全部 / When 十の位 × 10 + 一の位を読み、(0,0) だけ 100 と読む / Then 元の値に戻り、100 個の組は重ならない', () => {
    const seen = new Set<string>();
    for (let value = 1; value <= 100; value++) {
      const split = splitD100(value)!;
      const read = split.tens === 0 && split.ones === 0 ? 100 : split.tens * 10 + split.ones;
      expect(read).toBe(value);
      seen.add(`${split.tens},${split.ones}`);
    }
    expect(seen.size).toBe(100);
  });

  it('Given D100 の全部の値 / When 十の位・一の位の面の字を作る / Then 十の位は 00〜90・一の位は 0〜9 で、10 面ダイスの面の表記に収まる', () => {
    for (let value = 1; value <= 100; value++) {
      const { tens, ones } = splitD100(value)!;
      expect(labelingFor('d10', 0, tens)).not.toBeNull();
      expect(labelingFor('d10', 0, ones)).not.toBeNull();
      expect(faceText('d10', tens, 'tens', 'digits').text).toMatch(/^[0-9]0$/);
      expect(faceText('d10', ones, 'ones', 'digits').text).toMatch(/^[0-9]$/);
    }
  });
});

/**
 * @requirements #725 設計 §6.4（1 桁の 6 と 9 に下線）
 */
describe('faceText', () => {
  it('Given d20 の 6・9・16・19 / When faceText / Then 下線は 6 と 9 だけ', () => {
    expect(faceText('d20', 6, 'single', 'digits')).toEqual({ text: '6', underline: true });
    expect(faceText('d20', 9, 'single', 'digits')).toEqual({ text: '9', underline: true });
    expect(faceText('d20', 16, 'single', 'digits')).toEqual({ text: '16', underline: false });
    expect(faceText('d20', 19, 'single', 'digits')).toEqual({ text: '19', underline: false });
  });

  it('Given d100 の十の位 6 / When faceText / Then "60" で下線なし。十の位 0 は "00"', () => {
    expect(faceText('d10', 6, 'tens', 'digits')).toEqual({ text: '60', underline: false });
    expect(faceText('d10', 0, 'tens', 'digits')).toEqual({ text: '00', underline: false });
    expect(faceText('d10', 9, 'tens', 'digits')).toEqual({ text: '90', underline: false });
  });

  it('Given d100 の一の位 6・9・0 / When faceText / Then 6 と 9 に下線で、0 には付けない', () => {
    expect(faceText('d10', 6, 'ones', 'digits')).toEqual({ text: '6', underline: true });
    expect(faceText('d10', 9, 'ones', 'digits')).toEqual({ text: '9', underline: true });
    expect(faceText('d10', 0, 'ones', 'digits')).toEqual({ text: '0', underline: false });
  });

  it('Given d10 の単独の 0 / When faceText / Then "0"', () => {
    expect(faceText('d10', 0, 'single', 'digits')).toEqual({ text: '0', underline: false });
  });

  it.each(KINDS)('Given %s の全部の字 / When faceText / Then 下線は text が 6 か 9 のときだけ', (kind) => {
    for (const value of valuesOf(kind)) {
      const { text, underline } = faceText(kind, value, 'single', 'digits');
      expect(underline).toBe(text === '6' || text === '9');
    }
  });
});

describe('形の裏づけ', () => {
  it.each(KINDS)('Given %s / When 置き場の向きを見る / Then 全部が単位ベクトル', (kind) => {
    for (const anchor of labelAnchors(kind)) expect(dot(anchor, anchor)).toBeCloseTo(1, 9);
  });
});
