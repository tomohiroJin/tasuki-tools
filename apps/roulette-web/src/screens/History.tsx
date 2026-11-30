/**
 * 「この端末の記録」（#671）。結果が出たときに端末へ残した記録を、一覧 → 開いて読む、の順で見せる。
 *
 * ルームの接続を持たない（ルームのコードが無くても開ける）。**読むだけ**で、手直しはさせない。
 * 開くと、Markdown の中身（読むだけの欄）・Markdown でコピー・この記録を消す。すべて消すは、押す前にその場で確かめる。
 * 一覧は残した時刻の新しい順。壊れた記録は読み戻しの境界で捨てているので、ここには出ない。
 * agenda・checkin の同じ名前の画面とは別に持つ（共通の部品にするのは 3 つが揃ってから・原則 X）。
 */
import { useEffect, useId, useRef, useState } from 'react';
import { useCopyText } from '@tasuki/invite-ui';
import {
  HISTORY_BACK_HOME,
  HISTORY_BACK_ROOM,
  HISTORY_CLOSE_BUTTON,
  HISTORY_COPY_BUTTON,
  HISTORY_COPY_DONE,
  HISTORY_COPY_FAILED,
  HISTORY_DELETE_ALL_BUTTON,
  HISTORY_DELETE_ALL_CONFIRM,
  HISTORY_DELETE_ALL_NO,
  HISTORY_DELETE_ALL_YES,
  HISTORY_DELETE_BUTTON,
  HISTORY_DELETE_FAILED,
  HISTORY_EMPTY,
  HISTORY_HEADING,
  HISTORY_MARKDOWN_FIELD,
  HISTORY_OPEN_BUTTON,
  HISTORY_UNAVAILABLE,
  HISTORY_WHERE,
  historyCountNote,
  historyItemText,
  historyOpenLabel,
} from '../copy';
import { useRecords } from '../hooks/use-records';
import { localTzOffsetMin } from '../platform/timezone';
import { stampText } from '../result-markdown';
import { hubPathFor } from '../router';
import { MAX_RECORDS, type ResultRecord } from '../storage/records';

export function History({ roomCode }: { roomCode: string | null }) {
  const { records, unavailable, remove, removeAll } = useRecords();
  const [openId, setOpenId] = useState<string | null>(null);
  // 消せなかったときの知らせ。一覧は残す（読めた記録を隠さない）
  const [deleteFailed, setDeleteFailed] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const tzOffsetMin = localTzOffsetMin();

  const afterDelete = (ok: boolean): void => {
    setDeleteFailed(!ok);
    if (!ok) return;
    setOpenId(null);
    // 消した記録の欄は外れるので、見出しへフォーカスを移す
    headingRef.current?.focus();
  };

  return (
    <main className="ui-page">
      <header className="ui-page-header">
        <h1 ref={headingRef} tabIndex={-1}>
          {HISTORY_HEADING}
        </h1>
        <a className="ui-page-header-back ui-button ui-button--quiet" href={roomCode === null ? '/' : hubPathFor(roomCode)}>
          {roomCode === null ? HISTORY_BACK_HOME : HISTORY_BACK_ROOM}
        </a>
      </header>
      <div className="roulette-history ui-stack">
        <p className="ui-note">{HISTORY_WHERE}</p>
        {unavailable && (
          <p className="ui-note ui-note--error" role="status">
            {HISTORY_UNAVAILABLE}
          </p>
        )}
        {deleteFailed && (
          <p className="ui-note ui-note--error" role="alert">
            {HISTORY_DELETE_FAILED}
          </p>
        )}
        {records.length === 0 && <p className="ui-note">{HISTORY_EMPTY}</p>}
        {records.length > 0 && (
          <>
            <p className="ui-note">{historyCountNote(records.length, MAX_RECORDS)}</p>
            <ul className="roulette-history-list">
              {records.map((record) => {
                const when = stampText(record.savedAtMs, tzOffsetMin);
                const open = openId === record.id;
                return (
                  <li key={record.id} className="roulette-history-item" data-record={record.id}>
                    <div className="roulette-history-line">
                      <span className="roulette-history-text">{historyItemText(when, record.title)}</span>
                      <button
                        type="button"
                        className="ui-button ui-button--quiet ui-button--sm"
                        aria-expanded={open}
                        aria-label={open ? undefined : historyOpenLabel(when)}
                        onClick={() => setOpenId(open ? null : record.id)}
                      >
                        {open ? HISTORY_CLOSE_BUTTON : HISTORY_OPEN_BUTTON}
                      </button>
                    </div>
                    {open && <Detail record={record} onDelete={() => afterDelete(remove(record.id).ok)} />}
                  </li>
                );
              })}
            </ul>
            <DeleteAll onConfirmed={() => afterDelete(removeAll().ok)} />
          </>
        )}
      </div>
    </main>
  );
}

