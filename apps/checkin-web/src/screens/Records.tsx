/**
 * 「この端末の記録」（#671・設計 §1.3）。端末に残した開いた回を、一覧 → 開いて読む、の順で見せる。
 *
 * ルームの接続を持たない（ルームのコードが無くても開ける）。コードは戻る道のためだけに使う。
 * **読むだけ**で、手直しはさせない。開くと Markdown の中身（読むだけの欄）・Markdown でコピー・この記録を消す。
 * すべて消すは、押す前にその場で確かめる。一覧は残した時刻の新しい順。壊れた記録は読み戻しの境界で捨てているので、ここには出ない。
 */
import { useEffect, useId, useRef, useState } from 'react';
import { useCopyText } from '@tasuki/invite-ui';
import {
  MD_COPY_BUTTON,
  MD_COPY_DONE,
  MD_COPY_FAILED,
  RECORDS_BACK_HOME,
  RECORDS_BACK_ROOM,
  RECORDS_CLOSE_BUTTON,
  RECORDS_DELETE_ALL_BUTTON,
  RECORDS_DELETE_ALL_CONFIRM,
  RECORDS_DELETE_ALL_NO,
  RECORDS_DELETE_ALL_YES,
  RECORDS_DELETE_BUTTON,
  RECORDS_DELETE_FAILED,
  RECORDS_DELETED,
  RECORDS_DELETED_ALL,
  RECORDS_EMPTY,
  RECORDS_HEADING,
  RECORDS_OPEN_BUTTON,
  RECORDS_UNAVAILABLE,
  RECORD_MD_FIELD,
  recordCloseLabel,
  recordDeleteLabel,
  recordOpenLabel,
  recordsCountNote,
} from '../copy';
import { formatDateTime } from '../reveal-markdown';
import { hubPathFor } from '../router';
import {
  MAX_RECORDS,
  clearRecords,
  deleteRecord,
  isRecordable,
  loadRecords,
  safeLocalStorage,
  type CheckinRecord,
} from '../storage/records';

/** 消せなかった警告を、いったん空にしてから入れ直すまでの間（読み上げ直させるため） */
const FAILED_REANNOUNCE_MS = 100;

export function Records({ roomCode }: { roomCode: string | null }) {
  const [records, setRecords] = useState<CheckinRecord[]>(() => loadRecords(safeLocalStorage()));
  const [recordable] = useState(() => isRecordable(safeLocalStorage()));
  const [openId, setOpenId] = useState<string | null>(null);
  // 消せなかったときの知らせ。一覧は残す（読めた記録を隠さない）
  const [deleteFailed, setDeleteFailed] = useState(false);
  // 消したときの読み上げの知らせ（role=status。領域は常に置き、文だけを差し替える）
  const [notice, setNotice] = useState('');
  const headingRef = useRef<HTMLHeadingElement>(null);
  // 「消せませんでした」を入れ直すタイマー。成功・次の失敗・離れるときに止める（古い警告が後から入らないように）
  const failedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stopTimer = (): void => {
    if (failedTimer.current !== null) clearTimeout(failedTimer.current);
    failedTimer.current = null;
  };
  useEffect(() => stopTimer, []);
  const tzOffsetMin = -new Date().getTimezoneOffset();

  const afterDelete = (result: ReturnType<typeof deleteRecord>, done: string): void => {
    if (!result.ok) {
      // いったん空にしてから入れる（同じ文のままでは、2 回目の失敗が読み上げ直されない）
      setDeleteFailed(false);
      setNotice('');
      // 100ms 空けてから入れる。同じタスクの中や次の描画までの短い間だと、読み上げの通知がまとめられて
      // 「空」が見えないまま同じ文に戻り、読み上げ直されない。人が聞き分けられる荒い間（0.1 秒）を選んだ
      stopTimer();
      failedTimer.current = setTimeout(() => setDeleteFailed(true), FAILED_REANNOUNCE_MS);
      return;
    }
    stopTimer();
    setDeleteFailed(false);
    setNotice(done);
    setRecords(result.items);
    setOpenId(null);
    // 消した記録の欄は外れるので、見出しへフォーカスを移す
    headingRef.current?.focus();
  };

  return (
    <main className="ui-page">
      <header className="ui-page-header">
        <h1 ref={headingRef} tabIndex={-1}>
          {RECORDS_HEADING}
        </h1>
        <a className="ui-page-header-back ui-button ui-button--quiet" href={roomCode === null ? '/' : hubPathFor(roomCode)}>
          {roomCode === null ? RECORDS_BACK_HOME : RECORDS_BACK_ROOM}
        </a>
      </header>
      <div className="records">
        <p className="ui-note ui-note--error records-alert" role="alert">
          {deleteFailed ? RECORDS_DELETE_FAILED : ''}
        </p>
        <p className="records-status" role="status">
          {notice}
        </p>
        {!recordable && <p className="ui-note">{RECORDS_UNAVAILABLE}</p>}
        {/* 残せないときは「札が開くと残ります」の案内を出さない（残せない旨と矛盾する） */}
        {records.length === 0 && recordable && <p className="ui-note">{RECORDS_EMPTY}</p>}
        {records.length > 0 && (
          <>
            <p className="ui-note">{recordsCountNote(records.length, MAX_RECORDS)}</p>
            <ul className="records-list">
              {records.map((record) => {
                const when = formatDateTime(record.savedAtMs, tzOffsetMin);
                const open = openId === record.id;
                return (
                  <li key={record.id} className="records-item" data-record={record.id}>
                    <div className="records-line">
                      <span className="records-text">
                        <span className="records-when">{when}</span> {record.title}
                      </span>
                      <button
                        type="button"
                        className="ui-button ui-button--quiet ui-button--sm"
                        aria-expanded={open}
                        aria-label={open ? recordCloseLabel(when, record.title) : recordOpenLabel(when)}
                        onClick={() => setOpenId(open ? null : record.id)}
                      >
                        {open ? RECORDS_CLOSE_BUTTON : RECORDS_OPEN_BUTTON}
                      </button>
                    </div>
                    {open && (
                      <RecordDetail
                        record={record}
                        when={when}
                        onDelete={() => afterDelete(deleteRecord(safeLocalStorage(), record.id), RECORDS_DELETED)}
                      />
                    )}
                  </li>
                );
              })}
            </ul>
            <DeleteAll onConfirmed={() => afterDelete(clearRecords(safeLocalStorage()), RECORDS_DELETED_ALL)} />
          </>
        )}
      </div>
    </main>
  );
}

