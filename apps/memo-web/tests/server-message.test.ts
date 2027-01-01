import { describe, expect, it } from 'vitest';
import { parseMemoWebMessage } from '../src/server-message';
import { JOINED, ROSTER_FRAME, ack, item, memoFrame, releasedFrame, topicFrame } from './support/memo-states';

const parse = (msg: unknown) => parseMemoWebMessage(JSON.stringify(msg));

describe('メモの接続が受け取るフレーム', () => {
  it('Given 一覧・返事・参加の応答・名簿 / When 読む / Then 中身を返す', () => {
    expect(parse(memoFrame([item(1)]))).toEqual(memoFrame([item(1)]));
    expect(parse(ack(3, 'MEMO_EMPTY'))).toEqual(ack(3, 'MEMO_EMPTY'));
    expect(parse(ack(4, 'added', 'm-9'))).toEqual(ack(4, 'added', 'm-9'));
    expect(parse(JOINED)).toMatchObject({ type: 'room.joined' });
    expect(parse(ROSTER_FRAME)).toMatchObject({ type: 'roster' });
  });

  it('Given お題のフレーム（全道具へ届く） / When 読む / Then 契約違反にしない（使わないので捨てる種類として返す）', () => {
    expect(parse({ type: 'topic', state: { topic: null, generating: false, degraded: false, aiUnlocked: false } })).toEqual({ type: 'topic', topics: [], stage: null });
  });

  it('Given 一覧と場のお題 / When 読む / Then 話題の id と題、場に出ている話題の id（題の一致）だけを返す', () => {
    const topics = [['t-1', '認証'], ['t-2', '配布']] as const;
    expect(parse(topicFrame(topics, '配布'))).toEqual({
      type: 'topic',
      topics: [{ id: 't-1', title: '認証' }, { id: 't-2', title: '配布' }],
      stage: 't-2',
    });
    expect(parse(topicFrame(topics, '手で決めた題'))).toMatchObject({ stage: null });
    expect(parse(topicFrame(topics))).toMatchObject({ stage: null });
    expect(parse(releasedFrame(2))).toEqual(releasedFrame(2));
  });

  it('Given 契約に合わないフレーム / When 読む / Then null', () => {
    expect(parse({ type: 'memo', state: {} })).toBeNull();
    expect(parse(ack(1, '???'))).toBeNull();
    expect(parseMemoWebMessage('{')).toBeNull();
  });
});
