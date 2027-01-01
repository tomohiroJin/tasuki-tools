/**
 * 盤 1 つに貼る字の割り付け（#725 3D の Task 6）。純粋判断。
 *
 * **伏せた出目を 3D から漏らさない判断は、すべてここに置く**（試験の無いフックの中に置かない）。
 * - 札の `value` が `null`（他人の伏せた未公開の振り）なら `none`: 数字のテクスチャを作らず、面に何も貼らない。
 *   転がりの計算・選び方・止まる向きは値を引数に取らない（`simulate`・`stepChoice`）ので、`none` の盤と値つきの盤で姿勢は同じ
 * - `none` で決めた盤は、後から**全部の**値が届いたとき（公開）にだけ、同じ上の面へ出目を割り付け直す
 * - 数字を貼ると決めた面（`previous`）は、値・品質・区画・描き直しで変えない（止まった後に見た目を変えない。U6）
 * - **覚えるのは面の数（`TrayFaces`）で、字（`TrayLabels`）は組み立ての時に表記から作る**（`faceTextsOf`。表記を替えても計算し直さない。#914）
 * - 割り付けに失敗したら `failed`（舞台全体を数字の盤へ戻す。黙って数字の無いダイスにしない）
 */
import { faceText, faceValueOf, labelingFor, splitD100 } from './labeling';
import type { PhysicalDie } from './simulate';
import type { DiceNumerals, StageDie } from './types';

/** 面に描く字と下線 */
export interface FaceText {
  readonly text: string;
  readonly underline: boolean;
}

/**
 * 盤 1 つに貼る字の並び。`labels.perDie[i]` は物理のダイス i の、置き場（面。D4 は頂点）ごとの字。
 * `none` は貼らない（数字の無いダイス）。`failed` は割り付けに失敗（舞台全体を数字の盤へ戻す）。
 */
export type TrayLabels =
  | { readonly kind: 'labels'; readonly perDie: readonly (readonly FaceText[])[] }
  | { readonly kind: 'none' }
  | { readonly kind: 'failed' };

/** 盤 1 つの面の数の並び（覚える形。表記に依らない）。`none`・`failed` は `TrayLabels` と同じ */
export type TrayFaces =
  | { readonly kind: 'numbers'; readonly perDie: readonly (readonly number[])[] }
  | { readonly kind: 'none' }
  | { readonly kind: 'failed' };

const NONE = { kind: 'none' } as const;
const FAILED = { kind: 'failed' } as const;

export interface LabelsInput {
  /** 前に決めた面。数つき・失敗ならそのまま返す */
  readonly previous: TrayFaces | undefined;
  readonly dice: readonly StageDie[];
  /** 物理のダイス（`physicalDiceOf(dice)`。D100 は 2 個） */
  readonly physical: readonly PhysicalDie[];
  /** 止まった時点の、物理のダイスごとの上の置き場 */
  readonly topIndices: readonly number[];
}

export function labelsForTray(input: LabelsInput): TrayFaces {
  const { previous, dice, physical, topIndices } = input;
  if (previous !== undefined && previous.kind !== 'none') return previous;
  if (dice.some((die) => die.value === null)) return NONE;
  if (topIndices.length < physical.length) return FAILED;
  const perDie: (readonly number[])[] = [];
  for (const [i, die] of physical.entries()) {
    const value = (dice[die.source] as StageDie).value as number;
    const label = faceLabelOf(die, value);
    const labels = label === null ? null : labelingFor(die.kind, topIndices[i] as number, label);
    if (labels === null) return FAILED;
    perDie.push(labels);
  }
  return { kind: 'numbers', perDie };
}

/** 覚えた面の数を、表記の字にする。`none`・`failed` はそのまま（伏せた札の字は、どの表記でも作らない） */
export function faceTextsOf(faces: TrayFaces, physical: readonly PhysicalDie[], numerals: DiceNumerals): TrayLabels {
  if (faces.kind !== 'numbers') return faces;
  return {
    kind: 'labels',
    perDie: faces.perDie.map((labels, i) => {
      const die = physical[i] as PhysicalDie;
      return labels.map((label) => faceText(die.kind, label, die.role, numerals));
    }),
  };
}

/** 貼る字が同じかを比べる鍵（送り直し・貼り直しの要りを決める） */
export function labelsSignatureOf(labels: TrayLabels): string {
  if (labels.kind !== 'labels') return labels.kind;
  return labels.perDie.map((faces) => faces.map((face) => `${face.text}${face.underline ? '_' : ''}`).join(',')).join('|');
}

/** 物理のダイス 1 個の、上の面に来る数字（D10 の 10 は 0・D100 は十の位か一の位）。形に無ければ null */
function faceLabelOf(die: PhysicalDie, value: number): number | null {
  if (die.role === 'single') return faceValueOf(value, die.kind);
  const split = splitD100(value);
  if (split === null) return null;
  return die.role === 'tens' ? split.tens : split.ones;
}
