/**
 * 盤（舞台）の型（#725）。**並列の 3D・画面の PR が守る契約。**
 *
 * 盤は「振りごとの区画（トレイ）」を受け取り、数字だけを出す部品（`NumbersStage`）と、
 * 後で足す 3D の部品が同じ型を受ける。動きを減らす設定・WebGL なしのときは数字だけの部品へ戻る。
 */
import type { DiceColor, DiceSides, RollPower } from '@tasuki/dice-core';

export interface StageDie {
  readonly sides: DiceSides;
  readonly color: DiceColor;
  /** `null` は数字を描かない。他人の伏せた未公開の振り（判定は `isHiddenRoll`）。公開の後は出目が届く */
  readonly value: number | null;
}

/** 盤の割り方（設計 §4.5・§12.7）。1 つは全面・2 つは左右・3〜4 つは 2×2 */
export type StageLayout = 'single' | 'pair' | 'quad';

/** 割り方の中の位置。single は 0、pair は 0（左）・1（右）、quad は 0（左上）・1（右上）・2（左下）・3（右下） */
export type StageSlot = 0 | 1 | 2 | 3;

/** 割り方ごとの位置の数（single 1・pair 2・quad 4）。盤の数の上限は quad の 4 */
export function slotCountOf(layout: StageLayout): 1 | 2 | 4 {
  if (layout === 'single') return 1;
  return layout === 'pair' ? 2 : 4;
}

/**
 * 盤 1 枚ぶん。
 *
 * 契約:
 * - `trays` の `slot` は重ならず、`slotCountOf(layout)` 未満。空いた位置は空のまま描く（詰めない）
 * - **`slot` は盤の置き場。転がっている盤の `slot` は、止まるまで変わらず、外れもしない**
 *   （`result/tray-plan.ts` の `planTrays` が保つ）。他人が振り直しても、5 つ目の振りが来ても、そうなる
 *   （盤に入れるかは振りが届いた時点で 1 度だけ決まり、**届いた時に既に止まっていた振りは入れない**）。
 *   **保証しないこと**: 同じ人が振り直すと、その人の前の盤は新しい振りに置き換わる（`slot` は引き継ぐ）。
 *   幅が 40rem 未満になると盤は最新の 1 つ（`single`）に絞る。全部が止まると `slot` を古い順に詰め直し、
 *   止まって一定時間（`TRAY_LINGER_MS`）たった盤は閉じる（閉じる時刻はフレームが届いても延びない）。
 *   `layout` は転がっている間に大きくなりうる（小さくするのは全部が止まってから）
 * - **他人の伏せた未公開の振りの札の `value` は `null`**（設計 §4.4）。公開（`revealed`）の後は出目になる。
 *   3D の舞台は `value` が `null` の札に数字を出さず、全部の値が届いた時だけ字を足す（止まった向きは変えない）
 */
export interface StageTray {
  /** 振りの id */
  readonly key: string;
  /** 振った人の名前 */
  readonly owner: string;
  readonly dice: readonly StageDie[];
  readonly durationMs: number;
  /** 転がりの強さ（見た目だけ。#900） */
  readonly power: RollPower;
  /** 受け取った経過 ＋ 受け取ってからの時間 */
  readonly elapsedMs: number;
  /** 割り方の中の位置 */
  readonly slot: StageSlot;
}

/** ダイスの材質（#913）。`standard` は色のついた、ほとんど透けないダイス（既定）・`crystal` は透きとおった色ガラス・`gem` は中のカット面がきらめく宝石・`metal` は磨いた金属・`stone` は淡い筋の走る石・`wood` は木目のある染めた木・`bone` は地ごと淡く染めた骨。見え方は `die-looks.ts` の表が持つ */
export const DICE_MATERIALS = ['standard', 'crystal', 'gem', 'metal', 'stone', 'wood', 'bone'] as const;
export type DiceMaterial = (typeof DICE_MATERIALS)[number];

/** ダイスの目の表記（#914）。`digits` は算用数字（既定）・`kanji` は漢数字・`daiji` は大字・`roman` はローマ数字。字の作り方は `numerals.ts` の表が持つ。端末に覚える（`storage/stage-numerals.ts`） */
export const DICE_NUMERALS = ['digits', 'kanji', 'daiji', 'roman'] as const;
export type DiceNumerals = (typeof DICE_NUMERALS)[number];

/** ダイスの見た目の選び。`lite` は透過も影の地図も使わない軽い表示で、どの材質とも組める。端末に覚える（`storage/stage-quality.ts`） */
export interface StageQuality {
  readonly material: DiceMaterial;
  readonly lite: boolean;
}

/**
 * 舞台の入力。`layout` は転がっている間に大きくなりうる（設計 §12.7）。
 * 舞台は盤の中の転がりをやり直さず、区画の大きさに合わせて描き直す。
 * `trays` の契約は `StageTray` を参照。
 */
export interface StageProps {
  readonly trays: readonly StageTray[];
  readonly quality: StageQuality;
  /** 面の字の表記。見た目（`quality`）とは別の選び（#914） */
  readonly numerals: DiceNumerals;
  readonly layout: StageLayout;
}
