/**
 * ルームの「いまどこ」の一行メモの保管（#941）。**ルームと寿命を共にする**（`destroy-room.ts` が消す）。
 * 永続化しない（原則 III）。中身は「個人に紐づく」値として扱い、ログへ出さない（`docs/adr/0011` の追記）。
 */
export interface RoomNoteStore {
  /** そのルームのメモ。置いていなければ空文字。 */
  get(code: string): string;
  put(code: string, note: string): void;
  remove(code: string): void;
}
