// 台本つきの偽の WebSocket は共有（`@tasuki/test-css/scripted-web-socket`）。ここには、このアプリの固定データだけを残す
import type { MemoItem } from '@tasuki/memo-core';

export { ScriptedWebSocket, latestSocket } from '@tasuki/test-css/scripted-web-socket';

/** 端末に置く復帰の組（玄関と同じ鍵 `tasuki:resume:<コード>`）。 */
export const RESUME = { code: 'R1', participantId: 'p1', resumeToken: 't1', displayName: 'あや' };

export const JOINED = { type: 'room.joined', code: 'R1', participantId: 'p1', resumeToken: 't1' };

/** 名簿のフレーム（あや・ゆうの 2 人が在室） */
export const ROSTER_FRAME = {
  type: 'roster',
  room: {
    code: 'R1',
    participants: [
      { participantId: 'p1', displayName: 'あや', presence: 'online', tools: ['memo'] },
      { participantId: 'p2', displayName: 'ゆう', presence: 'online', tools: ['memo'] },
    ],
  },
};

/** 1 件（既定: ゆうが足した） */
export function item(n: number, over: Partial<MemoItem> = {}): MemoItem {
  return { id: `m-${n}`, keyword: `K${n}`, body: `B${n}`, at: 0, by: 'ゆう', parentId: null, topicId: null, ...over };
}

/** `canUnsort` は、戻せる区切り（true はルーム全体だけ） */
export const memoFrame = (items: readonly MemoItem[], canUnsort: boolean | readonly (string | null)[] = false) => ({
  type: 'memo',
  state: { items, unsortable: typeof canUnsort === 'boolean' ? (canUnsort ? [null] : []) : canUnsort },
});
/** お題のフレーム。`topics` は `[id, 題]` の一覧、`stage` は場に出ている題 */
export const topicFrame = (topics: readonly (readonly [string, string])[], stage: string | null = null) => ({
  type: 'topic',
  state: {
    topic: stage === null ? null : { title: stage, body: '', source: 'manual' },
    generating: false,
    degraded: false,
    aiUnlocked: false,
    list: { items: topics.map(([id, title]) => ({ id, title, votes: null, raised: false })), nextId: 100 },
  },
});
/** 話題が消えて移った件数の知らせ */
export const releasedFrame = (count: number) => ({ type: 'memo.released', count });
/** ほかの人が動かした・並べ直した知らせ */
export const noticeFrame = (name: string, action: 'move' | 'time' | 'keyword' | 'unsort') => ({ type: 'memo.notice', name, action });
/** 編集中の印（自分の分を除いて届く） */
export const editingFrame = (editors: readonly (readonly [string, string])[]) => ({
  type: 'memo.editing',
  editors: editors.map(([id, name]) => ({ id, name })),
});
/** 足せた返事だけが、足した 1 件の id を持つ */
export const ack = (seq: number, outcome: string, id = 'm-1') =>
  outcome === 'added' ? { type: 'memo.ack', seq, outcome, id } : { type: 'memo.ack', seq, outcome };
