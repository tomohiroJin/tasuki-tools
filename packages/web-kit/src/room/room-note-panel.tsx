/**
 * ルームの「いまどこ」の一行メモ（#941）。玄関（landing）と timer が同じ部品を使う。
 *
 * 部品は 3 つの置き場を返す。呼ぶ側が自分の画面の行に置く。
 *
 * - `starter` — メモが空のときだけの「書く」ボタン。**すでにある行の中**に置く（新しい行を増やさない）
 * - `body` — 本文の行か、直している欄。空で直していないときは null（場所を取らない）
 * - `announcer` — ほかの人の変更の読み上げ（`aria-live="polite"`・目には出ない）。**中身が変わる前から置いておく**
 *   必要があるので、常に返す。自分の変更では読まない
 *
 * 直している最中にいまのメモが変わっても（自分の別の画面の変更も）、書きかけは消さず、変わった中身を欄の下に出す。保存は後勝ち。
 * 欄は、開いてから自分が押した保存の番号を覚え、その番号の結果にだけ反応する。保存できて閉じるのは、下書きが送った文の
 * ままのときだけ（返事を待つ間に打った字は残す）。閉じるときにフォーカスが欄の中か body にあれば、開くボタンへ移す。
 * 見た目は部品層の `.ui-room-note`（`packages/ui/src/components/room-note.css`）。
 */
import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { ROOM_NOTE_TEXT } from './room-note-copy.js';
import type { RoomNotePort, RoomNoteSaveStatus } from './room-note-view.js';

export interface RoomNoteView {
  readonly starter: ReactNode;
  readonly body: ReactNode;
  readonly announcer: ReactNode;
}

export interface RoomNoteOptions {
  /** 1 行の上限（room-core の `MAX_ROOM_NOTE_LENGTH`）。 */
  readonly maxLength: number;
  /** 書くボタンの見える字を短くする（幅の無い見出しに置くとき）。読み上げの名前は変わらない。 */
  readonly shortStarter?: boolean;
}

/** 失敗の字。成功・待ちは出さない。 */
function errorText(status: RoomNoteSaveStatus | null, maxLength: number): string {
  switch (status) {
    case 'failed':
      return ROOM_NOTE_TEXT.failed;
    case 'too-soon':
      return ROOM_NOTE_TEXT.tooSoon;
    case 'too-long':
      return ROOM_NOTE_TEXT.tooLong(maxLength);
    case 'control':
      return ROOM_NOTE_TEXT.control;
    default:
      return '';
  }
}

