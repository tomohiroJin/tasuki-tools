/**
 * お題の一覧の 1 行（#448）。行全体がボタンで、押すとその行の下に操作が出る。「直す」を押すと、行の中が欄に替わる。
 *
 * **送れない間は `aria-disabled` にする**（`disabled` にすると、切断や端への移動でフォーカスが body に落ちる）。
 */
import { useId, type KeyboardEvent } from 'react';
import type { TopicListItem } from '@tasuki/topic-core';
import {
  LIST_ACTIONS_SUFFIX,
  LIST_CANCEL_BUTTON,
  LIST_DOWN_BUTTON,
  LIST_EDIT_BUTTON,
  LIST_EDIT_LABEL,
  LIST_REMOVE_BUTTON,
  LIST_SAVE_BUTTON,
  LIST_TOP_BUTTON,
  LIST_UP_BUTTON,
  SET_BUTTON,
} from '../copy';
import { useSingleLineField } from '../hooks/use-single-line-field';
import type { EditState } from '../topic-list-view';

interface Props {
  readonly item: TopicListItem;
  readonly index: number;
  readonly count: number;
  readonly open: boolean;
  /** この行を直しているときだけ渡す */
  readonly edit: EditState | null;
  readonly enabled: boolean;
  onToggle(): void;
  onRaise(): void;
  onStartEdit(): void;
  onDraft(draft: string): void;
  onSave(): void;
  onCancel(): void;
  /** `button` は押したボタン（動いた後も画面の上の位置を保つ） */
  onMove(toIndex: number, button: HTMLElement): void;
  onRemove(): void;
}

/** 変換の確定の Enter か（Safari は確定の Enter で isComposing が偽になり、keyCode が 229 になる） */
export function isComposingEnter(event: KeyboardEvent): boolean {
  return event.nativeEvent.isComposing || event.keyCode === 229;
}

export function TopicListRow({ item, index, count, open, edit, enabled, onToggle, onRaise, onStartEdit, onDraft, onSave, onCancel, onMove, onRemove }: Props) {
  const id = useId();
  const first = index === 0;
  const last = index === count - 1;
  const editField = useSingleLineField(edit?.draft ?? '', onDraft);

  /** 操作の 1 つ。押せないときは押しても何もしない（フォーカスは残る） */
  const action = (label: string, run: (button: HTMLButtonElement) => void, off = false, kind = 'ui-button--secondary', extra: Record<string, string> = {}) => (
    <button
      type="button"
      className={`ui-button ${kind}`}
      aria-disabled={off || !enabled}
      onClick={(event) => {
        if (!off && enabled) run(event.currentTarget);
      }}
      {...extra}
    >
      {label}
    </button>
  );

  return (
    <li data-index={index} data-open={open || edit !== null ? '' : undefined}>
      {edit !== null ? (
        <form
          className="topic-list-edit"
          data-editor={item.id}
          onSubmit={(event) => {
            event.preventDefault();
            if (enabled) onSave();
          }}
        >
          {/* 書くのタイトルの欄と同じ作り（折り返して全体を見せる・改行は持たせない） */}
          <textarea
            {...editField}
            className="ui-input topic-list-edit-field"
            rows={2}
            aria-label={LIST_EDIT_LABEL}
            aria-describedby={edit.error === null ? undefined : `${id}-error`}
            aria-invalid={edit.error !== null}
            autoFocus
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                if (!e.shiftKey && !isComposingEnter(e) && enabled) onSave();
              } else if (e.key === 'Escape' && !isComposingEnter(e)) {
                e.preventDefault();
                onCancel();
              }
            }}
          />
          {edit.error !== null && (
            <p id={`${id}-error`} className="ui-note ui-note--error" role="alert">
              {edit.error}
            </p>
          )}
          <div className="topic-list-edit-actions">
            <button type="submit" className="ui-button" aria-disabled={!enabled || edit.sent !== null}>
              {LIST_SAVE_BUTTON}
            </button>
            <button type="button" className="ui-button ui-button--secondary" onClick={onCancel}>
              {LIST_CANCEL_BUTTON}
            </button>
          </div>
        </form>
      ) : (
        <>
          <button
            type="button"
            className="ui-button ui-button--secondary topic-list-row"
            data-row={item.id}
            aria-expanded={open}
            aria-controls={open ? `${id}-actions` : undefined}
            onClick={onToggle}
          >
            <span className="topic-list-number" aria-hidden="true">
              {index + 1}
            </span>
            <span className="topic-list-title">{item.title}</span>
            <span className="topic-list-chevron" aria-hidden="true" />
          </button>
          {open && (
            <div id={`${id}-actions`} className="topic-list-actions" role="group" aria-label={`${item.title}${LIST_ACTIONS_SUFFIX}`}>
              {/* 狭い幅では、移動の 3 つが 2 段目に回る（index.css）。「消す」は右端で、移動のボタンと横の位置が重ならない */}
              <div className="topic-list-actions-use">
                {action(SET_BUTTON, onRaise)}
                {action(LIST_EDIT_BUTTON, onStartEdit, false, 'ui-button--secondary', { 'data-edit': item.id })}
              </div>
              <div className="topic-list-actions-move">
                {action(LIST_TOP_BUTTON, (button) => onMove(0, button), first)}
                {action(LIST_UP_BUTTON, (button) => onMove(index - 1, button), first)}
                {action(LIST_DOWN_BUTTON, (button) => onMove(index + 1, button), last)}
              </div>
              {action(LIST_REMOVE_BUTTON, onRemove, false, 'ui-button--danger topic-list-remove')}
            </div>
          )}
        </>
      )}
    </li>
  );
}
