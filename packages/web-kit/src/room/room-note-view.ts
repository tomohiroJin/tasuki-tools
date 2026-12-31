/**
 * 「いまどこ」の一行メモ（#941）の画面の部品が読む口。同期の側（`sync/use-room-note.ts`）が作り、部品（`room-note-panel.tsx`）が読む。
 * wire の型は持たない（web-kit は wire を読まない）。
 */
export type RoomNoteSaveStatus = 'saving' | 'stored' | 'failed' | 'too-soon' | 'too-long' | 'control';

/** 保存 1 回。`id` は画面が 1 から数える番号。`sent` は、その場で送れたか。 */
export interface RoomNoteSave {
  readonly id: number;
  readonly sent: boolean;
}

export interface RoomNotePort {
  /** いまのメモ。null は「まだ受け取っていない」（参加の前・古い同期サーバー）で、何も描かない。空文字は「メモは無い」。 */
  readonly note: string | null;
  /** ほかの人の直近の変更（読み上げと、直している最中の知らせに使う）。自分の変更では null。 */
  readonly remoteChange: { readonly seq: number; readonly note: string } | null;
  /** 返事を待っている保存があるか。 */
  readonly saving: boolean;
  /** いちばん新しい保存の番号と、その状態。まだ保存していなければ null。 */
  readonly result: { readonly id: number; readonly status: RoomNoteSaveStatus } | null;
  /** 保存する。返事を待っている間は何もせず null。 */
  save(note: string): RoomNoteSave | null;
}
