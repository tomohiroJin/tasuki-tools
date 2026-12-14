/**
 * 保存したパターンの札の一覧（広い幅の脇・#769 設計 §2.1）。押すと式を置き換える（足し込まない）。
 * 札は名前（あれば）と式。読み上げの名前は「名前 式」（名前が無ければ式だけ）。
 * 長い名前・式は札の中で省略（…）して見せ、全文は読み上げの名前と `title` に残す（#785）。
 */
import { PATTERNS_HEADING, SAVED_EMPTY } from '../../copy-input';
import { patternExpr, patternLabel, type Pattern } from '../../input/patterns';

export interface PatternCardsProps {
  readonly items: readonly Pattern[];
  /** 一覧の末尾に見せる式の説明（見た目だけ。読み上げは式の欄の側が持つ） */
  readonly hint?: string;
  readonly onPick: (pattern: Pattern) => void;
}

export function PatternCards({ items, hint, onPick }: PatternCardsProps) {
  const hintText =
    hint === undefined ? null : (
      <li className="dice-hint ui-note dice-rail-hint" aria-hidden="true">
        {hint}
      </li>
    );
  if (items.length === 0) {
    return (
      <>
        <p className="dice-hint ui-note">{SAVED_EMPTY}</p>
        {hint !== undefined && (
          <p className="dice-hint ui-note dice-rail-hint" aria-hidden="true">
            {hint}
          </p>
        )}
      </>
    );
  }
  return (
    <ul className="dice-pattern-cards" aria-label={PATTERNS_HEADING}>
      {items.map((pattern) => (
        <li key={pattern.id}>
          <button type="button" className="dice-pattern-card" aria-label={patternLabel(pattern)} title={patternLabel(pattern)} onClick={() => onPick(pattern)}>
            <b>{pattern.name}</b>
            <code>{patternExpr(pattern)}</code>
          </button>
        </li>
      ))}
      {hintText}
    </ul>
  );
}
