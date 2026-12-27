/**
 * InMemoryRoomStateStore — ルームに属する道具の状態の揮発インメモリストア。
 */

import type { RoomStateStore } from "../ports/room-state-store.js";

export class InMemoryRoomStateStore<T> implements RoomStateStore<T> {
  private readonly states = new Map<string, T>();

  get(code: string): T | undefined {
    return this.states.get(code);
  }

  put(code: string, state: T): void {
    this.states.set(code, state);
  }

  remove(code: string): void {
    this.states.delete(code);
  }
}
