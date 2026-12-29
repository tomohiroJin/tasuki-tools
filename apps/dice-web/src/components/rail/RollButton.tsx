/**
 * 「振る」のボタン（#769）。短く押すと振り、長く押すと転がりの強さを選んで振る（#900）。
 *
 * 押している間の段の札は、指でボタンが隠れるのでボタンの上に重ねる（絶対配置。段組みを動かさない）。
 * 動きを減らす設定では転がりを見せないので、たまらず、説明も出さない。
 */
import { useId } from 'react';
import { ROLL_POWERS } from '@tasuki/dice-core';
import { HOLD_HINT, HOLD_POWER_LABELS, ROLL_BUTTON } from '../../copy-input';
import { useHoldPower } from '../../hooks/use-hold-power';
import type { RollDraft } from '../../hooks/use-roll-draft';

export function RollButton({ roll, reducedMotion }: { readonly roll: RollDraft; readonly reducedMotion: boolean }) {
  const hintId = useId();
  const { power, handlers } = useHoldPower({
    enabled: roll.canRoll && !reducedMotion,
    onHold: (level) => roll.submit(undefined, level),
  });
  const filled = power === null ? 0 : ROLL_POWERS.indexOf(power) + 1;
  return (
    <>
      {/* 「振る」は入力の行の最後の子にする（並びの約束）。説明と札はボタンより前に置く */}
      {!reducedMotion && (
        // `aria-describedby` で指すだけなので、隠したままでも読み上げの説明になる
        <span id={hintId} hidden>
          {HOLD_HINT}
        </span>
      )}
      {/* 入れ物は常に置く（後から足した live 領域は読み上げられないことがある） */}
      <span className="dice-hold-live" aria-live="polite">
        {power !== null && (
          <span className="dice-hold">
            <span>{HOLD_POWER_LABELS[power]}</span>
            <span className="dice-hold-steps" aria-hidden="true">
              {ROLL_POWERS.map((level, i) => (
                <span key={level} className="dice-hold-step" data-filled={i < filled} />
              ))}
            </span>
          </span>
        )}
      </span>
      <button
        type="submit"
        className="ui-button ui-button--lg dice-roll"
        disabled={!roll.canRoll}
        aria-describedby={reducedMotion ? undefined : hintId}
        {...handlers}
      >
        {ROLL_BUTTON}
      </button>
    </>
  );
}
