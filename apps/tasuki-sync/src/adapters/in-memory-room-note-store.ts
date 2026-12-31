/**
 * InMemoryRoomNoteStore — 「いまどこ」の一行メモの揮発インメモリストア（#941）。空文字は置かない（鍵ごと消す）。
 */
import type { RoomNoteStore } from "../ports/room-note-store.js";

export class InMemoryRoomNoteStore implements RoomNoteStore {
  private readonly notes = new Map<string, string>();

  get(code: string): string {
    return this.notes.get(code) ?? "";
  }

  put(code: string, note: string): void {
    if (note === "") this.notes.delete(code);
    else this.notes.set(code, note);
  }

  remove(code: string): void {
    this.notes.delete(code);
  }
}
