/**
 * 持ち帰りに入れる（#741・設計 §4.5）。開票後の「Markdown でコピー」の隣に「持ち帰りに入れる」が出て、
 * 押すとコピーと同じ文字列（`resultMarkdown`）を `result` の枠で送る。匿名の結果は名前を 1 文字も送らない。
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveResumeIdentity } from '@tasuki/sync-client';
import { resultMarkdown, type PollView } from '@tasuki/vote-core';
import { App } from '../src/App';
import { JOINED, RESUME, ROSTER_FRAME, ScriptedWebSocket, closedPoll, latestSocket, namedClosedPoll, openPoll, voteFrame } from './support/vote-states';

vi.mock('../src/router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/router')>()),
  redirectTo: vi.fn(),
}));

beforeEach(() => {
  ScriptedWebSocket.instances = [];
  vi.stubGlobal('WebSocket', ScriptedWebSocket);
  localStorage.clear();
  window.history.replaceState(null, '', '/vote/?room=R1');
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function renderRoom(poll: PollView): void {
  saveResumeIdentity(RESUME);
  render(<App />);
  act(() => {
    latestSocket().open();
    latestSocket().deliver(JOINED);
    latestSocket().deliver(ROSTER_FRAME);
    latestSocket().deliver(voteFrame(poll));
  });
}

const PUT = { name: '持ち帰りに入れる' };
const puts = () => latestSocket().sentJson().filter((m) => m.command === 'takeaway.put');

describe('投票の持ち帰り', () => {
  it('Given 記名で開票した / When 持ち帰りに入れるを押す / Then コピーと同じ文字列を result の枠で送る', () => {
    renderRoom(namedClosedPoll());
    fireEvent.click(screen.getByRole('button', PUT));
    expect(puts()).toEqual([{ command: 'takeaway.put', slot: 'result', markdown: resultMarkdown({ you: 'p1', poll: namedClosedPoll() }) }]);
  });

  it.each([
    ['名前を持たない結果', closedPoll()],
    [
      '名前を持っている結果（サーバーの誤りでも書かない）',
      closedPoll({ result: { ballots: 2, tallies: [{ count: 1, names: ['あや'] }, { count: 1, names: ['ゆう'] }, { count: 0, names: [] }] } }),
    ],
  ])('Given 匿名で開票した・%s / When 持ち帰りに入れるを押す / Then 送る文字列に参加者の名前が 1 文字も無い', (_label, poll) => {
    renderRoom(poll);
    fireEvent.click(screen.getByRole('button', PUT));
    const markdown = puts()[0]!.markdown as string;
    expect(markdown).toContain('匿名');
    for (const name of ['あや', 'ゆう']) expect(markdown).not.toContain(name);
  });

  it('Given まだ開票していない / When 画面を見る / Then 持ち帰りに入れるは出ない', () => {
    renderRoom(openPoll());
    expect(screen.queryByRole('button', PUT)).toBeNull();
  });

  it('Given 送った / When 受け取り stored が届く / Then 入れましたを出し 同期の古い印を立てない', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    renderRoom(closedPoll());
    fireEvent.click(screen.getByRole('button', PUT));
    act(() => latestSocket().deliver({ type: 'takeaway.receipt', slot: 'result', result: 'stored' }));
    expect(screen.getByRole('button', { name: '持ち帰りに入れました' })).toBeTruthy();
    expect(screen.getByText('持ち帰りに入れました。選択画面の「持ち帰り」で見られます。')).toBeTruthy();
    expect(warn).not.toHaveBeenCalled();
  });
});
