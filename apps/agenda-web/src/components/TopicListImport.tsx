/**
 * お題の一覧をまとめて区切りにする（#423）。**写しで、つながらない**: 足した後に一覧が変わっても下書きは変わらない。
 *
 * 一覧が空なら何も出さない。ほかの人が一覧を変えても押そうとしている所が動かないよう、並びは高さを決めて中で送る。
 */
import { useEffect, useId, useRef, useState, type RefObject } from 'react';
import type { TopicListItem } from '@tasuki/topic-core';
import {
  IMPORT_EACH_LABEL,
  IMPORT_LIST_LABEL,
  IMPORT_MINUS_LABEL,
  IMPORT_MINUTES_LABEL,
  IMPORT_PLUS_LABEL,
  IMPORT_UNDONE_STATUS,
  LIST_RAISED_MARK,
  MINUTES_UNIT,
  importAddButton,
  importAddedStatus,
  importBlockText,
  importMinutesRangeText,
  importOpenButton,
} from '../copy';
import { MAX_MINUTES, MIN_MINUTES, bumpMinutes, importBlock, minutesOf, type Draft } from '../scenario-draft';

/** 直前の操作の知らせ（読み上げと、戻した時の表示） */
export type ImportStatus = { readonly kind: 'added'; readonly count: number } | { readonly kind: 'undone' } | null;

interface Props {
  items: readonly TopicListItem[];
  draft: Draft;
  status: ImportStatus;
  toggleRef: RefObject<HTMLButtonElement | null>;
  onImport: (titles: readonly string[], minutes: number) => void;
  /** 開いている中にフォーカスがあるまま一覧が空になったときの移し先 */
  onFocusFallback: () => void;
}

/** 1 件の分の初めの値 */
const DEFAULT_MINUTES = '5';

export function TopicListImport({ items, draft, status, toggleRef, onImport, onFocusFallback }: Props) {
  const [open, setOpen] = useState(false);
  const [minutesText, setMinutesText] = useState(DEFAULT_MINUTES);
  const rootRef = useRef<HTMLDivElement>(null);
  // 消えた要素には blur が来ないので、中にフォーカスがあるかは onFocus / onBlur で持つ
  const focusInsideRef = useRef(false);
  const panelId = useId();
  const reasonId = useId();
  const count = items.length;

  useEffect(() => {
    if (count !== 0) return;
    setOpen(false);
    if (!focusInsideRef.current) return;
    focusInsideRef.current = false;
    onFocusFallback();
  }, [count, onFocusFallback]);

  if (count === 0) return null;

  const read = minutesOf({ key: 0, name: '', minutes: minutesText, onTimeout: 'wait' });
  const minutes = read !== null && read >= MIN_MINUTES && read <= MAX_MINUTES ? read : null;
  const block = minutes === null ? null : importBlock(draft, count, minutes);
  const reason = minutes === null ? importMinutesRangeText() : block === null ? '' : importBlockText(block);
  const bump = (delta: -1 | 1): void => setMinutesText(bumpMinutes({ key: 0, name: '', minutes: minutesText, onTimeout: 'wait' }, delta));

  return (
    <div
      ref={rootRef}
      className="builder-import"
      onFocus={() => {
        focusInsideRef.current = true;
      }}
      onBlur={(event) => {
        focusInsideRef.current = event.relatedTarget instanceof Node && (rootRef.current?.contains(event.relatedTarget) ?? false);
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !open) return;
        event.stopPropagation();
        setOpen(false);
        toggleRef.current?.focus();
      }}
    >
      <button
        ref={toggleRef}
        type="button"
        className="ui-button ui-button--secondary ui-button--sm builder-import-toggle"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen(!open)}
      >
        {importOpenButton(count)}
      </button>
      <div id={panelId}>
        {open && (
          <div className="builder-import-panel">
            {/* 中で送れる並びはキーボードでも送れるようにする */}
            <div className="builder-import-scroll" tabIndex={0}>
              <ol className="builder-import-list" aria-label={IMPORT_LIST_LABEL}>
                {items.map((item) => (
                  <li key={item.id} className="builder-import-item">
                    <span className="builder-import-title">{item.title}</span>
                    {item.raised && <span className="builder-import-mark">{LIST_RAISED_MARK}</span>}
                  </li>
                ))}
              </ol>
            </div>
            <div className="builder-import-each">
              <span aria-hidden="true">{IMPORT_EACH_LABEL}</span>
              <div className="builder-minutes">
                <button
                  type="button"
                  className="ui-button ui-button--secondary builder-bump"
                  aria-label={IMPORT_MINUS_LABEL}
                  disabled={minutes !== null && minutes <= MIN_MINUTES}
                  onClick={() => bump(-1)}
                >
                  −
                </button>
                <input
                  type="number"
                  inputMode="numeric"
                  className="ui-input builder-minutes-input"
                  aria-label={IMPORT_MINUTES_LABEL}
                  min={MIN_MINUTES}
                  max={MAX_MINUTES}
                  step={1}
                  value={minutesText}
                  onChange={(event) => setMinutesText(event.target.value)}
                />
                <button
                  type="button"
                  className="ui-button ui-button--secondary builder-bump"
                  aria-label={IMPORT_PLUS_LABEL}
                  disabled={minutes !== null && minutes >= MAX_MINUTES}
                  onClick={() => bump(1)}
                >
                  +
                </button>
                <span className="builder-minutes-unit" aria-hidden="true">
                  {MINUTES_UNIT}
                </span>
              </div>
            </div>
            <button
              type="button"
              className="ui-button ui-button--secondary builder-import-add"
              disabled={minutes === null || block !== null}
              aria-describedby={reason === '' ? undefined : reasonId}
              onClick={() => {
                if (minutes === null) return;
                setOpen(false);
                onImport(items.map((item) => item.title), minutes);
              }}
            >
              {importAddButton(count, minutes === null ? null : count * minutes)}
            </button>
            <p id={reasonId} role="status" className="builder-import-reason ui-note ui-note--error">
              {reason}
            </p>
          </div>
        )}
      </div>
      {/* 足した知らせは行のそばに見えるので、ここは読み上げだけ。戻した知らせは押した所のそばに見せる */}
      <p role="status" className={status?.kind === 'undone' ? 'builder-import-status ui-note' : 'ui-visually-hidden'}>
        {status === null ? '' : status.kind === 'added' ? importAddedStatus(status.count) : IMPORT_UNDONE_STATUS}
      </p>
    </div>
  );
}
