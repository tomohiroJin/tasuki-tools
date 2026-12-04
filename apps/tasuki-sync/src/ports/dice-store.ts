/**
 * ダイスの状態の保管（#725）。**ルームと寿命を共にする**（`destroy-room.ts` が消す）。
 * 永続化しない（`docs/timer/adr/0007`）。
 */

import type { DiceState } from "@tasuki/dice-core";

export interface DiceStore {
  get(code: string): DiceState | undefined;
  put(code: string, state: DiceState): void;
  delete(code: string): void;
}
