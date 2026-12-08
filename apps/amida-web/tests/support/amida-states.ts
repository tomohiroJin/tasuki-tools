// 台本つきの偽の WebSocket は共有（`@tasuki/test-css/scripted-web-socket`）。ここには、このアプリの固定データだけを残す
import type { ResultView, RoundView } from '@tasuki/amida-core';

export { ScriptedWebSocket, latestSocket } from '@tasuki/test-css/scripted-web-socket';

/** 端末に置く復帰の組（玄関と同じ鍵 `tasuki:resume:<コード>`）。 */
export const RESUME = { code: 'R1', participantId: 'p1', resumeToken: 't1', displayName: 'あや' };

export const JOINED = { type: 'room.joined', code: 'R1', participantId: 'p1', resumeToken: 't1' };

export const AYA = { id: 'p1', name: 'あや' };
export const YUU = { id: 'p2', name: 'ゆう' };
export const KEN = { id: 'p3', name: 'けん' };

export const ROSTER_FRAME = {
  type: 'roster',
  room: {
    code: 'R1',
    participants: [
      { participantId: 'p1', displayName: 'あや', presence: 'online', tools: ['amida'] },
      { participantId: 'p2', displayName: 'ゆう', presence: 'online', tools: ['amida'] },
    ],
  },
};

/** 選ぶ段の回（既定: あやが始め、あや・ゆうに 4 列。伏せている。あやが 0 列目を持つ） */
export function pickingRound(over: Partial<RoundView> = {}): RoundView {
  return {
    seq: 1,
    phase: 'picking',
    hidden: true,
    lineCount: 4,
    quota: 2,
    members: [AYA, YUU],
    lines: [{ owner: 'p1' }, { owner: null }, { owner: 'p2' }, { owner: null }],
    startedBy: AYA,
    // 横線は選ぶ段から配る（#764）。4 列で、段 0 に 0-1 と 2-3
    ladder: {
      rungs: [
        { row: 0, left: 0 },
        { row: 0, left: 2 },
      ],
      rows: 1,
    },
    ...over,
  };
}

/**
 * 開いた回（既定: 3 列・行き先は 朝会・レビュー・当番なし。列 → 行き先は [2, 0, 1]）。
 * 横線は amida-core の `trace` で [2, 0, 1] になる組（段 0 で 0-1、段 1 で 1-2）。
 * 列 0 = あや → 行き先 2（当番なし）、列 1 = ゆう → 行き先 0（朝会）、列 2 = けん → 行き先 1（レビュー）
 */
export function revealedRound(over: Partial<RoundView> = {}, result: Partial<ResultView> = {}): RoundView {
  return {
    seq: 2,
    phase: 'revealed',
    hidden: true,
    lineCount: 3,
    quota: 1,
    members: [AYA, YUU, KEN],
    lines: [{ owner: 'p1' }, { owner: 'p2' }, { owner: 'p3' }],
    startedBy: AYA,
    destinations: ['朝会', 'レビュー', null],
    ladder: {
      rungs: [
        { row: 0, left: 0 },
        { row: 1, left: 1 },
      ],
      rows: 2,
    },
    result: {
      permutation: [2, 0, 1],
      // 下の位置 → 行き先は恒等（τ）。列 → 行き先は横線をたどった [2, 0, 1] のまま
      slots: [0, 1, 2],
      owners: ['p2', 'p3', 'p1'],
      drawnOwners: ['p2', 'p3', 'p1'],
      durationMs: 2600,
      elapsedMs: 0,
      ...result,
    },
    ...over,
  };
}

export function amidaFrame(round: RoundView | null, present = [AYA, YUU]) {
  return { type: 'amida', round, present };
}
