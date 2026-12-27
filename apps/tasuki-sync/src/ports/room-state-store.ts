/**
 * ルームに属する道具の状態の保管。鍵はルームコードで、**ルームと寿命を共にする**（`destroy-room.ts` が消す）。
 * 永続化しない（`docs/timer/adr/0007`）。
 *
 * 固有の規則を持つ保管（名簿・timer・poker のラウンド・持ち帰り箱）は、それぞれのポートを持つ。
 */
export interface RoomStateStore<T> {
  get(code: string): T | undefined;
  put(code: string, state: T): void;
  remove(code: string): void;
}