export function useRoomNotePanel(port: RoomNotePort, { maxLength, shortStarter = false }: RoomNoteOptions): RoomNoteView {
  const { note, remoteChange, saving, result, save } = port;
  /** 直している欄。`base` は直し始めたときの中身、`pending` はこの欄から最後に押した保存。null は閉じている。 */
  const [editing, setEditing] = useState<{ draft: string; base: string; pending: { id: number; text: string } | null } | null>(null);
  const editorRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  /** 次に現れる開くボタンへフォーカスを移すか。 */
  const refocus = useRef(false);
  // 開くボタンは、欄を閉じたとき・空かどうかが変わったときに作り直される。フォーカスを持ったまま消えたら、次のボタンへ移す
  const triggerRef = useCallback((element: HTMLButtonElement | null) => {
    if (element === null) return;
    if (refocus.current) {
      refocus.current = false;
      element.focus();
    }
    return () => {
      if (document.activeElement === element) refocus.current = true;
    };
  }, []);
  const hintId = useId();
  const open = editing !== null;

  useEffect(() => {
    if (!open) return;
    refocus.current = false;
    inputRef.current?.focus();
  }, [open]);

  /** 欄を閉じる。よそへ移ったフォーカスは奪わない。 */
  const close = useCallback((): void => {
    const active = document.activeElement;
    refocus.current = active === null || active === document.body || editorRef.current?.contains(active) === true;
    setEditing(null);
  }, []);

  /** この欄から押した保存の状態。ほかの保存の結果は見ない。 */
  const status = editing?.pending != null && result?.id === editing.pending.id ? result.status : null;

  // 保存できたら、下書きが送った文のままなら閉じる。
  useEffect(() => {
    if (status !== 'stored' || editing?.pending == null) return;
    if (editing.pending.text === editing.draft) close();
    else setEditing({ draft: editing.draft, base: editing.pending.text.trim(), pending: null });
  }, [status, editing, close]);

  // ルームを離れたら（まだ分からないに戻ったら）書きかけも畳む。
  useEffect(() => {
    if (note !== null) return;
    refocus.current = false;
    setEditing(null);
  }, [note]);

  const announcement =
    remoteChange === null ? '' : remoteChange.note === '' ? ROOM_NOTE_TEXT.removed : `${ROOM_NOTE_TEXT.label}: ${remoteChange.note}`;
  const announcer = (
    <p className="ui-visually-hidden" aria-live="polite">
      {announcement}
    </p>
  );

  if (note === null) return { starter: null, body: null, announcer };

  const begin = (): void => {
    setEditing({ draft: note, base: note, pending: null });
  };

  const starter =
    note === '' && editing === null ? (
      <button
        ref={triggerRef}
        type="button"
        className="ui-button ui-button--quiet ui-button--sm ui-room-note-start"
        aria-label={ROOM_NOTE_TEXT.start}
        onClick={begin}
      >
        {shortStarter ? ROOM_NOTE_TEXT.startShort : ROOM_NOTE_TEXT.start}
      </button>
    ) : null;

  if (editing === null) {
    const body =
      note === '' ? null : (
        <div className="ui-room-note">
          <p className="ui-room-note-text">
            <span className="ui-room-note-label">{ROOM_NOTE_TEXT.label}</span>
            <span className="ui-room-note-value">{note}</span>
          </p>
          <button
            ref={triggerRef}
            type="button"
            className="ui-button ui-button--quiet ui-button--sm"
            aria-label={ROOM_NOTE_TEXT.editLabel}
            onClick={begin}
          >
            {ROOM_NOTE_TEXT.edit}
          </button>
        </div>
      );
    return { starter, body, announcer };
  }

  const submit = (): void => {
    const pressed = saving ? null : save(editing.draft);
    if (pressed !== null) setEditing({ ...editing, pending: { id: pressed.id, text: editing.draft } });
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    // かな漢字変換の確定の Enter と、取り消しの Esc は、欄の操作にしない。
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      submit();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
    }
  };
  const changedElsewhere = note !== editing.base && note !== editing.draft.trim() && note !== editing.pending?.text.trim();

  const body = (
    <div ref={editorRef} className="ui-room-note ui-room-note--editing">
      <input
        ref={inputRef}
        className="ui-input ui-room-note-input"
        value={editing.draft}
        maxLength={maxLength}
        autoComplete="off"
        aria-label={ROOM_NOTE_TEXT.label}
        aria-describedby={hintId}
        placeholder={ROOM_NOTE_TEXT.placeholder}
        onChange={(event) => setEditing({ ...editing, draft: event.target.value })}
        onKeyDown={onKeyDown}
      />
      <div className="ui-room-note-actions">
        <button type="button" className="ui-button ui-button--quiet ui-button--sm" onClick={close}>
          {ROOM_NOTE_TEXT.cancel}
        </button>
        <button type="button" className="ui-button ui-button--secondary ui-button--sm" disabled={saving} onClick={submit}>
          {saving ? ROOM_NOTE_TEXT.saving : ROOM_NOTE_TEXT.save}
        </button>
      </div>
      <p id={hintId} className="ui-note ui-room-note-hint">
        {ROOM_NOTE_TEXT.hint}
      </p>
      {changedElsewhere && (
        <p className="ui-note ui-room-note-changed">
          {note === '' ? ROOM_NOTE_TEXT.removedWhileEditing : `${ROOM_NOTE_TEXT.changedWhileEditing}: ${note}`}
        </p>
      )}
      <p className="ui-note ui-note--error ui-room-note-error" aria-live="polite">
        {errorText(status, maxLength)}
      </p>
    </div>
  );
  return { starter, body, announcer };
}
