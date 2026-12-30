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
  LIST_RAISED_MARK,
  LIST_REMOVE_BUTTON,
  LIST_SAVE_BUTTON,
  LIST_STAGE_MARK,
  LIST_TOP_BUTTON,
  LIST_UP_BUTTON,
  LIST_VOTES_PAUSE,
  SET_BUTTON,
  listVotes,
} from '../copy';
import { useSingleLineField } from '../hooks/use-single-line-field';
import type { EditState } from '../topic-list-view';

interface Props {
  readonly item: TopicListItem;
  readonly index: number;
  /** 移動の返事を待っているときは、行き先の位置（端の判定に使う） */
  readonly position: number;
  readonly count: number;
  readonly open: boolean;
  /** この行を直しているときだけ渡す */
  readonly edit: EditState | null;
  /** 一覧のどれかに票数があり、票数の場所を取る */
  readonly showVotes: boolean;
  /** 場に出ている（stage）・前に出した（raised） */
  readonly mark: 'stage' | 'raised' | null;
  readonly enabled: boolean;
  /** どこかの行が直した返事を待っている（この行の保存も待たせる） */
  readonly waiting: boolean;
  onToggle(): void;
  onRaise(): void;
  onStartEdit(): void;
  onDraft(draft: string): void;
  onSave(): void;
  onCancel(): void;
  onMove(toward: 'top' | 'up' | 'down'): void;
  onRemove(): void;
}

/** 変換の確定の Enter か（Safari は確定の Enter で isComposing が偽になり、keyCode が 229 になる） */
export function isComposingEnter(event: KeyboardEvent): boolean {
  return event.nativeEvent.isComposing || event.keyCode === 229;
}

export function TopicListRow({ item, index, position, count, open, edit, showVotes, mark, enabled, waiting, onToggle, onRaise, onStartEdit, onDraft, onSave, onCancel, onMove, onRemove }: Props) {
  const id = useId();
  const first = position === 0;
  const last = position === count - 1;
  const editField = useSingleLineField(edit?.draft ?? '', onDraft);
  const canSave = enabled && !waiting;
  // 返事を待つ間は閉じさせない。切れている間は返事が来ないかもしれないので、やめられる
  const canCancel = !enabled || edit?.sent == null;

  /** 操作の 1 つ。押せないときは押しても何もしない（フォーカスは残る） */
  const action = (label: string, run: () => void, off = false, kind = 'ui-button--secondary', extra: Record<string, string> = {}) => (
    <button
      type="button"
      className={`ui-button ${kind}`}
      aria-disabled={off || !enabled}
      onClick={() => {
        if (!off && enabled) run();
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
            if (canSave) onSave();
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
                if (!e.shiftKey && !isComposingEnter(e) && canSave) onSave();
              } else if (e.key === 'Escape' && !isComposingEnter(e)) {
                e.preventDefault();
                if (canCancel) onCancel();
              }
            }}
          />
          {edit.error !== null && (
            <p id={`${id}-error`} className="ui-note ui-note--error" role="alert">
              {edit.error}
            </p>
          )}
          <div className="topic-list-edit-actions">
            <button type="submit" className="ui-button" aria-disabled={!canSave}>
              {LIST_SAVE_BUTTON}
            </button>
            <button
              type="button"
              className="ui-button ui-button--secondary"
              aria-disabled={!canCancel}
              onClick={() => {
                if (canCancel) onCancel();
              }}
            >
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
            {/* 票数は行の中の右側（開く印の手前）。どれかに票数があれば全部の行が場所を持ち、数字がそろう */}
            {showVotes && (
              <span className="topic-list-votes">
                {item.votes !== null && (
                  <>
                    <span className="ui-visually-hidden">{LIST_VOTES_PAUSE}</span>
                    {listVotes(item.votes)}
                  </>
                )}
              </span>
            )}
            {mark !== null && (
              // 印は行の縁に載せる（題の幅も行の高さも変えない・index.css）
              <span className="topic-list-badges">
                <span className="topic-list-mark" data-mark={mark}>
                  {mark === 'stage' ? LIST_STAGE_MARK : LIST_RAISED_MARK}
                </span>
              </span>
            )}
            <span className="topic-list-chevron" aria-hidden="true" />
          </button>
          {open && (
            <div id={`${id}-actions`} className="topic-list-actions" role="group" aria-label={`${item.title}${LIST_ACTIONS_SUFFIX}`}>
              {/* 狭い幅では、移動の 3 つが 2 段目に回る（index.css）。「消す」は右端で、移動のボタンと横の位置が重ならない */}
              <div className="topic-list-actions-use">
                {/* もう場に出ている話題は出し直せない（題は同じで、本文だけが消える） */}
                {action(SET_BUTTON, onRaise, mark === 'stage')}
                {action(LIST_EDIT_BUTTON, onStartEdit, false, 'ui-button--secondary', { 'data-edit': item.id })}
              </div>
              <div className="topic-list-actions-move">
                {action(LIST_TOP_BUTTON, () => onMove('top'), first)}
                {action(LIST_UP_BUTTON, () => onMove('up'), first)}
                {action(LIST_DOWN_BUTTON, () => onMove('down'), last)}
              </div>
              {action(LIST_REMOVE_BUTTON, onRemove, false, 'ui-button--danger topic-list-remove')}
            </div>
          )}
        </>
      )}
    </li>
  );
}
