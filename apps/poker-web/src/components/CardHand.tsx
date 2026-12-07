// カード手札（フィボナッチデッキ 10 種。FR-005〜007）
import { FIBONACCI_DECK, cardEquals, cardKey, type Card } from '@tasuki/poker-core';
import { cardLabel } from '../card-label';
import { deckKeyHint } from '../estimate-keys';
import './keyboard.css';

interface Props {
  selected: Card | null;
  onSelect: (card: Card) => void;
  /** revealed 中は選択不可（FR-007 は公開前のみ変更可） */
  disabled: boolean;
  /** キーボードの近道が入のとき、札の位置の番号と `aria-keyshortcuts` を出す（#743） */
  keyHints?: boolean;
}

export function CardHand({ selected, onSelect, disabled, keyHints = false }: Props) {
  return (
    <div className="card-hand" role="group" aria-label="カードを選ぶ">
      {FIBONACCI_DECK.map((card, index) => {
        const isSelected = selected !== null && cardEquals(card, selected);
        const label = cardLabel(card);
        const hint = keyHints ? deckKeyHint(index) : null;
        return (
          <button
            key={cardKey(card)}
            type="button"
            className={`card${isSelected ? ' selected' : ''}`}
            data-label={label}
            // `.card::after` がコーナーピップとして `data-label` の中身を描くため、
            // これが無いと読み上げ名が「5 5」のように二重になる（実測）。
            // 名前を明示して、目で見える札の値と読み上げを一致させる。
            aria-label={label}
            aria-pressed={isSelected}
            aria-keyshortcuts={hint ?? undefined}
            disabled={disabled}
            onClick={() => onSelect(card)}
          >
            <span className="card-face">{label}</span>
            {hint !== null && (
              <span className="card-key" aria-hidden="true">
                {hint}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
