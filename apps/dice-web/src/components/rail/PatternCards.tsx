/**
 * 保存したパターンの札の一覧（広い幅の脇・#769 設計 §2.1）。押すと式を置き換える（足し込まない）。
 * 札は名前（あれば）と式。読み上げの名前は「名前 式」（名前が無ければ式だけ）。
 */
import { PATTERNS_HEADING, SAVED_EMPTY } from '../../copy-input';
import { patternExpr, patternLabel, type Pattern } from '../../input/patterns';

export interface PatternCardsProps {
  readonly items: readonly Pattern[];
  readonly onPick: (pattern: Pattern) => void;
}

export function PatternCards({ items, onPick }: PatternCardsProps) {
  if (items.length === 0) return <p className="dice-hint ui-note">{SAVED_EMPTY}</p>;
  return (
    <ul className="dice-pattern-cards" aria-label={PATTERNS_HEADING}>
      {items.map((pattern) => (
        <li key={pattern.id}>
          <button type="button" className="dice-pattern-card" aria-label={patternLabel(pattern)} onClick={() => onPick(pattern)}>
            <b>{pattern.name}</b>
            <code>{patternExpr(pattern)}</code>
          </button>
        </li>
      ))}
    </ul>
  );
}
