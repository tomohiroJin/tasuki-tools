/**
 * メモの一覧（#956）。入力欄とは別の部品で、配信のたびに入力欄を作り直さない。
 *
 * 末尾を見ている人だけ、足された後も末尾へ送る。途中を読んでいる人の位置は動かさない。
 * 欄のそばに 1 件が残って一覧が縮んだときも、末尾を見ていた人は末尾を見たままにする。
 */
import { useEffect, useLayoutEffect, useRef } from 'react';
import type { MemoItem } from '@tasuki/memo-core';
import { formatDateTime } from '@tasuki/web-kit/pure';
import { EMPTY_LIST, LIST_LABEL, SEPARATOR } from '../copy';
import { isAtEnd } from '../view';

/** 端末の現地時刻の HH:mm */
function timeOf(at: number): string {
  return formatDateTime(at, -new Date(at).getTimezoneOffset()).slice(-5);
}

export function MemoList({ items }: { items: readonly MemoItem[] }) {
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
    // 一覧はキーボードでも送れるようにする（中に操作が無いので、領域そのものがフォーカスを受ける）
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
            <li key={item.id} className="memo-item">
              <time className="memo-time">{timeOf(item.at)}</time>
              <p className="memo-text">
                {item.keyword !== '' && <strong>{item.keyword}</strong>}
                {item.keyword !== '' && item.body !== '' && ` ${SEPARATOR} `}
                {item.body}
              </p>
              <span className="memo-by">{item.by}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
