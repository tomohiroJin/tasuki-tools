/**
 * 「いまどこ」の一行メモ（#941）の同期の部品。玄関（landing）と timer が使う。
 *
 * - **溜めない。** 送るのは `sendIfOpen`（その場で送れるときだけ）。繋ぎ直しの後に古い文が流れて、ほかの人の新しい文を
 *   上書きしない・押した人にその場で結果が分かる
 * - **保存ごとに番号を持つ。** 返事（`room.note.receipt`）は同じ番号で返る。画面が見るのはいちばん新しい保存の状態だけで、
 *   遅れて届いた前の番号の返事は、それを変えない
 * - 送った後は `saving`。返事で結果の状態に、接続が閉じるか返事が一定時間来なければ `failed`。送れなかった保存も `failed`
 * - 切れた後の最初の 1 通（入り直し）を、送ったが返事の無い保存の文と 1 度だけ比べる。同じならその保存はできたものとする
 *   （読み上げず、失敗の字を残さない）
 * - 知らせ（`room.note`）の 1 通目は置くだけ。2 通目からは中身が変わった分を「ほかの人の変更」として持つ（`mine` は除く）
 * - web-kit は wire を読まない。命令の組み立ては呼ぶ側（`encode`）から受ける
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { RoomNotePort, RoomNoteSave, RoomNoteSaveStatus } from '../room/room-note-view.js';

/** 返事を待つ時間（ms）。 */
export const ROOM_NOTE_RECEIPT_TIMEOUT_MS = 10_000;

export interface RoomNoteSyncOptions {
  /** その場で送れるときだけ送る。送れたら true（`SyncConnection#sendIfOpen`）。 */
  readonly sendIfOpen: (payload: Record<string, unknown>) => boolean;
  /** 命令を作る（room-core の `roomNoteSetCommand`）。 */
  readonly encode: (note: string, id: number) => Record<string, unknown>;
}

export interface RoomNoteSync {
  readonly port: RoomNotePort;
  /** `room.note` の知らせを受ける。 */
  onFrame(frame: { readonly note: string; readonly mine?: boolean | undefined }): void;
  /** `room.note.receipt` の返事を受ける。 */
  onReceipt(receipt: { readonly result: string; readonly id?: number | undefined }): void;
  /** 接続が閉じた。返事を待っている保存は届かない。 */
  onClosed(): void;
  /** ルームを離れた。まだ分からない状態に戻す。 */
  reset(): void;
}

interface NoteState {
  readonly note: string | null;
  readonly remoteChange: { readonly seq: number; readonly note: string } | null;
  readonly seq: number;
}

const INITIAL: NoteState = { note: null, remoteChange: null, seq: 0 };

function statusOfResult(result: string): RoomNoteSaveStatus {
  switch (result) {
    case 'stored':
    case 'too-soon':
    case 'too-long':
    case 'control':
      return result;
    default:
      return 'failed';
  }
}

export function useRoomNoteSync({ sendIfOpen, encode }: RoomNoteSyncOptions): RoomNoteSync {
  const [state, setState] = useState<NoteState>(INITIAL);
  const [result, setResult] = useState<RoomNotePort['result']>(null);
  /** 保存の番号。ルームが替わっても戻さない（前のルームの返事を取り違えない）。 */
  const lastId = useRef(0);
  /** 返事を待っている保存。同じ描画の中の 2 回押しも止めるので、state でなく ref で見る。 */
  const waiting = useRef<{ id: number; timer: ReturnType<typeof setTimeout> } | null>(null);
  /** 送ったが返事の無い保存（番号 → 文）。時間切れになったものも含む。 */
  const unanswered = useRef(new Map<number, string>());
  /** いちばん新しい保存の文（切断中で送れなかったものも含む）。 */
  const latestText = useRef('');
  /** 接続が閉じた後で、次の 1 通を照らすか。 */
  const reconcile = useRef(false);

  const settle = useCallback((): void => {
    if (waiting.current !== null) clearTimeout(waiting.current.timer);
    waiting.current = null;
  }, []);

  useEffect(() => settle, [settle]);

  const save = useCallback(
    (note: string): RoomNoteSave | null => {
      if (waiting.current !== null) return null;
      const id = ++lastId.current;
      latestText.current = note;
      if (!sendIfOpen(encode(note, id))) {
        setResult({ id, status: 'failed' });
        return { id, sent: false };
      }
      unanswered.current.set(id, note);
      waiting.current = {
        id,
        timer: setTimeout(() => {
          settle();
          setResult({ id, status: 'failed' });
        }, ROOM_NOTE_RECEIPT_TIMEOUT_MS),
      };
      setResult({ id, status: 'saving' });
      return { id, sent: true };
    },
    [sendIfOpen, encode, settle],
  );

  const onFrame = useCallback((frame: { readonly note: string; readonly mine?: boolean | undefined }): void => {
    let saved = false;
    if (reconcile.current) {
      reconcile.current = false;
      saved = [...unanswered.current.values()].some((text) => text.trim() === frame.note);
      unanswered.current.clear();
      // 切断中に同じ文を押し直していれば、いちばん新しい保存は送れていないが、望んだ文は届いている
      if (saved && latestText.current.trim() === frame.note) setResult((prev) => prev && { id: prev.id, status: 'stored' });
    }
    setState((prev) => {
      if (saved || frame.mine === true) return { note: frame.note, remoteChange: null, seq: prev.seq };
      if (prev.note === null || prev.note === frame.note) return { ...prev, note: frame.note };
      const seq = prev.seq + 1;
      return { note: frame.note, remoteChange: { seq, note: frame.note }, seq };
    });
  }, []);

  const onReceipt = useCallback(
    ({ id, result: answer }: { readonly result: string; readonly id?: number | undefined }): void => {
      if (id === undefined || !unanswered.current.delete(id)) return;
      if (waiting.current?.id === id) settle();
      setResult((prev) => (prev?.id === id ? { id, status: statusOfResult(answer) } : prev));
    },
    [settle],
  );

  const onClosed = useCallback((): void => {
    reconcile.current = unanswered.current.size > 0;
    const id = waiting.current?.id;
    if (id === undefined) return;
    settle();
    setResult({ id, status: 'failed' });
  }, [settle]);

  const reset = useCallback((): void => {
    settle();
    unanswered.current.clear();
    reconcile.current = false;
    setState(INITIAL);
    setResult(null);
  }, [settle]);

  const port = useMemo<RoomNotePort>(
    () => ({ note: state.note, remoteChange: state.remoteChange, saving: result?.status === 'saving', result, save }),
    [state, result, save],
  );
  return { port, onFrame, onReceipt, onClosed, reset };
}
