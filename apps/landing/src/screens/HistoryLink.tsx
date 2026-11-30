/**
 * 端末に残った記録への入口（#95 S5c・利用者の申し送り 2026-09-14・#671 で道具ごとの道に広げた）。
 *
 * **入口だけを置き、描画は各道具側に残す。** LP と各道具は同一オリジンなので
 * 技術的には LP からも IndexedDB や localStorage を読めるが、**読まない**（件数も出さない）—— 記録の形は
 * 各道具のドメインであり、LP がそれを知ると文脈の境界が消える（`docs/adr/0017`）。
 *
 * 押すと、記録を持つ道具（`tools.ts` の `recordsView`）の道が `TOOLS` の順に並ぶ。
 * 撤去前の入口は timer の `Setup.tsx` にあり、**ルームに入っていなくても見られた**
 * （#95 S5c でそのファイルごと撤去した）。その性質を保つため、玄関（作成・参加画面）にも置く。
 */
import { useId, useRef, useState } from 'react';
import { TOOLS, recordsHref } from '../tools.js';

export interface HistoryLinkProps {
  /** いま居るルーム。入っていなければ null（戻り先が玄関になる）。 */
  readonly roomCode: string | null;
}

export function HistoryLink({ roomCode }: HistoryLinkProps) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const paths = TOOLS.flatMap((tool) => {
    const href = recordsHref(tool, roomCode);
    return href === null ? [] : [{ id: tool.id, name: tool.name, href }];
  });

  return (
    <div
      className="hub-records"
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !open) return;
        setOpen(false);
        buttonRef.current?.focus();
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        className="ui-button ui-button--quiet"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen(!open)}
      >
        記録を見る
      </button>
      {open && (
        <ul className="hub-records-list ui-panel" id={listId}>
          {paths.map((path) => (
            <li key={path.id}>
              <a className="ui-button ui-button--quiet" href={path.href}>
                {path.name} の記録
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
