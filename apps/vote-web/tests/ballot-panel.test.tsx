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
  BALLOT_LEGEND_SHORT,
  CAST_BUTTON,
  CLOSE_POLL_BUTTON,
  KIND_LABEL,
  RECAST_BUTTON,
  VISIBILITY_LABEL,
  VOTER_DONE,
  VOTER_WAITING,
  VOTERS_LABEL,
  startedByText,
  progressText,
  headcountOf,
  remainingText,
  ROW_CAST,
  ROW_SELECTED,
  DONE_BADGE,
  HINT_PICK,
  HINT_READY,
  HINT_CAST,
  HINT_NOT_SENT,
} from '../src/copy';
import { openPoll } from './support/vote-states';

function renderPanel(poll: PollView, over: { canOperate?: boolean; sending?: boolean } = {}) {
  const onCast = vi.fn();
  const onClose = vi.fn();
  render(<BallotPanel poll={poll} you="p1" canOperate={over.canOperate ?? true} sending={over.sending ?? false} onCast={onCast} onClose={onClose} />);
  return { onCast, onClose };
}

/** 下の操作の帯の「入れました」の札（在席の人の並びにも同じ字があるので、位置で掴む） */
const doneBadge = (): Element | null => document.querySelector('.vote-done');

describe('投票中の画面', () => {
  // 開票の後の脇の末尾（一言と持ち出し・持ち帰りの帯）と同じ高さの見えない場所を、脇の末尾に重ねる（#766 の 9 回目。段階の間の高さが跳ねない）。
  // 見えず・触れず・読み上げず、中のボタンは操作の道（Tab・読み上げの名前）に現れない
  it('Given 投票中 / When 脇の末尾を見る / Then 持ち出しと同じ高さの見えない場所が末尾の中身と同じ格子に重なり、読み上げ・Tab に現れない', () => {
    renderPanel(openPoll());
    const tail = document.querySelector('.vote-side-tail')!;
    const space = tail.querySelector('.vote-export-space')!;
    expect(space.parentElement).toBe(tail);
    expect(tail.querySelector('.vote-side-tail-main')).not.toBeNull();
    expect(space.getAttribute('aria-hidden')).toBe('true');
    expect(space.hasAttribute('inert')).toBe(true);
    // 実物と同じ部品（コピーのボタンと持ち帰りの帯）を描くので、高さが実物と同じだけ折れる
    expect(space.querySelector('.vote-export-actions button')).not.toBeNull();
    expect(screen.queryByRole('button', { name: '持ち帰りに入れる' })).toBeNull();
  });

  it('Given 投票中 / When 見る / Then 問い・始めた人・型と見え方が出る', () => {
    renderPanel(openPoll());
    expect(screen.getByRole('heading', { name: 'お昼は' })).toBeInTheDocument();
    expect(screen.getByText(startedByText('ゆう'))).toBeInTheDocument();
    expect(screen.getByText(KIND_LABEL.single)).toBeInTheDocument();
    expect(screen.getByText(VISIBILITY_LABEL.anonymous)).toBeInTheDocument();
  });

  it('Given 1 つ選ぶ / When 見る / Then 候補はラジオで、群（role=group）の名前が案内の字', () => {
    renderPanel(openPoll());
    const group = screen.getByRole('group', { name: BALLOT_LEGEND.single });
    expect(within(group).getAllByRole('radio').map((r) => r.getAttribute('value'))).toEqual(['0', '1', '2']);
    // legend は下の間を持てないので、fieldset でなく role=group の箱で組む（#765・隣り合う箱の間の検査）。群の名前は同じ
    expect(group).toHaveAttribute('role', 'group');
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

  it('Given 入れた後 / When 見る / Then 自分の票が選ばれた状態で出て、行に「あなたの票」・下に「入れました」の札が出て、押せない「入れ直す」は置かない', () => {
    renderPanel(openPoll({ multiple: true, yourChoices: [0, 2] }));
    expect(screen.getByRole('checkbox', { name: 'そば' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'カレー' })).not.toBeChecked();
    // 状態は字でも示す（色だけに頼らない）。読み上げでは候補の補足（description）になる
    expect(screen.getByRole('checkbox', { name: 'そば' })).toHaveAccessibleDescription(ROW_CAST);
    expect(screen.getByRole('checkbox', { name: 'カレー' })).not.toHaveAccessibleDescription();
    expect(doneBadge()).toHaveTextContent(DONE_BADGE);
    expect(screen.getByRole('status')).toHaveTextContent(HINT_CAST);
    expect(screen.queryByRole('button', { name: CAST_BUTTON })).toBeNull();
    expect(screen.queryByRole('button', { name: RECAST_BUTTON })).toBeNull();
  });

  it('Given 入れた後 / When 選び直す / Then 「入れ直す」と「まだ送っていません」に替わり、押すと新しい選びを渡す。元に戻すと「入れました」へ戻る', () => {
    const { onCast } = renderPanel(openPoll({ multiple: true, yourChoices: [0, 2] }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'パン' }));
    expect(doneBadge()).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent(HINT_NOT_SENT);
    expect(screen.getByRole('checkbox', { name: 'そば' })).toHaveAccessibleDescription(ROW_SELECTED);
    fireEvent.click(screen.getByRole('button', { name: RECAST_BUTTON }));
    expect(onCast).toHaveBeenCalledWith([0]);
    fireEvent.click(screen.getByRole('checkbox', { name: 'パン' }));
    expect(doneBadge()).toHaveTextContent(DONE_BADGE);
  });

  it('Given まだ入れていない / When 選ぶ前・選んだ後 / Then 一言の案内が「候補を押して選びます」から「「入れる」でみんなの票に入ります」へ替わり、選んだ行に「選んだ」', () => {
    renderPanel(openPoll());
    expect(screen.getByRole('status')).toHaveTextContent(HINT_PICK);
    fireEvent.click(screen.getByRole('radio', { name: 'カレー' }));
    expect(screen.getByRole('status')).toHaveTextContent(HINT_READY);
    expect(screen.getByRole('radio', { name: 'カレー' })).toHaveAccessibleDescription(ROW_SELECTED);
    expect(screen.getByRole('radio', { name: 'そば' })).not.toHaveAccessibleDescription();
  });

  it('Given 問いが空でひな形と同じ候補 / When 見る / Then 見出しは「はい／いいえの投票」で、「問いなし」の札を添える', () => {
    renderPanel(openPoll({ question: '', options: ['はい', 'いいえ'] }));
    expect(screen.getByRole('heading', { name: 'はい／いいえの投票' })).toBeInTheDocument();
    expect(screen.getByText('問いなし')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'はい／いいえの投票' })).toBeInTheDocument();
  });

  it('Given いいね／いまいちのひな形と同じ候補 / When 見る / Then 親指の絵を添える（飾りで、候補の名前に混ざらない）', () => {
    const { container } = render(<BallotPanel poll={openPoll({ question: '', options: ['いいね', 'いまいち'] })} you="p1" canOperate sending={false} onCast={vi.fn()} onClose={vi.fn()} />);
    expect(container.querySelectorAll('.vote-thumb')).toHaveLength(2);
    expect(container.querySelectorAll('.vote-thumb--down')).toHaveLength(1);
    expect(screen.getByRole('radio', { name: 'いまいち' })).toBeInTheDocument();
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
    // 選び直さないと「入れ直す」は出ない（入れた票と同じ選びは「入れました」の札）
    fireEvent.click(screen.getByRole('radio', { name: 'カレー' }));
    expect(screen.getByRole('button', { name: RECAST_BUTTON })).toBeDisabled();
    expect(screen.getByRole('button', { name: CLOSE_POLL_BUTTON })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: RECAST_BUTTON }));
    fireEvent.click(screen.getByRole('button', { name: CLOSE_POLL_BUTTON }));
    expect(onCast).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('Given 切断中 / When 見る / Then 押せない', () => {
    renderPanel(openPoll({ yourChoices: [0] }), { canOperate: false });
    fireEvent.click(screen.getByRole('radio', { name: 'カレー' }));
    expect(screen.getByRole('button', { name: RECAST_BUTTON })).toBeDisabled();
    expect(screen.getByRole('button', { name: CLOSE_POLL_BUTTON })).toBeDisabled();
  });
});

