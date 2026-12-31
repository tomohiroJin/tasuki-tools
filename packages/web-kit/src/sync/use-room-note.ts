/**
 * 「いまどこ」の一行メモ（#941）の同期の部品。玄関（landing）と timer が使う。
 *
 * - **溜めない。** 送るのは `sendIfOpen`（その場で送れるときだけ）。繋ぎ直しの後に古い文が流れて、ほかの人の新しい文を
 *   上書きしない・押した人にその場で結果が分かる
 * - 送った後は `saving`。返事（`room.note.receipt`）で結果の状態に、接続が閉じるか返事が一定時間来なければ `failed`
 * - 返事の前に切れたときは、入り直しの 1 通が送った文と同じなら保存できたものとする（読み上げず、失敗の字を残さない）
 * - 知らせ（`room.note`）の 1 通目は置くだけ。2 通目からは中身が変わった分を「ほかの人の変更」として持つ（`mine` は除く）
 * - web-kit は wire を読まない。命令の組み立ては呼ぶ側（`encode`）から受ける
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { RoomNotePort, RoomNoteSaveStatus } from '../room/room-note-view.js';

/** 返事を待つ時間（ms）。 */
export const ROOM_NOTE_RECEIPT_TIMEOUT_MS = 10_000;

export interface RoomNoteSyncOptions {
  /** その場で送れるときだけ送る。送れたら true（`SyncConnection#sendIfOpen`）。 */
  readonly sendIfOpen: (payload: Record<string, unknown>) => boolean;
  /** 命令を作る（room-core の `roomNoteSetCommand`）。 */
  readonly encode: (note: string) => Record<string, unknown>;
}

export interface RoomNoteSync {
  readonly port: RoomNotePort;
  /** `room.note` の知らせを受ける。 */
  onFrame(frame: { readonly note: string; readonly mine?: boolean | undefined }): void;
  /** `room.note.receipt` の返事を受ける。 */
  onReceipt(receipt: { readonly result: string }): void;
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
  const [status, setStatus] = useState<RoomNoteSaveStatus>('idle');
  /** 返事を待っているか。同じ描画の中の 2 回押しも止めるので、state でなく ref で見る。 */
  const waiting = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  /** 返事を待っている文。 */
  const sent = useRef('');
  /** 返事の前に接続が閉じた文。入り直しの 1 通と比べる。 */
  const unanswered = useRef<string | null>(null);

  const settle = useCallback((): void => {
    waiting.current = false;
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
  }, []);

  useEffect(() => settle, [settle]);

  const save = useCallback(
    (note: string): void => {
      if (waiting.current) return;
      if (!sendIfOpen(encode(note))) {
        setStatus('failed');
        return;
      }
      waiting.current = true;
      sent.current = note;
      unanswered.current = null;
      setStatus('saving');
      timer.current = setTimeout(() => {
        settle();
        setStatus('failed');
      }, ROOM_NOTE_RECEIPT_TIMEOUT_MS);
    },
    [sendIfOpen, encode, settle],
  );

  const onFrame = useCallback((frame: { readonly note: string; readonly mine?: boolean | undefined }): void => {
    const lost = unanswered.current;
    unanswered.current = null;
    if (lost !== null && lost.trim() === frame.note) {
      setStatus('stored');
      setState((prev) => ({ note: frame.note, remoteChange: null, seq: prev.seq }));
      return;
    }
    setState((prev) => {
      if (frame.mine === true) return { note: frame.note, remoteChange: null, seq: prev.seq };
      if (prev.note === null || prev.note === frame.note) return { ...prev, note: frame.note };
      const seq = prev.seq + 1;
      return { note: frame.note, remoteChange: { seq, note: frame.note }, seq };
    });
  }, []);

  const onReceipt = useCallback(
    (receipt: { readonly result: string }): void => {
      if (!waiting.current) return;
      settle();
      setStatus(statusOfResult(receipt.result));
    },
    [settle],
  );

  const onClosed = useCallback((): void => {
    if (!waiting.current) return;
    settle();
    unanswered.current = sent.current;
    setStatus('failed');
  }, [settle]);

  const reset = useCallback((): void => {
    settle();
    unanswered.current = null;
    setState(INITIAL);
    setStatus('idle');
  }, [settle]);

  const clearStatus = useCallback((): void => {
    if (!waiting.current) setStatus('idle');
  }, []);

  const port = useMemo<RoomNotePort>(
    () => ({ note: state.note, remoteChange: state.remoteChange, status, save, clearStatus }),
    [state, status, save, clearStatus],
  );
  return { port, onFrame, onReceipt, onClosed, reset };
}
