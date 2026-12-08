/**
 * 開票後の画面（設計 §4.4・§4.5）。候補の順に票数と横棒（数と字でも読める）・最多の印（同数は全部・0 票は付けない）・
 * 記名なら名前・入れた人の数・「Markdown でコピー」・持ち帰り・「新しく始める」。
 */
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { resultMarkdown, type PollView } from '@tasuki/vote-core';
import type { TakeawayPort } from '@tasuki/web-kit/room';
import { ResultPanel } from '../src/components/ResultPanel';
import { MD_COPY_BUTTON, MD_COPY_DONE, NEW_POLL_BUTTON, RESULT_LABEL, ROW_CAST, TOP_MARK, ballotsText, countText, namesText } from '../src/copy';
import { closedPoll, namedClosedPoll } from './support/vote-states';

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

describe('開票後の画面（自分の票の印・#765）', () => {
  it('Given 自分が入れた候補 / When 見る / Then その行にだけ「あなたの票」を字で付ける', () => {
    renderPanel(closedPoll({ yourChoices: [1] }));
    const items = rows();
    expect(items[0]).not.toHaveTextContent(ROW_CAST);
    expect(items[1]).toHaveTextContent(ROW_CAST);
    expect(items[2]).not.toHaveTextContent(ROW_CAST);
  });
});
