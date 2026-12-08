/**
 * 式の欄（#725 設計 §12.2・#769 で組み直し）。ボタンが主役で、記法は近道。説明を欄のそばに出す。
 * 欄の文字は親が持つ（ボタンで式が変わると親が書き直す）。エラーの文言は親が `errorId` の要素に出す。
 *
 * 並びは、ラベルの行（ラベル・右端に「伏せて振る」）→ 入力の行（入力・右端に「振る」）→ 知らせの置き場 → 説明。
 * DOM の順と見た目の順は同じ（Tab の順は 伏せて振る → 欄 → 振る）。「伏せて振る」と「振る」は親が渡す（`headEnd`・`action`）。
 */
import { useId, type ReactNode } from 'react';
import { NOTATION_HINT, NOTATION_LABEL, NOTATION_PLACEHOLDER } from '../../copy-input';

export interface NotationFieldProps {
  readonly value: string;
  /** 知らせの置き場に文言が出ているか（`aria-invalid` と `aria-describedby` に反映する） */
  readonly invalid: boolean;
  /** 知らせの文言の要素の id（`invalid` のときだけ指す） */
  readonly errorId: string;
  readonly onChange: (text: string) => void;
  readonly onBlur: () => void;
  /** 説明を見えなくする（積む幅の帯。読み上げは `aria-describedby` のまま。#769） */
  readonly hintHidden?: boolean;
  /** ラベルの行の右端（「伏せて振る」。#769） */
  readonly headEnd?: ReactNode;
  /** 入力の行の右端（「振る」。#769） */
  readonly action?: ReactNode;
  /** 知らせの置き場（入力の行の下。文言が無くても置き場の要素は残す） */
  readonly notice?: ReactNode;
}

export function NotationField({ value, invalid, errorId, onChange, onBlur, hintHidden = false, headEnd, action, notice }: NotationFieldProps) {
  const inputId = useId();
  const hintId = useId();
  return (
    <div className="dice-field">
      <div className="dice-field-head">
        <label htmlFor={inputId}>{NOTATION_LABEL}</label>
        {headEnd}
      </div>
      <div className="dice-field-row">
        <input
          id={inputId}
          className="ui-input"
          type="text"
          inputMode="text"
          autoComplete="off"
          spellCheck={false}
          value={value}
          placeholder={NOTATION_PLACEHOLDER}
          aria-invalid={invalid}
          aria-describedby={invalid ? `${hintId} ${errorId}` : hintId}
          onChange={(event) => onChange(event.target.value)}
          onBlur={onBlur}
        />
        {action}
      </div>
      {notice}
      <p id={hintId} className={hintHidden ? 'dice-hint ui-note ui-visually-hidden' : 'dice-hint ui-note'}>
        {NOTATION_HINT}
      </p>
    </div>
  );
}
