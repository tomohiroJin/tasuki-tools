/**
 * 式の欄・「伏せて振る」・「振る」（#769 設計 §2.3）。**入力として常に出すもの**で、下端に留めた帯（積む幅）・脇の下端（広い幅）に置く。
 *
 * - 並びは ラベルの行（式 … 伏せて振る）→ 入力の行（欄 … 振る）→ 知らせ。「伏せて振る」は枠に入れず、「振る」のそばに常に出す
 *   （入れたまま忘れて伏せて振るのを防ぐ）。チェックボックスで、状態は字と形でも分かる
 * - 知らせ（`RollNotice`）は呼ぶ側が渡す。広い幅はここ（欄の下）に置き、積む幅は札の見出しの行に置く（`DiceRail`）
 * - 自分の振りが転がっている間は「振る」を押せない（式は組める）
 */
import type { ReactNode } from 'react';
import { ROLL_BUTTON, SECRET_LABEL } from '../../copy-input';
import type { RollDraft } from '../../hooks/use-roll-draft';
import { NotationField } from '../input/NotationField';

export interface NotationFormProps {
  readonly roll: RollDraft;
  /** 知らせの文言の要素の id（`RollNotice` と同じもの） */
  readonly errorId: string;
  readonly notice?: ReactNode;
  readonly hintHidden?: boolean;
}

export function NotationForm({ roll, errorId, notice, hintHidden = false }: NotationFormProps) {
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
        notice={notice}
      />
    </form>
  );
}
