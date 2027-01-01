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
  return { id: `m-${n}`, keyword: `K${n}`, body: `B${n}`, at: 0, by: 'ゆう', parentId: null, ...over };
}

export const memoFrame = (items: readonly MemoItem[], canUnsort = false) => ({ type: 'memo', state: { items, canUnsort } });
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
