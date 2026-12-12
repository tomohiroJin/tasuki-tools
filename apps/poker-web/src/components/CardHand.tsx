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
          // 札は動かない外箱（`.card-slot`・`packages/ui/src/elements/card.css` の契約）の中。持ち上げは外箱の `:hover` で決める（札の下端で揺れ続けない・#766 の 13 回目）
          <span key={cardKey(card)} className="card-slot">
            <button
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
              {/* 番号は文字の子要素にせず、属性＋疑似要素で描く（keyboard.css）。札の textContent と読み上げ名を値だけに保つ */}
              <span className="card-face" data-key={hint ?? undefined}>
                {label}
              </span>
            </button>
          </span>
        );
      })}
    </div>
  );
}
