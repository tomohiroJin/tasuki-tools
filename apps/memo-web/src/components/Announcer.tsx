/**
 * ほかの人が足した・動かした・並べ直したことの読み上げ（#956・設計 §2 の 14・§9）。
 *
 * 最初の一覧は読まない。続けて届いた分は {@link ANNOUNCE_DELAY_MS} まとめて、件数で読む。自分の分は読まない。
 * 自分の分は**読み上げを出す時に**除く（一覧は返事より先に届くので、届いた時点では自分の id をまだ知らない）。
 * 動かした・並べ直したは、サーバーの知らせ（送り主には届かない）で分かる。一覧の差からは推し量らない（#784）。
 */
import { useEffect, useRef, useState } from 'react';
import type { MemoItem } from '@tasuki/memo-core';
import { addedSince, announcementFor, byOthers, type Happened } from '../view';

export const ANNOUNCE_DELAY_MS = 1_500;

interface Props {
  readonly items: readonly MemoItem[] | null;
  readonly ownIds: ReadonlySet<string>;
  /** 届いた知らせ（番号は増えるだけ） */
  readonly notices: readonly (Happened & { readonly n: number })[];
}

export function Announcer({ items, ownIds, notices }: Props) {
  const seen = useRef<ReadonlySet<string> | null>(null);
  const buffer = useRef<MemoItem[]>([]);
  const happened = useRef<Happened[]>([]);
  const heard = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [message, setMessage] = useState({ n: 0, text: '' });

  /** まとめて読む。待っている間に届いた分は、同じ回に入れる */
  const schedule = (): void => {
    timer.current ??= setTimeout(() => {
      const text = announcementFor(byOthers(buffer.current, ownIds), happened.current);
      buffer.current = [];
      happened.current = [];
      timer.current = null;
      if (text !== '') setMessage(({ n }) => ({ n: n + 1, text }));
    }, ANNOUNCE_DELAY_MS);
  };

  useEffect(() => {
    const fresh = notices.filter((notice) => notice.n > heard.current);
    if (fresh.length === 0) return;
    heard.current = fresh.at(-1)!.n;
    happened.current.push(...fresh);
    schedule();
    // 予約の中身は ref が持つ
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notices]);

  useEffect(() => {
    if (items === null) return;
    const before = seen.current;
    // 見た `id` は忘れない（消した 1 件が戻った時に、足した知らせを読み直さない。`id` は使い回さない）
    seen.current = new Set([...(before ?? []), ...items.map((item) => item.id)]);
    if (before === null) return;
    const fresh = addedSince(before, items);
    if (fresh.length === 0) return;
    buffer.current.push(...fresh);
    schedule();
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
