/**
 * 面ごとの個数（#725 設計 §4.2・§12.2）。面ごとに 1 行（面・個数・「へらす」「足す」）。
 * 押せないときは `aria-disabled="true"` にし（`disabled` にすると、押した瞬間にフォーカスが落ちる）、押しても何もしない。
 * 理由は面の一覧の下に 1 つ出し、押せない「足す」から `aria-describedby` で指す（理由の文はどの面でも同じ（`addReasonText`）で、
 * 面ごとに出すと、入力の列に収まる広い幅で面の行が理由の行ぶん高くなる）。出すのは、押せない面のうち最初の面の理由。
 * 理由の欄は文言が無くても高さを持つ（出入りで下の部品が動かない）。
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
  const reasonId = `${baseId}-reason`;
  const blocks = DICE_SIDES.map((sides) => addBlockOf(draft, sides));
  return (
    <section className="dice-block ui-stack ui-stack--tight" data-slot="dice-faces" aria-labelledby={headingId}>
      <h2 id={headingId} className="dice-block-heading">
        {FACES_HEADING}
      </h2>
      <ul className="dice-faces">
        {DICE_SIDES.map((sides, index) => {
          const count = countOf(draft, sides);
          const block = blocks[index] ?? null;
          return (
            <li key={sides} className="dice-face-row" data-sides={sides}>
              <span className="dice-face-name">{sidesLabel(sides)}</span>
              <span className="dice-face-count">{count}</span>
              <span className="dice-face-actions">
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
              </span>
            </li>
          );
        })}
      </ul>
      <p id={reasonId} className="dice-reason ui-note">
        {addReasonText(blocks.find((block) => block !== null) ?? null)}
      </p>
    </section>
  );
}
