/**
 * 「この端末の記録」の画面（#671）。進行が終わったときに端末へ残した終了の一覧を、一覧 → 開いて読む、の順で見せる。
 *
 * ルームの接続を持たない（ルームのコードが無くても開ける）。**読むだけ**で、手直しはさせない。
 * 開くと、Markdown の中身（読むだけの欄）・Markdown でコピー・この記録を消す。「すべて消す」は押す前にその場で確かめる。
 * 一覧は残した時刻の新しい順。壊れた項目は読み込みで捨てているので、ここには出ない。
 * 記録の中身は参加者の名前を含みうる（`docs/adr/0011`）。上限 50 件と、消す手段（1 件・すべて）を必ず置く。
 */
import { useEffect, useId, useRef, useState } from 'react';
import { useCopyText } from '@tasuki/invite-ui';
import {
  RECORDS_BACK_HOME,
  RECORDS_BACK_ROOM,
  RECORDS_CLOSE_BUTTON,
  RECORDS_DELETE_ALL_BUTTON,
  RECORDS_DELETE_ALL_CONFIRM,
  RECORDS_DELETE_ALL_NO,
  RECORDS_DELETE_ALL_YES,
  RECORDS_DELETE_BUTTON,
  RECORDS_DEVICE_NOTE,
  RECORDS_EMPTY,
  RECORDS_FAILED_UNREADABLE,
  RECORDS_FAILED_WRITE,
  RECORDS_HEADING,
  RECORDS_OPEN_BUTTON,
  RECORDS_UNAVAILABLE,
  RECORD_SOURCE_FIELD,
  SUMMARY_COPY_BUTTON,
  SUMMARY_COPY_DONE,
  SUMMARY_COPY_FAILED,
  recordsCloseLabel,
  recordsCountNote,
  recordsDeleteLabel,
  recordsOpenLabel,
} from '../copy';
import { whenTextOf } from '../record-of';
import { hubPathFor } from '../router';
import { deviceStorage } from '../storage/device-storage';
import { MAX_RECORDS, RECORDS_KEY, clearRecords, deleteRecord, loadRecords, type AgendaRecord, type RecordsResult } from '../storage/records';
import { readList } from '../storage/versioned-list';

type Failure = 'unavailable' | 'unreadable' | 'write-failed' | null;

/** 端末の保存が使えないときの 1 行（理由が分かるときは括弧で添える） */
const FAILURE_TEXT: Record<Exclude<Failure, null>, string> = {
  unavailable: RECORDS_UNAVAILABLE,
  unreadable: `${RECORDS_UNAVAILABLE}（${RECORDS_FAILED_UNREADABLE}）`,
  'write-failed': `${RECORDS_UNAVAILABLE}（${RECORDS_FAILED_WRITE}）`,
};

/** 保存が読めないか（読めない保存は空に見えるが、上書きも消しもしない） */
function readFailure(storage: Storage | null): Failure {
  if (storage === null) return 'unavailable';
  return readList(storage, RECORDS_KEY).kind === 'unreadable' ? 'unreadable' : null;
}

export function RecordsScreen({ roomCode }: { roomCode: string | null }) {
  const storage = deviceStorage();
  const [records, setRecords] = useState<AgendaRecord[]>(() => (storage === null ? [] : loadRecords(storage)));
  const [failure, setFailure] = useState<Failure>(() => readFailure(storage));
  const [openId, setOpenId] = useState<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const tzOffsetMin = -new Date().getTimezoneOffset();

  const apply = (result: RecordsResult): void => {
    if (result.ok) {
      setRecords(result.items);
      setFailure(null);
      setOpenId(null);
      // 消した記録の欄は外れるので、見出しへフォーカスを移す
      headingRef.current?.focus();
    } else if (result.reason !== 'invalid') {
      setFailure(result.reason);
    }
  };
  const fail = (): void => setFailure('unavailable');
  const remove = (id: string): void => (storage === null ? fail() : apply(deleteRecord(storage, id)));
  const removeAll = (): void => (storage === null ? fail() : apply(clearRecords(storage)));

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
      <div className="records ui-stack">
        <p className="ui-note">{RECORDS_DEVICE_NOTE}</p>
        {failure !== null && (
          <p className="ui-note ui-note--error" role="alert">
            {FAILURE_TEXT[failure]}
          </p>
        )}
        {failure === null && records.length === 0 && <p className="ui-note">{RECORDS_EMPTY}</p>}
        {records.length > 0 && (
          <>
            <p className="ui-note">{recordsCountNote(records.length, MAX_RECORDS)}</p>
            <ul className="records-list ui-stack ui-stack--tight">
              {records.map((record) => {
                const when = whenTextOf(record.savedAtMs, tzOffsetMin);
                const open = openId === record.id;
                return (
                  <li key={record.id} className="records-item ui-stack ui-stack--tight" data-record={record.id}>
                    <div className="records-line">
                      <span className="records-text">
                        <span className="records-when">{when}</span> <span className="records-title">{record.title}</span>
                      </span>
                      <button
                        type="button"
                        className="ui-button ui-button--quiet ui-button--sm"
                        aria-expanded={open}
                        aria-label={open ? recordsCloseLabel(when, record.title) : recordsOpenLabel(when, record.title)}
                        onClick={() => setOpenId(open ? null : record.id)}
                      >
                        {open ? RECORDS_CLOSE_BUTTON : RECORDS_OPEN_BUTTON}
                      </button>
                    </div>
                    {open && <RecordDetail record={record} deleteLabel={recordsDeleteLabel(when, record.title)} onDelete={() => remove(record.id)} />}
                  </li>
                );
              })}
            </ul>
            <DeleteAll onConfirmed={removeAll} />
          </>
        )}
      </div>
    </main>
  );
}

function RecordDetail({ record, deleteLabel, onDelete }: { record: AgendaRecord; deleteLabel: string; onDelete: () => void }) {
  const { copy, state } = useCopyText(record.markdown, { keepFailure: true });
  return (
    <div className="records-detail ui-stack ui-stack--tight">
      <textarea
        aria-label={RECORD_SOURCE_FIELD}
        className="ui-input records-source"
        readOnly
        rows={10}
        value={record.markdown}
        onFocus={(event) => {
          // iOS Safari は readOnly の欄で select() だけでは全文が選ばれないことがあるので、範囲も指す
          event.currentTarget.select();
          event.currentTarget.setSelectionRange(0, event.currentTarget.value.length);
        }}
      />
      <div className="records-actions">
        <button type="button" className="ui-button ui-button--secondary ui-button--sm" onClick={() => void copy()}>
          {SUMMARY_COPY_BUTTON}
        </button>
        <button type="button" className="ui-button ui-button--danger ui-button--sm" aria-label={deleteLabel} onClick={onDelete}>
          {RECORDS_DELETE_BUTTON}
        </button>
      </div>
      <p role="status" className="records-copy-status">
        {state === 'done' ? SUMMARY_COPY_DONE : state === 'failed' ? SUMMARY_COPY_FAILED : ''}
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
    <div className="records-confirm ui-stack ui-stack--tight" role="group" aria-labelledby={textId}>
      <p id={textId}>{RECORDS_DELETE_ALL_CONFIRM}</p>
      <div className="records-actions">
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
        <button type="button" className="ui-button ui-button--danger ui-button--sm" onClick={onConfirmed}>
          {RECORDS_DELETE_ALL_YES}
        </button>
      </div>
    </div>
  );
}
