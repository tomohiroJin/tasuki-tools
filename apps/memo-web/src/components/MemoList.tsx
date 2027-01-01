/**
 * メモの一覧（#956）。入力欄とは別の部品で、配信のたびに入力欄を作り直さない。
 *
 * 末尾を見ている人だけ、足された後も末尾へ送る。途中を読んでいる人の位置は動かさない。
 * 欄のそばに 1 件が残って一覧が縮んだときも、末尾を見ていた人は末尾を見たままにする。
 *
 * 行には「直す」を置く。ほかの人が直している間は、書いた人の場所に編集中の印を重ねて出す（列も行の高さも変わらない）。
 * 書いた人は見えなくするだけで、読み上げには両方が残る。
 */
import { useEffect, useLayoutEffect, useRef } from 'react';
import type { MemoEditor, MemoItem } from '@tasuki/memo-core';
import { formatDateTime } from '@tasuki/web-kit/pure';
import { ClampedName } from '@tasuki/web-kit/room';
import { EDIT_BUTTON, editingMany, EDITING_SUFFIX, editLabel, EMPTY_LIST, LIST_LABEL, SEPARATOR } from '../copy';
import { labelSummaryOf } from '../edit';
import { ignoreRepeatedEnter } from '../press-events';
import { isAtEnd } from '../view';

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
  readonly onEdit: (item: MemoItem) => void;
}

export function MemoList({ items, editingId, editors, onEdit }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const atEnd = useRef(true);

  const follow = (): void => {
    const list = ref.current;
    if (list !== null && atEnd.current) list.scrollTop = list.scrollHeight;
  };

  useLayoutEffect(follow, [items]);

  useEffect(() => {
    const list = ref.current;
    if (list === null || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(follow);
    observer.observe(list);
    return () => observer.disconnect();
  }, []);

  return (
    // 一覧はキーボードでも送れるようにする（中の操作は省略した名前だけなので、領域そのものもフォーカスを受ける）
    <div
      ref={ref}
      className="memo-scroll"
      role="region"
      aria-label={LIST_LABEL}
      tabIndex={0}
      onScroll={(e) => {
        atEnd.current = isAtEnd(e.currentTarget);
      }}
    >
      {items.length === 0 ? (
        <p className="ui-note memo-empty">{EMPTY_LIST}</p>
      ) : (
        <ol className="memo-list">
          {items.map((item) => (
            <li key={item.id} className="memo-item" data-id={item.id} data-editing={item.id === editingId ? '' : undefined}>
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
                onClick={() => onEdit(item)}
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
