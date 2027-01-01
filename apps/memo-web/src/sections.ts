/**
 * 一覧の話題ごとの区切り（#956・PR 4・設計 §10・純粋）。
 *
 * 区切りは並びを分けず、1 件の `topicId` で決まる。**足す先の区切り（場に出ている話題。無ければルーム全体）をいつもいちばん下に置く**
 * （ほかの人の足した分を、末尾を見ている人が追える）。ほかはお題の一覧の順、その次にルーム全体。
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
  const lost = items.filter(orphan);
  const grouped = [...new Set(lost.map((item) => item.topicId))].flatMap((key) => lost.filter((item) => item.topicId === key));
  return [...items.filter((item) => !orphan(item)), ...grouped.map((item) => ({ ...item, topicId: null }))];
}

export interface Section {
  /** 話題の `id`。null はルーム全体 */
  readonly key: string | null;
  /** 話題の題。ルーム全体は null */
  readonly title: string | null;
  readonly items: readonly MemoItem[];
  /** 場に出ている話題の区切り（いちばん下） */
  readonly staged?: true;
}

/**
 * 見せる区切り。見せる話題は、メモのある話題と、場に出ている話題（`stage`）だけ。ルーム全体は 1 件以上ある時に見せる。
 * **話題の区切りが 1 つも無ければ、ルーム全体の 1 つだけを返す**（呼ぶ側は見出しを出さない）。`items` は {@link placed} を通したもの
 */
export function sectionsOf(items: readonly MemoItem[], topics: readonly Topic[], stage: string | null): readonly Section[] {
  const under = (key: string | null): MemoItem[] => items.filter((item) => item.topicId === key);
  const named = topics.flatMap((topic): Section[] => {
    const own = under(topic.id);
    const section = { key: topic.id, title: topic.title, items: own };
    if (topic.id === stage) return [{ ...section, staged: true }];
    return own.length > 0 ? [section] : [];
  });
  const room = { key: null, title: null, items: under(null) };
  if (named.length === 0) return [room];
  return [
    ...named.filter((section) => section.staged !== true),
    ...(room.items.length > 0 ? [room] : []),
    ...named.filter((section) => section.staged === true),
  ];
}

/** 帯の移り先の順。見出しの出ない空のルーム全体も、置き場所（場の話題の区切りの上）のまま入れる */
export function orderOf(sections: readonly Section[]): readonly (string | null)[] {
  const keys = sections.map((section) => section.key);
  if (keys.includes(null)) return keys;
  const at = sections.at(-1)?.staged === true ? keys.length - 1 : keys.length;
  return [...keys.slice(0, at), null, ...keys.slice(at)];
}
