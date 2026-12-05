/**
 * 面ごとの個数（#725 設計 §4.2・§12.2）。面ごとに 1 行（面・個数・「へらす」「足す」）。
 * 押せないときは `aria-disabled="true"` にし（`disabled` にすると、押した瞬間にフォーカスが落ちる）、押しても何もしない。
 * 行の下の理由の欄に理由を出して `aria-describedby` で指す。
 * 理由の欄は文言が無くても 1 行の高さを持つ（出入りで下の部品が動かない）。
 */
import { useId } from 'react';
import { DICE_SIDES, type DiceSides } from '@tasuki/dice-core';
import { sidesLabel } from '../../copy';
import { ADD_TEXT, FACES_HEADING, REMOVE_TEXT, addLabel, removeLabel } from '../../copy-input';
import { addBlockOf, countOf, type Draft } from '../../input/draft';
import { addReasonText } from './reasons';

export interface FaceButtonsProps {
  readonly draft: Draft;
  readonly onAdd: (sides: DiceSides) => void;
  readonly onRemove: (sides: DiceSides) => void;
}

export function FaceButtons({ draft, onAdd, onRemove }: FaceButtonsProps) {
  const baseId = useId();
  const headingId = `${baseId}-heading`;
  return (
    <section className="dice-block ui-stack ui-stack--tight" data-slot="dice-faces" aria-labelledby={headingId}>
      <h2 id={headingId} className="dice-block-heading">
        {FACES_HEADING}
      </h2>
      <ul className="dice-faces">
        {DICE_SIDES.map((sides) => {
          const count = countOf(draft, sides);
          const block = addBlockOf(draft, sides);
          const reasonId = `${baseId}-reason-${sides}`;
          return (
            <li key={sides} className="dice-face-row" data-sides={sides}>
              <span className="dice-face-name">{sidesLabel(sides)}</span>
              <span className="dice-face-count">{count}</span>
              <button
                type="button"
                className="ui-button ui-button--secondary ui-button--sm"
                aria-label={removeLabel(sides)}
                aria-disabled={count === 0 ? 'true' : undefined}
                onClick={() => {
                  if (count > 0) onRemove(sides);
                }}
              >
                {REMOVE_TEXT}
              </button>
              <button
                type="button"
                className="ui-button ui-button--secondary ui-button--sm"
                aria-label={addLabel(sides)}
                aria-describedby={block === null ? undefined : reasonId}
                aria-disabled={block !== null ? 'true' : undefined}
                onClick={() => {
                  if (block === null) onAdd(sides);
                }}
              >
                {ADD_TEXT}
              </button>
              <p id={reasonId} className="dice-reason ui-note">
                {addReasonText(block)}
              </p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
