/**
 * 開票後の画面（設計 §4.4・§4.5）。候補の順に票数と横棒（数と字でも読める）・最多の印（同数は全部・0 票は付けない）・
 * 記名なら名前・入れた人の数・「Markdown でコピー」・持ち帰り・「新しく始める」。
 */
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { resultMarkdown, type PollView } from '@tasuki/vote-core';
import type { TakeawayPort } from '@tasuki/web-kit/room';
import { ResultPanel } from '../src/components/ResultPanel';
import { ALL_VOTED_CLOSED, COUNT_UNIT, MD_COPY_BUTTON, MD_COPY_DONE, NEW_POLL_BUTTON, NOT_CAST_BY_YOU, RESULT_LABEL, ROW_CAST, TOP_MARK, ballotsText, countText, headcountOf, namesText, notVotedText } from '../src/copy';
import { closedPoll, namedClosedPoll } from './support/vote-states';
import { MD_COPY_MANUAL_FIELD } from '../src/copy';

afterEach(() => {
  vi.unstubAllGlobals();
});

function renderPanel(poll: PollView, over: { takeaway?: TakeawayPort } = {}) {
  const onNew = vi.fn();
  render(<ResultPanel poll={poll} you="p1" onNew={onNew} takeaway={over.takeaway} />);
  return { onNew };
}

const rows = () => within(screen.getByRole('list', { name: RESULT_LABEL })).getAllByRole('listitem');

describe('開票後の画面', () => {
  it('Given 匿名の結果 / When 見る / Then 候補の順に票数を字で出し、名前は出さない', () => {
    renderPanel(closedPoll());
    const items = rows();
    expect(items.map((li) => li.textContent)).toEqual([
      expect.stringContaining('そば'),
      expect.stringContaining('カレー'),
      expect.stringContaining('パン'),
    ]);
    expect(items[0]).toHaveTextContent(countText(1));
    expect(items[2]).toHaveTextContent(countText(0));
    expect(screen.getByText(ballotsText(2))).toBeInTheDocument();
    expect(screen.queryByText(/あや/)).toBeNull();
  });

  it('Given 同数の最多 / When 見る / Then 両方に最多の印を字で付け、0 票には付けない', () => {
    renderPanel(closedPoll());
    const items = rows();
    expect(items[0]).toHaveTextContent(TOP_MARK);
    expect(items[1]).toHaveTextContent(TOP_MARK);
    expect(items[2]).not.toHaveTextContent(TOP_MARK);
  });

  it('Given 全部 0 票 / When 見る / Then どれにも最多の印を付けない', () => {
    renderPanel(closedPoll({ result: { ballots: 0, tallies: [{ count: 0 }, { count: 0 }, { count: 0 }] } }));
    for (const item of rows()) expect(item).not.toHaveTextContent(TOP_MARK);
  });

  it('Given 記名の結果 / When 見る / Then 候補ごとに入れた人の名前を出し、最多は 1 つだけ', () => {
    renderPanel(namedClosedPoll());
    const items = rows();
    expect(items[0]).toHaveTextContent(namesText('あや、ゆう'));
    expect(items[1]).toHaveTextContent(namesText('ゆう'));
    expect(items[0]).toHaveTextContent(TOP_MARK);
    expect(items[1]).not.toHaveTextContent(TOP_MARK);
  });

  it('Given 結果 / When 横棒を見る / Then 長さは割合で、読み上げからは外す（数と字が正本）', () => {
    renderPanel(namedClosedPoll());
    const bars = document.querySelectorAll('.vote-bar');
    expect(bars).toHaveLength(3);
    expect([...bars].map((bar) => (bar as HTMLElement).style.getPropertyValue('--vote-share'))).toEqual(['100%', '50%', '0%']);
    for (const bar of bars) expect(bar).toHaveAttribute('aria-hidden', 'true');
  });

  it('Given 結果 / When Markdown でコピーを押す / Then resultMarkdown の文をコピーし、知らせる', async () => {
    const writeText = vi.fn((_text: string) => Promise.resolve());
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    renderPanel(namedClosedPoll());
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: MD_COPY_BUTTON }));
    });
    expect(writeText).toHaveBeenCalledWith(resultMarkdown({ you: 'p1', poll: namedClosedPoll() }));
    expect(screen.getByText(MD_COPY_DONE)).toBeInTheDocument();
  });

  it('Given 結果 / When 新しく始めるを押す / Then 始める形へ移す', () => {
    const { onNew } = renderPanel(closedPoll());
    fireEvent.click(screen.getByRole('button', { name: NEW_POLL_BUTTON }));
    expect(onNew).toHaveBeenCalledTimes(1);
  });

  it('Given 口を渡さない / When 見る / Then 持ち帰りに入れるは描かない', () => {
    renderPanel(closedPoll());
    expect(screen.queryByRole('button', { name: '持ち帰りに入れる' })).toBeNull();
  });
});

