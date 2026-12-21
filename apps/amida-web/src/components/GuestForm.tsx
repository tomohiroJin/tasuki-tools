/**
 * ゲスト（ルームにいない人）を名前だけで足す欄と、足したゲストの札（#786）。roulette の `GuestForm` に倣う。
 *
 * - 足したゲストは、割り振る人の札と同じ並びの札で出し、押すと消す（消す操作は札の中の「×」）
 * - 名前の検め（正規化・空・同名・人数の上限）は呼び出し側（`checkGuestName`）が持つ。通らなければ理由の字を欄の下に出し、字は残す。
 *   通れば欄を空にして、続けて足せるようにする（フォーカスは欄に残す）
 * - 名前の上限は表示名と同じ（`MAX_DISPLAY_NAME`）。**打ち込みの目安**で、検めはサーバーが持つ
 */
import { useId, useState, type FormEvent } from 'react';
import { MAX_DISPLAY_NAME } from '@tasuki/room-core';
import { GUEST_ADD_BUTTON, GUEST_HINT, GUEST_INPUT_LABEL, REMOVE_TEXT, guestRemoveLabel } from '../copy';

export interface GuestFormProps {
  readonly guests: readonly { readonly id: string; readonly name: string }[];
  readonly disabled: boolean;
  /** 足す。通れば `null`、通らなければ理由の字 */
  onAdd(raw: string): string | null;
  onRemove(id: string): void;
}

export function GuestForm({ guests, disabled, onAdd, onRemove }: GuestFormProps) {
  const ids = useId();
  const [text, setText] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const submit = (event: FormEvent): void => {
    event.preventDefault();
    if (text.trim() === '') return;
    const reason = onAdd(text);
    setProblem(reason);
    if (reason === null) setText('');
  };
  return (
    <div className="su-guests">
      {guests.length > 0 && (
        <ul className="su-members">
          {guests.map((guest) => (
            <li key={guest.id} className="su-guest">
              <span className="su-guest-name">{guest.name}</span>
              <button type="button" className="su-remove" aria-label={guestRemoveLabel(guest.name)} disabled={disabled} onClick={() => onRemove(guest.id)}>
                {REMOVE_TEXT}
              </button>
            </li>
          ))}
        </ul>
      )}
      <form className="su-guest-form" onSubmit={submit}>
        <label className="ui-note" htmlFor={`${ids}-name`}>
          {GUEST_HINT}
        </label>
        <div className="su-guest-row">
          <input
            id={`${ids}-name`}
            className="ui-input"
            autoComplete="off"
            maxLength={MAX_DISPLAY_NAME}
            aria-label={GUEST_INPUT_LABEL}
            aria-describedby={problem === null ? undefined : `${ids}-problem`}
            aria-invalid={problem === null ? undefined : true}
            value={text}
            disabled={disabled}
            onChange={(event) => {
              setText(event.currentTarget.value);
              setProblem(null);
            }}
          />
          <button type="submit" className="ui-button ui-button--secondary ui-button--sm" disabled={disabled || text.trim() === ''}>
            {GUEST_ADD_BUTTON}
          </button>
        </div>
        {problem !== null && (
          <p className="ui-note ui-note--error" id={`${ids}-problem`} role="alert">
            {problem}
          </p>
        )}
      </form>
    </div>
  );
}
