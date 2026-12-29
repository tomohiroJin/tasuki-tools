/**
 * 式の誤りと「前のダイスが止まるまで振れません」の知らせ。置き場の要素は文言が無くても残し、文言だけを入れ替える。
 * 置く場所は幅で替わる（`DiceRail`）。欄との結び付け（`errorId`）は呼ぶ側が持つ。
 */
import { ROLLING_HINT } from '../../copy-input';
import type { RollDraft } from '../../hooks/use-roll-draft';

export function RollNotice({ roll, errorId }: { roll: RollDraft; errorId: string }) {
  return (
    <div className="dice-notice" data-slot="dice-notice">
      {roll.error !== null ? (
        <p id={errorId} className="dice-notice-text ui-note ui-note--error" role="alert">
          {roll.error}
        </p>
      ) : (
        roll.rolling && <p className="dice-notice-text dice-hint ui-note">{ROLLING_HINT}</p>
      )}
    </div>
  );
}
