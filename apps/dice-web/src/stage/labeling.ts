/**
 * ダイスの面の数字の割り付け（#725 3D の Task 2）。純粋判断。
 *
 * - 既定の並び（`canonicalLabels`）は、向かい合う面の和が決まっている（本物のダイスの並び）。D4 は頂点の数字 1〜4
 * - 上で止まった面（D4 は頂点）に値が来る並びは、既定の並びを**回転で写して**作る（`labelingFor`）。
 *   候補が複数なら、`rotationsOf` の並びで最初のもの（決定的）
 * - 面の表記は d10 だけ 0〜9（0 は 10 と読む。設計 §4.1）。`dice-core` の出目 10 は舞台の中で面の 0 に写す（`faceValueOf`）
 */
import { NUMERAL_STYLES } from './numerals';
import { applyRotation, rotationsOf } from './symmetry';
import { labelAnchors, type ShapeKind } from './shapes';
import type { DiceNumerals } from './types';
import { dot } from './vec3';

/** 形ごとの面の数字の範囲（両端を含む）。d10 は面の表記の 0〜9 */
const LABEL_RANGE: Readonly<Record<ShapeKind, readonly [number, number]>> = {
  d4: [1, 4],
  d6: [1, 6],
  d8: [1, 8],
  d10: [0, 9],
  d12: [1, 12],
  d20: [1, 20],
};

function buildCanonical(kind: ShapeKind): readonly number[] {
  const [min, max] = LABEL_RANGE[kind];
  const count = max - min + 1;
  if (kind === 'd4') return Array.from({ length: count }, (_, i) => min + i);
  const anchors = labelAnchors(kind);
  const labels: number[] = Array.from({ length: count }, () => -1);
  let next = min;
  for (let i = 0; i < count; i++) {
    if (labels[i] !== -1) continue;
    const opposite = anchors.findIndex((a, j) => j !== i && dot(a, anchors[i]!) < -0.999999);
    labels[i] = next;
    // 向かい合う面の和は min + max（d6 は 7・d8 は 9・d10 は 9・d12 は 13・d20 は 21）
    if (opposite >= 0) labels[opposite] = min + max - next;
    next++;
  }
  return labels;
}

/** 面（D4 は頂点）ごとの、回転で動く先の番号。`PERMUTATIONS[kind][r][i]` = 回転 r が置き場 i を写す先 */
function buildPermutations(kind: ShapeKind): readonly (readonly number[])[] {
  const anchors = labelAnchors(kind);
  return rotationsOf(kind).map((rotation) =>
    anchors.map((anchor) => {
      const moved = applyRotation(rotation, anchor);
      return anchors.findIndex((other) => dot(moved, other) > 0.999999);
    }),
  );
}

const CANONICAL: Readonly<Record<ShapeKind, readonly number[]>> = {
  d4: buildCanonical('d4'),
  d6: buildCanonical('d6'),
  d8: buildCanonical('d8'),
  d10: buildCanonical('d10'),
  d12: buildCanonical('d12'),
  d20: buildCanonical('d20'),
};

const PERMUTATIONS: Readonly<Record<ShapeKind, readonly (readonly number[])[]>> = {
  d4: buildPermutations('d4'),
  d6: buildPermutations('d6'),
  d8: buildPermutations('d8'),
  d10: buildPermutations('d10'),
  d12: buildPermutations('d12'),
  d20: buildPermutations('d20'),
};

/** 面（D4 は頂点）ごとの数字の既定の並び。向かい合う面の決まりを満たす */
export function canonicalLabels(kind: ShapeKind): readonly number[] {
  return CANONICAL[kind];
}

/**
 * 上で止まった面（D4 は頂点）に `value` が来る並び。既定の並びを回転で写したもの。
 * `value` が形に無い（面の表記の外）・`topIndex` が範囲外なら null（呼ぶ側は舞台全体を数字の盤へ戻す）。
 */
export function labelingFor(kind: ShapeKind, topIndex: number, value: number): readonly number[] | null {
  const [min, max] = LABEL_RANGE[kind];
  const canonical = CANONICAL[kind];
  if (!Number.isInteger(topIndex) || topIndex < 0 || topIndex >= canonical.length) return null;
  if (!Number.isInteger(value) || value < min || value > max) return null;
  for (const permutation of PERMUTATIONS[kind]) {
    const labels = new Array<number>(canonical.length);
    permutation.forEach((to, from) => {
      labels[to] = canonical[from] as number;
    });
    if (labels[topIndex] === value) return labels;
  }
  return null;
}

/**
 * 単独のダイスの出目（`dice-core` の 1〜sides）を、面の数字へ写す。d10 の 10 は 0、ほかはそのまま。形に無い値は null。
 * D100 の十の位・一の位は `splitD100` で割る（ここは通さない）。
 */
export function faceValueOf(value: number, kind: ShapeKind): number | null {
  if (!Number.isInteger(value)) return null;
  if (kind === 'd10') {
    if (value === 10) return 0;
    return value >= 1 && value <= 9 ? value : null;
  }
  const max = LABEL_RANGE[kind][1];
  return value >= 1 && value <= max ? value : null;
}

/**
 * D100 の 1 個の値を、十の位・一の位の面の数字へ割る（十の位は 0〜9 を 00〜90 と描く）。1〜100 の外は null。
 * 読みは「十の位 × 10 + 一の位。(0, 0) だけ 100」（設計 §4.1）。
 */
export function splitD100(value: number): { readonly tens: number; readonly ones: number } | null {
  if (!Number.isInteger(value) || value < 1 || value > 100) return null;
  if (value === 100) return { tens: 0, ones: 0 };
  return { tens: Math.floor(value / 10), ones: value % 10 };
}

/**
 * 面に描く字と下線。字も下線を付ける字も、表記（`numerals`）の表から引く。下線は、180 度回すと別の目に見える字だけ
 * （数字の 1 桁の 6 と 9・漢数字の「十二」と「二十」。16・19・"60" や大字には付けない）。
 * 十の位（`tens`。d10 だけ）・一の位（`ones`）は D100 の 2 個。
 */
export function faceText(
  kind: ShapeKind,
  label: number,
  role: 'single' | 'tens' | 'ones',
  numerals: DiceNumerals,
): { readonly text: string; readonly underline: boolean } {
  const style = NUMERAL_STYLES[numerals];
  const text = kind === 'd10' && role === 'tens' ? style.tens(label) : role === 'ones' ? style.ones(label) : style.single(label);
  return { text, underline: style.underlined.includes(text) };
}
