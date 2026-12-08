/**
 * 投票中の画面（設計 §4.2・§4.3）。問い・始めた人・型と見え方・候補（単一はラジオ、複数はチェック）・
 * 「入れる」／「入れ直す」・自分の票・進み具合と在席の人・「開票する」。
 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { PollView } from '@tasuki/vote-core';
import { BallotPanel } from '../src/components/BallotPanel';
import {
  ALL_VOTED,
  BALLOT_LEGEND,
  CAST_BUTTON,
  CLOSE_POLL_BUTTON,
  KIND_LABEL,
  RECAST_BUTTON,
  VISIBILITY_LABEL,
  VOTER_DONE,
  VOTER_WAITING,
  VOTERS_LABEL,
  openedByText,
  progressText,
  yourVoteText,
} from '../src/copy';
import { openPoll } from './support/vote-states';

function renderPanel(poll: PollView, over: { canOperate?: boolean; sending?: boolean } = {}) {
  const onCast = vi.fn();
  const onClose = vi.fn();
  render(<BallotPanel poll={poll} you="p1" canOperate={over.canOperate ?? true} sending={over.sending ?? false} onCast={onCast} onClose={onClose} />);
  return { onCast, onClose };
}

describe('投票中の画面', () => {
  it('Given 投票中 / When 見る / Then 問い・始めた人・型と見え方が出る', () => {
    renderPanel(openPoll());
    expect(screen.getByRole('heading', { name: 'お昼は' })).toBeInTheDocument();
    expect(screen.getByText(openedByText('ゆう'))).toBeInTheDocument();
    expect(screen.getByText(KIND_LABEL.single)).toBeInTheDocument();
    expect(screen.getByText(VISIBILITY_LABEL.anonymous)).toBeInTheDocument();
  });

  it('Given 1 つ選ぶ / When 見る / Then 候補はラジオで、fieldset と legend で組む', () => {
    renderPanel(openPoll());
    const group = screen.getByRole('group', { name: BALLOT_LEGEND.single });
    expect(within(group).getAllByRole('radio').map((r) => r.getAttribute('value'))).toEqual(['0', '1', '2']);
    expect(group.tagName).toBe('FIELDSET');
  });

  it('Given 1 つ選ぶ / When 選んで入れる / Then 選んだ添字 1 つを渡す', () => {
    const { onCast } = renderPanel(openPoll());
    expect(screen.getByRole('button', { name: CAST_BUTTON })).toBeDisabled();
    fireEvent.click(screen.getByRole('radio', { name: 'カレー' }));
    fireEvent.click(screen.getByRole('button', { name: CAST_BUTTON }));
    expect(onCast).toHaveBeenCalledWith([1]);
  });

  it('Given いくつでも選ぶ / When 2 つ選んで 1 つ外し、もう 1 つ選んで入れる / Then 昇順の添字を渡す', () => {
    const { onCast } = renderPanel(openPoll({ multiple: true }));
    const group = screen.getByRole('group', { name: BALLOT_LEGEND.multiple });
    expect(within(group).getAllByRole('checkbox')).toHaveLength(3);
    fireEvent.click(screen.getByRole('checkbox', { name: 'パン' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'カレー' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'カレー' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'そば' }));
    fireEvent.click(screen.getByRole('button', { name: CAST_BUTTON }));
    expect(onCast).toHaveBeenCalledWith([0, 2]);
  });

  it('Given 入れた後 / When 見る / Then 自分の票が選ばれた状態で出て、ボタンは「入れ直す」', () => {
    const { onCast } = renderPanel(openPoll({ multiple: true, yourChoices: [0, 2] }));
    expect(screen.getByText(yourVoteText('そば、パン'))).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'そば' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'カレー' })).not.toBeChecked();
    expect(screen.queryByRole('button', { name: CAST_BUTTON })).toBeNull();
    fireEvent.click(screen.getByRole('checkbox', { name: 'パン' }));
    fireEvent.click(screen.getByRole('button', { name: RECAST_BUTTON }));
    expect(onCast).toHaveBeenCalledWith([0]);
  });

  it('Given 投票中 / When 進み具合を見る / Then 「N 人中 M 人」と、在席の人の名前と入れ終えたかを字で出す', () => {
    renderPanel(openPoll());
    expect(screen.getByText(progressText(2, 1))).toBeInTheDocument();
    expect(screen.queryByText(ALL_VOTED)).toBeNull();
    const list = screen.getByRole('list', { name: VOTERS_LABEL });
    const items = within(list).getAllByRole('listitem');
    expect(items[0]).toHaveTextContent('あや');
    expect(items[0]).toHaveTextContent(VOTER_WAITING);
    expect(items[1]).toHaveTextContent('ゆう');
    expect(items[1]).toHaveTextContent(VOTER_DONE);
  });

  it('Given 全員が入れた / When 見る / Then 「全員が入れました」と出る', () => {
    renderPanel(openPoll({ votedCount: 2, voters: [{ id: 'p1', name: 'あや', voted: true }, { id: 'p2', name: 'ゆう', voted: true }] }));
    expect(screen.getByText(ALL_VOTED)).toBeInTheDocument();
  });

  it('Given 投票中 / When 開票する / Then 誰でも押せて、開票を渡す', () => {
    const { onClose } = renderPanel(openPoll());
    fireEvent.click(screen.getByRole('button', { name: CLOSE_POLL_BUTTON }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('Given 送信中 / When 押す / Then 「入れる」も「開票する」も押せない（二重に送らない）', () => {
    const { onCast, onClose } = renderPanel(openPoll({ yourChoices: [0] }), { sending: true });
    expect(screen.getByRole('button', { name: RECAST_BUTTON })).toBeDisabled();
    expect(screen.getByRole('button', { name: CLOSE_POLL_BUTTON })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: RECAST_BUTTON }));
    fireEvent.click(screen.getByRole('button', { name: CLOSE_POLL_BUTTON }));
    expect(onCast).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('Given 切断中 / When 見る / Then 押せない', () => {
    renderPanel(openPoll({ yourChoices: [0] }), { canOperate: false });
    expect(screen.getByRole('button', { name: RECAST_BUTTON })).toBeDisabled();
    expect(screen.getByRole('button', { name: CLOSE_POLL_BUTTON })).toBeDisabled();
  });
});