describe('開票後の画面（入れなかった本人への一言・#423）', () => {
  const side = (): HTMLElement => document.querySelector<HTMLElement>('.vote-side')!;
  it.each([
    ['1 つ選ぶ', {}],
    ['いくつでも選ぶ', { multiple: true }],
    ['持ち票', { dots: 3 }],
  ])('Given %s で自分の票が無い / When 見る / Then 入れた人の欄に「あなたは入れていません」', (_kind, over) => {
    renderPanel(closedPoll({ ...over, yourChoices: null }));
    expect(within(side()).getByText(NOT_CAST_BY_YOU)).toBeInTheDocument();
    expect(NOT_CAST_BY_YOU).toBe('あなたは入れていません');
  });

  it('Given 全員が入れて開票した後に来た人 / When 見る / Then 「あなたは入れていません」は出さない（「全員が入れて開票しました」と食い違う）', () => {
    render(<ResultPanel poll={closedPoll({ yourChoices: null })} you="p9" onNew={vi.fn()} />);
    expect(within(side()).getByText(ALL_VOTED_CLOSED)).toBeInTheDocument();
    expect(screen.queryByText(NOT_CAST_BY_YOU)).toBeNull();
  });

  it('Given 自分の票がある / When 見る / Then その一言は出さない', () => {
    renderPanel(closedPoll({ yourChoices: [1] }));
    expect(screen.queryByText(NOT_CAST_BY_YOU)).toBeNull();
  });
});

describe('開票後の画面（自分の票の印・#765）', () => {
  it('Given 自分が入れた候補 / When 見る / Then その行にだけ「あなたの票」を字で付ける', () => {
    renderPanel(closedPoll({ yourChoices: [1] }));
    const items = rows();
    expect(items[0]).not.toHaveTextContent(ROW_CAST);
    expect(items[1]).toHaveTextContent(ROW_CAST);
    expect(items[2]).not.toHaveTextContent(ROW_CAST);
  });
});

