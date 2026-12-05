/**
 * 修正値（#725 設計 §12.2）。「-1」「+1」と現在の値。項が無いあいだと ±上限では押せず（`aria-disabled="true"`・押しても何もしない。
 * `disabled` にすると押した瞬間にフォーカスが落ちる）、理由を出す。
 * 理由の欄は 1 つ（押せないボタンが `aria-describedby` で同じ欄を指す。押せるのが片方だけのとき、欄は押せない方の理由）。
 */
import { useId } from 'react';
import { MODIFIER_DOWN_TEXT, MODIFIER_LABEL, MODIFIER_UP_TEXT } from '../../copy-input';
import { modifierBlockOf, type Draft } from '../../input/draft';
import { modifierReasonText } from './reasons';

export interface ModifierControlProps {
  readonly draft: Draft;
  readonly onShift: (delta: 1 | -1) => void;
}

export function ModifierControl({ draft, onShift }: ModifierControlProps) {
  const baseId = useId();
  const headingId = `${baseId}-heading`;
  const reasonId = `${baseId}-reason`;
  const upBlock = modifierBlockOf(draft, 1);
  const downBlock = modifierBlockOf(draft, -1);
  const modifier = draft.spec.modifier;
  return (
    <section className="dice-block ui-stack ui-stack--tight" data-slot="dice-modifier" aria-labelledby={headingId}>
      <h2 id={headingId} className="dice-block-heading">
        {MODIFIER_LABEL}
      </h2>
      <div className="dice-modifier">
        <button
          type="button"
          className="ui-button ui-button--secondary ui-button--sm"
          aria-disabled={downBlock !== null ? 'true' : undefined}
          aria-describedby={downBlock === null ? undefined : reasonId}
          onClick={() => {
            if (downBlock === null) onShift(-1);
          }}
        >
          {MODIFIER_DOWN_TEXT}
        </button>
        <span className="dice-modifier-value" data-slot="dice-modifier-value">
          {modifier > 0 ? `+${modifier}` : modifier}
        </span>
        <button
          type="button"
          className="ui-button ui-button--secondary ui-button--sm"
          aria-disabled={upBlock !== null ? 'true' : undefined}
          aria-describedby={upBlock === null ? undefined : reasonId}
          onClick={() => {
            if (upBlock === null) onShift(1);
          }}
        >
          {MODIFIER_UP_TEXT}
        </button>
      </div>
      <p id={reasonId} className="dice-reason ui-note">
        {modifierReasonText(upBlock ?? downBlock)}
      </p>
    </section>
  );
}
