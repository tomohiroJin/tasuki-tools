/**
 * 当たった振りが止まったときのカットインの合図（#725・設計 §12.6）。
 *
 * 前の描画と比べて状態を調整する React の型（`apps/checkin-web/src/screens/CheckinRoom.tsx` の `useRevealCutIn` と同じ）。
 * 判断は純粋関数（`nextCutIn`・`cutInFor`）が持つ。
 *
 * - **`fire` が null の描画では合図を変えない**（表示中の層を消さない。層の寿命は部品が持つ）
 * - 新しい `fire` は前の合図を置き換える（部品は合図を 1 つしか持たない）
 * - 合図の振りがログから消えたら（リセット・#909）、合図も下ろす
 * - 動きを減らす設定では部品が何も描かない（ログの行の印が代わり）
 */
import type { CutInCue } from '@tasuki/web-kit/room';
import { useState } from 'react';
import type { RollView } from '@tasuki/dice-core';
import { EMPTY_WATCH, cutInFor, nextCutIn, sameWatch } from '../result/cut-in-view';
import type { CutInWatch } from '../result/cut-in-view';

export function useRollCutIn(joined: boolean, rolls: readonly RollView[], sinceReceivedMs: number): CutInCue | null {
  const [watch, setWatch] = useState<CutInWatch>(EMPTY_WATCH);
  const [cue, setCue] = useState<CutInCue | null>(null);
  const next = nextCutIn(watch, { joined, rolls, sinceReceivedMs });
  if (!sameWatch(next.watch, watch)) setWatch(next.watch);
  if (cue !== null && !rolls.some((r) => r.id === cue.id)) setCue(null);
  if (next.fire !== null) {
    const roll = rolls.find((r) => r.id === next.fire);
    const cutIn = roll === undefined ? null : cutInFor(roll);
    if (roll !== undefined && cutIn !== null) setCue({ id: roll.id, ...cutIn });
  }
  return cue;
}
