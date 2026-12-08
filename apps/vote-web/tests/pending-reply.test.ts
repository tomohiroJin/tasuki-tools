/**
 * 送ったコマンドの返事か（#573 の /code-review）。
 * 名簿の変化や他の人の操作でも `vote` フレームは届くので、「送信中」を下ろすのは、そのフレームが自分のコマンドの結果を映したときだけにする。
 */
import { describe, expect, it } from 'vitest';
import { isReplyTo, pendingFor } from '../src/pending-reply';
import { closedPoll, openPoll } from './support/vote-states';

describe('isReplyTo', () => {
  describe('始める（vote.open）', () => {
    it('Given 投票が無いときに送った / When 投票の無いままのフレーム / Then 返事でない', () => {
      expect(isReplyTo(pendingFor({ command: 'open' }, null), null)).toBe(false);
    });
    it('Given 投票が無いときに送った / When 新しい投票のフレーム / Then 返事', () => {
      expect(isReplyTo(pendingFor({ command: 'open' }, null), openPoll({ seq: 1 }))).toBe(true);
    });
    it('Given 開票後の結果を見ていて送った / When 同じ結果のままのフレーム / Then 返事でない', () => {
      const pending = pendingFor({ command: 'open' }, closedPoll({ seq: 3 }));
      expect(isReplyTo(pending, closedPoll({ seq: 3 }))).toBe(false);
    });
    it('Given 開票後の結果を見ていて送った / When seq の進んだ投票のフレーム / Then 返事', () => {
      const pending = pendingFor({ command: 'open' }, closedPoll({ seq: 3 }));
      expect(isReplyTo(pending, openPoll({ seq: 4 }))).toBe(true);
    });
  });

  describe('入れる（vote.cast）', () => {
    const pending = pendingFor({ command: 'cast', seq: 1, choices: [2, 0] }, openPoll({ seq: 1 }));
    it('Given 送った / When 自分の票がまだ無いフレーム / Then 返事でない', () => {
      expect(isReplyTo(pending, openPoll({ seq: 1, yourChoices: null, votedCount: 2 }))).toBe(false);
    });
    it('Given 送った / When 前の票のままのフレーム / Then 返事でない', () => {
      expect(isReplyTo(pending, openPoll({ seq: 1, yourChoices: [1] }))).toBe(false);
    });
    it('Given 送った / When 送った票（昇順に揃えた形）が載ったフレーム / Then 返事', () => {
      expect(isReplyTo(pending, openPoll({ seq: 1, yourChoices: [0, 2] }))).toBe(true);
    });
    it('Given 送った / When 先に開票されたフレーム / Then 返事（もう入れられない）', () => {
      expect(isReplyTo(pending, closedPoll({ seq: 1 }))).toBe(true);
    });
    it('Given 送った / When 別の投票（seq が違う）のフレーム / Then 返事（古い投票への票は無視される）', () => {
      expect(isReplyTo(pending, openPoll({ seq: 2 }))).toBe(true);
    });
    it('Given 送った / When 投票の無いフレーム / Then 返事', () => {
      expect(isReplyTo(pending, null)).toBe(true);
    });
  });

  describe('開票する（vote.close）', () => {
    const pending = pendingFor({ command: 'close', seq: 1 }, openPoll({ seq: 1 }));
    it('Given 送った / When 投票中のままのフレーム / Then 返事でない', () => {
      expect(isReplyTo(pending, openPoll({ seq: 1, votedCount: 2 }))).toBe(false);
    });
    it('Given 送った / When 開票されたフレーム / Then 返事', () => {
      expect(isReplyTo(pending, closedPoll({ seq: 1 }))).toBe(true);
    });
    it('Given 送った / When 別の投票のフレーム / Then 返事', () => {
      expect(isReplyTo(pending, openPoll({ seq: 2 }))).toBe(true);
    });
  });
});
