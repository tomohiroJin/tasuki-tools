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
import { useEffect, useId, useRef, useState, type RefObject } from 'react';
import { TOOLS, recordsHref } from '../tools.js';

/** 背景の枠（`.site-shell`）の下に足す余白の変数名（`index.css` の `.site-shell:has(.hub-records-list)` が読む）。 */
const REACH_VAR = '--hub-records-reach';
/** 開いた一覧の下端と、背景の枠の下端の間に残す余白（px）。 */
const REACH_MARGIN_PX = 16;

/**
 * 開いた一覧は、ボタンを動かさないために流れの外へ浮かせている。そのままだと、ページの下端に近いボタンの一覧が
 * 背景の枠の外へはみ出す（地が切れ、一覧の下端が文書の下端に密着する）。一覧の下端が枠の中に余白つきで収まるよう、
 * 枠の下に足りない分だけ余白を足す（ボタンの位置は変わらない。足す先は枠の外側・下端）。
 */
function useReachIntoShell(open: boolean, listRef: RefObject<HTMLUListElement | null>): void {
  useEffect(() => {
    const list = listRef.current;
    const shell = list?.closest<HTMLElement>('.site-shell') ?? null;
    if (!open || list === null || shell === null) return;
    let applied = 0;
    const fit = (): void => {
      const contentBottom = shell.getBoundingClientRect().bottom - applied;
      const need = Math.max(0, Math.ceil(list.getBoundingClientRect().bottom + REACH_MARGIN_PX - contentBottom));
      applied = need;
      shell.style.setProperty(REACH_VAR, `${String(need)}px`);
    };
    fit();
    window.addEventListener('resize', fit);
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(fit);
    observer?.observe(list);
    observer?.observe(shell);
    return () => {
      window.removeEventListener('resize', fit);
      observer?.disconnect();
      shell.style.removeProperty(REACH_VAR);
    };
  }, [open, listRef]);
}

export interface HistoryLinkProps {
  /** いま居るルーム。入っていなければ null（戻り先が玄関になる）。 */
  readonly roomCode: string | null;
}

export function HistoryLink({ roomCode }: HistoryLinkProps) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  useReachIntoShell(open, listRef);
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
        <ul ref={listRef} className="hub-records-list ui-panel" id={listId}>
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
