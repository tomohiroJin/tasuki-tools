/**
 * 一覧の話題ごとの区切り（#956・PR 4・設計 §10・純粋）。
 *
 * 区切りは並びを分けず、1 件の `topicId` で決まる。区切りの順はお題の一覧の順で、最後がルーム全体。
 */
import type { MemoItem } from '@tasuki/memo-core';

export interface Topic {
  readonly id: string;
  readonly title: string;
}

/**
 * 手元のお題の一覧に無い話題の 1 件は、ルーム全体の末尾に置く（フレームの順の入れ替わり。**画面から直しは送らない**）。
 * 末尾に置くのは、サーバーが話題の消えた分を移した後の並びと同じにするため。無ければ同じ参照
 */
export function placed(items: readonly MemoItem[], topics: readonly Topic[]): readonly MemoItem[] {
  const live = new Set(topics.map((topic) => topic.id));
  const orphan = (item: MemoItem): boolean => item.topicId !== null && !live.has(item.topicId);
  if (!items.some(orphan)) return items;
  return [...items.filter((item) => !orphan(item)), ...items.filter(orphan).map((item) => ({ ...item, topicId: null }))];
}

export interface Section {
  /** 話題の `id`。null はルーム全体 */
  readonly key: string | null;
  /** 話題の題。ルーム全体は null */
  readonly title: string | null;
  readonly items: readonly MemoItem[];
}

/**
 * 見せる区切り。見せる話題は、メモのある話題と、場に出ている話題（`stage`）だけ。ルーム全体は 1 件以上ある時に最後に置く。
 * **話題の区切りが 1 つも無ければ、ルーム全体の 1 つだけを返す**（呼ぶ側は見出しを出さない）。`items` は {@link placed} を通したもの
 */
export function sectionsOf(items: readonly MemoItem[], topics: readonly Topic[], stage: string | null): readonly Section[] {
  const under = (key: string | null): MemoItem[] => items.filter((item) => item.topicId === key);
  const named = topics.flatMap((topic) => {
    const own = under(topic.id);
    return own.length > 0 || topic.id === stage ? [{ key: topic.id, title: topic.title, items: own }] : [];
  });
  const room = { key: null, title: null, items: under(null) };
  return named.length === 0 || room.items.length > 0 ? [...named, room] : named;
}
