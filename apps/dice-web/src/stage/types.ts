/**
 * 盤（舞台）の型（#725）。**並列の 3D・画面の PR が守る契約。**
 *
 * 盤は「振りごとの区画（トレイ）」を受け取り、数字だけを出す部品（`NumbersStage`）と、
 * 後で足す 3D の部品が同じ型を受ける。動きを減らす設定・WebGL なしのときは数字だけの部品へ戻る。
 */
import type { DiceColor, DiceSides } from '@tasuki/dice-core';

export interface StageDie {
  readonly sides: DiceSides;
  readonly color: DiceColor;
  /** `null` は数字を描かない（他人の伏せた未公開の振り） */
  readonly value: number | null;
}

export interface StageTray {
  /** 振りの id */
  readonly key: string;
  /** 振った人の名前 */
  readonly owner: string;
  readonly dice: readonly StageDie[];
  readonly durationMs: number;
  /** 受け取った経過 ＋ 受け取ってからの時間 */
  readonly elapsedMs: number;
}

export type StageQuality = 'crystal' | 'lite';

export interface StageProps {
  readonly trays: readonly StageTray[];
  readonly quality: StageQuality;
}
