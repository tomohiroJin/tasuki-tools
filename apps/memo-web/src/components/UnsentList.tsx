/**
 * 一覧に載ったと分かっていない 1 件（#956）。字を失わせないように、受け皿に残す。
 *
 * - 足せなかった・返事の来なかった 1 件は、理由と「欄に戻す」「消す」を添える。欄に書きかけがあるときは戻さない（上書きしない）
 * - 返事が遅いだけの 1 件は「送っています」と出す（操作は出さない。返事が来たら消える）
 * - 「消す」を押した後は、次の 1 件の「消す」へフォーカスを移す。次が無ければ呼び出し側に任せる（フォーカスを失わせない）
 * - 押し続けた Enter の繰り返しは、ボタンを押したことにしない（「消す」が次の 1 件を続けて消さないように）
 * - 状態の行の「見る」がフォーカスを移せるように、1 件ごとに番号（`data-seq`）を持つ
 */
import type { KeyboardEvent, MouseEvent } from 'react';
import { DISCARD_BUTTON, RESTORE_BLOCKED, RESTORE_BUTTON, SENDING, SEPARATOR, UNSENT_LABEL } from '../copy';
import type { Unsent } from '../unsent';

interface Props {
  readonly items: readonly Unsent[];
  readonly blocked: boolean;
  readonly onRestore: (item: Unsent) => void;
  readonly onDiscard: (seq: number) => void;
  /** 「消す」を押した先に、次の「消す」が無い */
  readonly onNoNext: () => void;
}

const ignoreRepeatedEnter = (event: KeyboardEvent): void => {
  if (event.key === 'Enter' && event.repeat) event.preventDefault();
};

export function UnsentList({ items, blocked, onRestore, onDiscard, onNoNext }: Props) {
  if (items.length === 0) return null;

  const discard = (event: MouseEvent<HTMLButtonElement>, seq: number): void => {
    const buttons = [...(event.currentTarget.closest('ul')?.querySelectorAll<HTMLButtonElement>('[data-discard]') ?? [])];
    const next = buttons[buttons.indexOf(event.currentTarget) + 1];
    if (next === undefined) onNoNext();
    else next.focus();
    onDiscard(seq);
  };

  return (
    <section className="memo-unsent" aria-label={UNSENT_LABEL}>
      {blocked && items.some((item) => item.failure !== null) && <p className="memo-note">{RESTORE_BLOCKED}</p>}
      <ul>
        {items.map((item) => (
          <li key={item.seq} data-seq={item.seq} tabIndex={-1}>
            <p className="memo-text">{[item.keyword, item.body].filter((t) => t !== '').join(` ${SEPARATOR} `)}</p>
            {item.failure === null ? (
              <p className="ui-note memo-note" role="status">
                {SENDING}
              </p>
            ) : (
              <>
                <p className="ui-note ui-note--error memo-note" role="status">
                  {item.failure}
                </p>
                <div className="memo-unsent-actions">
                  <button
                    type="button"
                    className="ui-button ui-button--secondary ui-button--sm"
                    aria-disabled={blocked}
                    onKeyDown={ignoreRepeatedEnter}
                    onClick={() => {
                      if (!blocked) onRestore(item);
                    }}
                  >
                    {RESTORE_BUTTON}
                  </button>
                  <button type="button" className="ui-button ui-button--quiet ui-button--sm" data-discard onKeyDown={ignoreRepeatedEnter} onClick={(e) => discard(e, item.seq)}>
                    {DISCARD_BUTTON}
                  </button>
                </div>
              </>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
