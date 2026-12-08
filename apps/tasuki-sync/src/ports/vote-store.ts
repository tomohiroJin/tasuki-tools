/**
 * 投票の状態の保管（#573）。**ルームと寿命を共にする**（`destroy-room.ts` が消す）。
 * 永続化しない（`docs/timer/adr/0007`）。
 */

import type { VoteState } from "@tasuki/vote-core";

export interface VoteStore {
  get(code: string): VoteState | undefined;
  put(code: string, state: VoteState): void;
  delete(code: string): void;
}