describe('開票後の画面（高さと階層の直し・#765 のレビュー）', () => {
  it('Given 結果 / When 候補の並びの見出しを見る / Then 投票中の群の見出しと同じ形の見える字で、行の並びの名前になる（開票で最初の行が上へずれない）', () => {
    const { container } = render(<ResultPanel poll={closedPoll()} you="p1" onNew={vi.fn()} />);
    const legend = container.querySelector('.vote-pick > .vote-legend');
    expect(legend).toHaveTextContent(RESULT_LABEL);
    expect(legend).not.toHaveClass('ui-visually-hidden');
    expect(screen.getByRole('list', { name: RESULT_LABEL })).toHaveAttribute('aria-labelledby', legend?.id);
  });

  it('Given 結果 / When 票数を見る / Then 数字と単位（票）を別の字にし、字は「N 票」のまま読める', () => {
    renderPanel(closedPoll());
    const first = rows()[0]!;
    expect(first.querySelector('.vote-count-n')).toHaveTextContent('1');
    expect(first.querySelector('.vote-count-unit')).toHaveTextContent(COUNT_UNIT);
    expect(first.querySelector('.vote-tally-count')?.textContent).toBe(countText(1));
  });

  it('Given 自分が入れた最多の行 / When 行を見る / Then 左は候補名とその下のバッジ・右は票数と割合（バッジは票数の列に入らない）', () => {
    renderPanel(closedPoll({ yourChoices: [0] }));
    const first = rows()[0]!;
    const text = first.querySelector('.vote-rowtext')!;
    const num = first.querySelector('.vote-num')!;
    expect([...text.children].map((c) => c.className)).toEqual(['vote-tally-option', 'vote-badges']);
    expect(text.querySelector('.vote-badges')).toHaveTextContent(TOP_MARK);
    expect(text.querySelector('.vote-badges')).toHaveTextContent(ROW_CAST);
    expect(num.querySelector('.vote-badges')).toBeNull();
    expect([...num.children].map((c) => c.className)).toEqual(['vote-tally-count', 'vote-pct']);
  });

  it('Given 結果 / When 脇の人数を見る / Then 人数を大きな数字で出し、総数を小さく添える（読み上げの文は見えない字で別に置き、名前は出さない）', () => {
    const { container } = render(<ResultPanel poll={closedPoll()} you="p1" onNew={vi.fn()} />);
    const poll = closedPoll();
    expect(container.querySelector('.vote-people-n')).toHaveTextContent(String(poll.votedCount));
    expect(container.querySelector('.vote-people-of')).toHaveTextContent(headcountOf(poll.voterCount));
    expect(container.querySelector('.vote-people')).toHaveAttribute('aria-hidden', 'true');
    const sentence = screen.getByText(ballotsText(2));
    expect(sentence).toHaveClass('ui-visually-hidden');
  });
});

describe('開票後の人数（7 回目の直し）', () => {
  it('Given 3 人が入れて 1 人が抜けてから開票 / When 見る / Then 見える数・読み上げの文・割合の母数が同じ 3 人', () => {
    const poll = closedPoll({
      votedCount: 2,
      voterCount: 2,
      result: { ballots: 3, tallies: [{ count: 2 }, { count: 1 }, { count: 0 }] },
    });
    renderPanel(poll);
    expect(screen.getByText(ballotsText(3))).toBeInTheDocument();
    const people = document.querySelector('.vote-people');
    expect(people).toHaveTextContent(`3${headcountOf(3)}`.replace(/\s+/g, ' '));
    expect(screen.queryByText(/入れないまま開票/)).toBeNull();
    expect(screen.getByText(ALL_VOTED_CLOSED)).toBeInTheDocument();
  });
});

describe('開票後の人数（7 回目の直し・入れなかった人と抜けた人）', () => {
  it('Given 席に残る 2 人のうち 1 人だけ入れ、入れた 1 人が抜けてから開票 / When 見る / Then 3 人中 2 票が入り、1 人は入れないまま', () => {
    const poll = closedPoll({
      votedCount: 1,
      voterCount: 2,
      result: { ballots: 2, tallies: [{ count: 1 }, { count: 1 }, { count: 0 }] },
    });
    renderPanel(poll);
    expect(screen.getByText(ballotsText(2))).toBeInTheDocument();
    expect(document.querySelector('.vote-people')).toHaveTextContent(`2${headcountOf(3)}`.replace(/\s+/g, ' '));
    expect(screen.getByText(notVotedText(1))).toBeInTheDocument();
    expect(screen.queryByText(ALL_VOTED_CLOSED)).toBeNull();
  });
});

describe('開票後の画面（コピーに失敗したときの手で選ぶ欄・#856）', () => {
  it('Given コピーが拒まれる / When Markdown でコピー / Then コピーしようとした文が、欄の名前つきの欄に入る', async () => {
    // Given: 書き込みが失敗する
    const writeText = vi.fn((_text: string) => Promise.reject(new Error('denied')));
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    renderPanel(namedClosedPoll());

    // When: コピーする
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: MD_COPY_BUTTON }));
    });

    // Then: 欄の中身は、書き込みに渡した文と同じ
    const field = screen.getByRole('textbox', { name: MD_COPY_MANUAL_FIELD }) as HTMLTextAreaElement;
    const written = writeText.mock.calls[0]![0];
    expect(field.value).toBe(written);
    expect(field.value).toContain('| 候補 | 票数 | 入れた人 |');
    expect(field.value).toContain('あや');
  });
});
