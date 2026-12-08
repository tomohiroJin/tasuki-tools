/**
 * あみだくじの状態の保管（#735）。**ルームと寿命を共にする**（`destroy-room.ts` が消す）。
 * 永続化しない（`docs/timer/adr/0007`）。
 */

import type { AmidaState } from "@tasuki/amida-core";

export interface AmidaStore {
  get(code: string): AmidaState | undefined;
  put(code: string, state: AmidaState): void;
  delete(code: string): void;
}
