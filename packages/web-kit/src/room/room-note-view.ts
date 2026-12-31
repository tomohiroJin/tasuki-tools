/**
 * 「いまどこ」の一行メモ（#941）の画面の部品が読む口。同期の側（`sync/use-room-note.ts`）が作り、部品（`room-note-panel.tsx`）が読む。
 * wire の型は持たない（web-kit は wire を読まない）。
 */
export type RoomNoteSaveStatus = 'idle' | 'saving' | 'stored' | 'failed' | 'too-soon' | 'too-long' | 'control';

export interface RoomNotePort {
  /** いまのメモ。null は「まだ受け取っていない」（参加の前・古い同期サーバー）で、何も描かない。空文字は「メモは無い」。 */
  readonly note: string | null;
  /** ほかの人の直近の変更（読み上げと、直している最中の知らせに使う）。自分の変更では null。 */
  readonly remoteChange: { readonly seq: number; readonly note: string } | null;
  /** 保存の状態。 */
  readonly status: RoomNoteSaveStatus;
  /** 保存する。返事を待っている間は何もしない。 */
  save(note: string): void;
  /** 結果の状態を下ろす（直し直すとき）。 */
  clearStatus(): void;
}
