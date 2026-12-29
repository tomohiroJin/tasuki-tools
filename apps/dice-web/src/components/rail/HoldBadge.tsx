/**
 * 長押しでためている間の段の札（#900）。「振る」と保存したパターンの札（#907）で同じ見た目。置き場は呼ぶ側が持つ。
 */
import { ROLL_POWERS, type RollPower } from '@tasuki/dice-core';
import { HOLD_POWER_LABELS } from '../../copy-input';

export function HoldBadge({ power }: { readonly power: RollPower }) {
  const filled = ROLL_POWERS.indexOf(power) + 1;
  return (
    <span className="dice-hold">
      <span>{HOLD_POWER_LABELS[power]}</span>
      <span className="dice-hold-steps" aria-hidden="true">
        {ROLL_POWERS.map((level, i) => (
          <span key={level} className="dice-hold-step" data-filled={i < filled} />
        ))}
      </span>
    </span>
  );
}