function Detail({ record, onDelete }: { record: ResultRecord; onDelete: () => void }) {
  const { copy, state } = useCopyText(record.markdown, { keepFailure: true });
  return (
    <div className="roulette-history-detail ui-stack ui-stack--tight">
      <textarea
        aria-label={HISTORY_MARKDOWN_FIELD}
        className="ui-input roulette-history-markdown"
        readOnly
        rows={8}
        value={record.markdown}
        onFocus={(event) => {
          // iOS Safari は readOnly の欄で select() だけでは全文が選ばれないことがあるので、範囲も指す
          event.currentTarget.select();
          event.currentTarget.setSelectionRange(0, event.currentTarget.value.length);
        }}
      />
      <div className="roulette-history-actions">
        <button type="button" className="ui-button ui-button--secondary" onClick={() => void copy()}>
          {HISTORY_COPY_BUTTON}
        </button>
        <button type="button" className="ui-button ui-button--danger ui-button--sm" onClick={onDelete}>
          {HISTORY_DELETE_BUTTON}
        </button>
      </div>
      <p role="status" className="ui-note roulette-history-status">
        {state === 'done' ? HISTORY_COPY_DONE : state === 'failed' ? HISTORY_COPY_FAILED : ''}
      </p>
    </div>
  );
}

/** すべて消す。押す前にその場で確かめる（開いたら安全な側＝やめるへフォーカス、閉じたら元のボタンへ返す）。 */
function DeleteAll({ onConfirmed }: { onConfirmed: () => void }) {
  const [asking, setAsking] = useState(false);
  const openRef = useRef<HTMLButtonElement>(null);
  const noRef = useRef<HTMLButtonElement>(null);
  const [returnFocus, setReturnFocus] = useState(false);
  const textId = useId();

  useEffect(() => {
    if (asking) noRef.current?.focus();
  }, [asking]);
  useEffect(() => {
    if (!asking && returnFocus) {
      openRef.current?.focus();
      setReturnFocus(false);
    }
  }, [asking, returnFocus]);

  if (!asking) {
    return (
      <div className="roulette-history-actions">
        <button ref={openRef} type="button" className="ui-button ui-button--danger ui-button--sm" onClick={() => setAsking(true)}>
          {HISTORY_DELETE_ALL_BUTTON}
        </button>
      </div>
    );
  }
  return (
    <div className="roulette-history-confirm" role="group" aria-labelledby={textId}>
      <p id={textId} className="roulette-history-confirm-text">
        {HISTORY_DELETE_ALL_CONFIRM}
      </p>
      <div className="roulette-history-actions">
        <button
          ref={noRef}
          type="button"
          className="ui-button ui-button--secondary ui-button--sm"
          onClick={() => {
            setAsking(false);
            setReturnFocus(true);
          }}
        >
          {HISTORY_DELETE_ALL_NO}
        </button>
        <button type="button" className="ui-button ui-button--danger ui-button--sm" onClick={onConfirmed}>
          {HISTORY_DELETE_ALL_YES}
        </button>
      </div>
    </div>
  );
}
