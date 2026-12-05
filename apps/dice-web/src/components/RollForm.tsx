/**
 * 振る欄（#725）。式を打って「振る」、「伏せて振る」のチェックで伏せ振りにする。
 *
 * - 式は `parseNotation` で読む。読めなければ文言を出して送らない（サーバーも同じ規則で検める）
 * - 自分の振りが転がっている間は「振る」を押せない（サーバーが `DICE_STILL_ROLLING` で拒むのを先に止める）
 * - ボタンでの入力・色の選択は後の PR で足す
 */
import { useId, useState, type FormEvent } from 'react';
import { diceErrorMessageFor, parseNotation, type RollSpec } from '@tasuki/dice-core';
import { NOTATION_HINT, NOTATION_LABEL, NOTATION_PLACEHOLDER, ROLL_BUTTON, ROLLING_HINT, SECRET_LABEL } from '../copy-input';

export interface RollFormProps {
  /** 接続中か（切断中は押させない） */
  readonly canOperate: boolean;
  /** 自分の振りが転がっている */
  readonly rolling: boolean;
  readonly onRoll: (spec: RollSpec, secret: boolean) => void;
}

export function RollForm({ canOperate, rolling, onRoll }: RollFormProps) {
  const [text, setText] = useState('');
  const [secret, setSecret] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputId = useId();
  const hintId = useId();
  const errorId = useId();

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    if (!canOperate || rolling) return;
    const parsed = parseNotation(text);
    if (parsed.isErr()) {
      setError(diceErrorMessageFor(parsed.error.code));
      return;
    }
    setError(null);
    onRoll(parsed.value, secret);
  };

  return (
    <form className="dice-form" onSubmit={submit} noValidate>
      <div className="dice-field">
        <label htmlFor={inputId}>{NOTATION_LABEL}</label>
        <input
          id={inputId}
          className="ui-input"
          type="text"
          inputMode="text"
          autoComplete="off"
          spellCheck={false}
          value={text}
          placeholder={NOTATION_PLACEHOLDER}
          aria-invalid={error !== null}
          aria-describedby={error === null ? hintId : `${hintId} ${errorId}`}
          onChange={(event) => {
            setText(event.target.value);
            setError(null);
          }}
        />
        <p id={hintId} className="dice-hint ui-note">
          {NOTATION_HINT}
        </p>
      </div>
      <label className="dice-secret">
        <input type="checkbox" checked={secret} onChange={(event) => setSecret(event.target.checked)} />
        {SECRET_LABEL}
      </label>
      {/* 知らせの置き場は 1 か所。文言が無くても 1 行分の高さを持ち、出入りで下の「振る」が動かない */}
      <div className="dice-notice" data-slot="dice-notice">
        {error !== null ? (
          <p id={errorId} className="dice-notice-text ui-note ui-note--error" role="alert">
            {error}
          </p>
        ) : (
          rolling && <p className="dice-notice-text dice-hint ui-note">{ROLLING_HINT}</p>
        )}
      </div>
      <div className="ui-actions">
        <button type="submit" className="ui-button" disabled={!canOperate || rolling}>
          {ROLL_BUTTON}
        </button>
      </div>
    </form>
  );
}
