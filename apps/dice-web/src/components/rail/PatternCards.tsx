/**
 * 保存したパターンの札の一覧（#769 設計 §2.1・#897）。広い幅は脇の縦の一覧、積む幅は横に送る 1 列（並べ方は CSS だけが替える）。
 * 札を押すと、そのパターンの式で直ちに振る（式は置き換える。足し込まない）。
 * 札は名前（あれば）と式。読み上げの名前は「名前 式 を振る」（名前が無ければ「式 を振る」）。
 * 長い名前・式は札の中で省略（…）して見せ、全文は読み上げの名前と `title` に残す（#785）。
 *
 * 振れない間は `disabled` でなく `aria-disabled` にする（「振る」は `disabled`）。札は押した直後に振れなくなるので、
 * `disabled` だとキーボードで続けて振る人のフォーカスが失われる。
 */
import { PATTERNS_HEADING, SAVED_EMPTY, patternRollLabel } from '../../copy-input';
import { patternExpr, patternLabel, type Pattern } from '../../input/patterns';

export interface PatternCardsProps {
  readonly items: readonly Pattern[];
  /** 一覧の末尾に見せる式の説明（見た目だけ。読み上げは式の欄の側が持つ） */
  readonly hint?: string;
  /** いま振れない（切断中・自分の振りが転がっている・送信中）。押しても何もしないのは呼ぶ側が持つ */
  readonly blocked: boolean;
  readonly onPick: (pattern: Pattern) => void;
}

export function PatternCards({ items, hint, blocked, onPick }: PatternCardsProps) {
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
          <button
            type="button"
            className="dice-pattern-card"
            aria-label={patternRollLabel(patternLabel(pattern))}
            title={patternRollLabel(patternLabel(pattern))}
            aria-disabled={blocked ? 'true' : undefined}
            onClick={() => onPick(pattern)}
            onKeyDown={(event) => {
              // Enter は押している間くり返し届き、そのたびに click になる。止まるたびに振り直さないよう、くり返しは捨てる
              if (event.key === 'Enter' && event.repeat) event.preventDefault();
            }}
            onFocus={(event) => {
              // 横に送る 1 列では、一部が見えている札を Chromium が送らない。押した時は送らない（指の下で札が動くと押し損ねる）
              const card = event.currentTarget;
              if (card.matches(':focus-visible')) card.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
            }}
          >
            <b>{pattern.name}</b>
            <code>{patternExpr(pattern)}</code>
          </button>
        </li>
      ))}
      {hintText}
    </ul>
  );
}
