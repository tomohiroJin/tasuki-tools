/**
 * メモの一覧（#956）。入力欄とは別の部品で、配信のたびに入力欄を作り直さない。
 *
 * 末尾を見ている人だけ、足された後も末尾へ送る。途中を読んでいる人の位置は動かさない。
 * 欄のそばに 1 件が残って一覧が縮んだときも、末尾を見ていた人は末尾を見たままにする。
 *
 * **読んでいる位置は自前で保つ**（上の 1 件が消される・戻る時に、見えている 1 件を動かさない）。ブラウザの自動の補正
 * （`overflow-anchor`）は切ってある（`index.css`）。ページの側で入力欄を動かすのと、WebKit が補正を持たないためである。
 *
 * 行の中にフォーカスがある時にその行が消されたら、次の行の「直す」（無ければ前の行、それも無ければ呼び出し側の欄）へ移す。
 * **この移し替えでは送らない**（ほかの人の操作で、離れた所を読んでいる一覧が隣の行まで飛ばないように）。
 *
 * 行には「直す」を置く。ほかの人が直している間は、書いた人の場所に編集中の印を重ねて出す（列も行の高さも変わらない）。
 * 書いた人は見えなくするだけで、読み上げには両方が残る。
 */
import { useEffect, useLayoutEffect, useRef, type FocusEvent } from 'react';
import type { MemoEditor, MemoItem } from '@tasuki/memo-core';
import { formatDateTime } from '@tasuki/web-kit/pure';
import { ClampedName } from '@tasuki/web-kit/room';
import { EDIT_BUTTON, editingMany, EDITING_SUFFIX, editLabel, EMPTY_LIST, LIST_LABEL, SEPARATOR } from '../copy';
import { labelSummaryOf } from '../edit';
import { ignoreRepeatedEnter } from '../press-events';
import { anchorsOf, isAtEnd, shiftFor, type RowBox } from '../view';

/** 端末の現地時刻の HH:mm */
function timeOf(at: number): string {
  return formatDateTime(at, -new Date(at).getTimezoneOffset()).slice(-5);
}

/** 編集中の印。名前は縮めても「が編集中」は残す */
function EditingMark({ names }: { names: readonly string[] }) {
  const [first] = names;
  if (first === undefined) return null;
  return (
    <span className="memo-editors">
      {names.length === 1 && (
        <>
          <span className="memo-editor-name">{first}</span>
          <span className="memo-editor-suffix">{EDITING_SUFFIX}</span>
        </>
      )}
      {names.length > 1 && <span className="memo-editor-suffix">{editingMany(names.length)}</span>}
    </span>
  );
}

interface Props {
  readonly items: readonly MemoItem[];
  /** 自分が直している 1 件 */
  readonly editingId: string | null;
  /** ほかの人の編集中の印 */
  readonly editors: readonly MemoEditor[];
  /** `keyboard` はキーボードで押した */
  readonly onEdit: (item: MemoItem, keyboard: boolean) => void;
  /** フォーカスのある行が消されて、移る先の行が無い */
  readonly onNoNext: () => void;
}

/** 一覧の上端から測った、行の位置 */
function boxesOf(list: HTMLElement): RowBox[] {
  const origin = list.getBoundingClientRect().top;
  return [...list.querySelectorAll<HTMLElement>('[data-id]')].map((row) => {
    const { top, bottom } = row.getBoundingClientRect();
    return { id: row.dataset.id!, top: top - origin, bottom: bottom - origin };
  });
}

export function MemoList({ items, editingId, editors, onEdit, onNoNext }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const atEnd = useRef(true);

  /** 読んでいる位置の目印（直前に描いた時のもの） */
  const anchors = useRef<RowBox[]>([]);
  const drawn = useRef(items);
  /** フォーカスのある行 */
  const focused = useRef<string | null>(null);

  const follow = (): void => {
    const list = ref.current;
    if (list !== null && atEnd.current) list.scrollTop = list.scrollHeight;
  };

  const mark = (): void => {
    if (ref.current !== null) anchors.current = anchorsOf(boxesOf(ref.current));
  };

  /** フォーカスのあった行が消えたら、隣の行の「直す」へ */
  const rescueFocus = (before: readonly MemoItem[]): void => {
    const id = focused.current;
    if (id === null || items.some((item) => item.id === id)) return;
    focused.current = null;
    if (document.activeElement !== document.body) return;
    const at = before.findIndex((item) => item.id === id);
    const alive = new Set(items.map((item) => item.id));
    const next = [...before.slice(at + 1), ...before.slice(0, at).reverse()].find((item) => alive.has(item.id));
    if (next === undefined) onNoNext();
    else ref.current?.querySelector<HTMLElement>(`[data-id="${next.id}"] .memo-edit`)?.focus({ preventScroll: true });
  };

  useLayoutEffect(() => {
    const list = ref.current;
    const before = drawn.current;
    drawn.current = items;
    if (list !== null && before !== items) {
      if (atEnd.current) follow();
      else list.scrollTop += shiftFor(anchors.current, new Map(boxesOf(list).map((row) => [row.id, row.top])));
      rescueFocus(before);
    }
    mark();
  });

  // 最初の表示は末尾へ
  useLayoutEffect(follow, []);

  const leaveRow = (event: FocusEvent<HTMLLIElement>): void => {
    if (!event.currentTarget.contains(event.relatedTarget)) focused.current = null;
  };

  useEffect(() => {
    const list = ref.current;
    if (list === null || typeof ResizeObserver === 'undefined') return;
    // 大きさが変わると行が折り返し直すので、目印も取り直す（古い目印で戻すと、変わる前の位置へ飛ぶ）
    const observer = new ResizeObserver(() => {
      follow();
      mark();
    });
    observer.observe(list);
    return () => observer.disconnect();
  }, []);

  return (
    // 一覧はキーボードでも送れるようにする（行の「直す」を辿らずに送れるよう、領域そのものもフォーカスを受ける）
    <div
      ref={ref}
      className="memo-scroll"
      role="region"
      aria-label={LIST_LABEL}
      tabIndex={0}
      onScroll={(e) => {
        atEnd.current = isAtEnd(e.currentTarget);
        mark();
      }}
    >
      {items.length === 0 ? (
        <p className="ui-note memo-empty">{EMPTY_LIST}</p>
      ) : (
        <ol className="memo-list">
          {items.map((item) => (
            <li
              key={item.id}
              className="memo-item"
              data-id={item.id}
              data-editing={item.id === editingId ? '' : undefined}
              onFocus={() => {
                focused.current = item.id;
              }}
              onBlur={leaveRow}
            >
              <time className="memo-time">{timeOf(item.at)}</time>
              <p className="memo-text">
                {item.keyword !== '' && <strong>{item.keyword}</strong>}
                {item.keyword !== '' && item.body !== '' && ` ${SEPARATOR} `}
                {item.body}
              </p>
              <span className="memo-who">
                <ClampedName label={item.by} className="memo-by" />
                <EditingMark names={editors.filter((editor) => editor.id === item.id).map((editor) => editor.name)} />
              </span>
              <button
                type="button"
                className="ui-button ui-button--quiet ui-button--sm memo-edit"
                aria-label={editLabel(labelSummaryOf(item))}
                aria-current={item.id === editingId ? 'true' : undefined}
                onKeyDown={ignoreRepeatedEnter}
                onClick={(e) => onEdit(item, e.detail === 0)}
              >
                {EDIT_BUTTON}
              </button>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
