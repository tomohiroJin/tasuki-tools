/**
 * 直前の札（#769 設計 §2.1）。盤のそばの真鍮の札に、いま見えているログの先頭（直前の止まった振り）の名前・式・合計を出す。
 * ログを閉じていても直前の結果が分かる。「直前」の印で、次に振る式（式の欄）と取り違えないようにする。
 *
 * - 結果の読み上げは盤の数字（`NumbersStage`）が持つので、ここは `aria-live` を持たない（二重にしない）
 * - 他人の伏せた未公開の振りは、名前と式だけで、合計の代わりに「？」（出目も合計も DOM に作らない。`isHiddenRoll`）
 * - 札の高さは、振る前（空）と振った後で変わらない（空のときも同じ形の札）
 */
import type { RollView } from '@tasuki/dice-core';
import { HIDDEN_VALUE, LAST_EMPTY, LAST_KICKER, LAST_LABEL, SECRET_ROLL_TEXT, TOTAL_LABEL } from '../../copy-result';
import { isHiddenRoll } from '../../dice-view';

export interface LastRollProps {
  /** いま見えているログの先頭（新しい順の先頭）。まだ無ければ null */
  readonly roll: RollView | null;
  /** 自分の参加者 ID */
  readonly you: string;
}

export function LastRoll({ roll, you }: LastRollProps) {
  return (
    <div className="dice-last" role="group" aria-label={LAST_LABEL} data-empty={roll === null ? 'true' : undefined}>
      <span className="dice-last-kicker">{LAST_KICKER}</span>
      {roll === null ? (
        <>
          {/* 空のときも、振った後と同じ 2 行の形（札の高さが変わらない）。2 行目と合計の欄は空 */}
          <span className="dice-last-who">
            <strong>{LAST_EMPTY}</strong> <span className="dice-last-expr" />
          </span>
          <span className="dice-last-total" aria-hidden="true" />
        </>
      ) : (
        <>
          <span className="dice-last-who">
            <strong>{roll.by.name}</strong> <span className="dice-last-expr">{roll.expr}</span>
          </span>
          {isHiddenRoll(roll, you) ? (
            <span className="dice-last-total" role="img" aria-label={SECRET_ROLL_TEXT}>
              {HIDDEN_VALUE}
            </span>
          ) : (
            <span className="dice-last-total" role="img" aria-label={`${TOTAL_LABEL} ${roll.total}`}>
              {roll.total}
            </span>
          )}
        </>
      )}
    </div>
  );
}
