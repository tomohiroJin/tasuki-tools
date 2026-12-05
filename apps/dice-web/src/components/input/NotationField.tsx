/**
 * 式の欄（#725 設計 §12.2）。ボタンが主役で、記法は近道。説明を欄のそばに常に出す。
 * 欄の文字は親が持つ（ボタンで式が変わると親が書き直す）。エラーの文言は親が `errorId` の要素に出す。
 */
import { useId } from 'react';
import { NOTATION_HINT, NOTATION_LABEL, NOTATION_PLACEHOLDER } from '../../copy-input';

export interface NotationFieldProps {
  readonly value: string;
  /** 知らせの置き場に文言が出ているか（`aria-invalid` と `aria-describedby` に反映する） */
  readonly invalid: boolean;
  /** 知らせの文言の要素の id（`invalid` のときだけ指す） */
  readonly errorId: string;
  readonly onChange: (text: string) => void;
  readonly onBlur: () => void;
}

export function NotationField({ value, invalid, errorId, onChange, onBlur }: NotationFieldProps) {
  const inputId = useId();
  const hintId = useId();
  return (
    <div className="dice-field">
      <label htmlFor={inputId}>{NOTATION_LABEL}</label>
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
      <p id={hintId} className="dice-hint ui-note">
        {NOTATION_HINT}
      </p>
    </div>
  );
}
