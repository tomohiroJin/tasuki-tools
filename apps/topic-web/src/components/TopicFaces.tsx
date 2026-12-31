/**
 * 主の区画の 2 つの面（#448）。「お題を書く」と「お題の一覧」をタブで切り替える。
 *
 * **選んでいない面は `hidden` で隠すが、外さない**（書きかけ・返事の待ち・直しかけを失わない）。
 * タブは WAI-ARIA Tabs（矢印で移動・選んだタブだけ `tabIndex=0`）。読む面のタブ（`CurrentTopic`）と同じ作法。
 */
import { useId, type KeyboardEvent, type ReactNode } from 'react';
import { FACE_TABS_LABEL, LIST_HEADING, LIST_TAB_COUNT_SUFFIX, WRITE_HEADING } from '../copy';
import type { Face } from '../topic-list-view';

interface Props {
  readonly face: Face;
  /** 一覧の件数。0 ならタブに出さない */
  readonly count: number;
  onSelect(face: Face): void;
  readonly write: ReactNode;
  readonly list: ReactNode;
}

const FACES: readonly { readonly id: Face; readonly label: string }[] = [
  { id: 'write', label: WRITE_HEADING },
  { id: 'list', label: LIST_HEADING },
];

export function TopicFaces({ face, count, onSelect, write, list }: Props) {
  const baseId = useId();
  const tabId = (id: Face) => `${baseId}-tab-${id}`;
  const panelId = (id: Face) => `${baseId}-panel-${id}`;

  const onKeyDown = (event: KeyboardEvent, index: number) => {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    event.preventDefault();
    const next = FACES[(index + (event.key === 'ArrowRight' ? 1 : -1) + FACES.length) % FACES.length];
    if (next === undefined) return;
    onSelect(next.id);
    document.getElementById(tabId(next.id))?.focus();
  };

  return (
    <div className="topic-faces">
      <div className="topic-face-tabs" role="tablist" aria-label={FACE_TABS_LABEL}>
        {FACES.map((f, i) => {
          const selected = f.id === face;
          const counted = f.id === 'list' && count > 0;
          return (
            <button
              key={f.id}
              type="button"
              role="tab"
              id={tabId(f.id)}
              className="topic-tab topic-face-tab"
              aria-selected={selected}
              aria-controls={panelId(f.id)}
              aria-label={counted ? `${f.label} ${count}${LIST_TAB_COUNT_SUFFIX}` : undefined}
              tabIndex={selected ? 0 : -1}
              onClick={() => onSelect(f.id)}
              onKeyDown={(e) => onKeyDown(e, i)}
            >
              {f.label}
              {counted && <span className="topic-face-count">{count}</span>}
            </button>
          );
        })}
      </div>
      {FACES.map((f) => (
        <div key={f.id} role="tabpanel" id={panelId(f.id)} aria-labelledby={tabId(f.id)} className="topic-face" hidden={f.id !== face}>
          {f.id === 'write' ? write : list}
        </div>
      ))}
    </div>
  );
}
