/**
 * 「あとで話す」置き場（#942）。脱線した話を置いて先へ進むための、全員で同じ一覧。置いた人は出さない。
 *
 * 開閉・打ちかけの字・返事の待ちは `useParking`（ルームの画面が持つ）。消す前はその場で確かめる（`InlineConfirm`）。
 */
import { useId, useMemo, useRef } from 'react';
import { useManualCopy, ManualCopyField } from '@tasuki/invite-ui';
import type { ParkedItem } from '@tasuki/agenda-core';
import { InlineConfirm, TakeawayPutButton, type TakeawayPort } from '@tasuki/web-kit/room';
import {
  PARKING_ADD_BUTTON,
  PARKING_COPY_BUTTON,
  PARKING_COPY_MANUAL_FIELD,
  PARKING_EMPTY,
  PARKING_INPUT_LABEL,
  PARKING_REMOVE_CONFIRM,
  PARKING_REMOVE_NO,
  REMOVE_BUTTON,
  SUMMARY_COPY_DONE,
  SUMMARY_COPY_FAILED,
  parkingRemoveLabel,
  parkingToggle,
} from '../copy';
import type { ParkingState } from '../hooks/use-parking';
import { parkingMarkdown } from '../summary-markdown';

interface Props {
  items: readonly ParkedItem[];
  state: ParkingState;
  canOperate: boolean;
  /** 一覧だけのコピーと持ち帰りを出す */
  exportable: boolean;
  takeaway?: TakeawayPort | undefined;
  onRemove: (id: string) => void;
}

export function ParkingPanel({ items, state, canOperate, exportable, takeaway, onRemove }: Props) {
  const bodyId = useId();
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <section className="ui-panel parking">
      <h2 className="parking-heading">
        <button
          type="button"
          className="ui-button ui-button--quiet parking-toggle"
          aria-expanded={state.open}
          aria-controls={bodyId}
          onClick={state.toggle}
        >
          {parkingToggle(items.length)}
        </button>
      </h2>
      <div id={bodyId} className="parking-body" hidden={!state.open}>
        <form
          className="parking-add"
          onSubmit={(event) => {
            event.preventDefault();
            state.submit();
            inputRef.current?.focus();
          }}
        >
          <label htmlFor={inputId} className="ui-visually-hidden">
            {PARKING_INPUT_LABEL}
          </label>
          <input
            ref={inputRef}
            id={inputId}
            className="ui-input parking-field"
            autoComplete="off"
            enterKeyHint="send"
            value={state.text}
            // 返事を待つ間は読み取り専用（`disabled` はフォーカスを失う）
            readOnly={state.waiting}
            onChange={(event) => state.setText(event.target.value)}
            onKeyDown={(event) => {
              // 変換の確定の Enter では送らない（Safari は isComposing が偽で keyCode が 229）
              if (event.key === 'Enter' && (event.nativeEvent.isComposing || event.keyCode === 229)) event.preventDefault();
            }}
          />
          <button type="submit" className="ui-button ui-button--secondary" aria-disabled={!canOperate || state.waiting}>
            {PARKING_ADD_BUTTON}
          </button>
        </form>
        <p role="status" className="ui-note ui-note--error parking-reason">
          {state.reason}
        </p>
        {items.length === 0 ? (
          <p className="ui-note parking-empty">{PARKING_EMPTY}</p>
        ) : (
          <ul className="parking-items">
            {items.map((item) => (
              <li key={item.id} className="parking-item">
                <span className="parking-text">{item.text}</span>
                <InlineConfirm
                  openLabel={REMOVE_BUTTON}
                  openName={parkingRemoveLabel(item.text)}
                  text={PARKING_REMOVE_CONFIRM}
                  noLabel={PARKING_REMOVE_NO}
                  yesLabel={REMOVE_BUTTON}
                  disabled={!canOperate}
                  afterYes="close"
                  classNames={{
                    open: 'ui-button ui-button--quiet ui-button--sm parking-remove',
                    group: 'parking-confirm',
                    text: 'parking-confirm-text',
                    actions: 'ui-actions',
                    yes: 'ui-button ui-button--danger ui-button--sm',
                  }}
                  onConfirm={() => {
                    // 行ごと無くなるので、続けて打てる欄へ移す
                    inputRef.current?.focus();
                    onRemove(item.id);
                  }}
                />
              </li>
            ))}
          </ul>
        )}
        {exportable && items.length > 0 && <ParkingExport items={items} takeaway={takeaway} />}
      </div>
    </section>
  );
}

/** 一覧だけのコピーと持ち帰り（会を終えずに持ち帰れるように） */
function ParkingExport({ items, takeaway }: { items: readonly ParkedItem[]; takeaway?: TakeawayPort | undefined }) {
  const markdown = useMemo(() => parkingMarkdown(items), [items]);
  const { copy, state, manualOpen } = useManualCopy(markdown);

  return (
    <div className="parking-export">
      <div className="parking-export-actions">
        <button type="button" className="ui-button ui-button--secondary" onClick={() => void copy()}>
          {PARKING_COPY_BUTTON}
        </button>
        <p role="status" className="parking-copy-status">
          {state === 'done' ? SUMMARY_COPY_DONE : state === 'failed' ? SUMMARY_COPY_FAILED : ''}
        </p>
        {takeaway && <TakeawayPutButton port={takeaway} slot="parking" markdown={markdown} />}
      </div>
      {manualOpen && <ManualCopyField label={PARKING_COPY_MANUAL_FIELD} className="ui-input parking-manual" rows={6} value={markdown} />}
    </div>
  );
}
