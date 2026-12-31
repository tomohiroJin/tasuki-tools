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
 * 直している最中にほかの人が変えても、書きかけは消さず、変わった中身を欄の下に出す。保存は後勝ち。
 * 見た目は部品層の `.ui-room-note`（`packages/ui/src/components/room-note.css`）。
 */
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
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
}

/** 失敗の字。成功・待ちは出さない。 */
function errorText(status: RoomNoteSaveStatus, maxLength: number): string {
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

export function useRoomNotePanel(port: RoomNotePort, { maxLength }: RoomNoteOptions): RoomNoteView {
  const { note, remoteChange, status, save, clearStatus } = port;
  /** 直している欄。`base` は直し始めたときの中身（ほかの人の変更を見分ける）。null は閉じている。 */
  const [editing, setEditing] = useState<{ draft: string; base: string } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  /** 閉じた後にフォーカスを戻すか（自分で閉じたときだけ）。 */
  const restoreFocus = useRef(false);
  const hintId = useId();
  const open = editing !== null;

  useEffect(() => {
    if (open) {
      inputRef.current?.focus();
      return;
    }
    if (restoreFocus.current) {
      restoreFocus.current = false;
      triggerRef.current?.focus();
    }
  }, [open]);

  const close = (): void => {
    restoreFocus.current = true;
    setEditing(null);
    clearStatus();
  };

  // 保存できたら閉じる。
  useEffect(() => {
    if (status !== 'stored' || editing === null) return;
    restoreFocus.current = true;
    setEditing(null);
    clearStatus();
  }, [status, editing, clearStatus]);

  // ルームを離れたら（まだ分からないに戻ったら）書きかけも畳む。
  useEffect(() => {
    if (note === null) setEditing(null);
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
    clearStatus();
    setEditing({ draft: note, base: note });
  };

  const starter =
    note === '' && editing === null ? (
      <button
        ref={triggerRef}
        type="button"
        className="ui-button ui-button--quiet ui-button--sm ui-room-note-start"
        aria-label={ROOM_NOTE_TEXT.startLabel}
        onClick={begin}
      >
        {ROOM_NOTE_TEXT.start}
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

  const saving = status === 'saving';
  const submit = (): void => {
    if (!saving) save(editing.draft);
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
  const changedByOther = remoteChange !== null && note !== editing.base && note !== editing.draft;

  const body = (
    <div className="ui-room-note ui-room-note--editing">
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
      {changedByOther && (
        <p className="ui-note ui-room-note-changed">
          {note === '' ? ROOM_NOTE_TEXT.removedByOther : `${ROOM_NOTE_TEXT.changedByOther}: ${note}`}
        </p>
      )}
      <p className="ui-note ui-note--error ui-room-note-error" aria-live="polite">
        {errorText(status, maxLength)}
      </p>
    </div>
  );
  return { starter, body, announcer };
}
