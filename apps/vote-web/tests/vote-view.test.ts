import { describe, expect, it } from 'vitest';
import { allVoted, choicesText, closedAnnouncement, isClosed, progressAnnouncement, sharePercent, topIndexes } from '../src/vote-view';
import { closedPoll, namedClosedPoll, openPoll } from './support/vote-states';

/**
 * 画面の見せ方の純粋な判断（設計 §4.3・§4.4）。
 */
describe('最多の印', () => {
  it('Given 1 つだけ多い / When 最多を探す / Then その 1 つ', () => {
    expect(topIndexes([{ count: 1 }, { count: 3 }, { count: 2 }])).toEqual([1]);
  });

  it('Given 同数の最多 / When 最多を探す / Then 全部に付ける', () => {
    expect(topIndexes([{ count: 2 }, { count: 0 }, { count: 2 }])).toEqual([0, 2]);
  });

  it('Given 全部 0 票 / When 最多を探す / Then どれにも付けない', () => {
    expect(topIndexes([{ count: 0 }, { count: 0 }])).toEqual([]);
  });
});

describe('横棒の長さ', () => {
  it('Given 票数と入れた人の数 / When 割合にする / Then 0〜100 の整数（入れた人が 0 なら 0）', () => {
    expect(sharePercent(1, 3)).toBe(33);
    expect(sharePercent(2, 2)).toBe(100);
    expect(sharePercent(0, 0)).toBe(0);
  });
});

describe('開票したか', () => {
  it('Given 投票中・開票後 / When 見る / Then 開票後で結果を持つときだけ真', () => {
    expect(isClosed(openPoll())).toBe(false);
    expect(isClosed(closedPoll())).toBe(true);
  });

  it('Given 投票中なのに結果が載っている（サーバーの誤り） / When 見る / Then 開票していないものとして扱う', () => {
    expect(isClosed(openPoll({ result: { ballots: 1, tallies: [{ count: 1 }, { count: 0 }, { count: 0 }] } }))).toBe(false);
  });
});

describe('進み具合', () => {
  it('Given 全員が入れた / When 見る / Then 真。在席が 0 人なら偽', () => {
    expect(allVoted(openPoll())).toBe(false);
    expect(allVoted(openPoll({ votedCount: 2 }))).toBe(true);
    expect(allVoted(openPoll({ voters: [], voterCount: 0, votedCount: 0 }))).toBe(false);
  });

  it('Given 投票中 / When 読み上げの文にする / Then 「N 人中 M 人」、全員なら「全員が入れました」を足す', () => {
    expect(progressAnnouncement(openPoll())).toBe('2 人中 1 人が入れました');
    expect(progressAnnouncement(openPoll({ votedCount: 2 }))).toBe('2 人中 2 人が入れました。全員が入れました');
  });
});

describe('開票の読み上げ', () => {
  it('Given 最多が 1 つ / When 読み上げの文にする / Then 最多の候補と票数', () => {
    expect(closedAnnouncement(namedClosedPoll())).toBe('開票しました。最多は そば（2 票）');
  });

  it('Given 同数の最多 / When 読み上げの文にする / Then 全部を並べる', () => {
    expect(closedAnnouncement(closedPoll())).toBe('開票しました。最多は そば、カレー（1 票）');
  });

  it('Given 0 票 / When 読み上げの文にする / Then 入れた人がいないと伝える', () => {
    const poll = closedPoll({ result: { ballots: 0, tallies: [{ count: 0 }, { count: 0 }, { count: 0 }] } });
    expect(closedAnnouncement(poll)).toBe('開票しました。入れた人はいません');
  });
});

describe('自分の票の字', () => {
  it('Given 選んだ添字 / When 字にする / Then 候補の名前を並べる', () => {
    expect(choicesText(['そば', 'カレー', 'パン'], [0, 2])).toBe('そば、パン');
  });
});
