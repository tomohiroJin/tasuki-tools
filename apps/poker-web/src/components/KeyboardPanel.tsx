/**
 * キーボード操作の一覧と入・切の切り替え（#743）。開くボタンで開く（開くキーは置かない。`?` は札）。
 * 見積もりの画面と隠しモードの画面が、それぞれの行を渡して使う。
 */
import { useId, useState } from 'react';
import { KEYBOARD_NOTE, KEYBOARD_OPEN, KEYBOARD_TOGGLE, type KeyRow } from '../keyboard-copy';
import './keyboard.css';

interface Props {
  rows: readonly KeyRow[];
  enabled: boolean;
  onToggle: () => void;
}

export function KeyboardPanel({ rows, enabled, onToggle }: Props) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  return (
    <div className="key-panel">
      <button
        type="button"
        className="ui-button ui-button--quiet ui-button--sm"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((v) => !v)}
      >
        {KEYBOARD_OPEN}
      </button>
      {open && (
        <section id={panelId} className="key-panel-body" aria-labelledby={`${panelId}-title`}>
          <h3 id={`${panelId}-title`} className="key-panel-heading">
            {KEYBOARD_OPEN}
          </h3>
          <dl className="key-panel-rows">
            {rows.map((row) => (
              <div key={row.keys} className="key-panel-row">
                <dt>
                  <kbd>{row.keys}</kbd>
                </dt>
                <dd>{row.label}</dd>
              </div>
            ))}
          </dl>
          <p className="key-panel-note">{KEYBOARD_NOTE}</p>
          <button type="button" className="ui-button ui-button--secondary ui-button--sm" aria-pressed={enabled} onClick={onToggle}>
            {KEYBOARD_TOGGLE}
          </button>
        </section>
      )}
    </div>
  );
}
