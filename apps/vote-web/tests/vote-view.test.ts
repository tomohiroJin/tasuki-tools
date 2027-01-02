import { describe, expect, it } from 'vitest';
import { allVoted, castStatus, choicesText, closedAnnouncement, isClosed, pollHeading, progressAnnouncement, rowState, sharePercent, topIndexes, uncastSelection } from '../src/vote-view';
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

describe('見出し（#765: 問い無しでも見出しを作る）', () => {
  it('Given 問いがある / When 見出しにする / Then 問いのまま（問いなしの印は付けない）', () => {
    expect(pollHeading(openPoll())).toEqual({ text: 'お昼は', questionless: false });
  });

  it('Given 問いが無く、候補がひな形と同じ / When 見出しにする / Then 「◯◯の投票」にして問いなしの印を付ける', () => {
    expect(pollHeading(openPoll({ question: '', options: ['はい', 'いいえ'] }))).toEqual({ text: 'はい／いいえの投票', questionless: true });
    expect(pollHeading(openPoll({ question: '', options: ['1', '2', '3', '4', '5'] })).text).toBe('1〜5の投票');
  });

  it('Given 問いが無く、候補がひな形と違う（順や数が違う・書き換えた） / When 見出しにする / Then 始めた人の名前で作る（空の見出しは作らない）', () => {
    expect(pollHeading(openPoll({ question: '', options: ['いいえ', 'はい'], openedByName: 'ゆう' }))).toEqual({ text: 'ゆうさんの投票', questionless: true });
    expect(pollHeading(openPoll({ question: '', options: ['はい', 'いいえ', 'たぶん'], openedByName: 'ゆう' })).text).toBe('ゆうさんの投票');
  });
});

describe('候補の行の状態（色だけに頼らない・#765）', () => {
  it('Given 選びと自分の票 / When 行の状態を見る / Then 送った票と同じ選びなら cast、違う・まだなら selected、選んでいなければ none', () => {
    expect(rowState(0, [0], [0])).toBe('cast');
    expect(rowState(0, [0], null)).toBe('selected');
    expect(rowState(0, [0], [1])).toBe('selected');
    expect(rowState(1, [0], [0])).toBe('none');
    expect(rowState(0, [], null)).toBe('none');
    // いくつでも選ぶ: 送った票は {0,1}・いま {0,1,2} を選んだ → 全部まだ送っていない
    expect(rowState(0, [0, 1, 2], [0, 1])).toBe('selected');
    expect(rowState(1, [0, 1], [0, 1])).toBe('cast');
  });

  it('Given 選びと自分の票 / When 送る側の状態を見る / Then 選ばず(pick)・選んだ(ready)・送った(cast)・選び直した(changed)', () => {
    expect(castStatus([], null)).toBe('pick');
    expect(castStatus([1], null)).toBe('ready');
    expect(castStatus([1], [1])).toBe('cast');
    expect(castStatus([0, 1], [1, 0].sort())).toBe('cast');
    expect(castStatus([2], [1])).toBe('changed');
    // 送った後に選びを空にした（チェックを全部外した）: 送れない。選び直しの途中
    expect(castStatus([], [1])).toBe('changed');
  });
});

describe('まだ票になっていない選び（#974）', () => {
  it.each([
    ['1 つ選ぶ・まだ入れていない', [1], null, 'first'],
    ['いくつでも・まだ入れていない', [0, 2], null, 'first'],
    ['持ち票・まだ入れていない', [0, 0], null, 'first'],
    ['1 つ選ぶ・入れた後に選び直した', [1], [0], 'changed'],
    ['いくつでも・入れた後に 1 つ外した', [0], [0, 2], 'changed'],
    ['持ち票・入れた後に同じ候補の数を変えた', [0, 1, 1], [0, 0, 1], 'changed'],
    ['入れた票と同じ', [0, 2], [2, 0], null],
    ['持ち票で入れた票と同じ', [0, 0, 1], [0, 0, 1], null],
    ['何も選んでいない', [], null, null],
    ['入れた後に全部戻した（持ち票の 0 票）', [], [0, 0], null],
  ])('Given %s / When 判定する / Then %j と %j は %s', (_name, selected, yourChoices, expected) => {
    expect(uncastSelection(selected, yourChoices)).toBe(expected);
  });
});
