/**
 * 式の欄・「伏せて振る」・「振る」（#769 設計 §2.3）。**入力として常に出すもの**で、下端に留めた帯（積む幅）・脇の下端（広い幅）に置く。
 *
 * - 並びは ラベルの行（式 … 伏せて振る）→ 入力の行（欄 … 振る）→ 知らせ。「伏せて振る」は枠に入れず、「振る」のそばに常に出す
 *   （入れたまま忘れて伏せて振るのを防ぐ）。チェックボックスで、状態は字と形でも分かる
 * - 知らせ（`RollNotice`）は呼ぶ側が渡す。広い幅はここ（欄の下）に置き、積む幅は札の見出しの行に置く（`DiceRail`）
 * - 自分の振りが転がっている間は「振る」を押せない（式は組める）
 */
import type { ReactNode } from 'react';
import { SECRET_LABEL } from '../../copy-input';
import type { RollDraft } from '../../hooks/use-roll-draft';
import { NotationField } from '../input/NotationField';
import { RollButton } from './RollButton';

export interface NotationFormProps {
  readonly roll: RollDraft;
  /** 知らせの文言の要素の id（`RollNotice` と同じもの） */
  readonly errorId: string;
  readonly notice?: ReactNode;
  readonly hintHidden?: boolean;
  /** 動きを減らす設定（「振る」の長押しを効かせない） */
  readonly reducedMotion: boolean;
}

export function NotationForm({ roll, errorId, notice, hintHidden = false, reducedMotion }: NotationFormProps) {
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
        action={<RollButton roll={roll} reducedMotion={reducedMotion} />}
        notice={notice}
      />
    </form>
  );
}