describe('「入れました」の札へのフォーカス（#423）', () => {
  it.each([
    ['見えている', { top: 300, bottom: 340 }, true],
    ['画面の外', { top: 900, bottom: 940 }, false],
  ])('Given 札が%s / When 入れた返事が来る / Then preventScroll は %o', (_where, rect, preventScroll) => {
    const props = { you: 'p1', canOperate: true, sending: false, onCast: vi.fn(), onClose: vi.fn() };
    const { rerender } = render(<BallotPanel poll={openPoll()} {...props} />);
    fireEvent.click(screen.getByRole('radio', { name: 'そば' }));
    fireEvent.click(screen.getByRole('button', { name: CAST_BUTTON }));
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(rect as DOMRect);
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    try {
      rerender(<BallotPanel poll={openPoll({ yourChoices: [0] })} {...props} />);
      expect(focus).toHaveBeenCalledWith({ preventScroll });
    } finally {
      vi.restoreAllMocks();
    }
  });
});

describe('投票中の脇の人数（階層・#765 のレビュー）', () => {
  it('Given 投票中 / When 脇の人数を見る / Then 入れた人数を大きな数字で、総数を小さく添える（飾り）。読み上げの文は見えない字で別に置く', () => {
    const { container } = render(<BallotPanel poll={openPoll()} you="p1" canOperate sending={false} onCast={vi.fn()} onClose={vi.fn()} />);
    expect(container.querySelector('.vote-people-n')).toHaveTextContent('1');
    expect(container.querySelector('.vote-people-of')).toHaveTextContent(headcountOf(2));
    expect(container.querySelector('.vote-people')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByText(progressText(2, 1))).toHaveClass('ui-visually-hidden');
  });

  it('Given まだ入れていない人がいる / When 脇を見る / Then 「あと N 人」は人数と同じ行に添え（飾り）、読み上げ用の見えない字で別に置く。全員が入れたら出さない', () => {
    const { container, rerender } = render(<BallotPanel poll={openPoll()} you="p1" canOperate sending={false} onCast={vi.fn()} onClose={vi.fn()} />);
    expect(container.querySelector('.vote-people .vote-people-note')).toHaveTextContent(remainingText(1));
    const spoken = screen.getAllByText(remainingText(1)).filter((el) => el.classList.contains('ui-visually-hidden'));
    expect(spoken).toHaveLength(1);
    rerender(<BallotPanel poll={openPoll({ votedCount: 2 })} you="p1" canOperate sending={false} onCast={vi.fn()} onClose={vi.fn()} />);
    expect(container.querySelector('.vote-people-note')).toBeNull();
    expect(screen.getByText(ALL_VOTED)).toBeInTheDocument();
  });

  it('Given 投票中 / When 候補の群の見出しを見る / Then 見える見出しは短い字（飾り）、読み上げの群の名前は案内の全文。いくつでも選ぶも同じ', () => {
    const { container } = render(<BallotPanel poll={openPoll()} you="p1" canOperate sending={false} onCast={vi.fn()} onClose={vi.fn()} />);
    const legend = container.querySelector('.vote-pick > .vote-legend');
    expect(legend).toHaveTextContent(BALLOT_LEGEND_SHORT.single);
    expect(legend).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByRole('group', { name: BALLOT_LEGEND.single })).toBeInTheDocument();
  });

  it('Given いくつでも選ぶ投票 / When 候補の群の見出しを見る / Then 短い字も 1 行に収まる長さ（9 字以内）で、群の名前は全文', () => {
    const { container } = render(<BallotPanel poll={openPoll({ multiple: true })} you="p1" canOperate sending={false} onCast={vi.fn()} onClose={vi.fn()} />);
    expect(container.querySelector('.vote-pick > .vote-legend')).toHaveTextContent(BALLOT_LEGEND_SHORT.multiple);
    expect(screen.getByRole('group', { name: BALLOT_LEGEND.multiple })).toBeInTheDocument();
    for (const text of Object.values(BALLOT_LEGEND_SHORT)) expect(text.length).toBeLessThanOrEqual(9);
  });
});

describe('入れた後のフォーカス（#765 の 2 回目）', () => {
  const props = { you: 'p1', canOperate: true, sending: false, onCast: vi.fn(), onClose: vi.fn() };

  it('Given 「入れる」を押した / When 返事が来てボタンが札に替わる / Then フォーカスは「入れました」の札へ移る（body に落ちない）', () => {
    const { rerender } = render(<BallotPanel poll={openPoll()} {...props} />);
    fireEvent.click(screen.getByRole('radio', { name: 'カレー' }));
    fireEvent.click(screen.getByRole('button', { name: CAST_BUTTON }));
    rerender(<BallotPanel poll={openPoll({ yourChoices: [1] })} {...props} />);
    expect(doneBadge()).toHaveFocus();
  });

  it('Given 入れ済みの投票を開いた / When 見る / Then フォーカスを奪わない（押した直後だけ移す）', () => {
    render(<BallotPanel poll={openPoll({ yourChoices: [1] })} {...props} />);
    expect(doneBadge()).not.toBeNull();
    expect(doneBadge()).not.toHaveFocus();
  });
});
