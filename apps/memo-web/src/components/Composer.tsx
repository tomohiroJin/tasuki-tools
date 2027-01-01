/**
 * メモを足す欄（#956・設計 §5）。
 *
 * Enter の決まり: キーワードの欄では内容の欄へ移り、内容の欄では足してキーワードの欄へ戻る。変換中の Enter と、
 * 押し続けた繰り返しの Enter は何もしない。
 * 改行は入れない（1 件は 1 行）。内容を `textarea` にするのは、貼り付けた改行を残して空白に直せるようにするため
 * （`input` は改行を詰めて落とす）。`maxLength` は持たない（黙って切ると字を失う。長すぎる分は理由を出して残す）。
 */
import { useId, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { isComposingEnter } from '@tasuki/web-kit/room';
import { ADD_BUTTON, BODY_LABEL, COMPOSER_LABEL, KEYWORD_LABEL, NOTICE_EPHEMERAL, NOTICE_SECRET } from '../copy';

export interface Draft {
  readonly keyword: string;
  readonly body: string;
}

interface Props {
  /** 欄の一番上に置く状態の行 */
  readonly status: ReactNode;
  readonly draft: Draft;
  readonly onChange: (draft: Draft) => void;
  /** 足す。足したら true（キーワードの欄へ戻す） */
  readonly onSubmit: () => boolean;
  readonly canSend: boolean;
  readonly keywordRef: RefObject<HTMLInputElement | null>;
  readonly bodyRef: RefObject<HTMLTextAreaElement | null>;
}

export function Composer({ status, draft, onChange, onSubmit, canSend, keywordRef, bodyRef }: Props) {
  const keywordId = useId();
  const bodyId = useId();

  const submit = (): void => {
    if (onSubmit()) keywordRef.current?.focus();
  };

  /** Enter を受ける。変換の確定と、押し続けの繰り返しは何もしない（既定の動きは、どの場合も止める） */
  const onEnter = (event: KeyboardEvent, run: () => void): void => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    if (!isComposingEnter(event) && !event.repeat) run();
  };

  return (
    <form
      className="memo-composer"
      aria-label={COMPOSER_LABEL}
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      {status}
      <div className="memo-field memo-field--keyword">
        <label htmlFor={keywordId}>{KEYWORD_LABEL}</label>
        <input
          id={keywordId}
          ref={keywordRef}
          className="ui-input"
          type="text"
          autoComplete="off"
          value={draft.keyword}
          onChange={(e) => onChange({ ...draft, keyword: e.target.value })}
          onKeyDown={(e) => onEnter(e, () => bodyRef.current?.focus())}
        />
      </div>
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
          onKeyDown={(e) => onEnter(e, submit)}
        />
      </div>
      <button type="submit" className="ui-button ui-button--primary memo-add" aria-disabled={!canSend}>
        {ADD_BUTTON}
      </button>
      <p className="memo-notice">
        <span>{NOTICE_EPHEMERAL}</span>
        <span>{NOTICE_SECRET}</span>
      </p>
    </form>
  );
}
