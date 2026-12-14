/**
 * 式の欄・「伏せて振る」・「振る」（#769 設計 §2.3）。**入力として常に出すもの**で、下端に留めた帯（積む幅）・脇の下端（広い幅）に置く。
 *
 * - 並びは ラベルの行（式 … 伏せて振る）→ 入力の行（欄 … 振る）→ 知らせ。「伏せて振る」は枠に入れず、「振る」のそばに常に出す
 *   （入れたまま忘れて伏せて振るのを防ぐ）。チェックボックスで、状態は字と形でも分かる
 * - 知らせの置き場は 1 か所。文言が無くても 1 行分の高さを持ち、出入りで「振る」が動かない
 * - 自分の振りが転がっている間は「振る」を押せない（式は組める）
 */
import { useId } from 'react';
import { ROLL_BUTTON, ROLLING_HINT, SECRET_LABEL } from '../../copy-input';
import type { RollDraft } from '../../hooks/use-roll-draft';
import { NotationField } from '../input/NotationField';

export function NotationForm({ roll, hintHidden = false }: { roll: RollDraft; hintHidden?: boolean }) {
  const errorId = useId();
  return (
    <form className="dice-form" onSubmit={roll.submit} noValidate>
      <NotationField
        value={roll.text}
        invalid={roll.error !== null}
        errorId={errorId}
        onChange={roll.typeNotation}
        onBlur={roll.leaveNotation}
        hintHidden={hintHidden}
        headEnd={
          <label className="dice-secret">
            <input type="checkbox" checked={roll.secret} onChange={(event) => roll.setSecret(event.target.checked)} />
            {SECRET_LABEL}
          </label>
        }
        action={
          <button type="submit" className="ui-button ui-button--lg dice-roll" disabled={!roll.canRoll}>
            {ROLL_BUTTON}
          </button>
        }
        notice={
          <div className="dice-notice" data-slot="dice-notice">
            {roll.error !== null ? (
              <p id={errorId} className="dice-notice-text ui-note ui-note--error" role="alert">
                {roll.error}
              </p>
            ) : (
              roll.rolling && <p className="dice-notice-text dice-hint ui-note">{ROLLING_HINT}</p>
            )}
          </div>
        }
      />
    </form>
  );
}
