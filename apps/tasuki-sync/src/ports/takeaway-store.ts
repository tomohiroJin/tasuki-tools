/**
 * 持ち帰り箱の保管（#741）。**ルームと寿命を共にする**（`destroy-room.ts` が消す）。
 * 永続化しない（原則 III・`docs/adr/0040`）。節の中身は「個人に紐づく」値として扱い、ログへ出さない。
 */

import type { TakeawayBox } from "@tasuki/room-core";

export interface TakeawayStore {
  /** そのルームの箱。置いていなければ空の並び。 */
  get(code: string): TakeawayBox;
  put(code: string, box: TakeawayBox): void;
  remove(code: string): void;
}
