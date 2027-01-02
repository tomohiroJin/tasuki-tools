// 台本つきの偽の WebSocket は共有（`@tasuki/test-css/scripted-web-socket`）。ここには、このアプリの固定データだけを残す
import type { PollView, VoteView } from '@tasuki/vote-core';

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
      { participantId: 'p1', displayName: 'あや', presence: 'online', tools: ['vote'] },
      { participantId: 'p2', displayName: 'ゆう', presence: 'online', tools: ['vote'] },
    ],
  },
};

/** 投票の無い自分の見え方 */
export const NO_POLL: VoteView = { you: 'p1', poll: null };

/**
 * 投票中の見え方（既定: ゆうの問い「お昼は」・候補 3 つ・1 つ選ぶ・匿名・あやは未投票・ゆうは入れ終えた）。
 * サーバーの投影と同じく、`result` のキーは作らない。
 */
export function openPoll(over: Partial<PollView> = {}): PollView {
  return {
    seq: 1,
    question: 'お昼は',
    options: ['そば', 'カレー', 'パン'],
    multiple: false,
    visibility: 'anonymous',
    openedByName: 'ゆう',
    status: 'open',
    voters: [
      { id: 'p1', name: 'あや', voted: false },
      { id: 'p2', name: 'ゆう', voted: true },
    ],
    votedCount: 1,
    voterCount: 2,
    yourChoices: null,
    ...over,
  };
}

/** 全員が入れた投票中の見え方（開票の確かめが出ない。#974） */
export function allVotedPoll(over: Partial<PollView> = {}): PollView {
  return openPoll({
    voters: [
      { id: 'p1', name: 'あや', voted: true },
      { id: 'p2', name: 'ゆう', voted: true },
    ],
    votedCount: 2,
    yourChoices: [0],
    ...over,
  });
}

/** 開票した見え方（既定: 匿名・そば 1・カレー 1・パン 0・入れた人 2） */
export function closedPoll(over: Partial<PollView> = {}): PollView {
  return {
    ...openPoll(),
    status: 'closed',
    voters: [
      { id: 'p1', name: 'あや', voted: true },
      { id: 'p2', name: 'ゆう', voted: true },
    ],
    votedCount: 2,
    yourChoices: [0],
    result: { ballots: 2, tallies: [{ count: 1 }, { count: 1 }, { count: 0 }] },
    ...over,
  };
}

/** 記名で開票した見え方（そば: あや・ゆう〔2〕、カレー: ゆう〔1〕、パン 0。いくつでも選ぶ） */
export function namedClosedPoll(): PollView {
  return closedPoll({
    multiple: true,
    visibility: 'named',
    yourChoices: [0],
    result: {
      ballots: 2,
      tallies: [
        { count: 2, names: ['あや', 'ゆう'] },
        { count: 1, names: ['ゆう'] },
        { count: 0, names: [] },
      ],
    },
  });
}

export function voteFrame(poll: PollView | null, you = 'p1'): { type: 'vote'; state: VoteView } {
  return { type: 'vote', state: { you, poll } };
}