function RecordDetail({ record, when, onDelete }: { record: CheckinRecord; when: string; onDelete: () => void }) {
  const { copy, state } = useCopyText(record.markdown, { keepFailure: true });
  return (
    <div className="records-detail">
      <textarea
        aria-label={RECORD_MD_FIELD}
        className="ui-input records-manual"
        readOnly
        rows={8}
        value={record.markdown}
        onFocus={(event) => {
          // iOS Safari は readOnly の欄で select() だけでは全文が選ばれないことがあるので、範囲も指す
          event.currentTarget.select();
          event.currentTarget.setSelectionRange(0, event.currentTarget.value.length);
        }}
      />
      <div className="records-actions">
        <button type="button" className="ui-button ui-button--secondary" onClick={() => void copy()}>
          {MD_COPY_BUTTON}
        </button>
        <button type="button" className="ui-button ui-button--danger ui-button--sm" aria-label={recordDeleteLabel(when, record.title)} onClick={onDelete}>
          {RECORDS_DELETE_BUTTON}
        </button>
      </div>
      <p role="status" className="records-status">
        {state === 'done' ? MD_COPY_DONE : state === 'failed' ? MD_COPY_FAILED : ''}
      </p>
    </div>
  );
}

/** 全部消す。押す前にその場で確かめる（開いたら安全な側＝やめるへフォーカス、閉じたら元のボタンへ返す）。 */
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
      <div className="records-actions">
        <button ref={openRef} type="button" className="ui-button ui-button--danger ui-button--sm" onClick={() => setAsking(true)}>
          {RECORDS_DELETE_ALL_BUTTON}
        </button>
      </div>
    );
  }
  return (
    <div className="records-confirm" role="group" aria-labelledby={textId}>
      <p id={textId} className="records-confirm-text">
        {RECORDS_DELETE_ALL_CONFIRM}
      </p>
      <div className="records-confirm-actions">
        <button
          ref={noRef}
          type="button"
          className="ui-button ui-button--secondary ui-button--sm"
          onClick={() => {
            setAsking(false);
            setReturnFocus(true);
          }}
        >
          {RECORDS_DELETE_ALL_NO}
        </button>
        <button type="button" className="ui-button ui-button--danger ui-button--sm" onClick={() => onConfirmed()}>
          {RECORDS_DELETE_ALL_YES}
        </button>
      </div>
    </div>
  );
}
