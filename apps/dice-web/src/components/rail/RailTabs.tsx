/**
 * 脇のタブ（広い幅・#769 設計 §2.1）。APG のタブ: 左右の矢印（と Home・End）で移り、選ばれたタブだけ `tabindex=0`。
 * 移ると同時に選ぶ（自動で開く）。選ばれた印は、下線の太さと字の明るさの両方（色だけに頼らない）。
 */
import { useRef, type KeyboardEvent } from 'react';

export interface RailTab<Id extends string> {
  readonly id: Id;
  readonly label: string;
}

export interface RailTabsProps<Id extends string> {
  readonly label: string;
  readonly tabs: readonly RailTab<Id>[];
  readonly selected: Id;
  readonly onSelect: (id: Id) => void;
  /** タブの要素の id の元（パネルの `aria-labelledby` が指す。`tabId`・`panelId` で引く） */
  readonly baseId: string;
}

export const tabId = (baseId: string, id: string): string => `${baseId}-tab-${id}`;
export const panelId = (baseId: string): string => `${baseId}-panel`;

export function RailTabs<Id extends string>({ label, tabs, selected, onSelect, baseId }: RailTabsProps<Id>) {
  const refs = useRef(new Map<string, HTMLButtonElement>());

  const move = (event: KeyboardEvent<HTMLButtonElement>, from: number): void => {
    const last = tabs.length - 1;
    const next =
      event.key === 'ArrowRight' ? (from === last ? 0 : from + 1) : event.key === 'ArrowLeft' ? (from === 0 ? last : from - 1) : event.key === 'Home' ? 0 : event.key === 'End' ? last : null;
    if (next === null) return;
    event.preventDefault();
    const target = tabs[next];
    if (target === undefined) return;
    onSelect(target.id);
    refs.current.get(target.id)?.focus();
  };

  return (
    <div className="dice-tabs" role="tablist" aria-label={label}>
      {tabs.map((tab, index) => (
        <button
          key={tab.id}
          ref={(node) => {
            if (node === null) refs.current.delete(tab.id);
            else refs.current.set(tab.id, node);
          }}
          type="button"
          role="tab"
          id={tabId(baseId, tab.id)}
          className="dice-tab"
          aria-selected={tab.id === selected}
          aria-controls={panelId(baseId)}
          tabIndex={tab.id === selected ? 0 : -1}
          onClick={() => onSelect(tab.id)}
          onKeyDown={(event) => move(event, index)}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}
