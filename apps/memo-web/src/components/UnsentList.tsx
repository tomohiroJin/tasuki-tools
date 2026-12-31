/**
 * 足せなかった・返事の来なかった 1 件（#956）。理由と「欄に戻す」を添えて、欄のそばに残す（字を失わせない）。
 * 欄に書きかけがあるときは戻さない（上書きしない）。
 */
import { DISCARD_BUTTON, RESTORE_BLOCKED, RESTORE_BUTTON, SEPARATOR, UNSENT_LABEL } from '../copy';
import type { Unsent } from '../unsent';

interface Props {
  readonly items: readonly Unsent[];
  readonly blocked: boolean;
  readonly onRestore: (item: Unsent) => void;
  readonly onDiscard: (seq: number) => void;
}

export function UnsentList({ items, blocked, onRestore, onDiscard }: Props) {
  if (items.length === 0) return null;
  return (
    <section className="memo-unsent" aria-label={UNSENT_LABEL}>
      {blocked && <p className="memo-notice">{RESTORE_BLOCKED}</p>}
      <ul>
        {items.map((item) => (
          <li key={item.seq}>
            <p className="memo-text">{[item.keyword, item.body].filter((t) => t !== '').join(` ${SEPARATOR} `)}</p>
            <p className="ui-note ui-note--error" role="status">
              {item.failure}
            </p>
            <div className="memo-unsent-actions">
              <button
                type="button"
                className="ui-button ui-button--secondary ui-button--sm"
                aria-disabled={blocked}
                onClick={() => {
                  if (!blocked) onRestore(item);
                }}
              >
                {RESTORE_BUTTON}
              </button>
              <button type="button" className="ui-button ui-button--quiet ui-button--sm" onClick={() => onDiscard(item.seq)}>
                {DISCARD_BUTTON}
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
