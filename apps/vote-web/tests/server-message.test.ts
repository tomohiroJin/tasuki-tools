import { describe, expect, it } from 'vitest';
import { parseVoteRoomCall, parseVoteTakeawayReceipt, parseVoteWebMessage } from '../src/server-message';
import { JOINED, NO_POLL, ROSTER_FRAME, closedPoll, namedClosedPoll, openPoll, voteFrame } from './support/vote-states';

const TOPIC_STATE = { topic: null, generating: false, degraded: false, aiUnlocked: false, list: { items: [], nextId: 1 } };

/**
 * 投票の接続へ届くのは、`vote` フレーム・お題の `topic` フレーム・ハブと同じ形の応答である。
 * 見分ける順は `topic` → `vote` → ハブ（`docs/adr/0021` 決定 2 の MUST）。
 *
 * @requirements #573 設計 §5.2（wire）・§5.3（投影）
 */
describe('投票が受け取るフレーム', () => {
  it('Given 投票の無い状態・投票中・開票後のフレーム / When 検める / Then 投票の状態として受け取る', () => {
    for (const poll of [null, openPoll(), closedPoll(), namedClosedPoll()]) {
      const frame = voteFrame(poll);
      expect(parseVoteWebMessage(JSON.stringify(frame))).toEqual(frame);
    }
    expect(parseVoteWebMessage(JSON.stringify({ type: 'vote', state: NO_POLL }))).toEqual({ type: 'vote', state: NO_POLL });
  });

  it('Given お題の状態のフレーム / When 検める / Then お題として受け取る', () => {
    const raw = JSON.stringify({ type: 'topic', state: TOPIC_STATE });
    expect(parseVoteWebMessage(raw)).toEqual({ type: 'topic', state: TOPIC_STATE });
  });

  it('Given 名簿と参加の応答とエラー / When 検める / Then ハブと同じ形で受け取る', () => {
    const hubError = { type: 'error', code: 'ROOM_NOT_FOUND', message: 'ルームが見つかりません' };
    const voteError = { type: 'error', code: 'VOTE_ALREADY_OPEN', message: '投票中です。終えてから始めてください' };
    expect(parseVoteWebMessage(JSON.stringify(ROSTER_FRAME))).toEqual(ROSTER_FRAME);
    expect(parseVoteWebMessage(JSON.stringify(JOINED))).toEqual(JOINED);
    expect(parseVoteWebMessage(JSON.stringify(hubError))).toEqual(hubError);
    expect(parseVoteWebMessage(JSON.stringify(voteError))).toEqual(voteError);
  });

  it('Given どれにも合わないフレーム / When 検める / Then 受け取らない', () => {
    const raws = [
      'not json',
      JSON.stringify({ type: 'vote', state: { you: 'p1' } }),
      JSON.stringify({ type: 'vote', state: { you: 'p1', poll: { ...openPoll(), status: 'bogus' } } }),
      JSON.stringify({ type: 'vote', state: { you: 'p1', poll: { ...openPoll(), visibility: 'secret' } } }),
      JSON.stringify({ type: 'topic', state: { topic: 'broken' } }),
      JSON.stringify({ type: 'unknown' }),
    ];
    expect(raws.map(parseVoteWebMessage)).toEqual([null, null, null, null, null, null]);
  });
});

/** 呼びかけの知らせ（`room.call`・#677）の見分け。同期フックが契約より先に呼ぶ。 */
describe('投票の呼びかけの知らせの見分け', () => {
  it('Given 呼びかけの知らせ / When 見分ける / Then 中身を返す', () => {
    const call = { tool: 'poker', fromParticipantId: 'p2', fromName: 'ゆう' };
    expect(parseVoteRoomCall(JSON.stringify({ type: 'room.call', call }))).toEqual(call);
  });

  it.each([
    ['投票のフレーム', JSON.stringify(voteFrame(null))],
    ['中身が欠けた知らせ', JSON.stringify({ type: 'room.call', call: { tool: 'poker' } })],
    ['壊れた JSON', '{"type":'],
  ])('Given %s / When 見分ける / Then null', (_label, raw) => {
    expect(parseVoteRoomCall(raw)).toBeNull();
  });
});

/** 持ち帰りの受け取り（`takeaway.receipt`・#741）の見分け。同期フックが契約より先に呼ぶ。 */
describe('投票の持ち帰りの受け取りの見分け', () => {
  it('Given 受け取りのフレーム / When 見分ける / Then 枠と結果を返す', () => {
    expect(parseVoteTakeawayReceipt(JSON.stringify({ type: 'takeaway.receipt', slot: 'result', result: 'stored' }))).toMatchObject({
      slot: 'result',
      result: 'stored',
    });
  });

  it.each([
    ['投票のフレーム', JSON.stringify(voteFrame(null))],
    ['結果が無い受け取り', JSON.stringify({ type: 'takeaway.receipt', slot: 'result' })],
    ['壊れた JSON', '{"type":'],
  ])('Given %s / When 見分ける / Then null', (_label, raw) => {
    expect(parseVoteTakeawayReceipt(raw)).toBeNull();
  });
});
