/**
 * 足す・直す欄（#956・設計 §5）。
 *
 * **直すのも同じ欄で行う**（行の中に欄を開かない）。足すと直すで欄の要素と高さを変えない。「やめる」は保存の上に置く
 * （「このメモを消す」は状態の行の右端。欄のそばに置くと、欄の字を消すボタンに見える）。
 *
 * Enter の決まりは足すと直すで同じ: キーワードの欄では内容の欄へ移り、内容の欄では足す（保存する）。変換中の Enter と、
 * 押し続けた繰り返しの Enter は何もしない。Esc は「やめる」（変換中の Esc は何もしない）。
 * 改行は入れない（1 件は 1 行）。内容を `textarea` にするのは、貼り付けた改行を残して空白に直せるようにするため
 * （`input` は改行を詰めて落とす）。`maxLength` は持たない（黙って切ると字を失う。長すぎる分は理由を出して残す）。
 *
 * 次に足す先の話題は、キーワードの欄のラベルの段の右側に出す（PR 4。1 行で省略し、欄の高さと位置は変えない）。
 */
import { useId, type KeyboardEvent, type ReactNode, type Ref, type RefObject } from 'react';
import { isComposingEnter } from '@tasuki/web-kit/room';
import {
  ADD_AS_NEW_BUTTON,
  ADD_BUTTON,
  BODY_LABEL,
  CANCEL_BUTTON,
  COMPOSER_EDIT_LABEL,
  COMPOSER_LABEL,
  DESTINATION_PREFIX,
  KEYWORD_LABEL,
  NOTICE_EPHEMERAL,
  NOTICE_SECRET,
  SAVE_BUTTON,
} from '../copy';
import type { Draft } from '../edit';
import { ignoreRepeatedEnter } from '../press-events';

/** `edit` は 1 件を直している。`gone` は直している 1 件が消された（保存が「新しく足す」になる） */
export type ComposerMode = 'add' | 'edit' | 'gone';

interface Props {
  /** 欄の一番上に置く状態の行 */
  readonly status: ReactNode;
  readonly mode: ComposerMode;
  readonly draft: Draft;
  /** 次に足す先の名前。話題を使わないルームと、直している間は null */
  readonly destination: string | null;
  readonly onChange: (draft: Draft) => void;
  /** 足す・保存する。`from` は押した場所 */
  readonly onSubmit: (source: 'button' | 'enter', from: Element | null) => void;
  readonly onCancel: () => void;
  readonly canSend: boolean;
  /** 保存・消すの返事を待っている */
  readonly busy: boolean;
  readonly formRef: Ref<HTMLFormElement>;
  readonly keywordRef: RefObject<HTMLInputElement | null>;
  readonly bodyRef: RefObject<HTMLTextAreaElement | null>;
}

export function Composer({ status, mode, draft, destination, onChange, onSubmit, onCancel, canSend, busy, formRef, keywordRef, bodyRef }: Props) {
  const keywordId = useId();
  const bodyId = useId();
  const destinationId = useId();
  const editing = mode !== 'add';

  /** Enter を受ける。変換の確定と、押し続けの繰り返しは何もしない（既定の動きは、どの場合も止める） */
  const onEnter = (event: KeyboardEvent, run: () => void): void => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    if (!isComposingEnter(event) && !event.repeat) run();
  };

  return (
    <form
      ref={formRef}
      className="memo-composer"
      aria-label={editing ? COMPOSER_EDIT_LABEL : COMPOSER_LABEL}
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit('button', (e.nativeEvent as SubmitEvent).submitter ?? null);
      }}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || !editing || isComposingEnter(e)) return;
        e.preventDefault();
        onCancel();
      }}
    >
      {status}
      <div className="memo-field memo-field--keyword">
        {/* span: 字だけの見出しとして欄と詰める（e2e の block-gaps の分け方。div だと箱と見なされる） */}
        <span className="memo-label-row">
          <label htmlFor={keywordId}>{KEYWORD_LABEL}</label>
          {destination !== null && (
            <span id={destinationId} className="memo-destination" title={destination}>
              <span className="memo-destination-prefix">{DESTINATION_PREFIX}</span>{' '}
              {destination}
            </span>
          )}
        </span>
        <input
          id={keywordId}
          ref={keywordRef}
          className="ui-input"
          type="text"
          autoComplete="off"
          aria-describedby={destination === null ? undefined : destinationId}
          value={draft.keyword}
          onChange={(e) => onChange({ ...draft, keyword: e.target.value })}
          onKeyDown={(e) => onEnter(e, () => bodyRef.current?.focus())}
        />
      </div>
      <div className="memo-body-row">
        <div className="memo-field memo-field--body">
          <label htmlFor={bodyId}>{BODY_LABEL}</label>
          <textarea
            id={bodyId}
            ref={bodyRef}
            className="ui-input memo-body"
            rows={2}
            autoComplete="off"
            value={draft.body}
            onChange={(e) => onChange({ ...draft, body: e.target.value })}
            onKeyDown={(e) => onEnter(e, () => onSubmit('enter', e.currentTarget))}
          />
        </div>
        <div className="memo-actions">
          {editing && (
            <button type="button" className="ui-button ui-button--quiet memo-cancel" onKeyDown={ignoreRepeatedEnter} onClick={onCancel}>
              {CANCEL_BUTTON}
            </button>
          )}
          <button type="submit" className="ui-button ui-button--primary memo-add" aria-disabled={!canSend || busy} onKeyDown={ignoreRepeatedEnter}>
            {mode === 'add' ? ADD_BUTTON : mode === 'edit' ? SAVE_BUTTON : ADD_AS_NEW_BUTTON}
          </button>
        </div>
      </div>
      <p className="memo-notice">
        <span>{NOTICE_EPHEMERAL}</span>
        <span>{NOTICE_SECRET}</span>
      </p>
    </form>
  );
}
