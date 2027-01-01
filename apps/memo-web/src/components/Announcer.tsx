/**
 * ほかの人が足したことの読み上げ（#956・設計 §2 の 14）。
 *
 * 最初の一覧は読まない。続けて届いた分は {@link ANNOUNCE_DELAY_MS} まとめて、件数で読む。自分の分は読まない。
 * 自分の分は**読み上げを出す時に**除く（一覧は返事より先に届くので、届いた時点では自分の id をまだ知らない）。
 */
import { useEffect, useRef, useState } from 'react';
import type { MemoItem } from '@tasuki/memo-core';
import { addedSince, announcementFor, byOthers } from '../view';

export const ANNOUNCE_DELAY_MS = 1_500;

export function Announcer({ items, ownIds }: { items: readonly MemoItem[] | null; ownIds: ReadonlySet<string> }) {
  const seen = useRef<ReadonlySet<string> | null>(null);
  const buffer = useRef<MemoItem[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [message, setMessage] = useState({ n: 0, text: '' });

  useEffect(() => {
    if (items === null) return;
    const before = seen.current;
    // 見た `id` は忘れない（消した 1 件が戻った時に、足した知らせを読み直さない。`id` は使い回さない）
    seen.current = new Set([...(before ?? []), ...items.map((item) => item.id)]);
    if (before === null) return;
    const fresh = addedSince(before, items);
    if (fresh.length === 0) return;
    buffer.current.push(...fresh);
    timer.current ??= setTimeout(() => {
      const text = announcementFor(byOthers(buffer.current, ownIds));
      buffer.current = [];
      timer.current = null;
      if (text !== '') setMessage(({ n }) => ({ n: n + 1, text }));
    }, ANNOUNCE_DELAY_MS);
  }, [items, ownIds]);

  useEffect(
    () => () => {
      if (timer.current !== null) clearTimeout(timer.current);
    },
    [],
  );

  // 同じ文が続いても読まれるよう、番号を鍵にして中身を差し替える。領域そのものは常に置く
  return (
    <p className="ui-visually-hidden memo-live" aria-live="polite">
      <span key={message.n}>{message.text}</span>
    </p>
  );
}
