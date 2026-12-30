/**
 * ルームの画面でのお題の一覧とのつなぎ（#423 段 3b）。偽の WebSocket で、届く `topic` フレームと送るコマンドを見る。
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveResumeIdentity } from '@tasuki/sync-client';
import type { PollView } from '@tasuki/vote-core';
import { App } from '../src/App';
import { OPEN_BUTTON, importButton } from '../src/copy';
import { JOINED, RESUME, ROSTER_FRAME, ScriptedWebSocket, latestSocket, voteFrame } from './support/vote-states';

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
});

const deliver = (msg: unknown): void => {
  act(() => {
    latestSocket().deliver(msg);
  });
};

function renderRoom(poll: PollView | null): void {
  saveResumeIdentity(RESUME);
  render(<App />);
  act(() => {
    latestSocket().open();
  });
  deliver(JOINED);
  deliver(ROSTER_FRAME);
  deliver(voteFrame(poll));
}

const sent = (command: string) => latestSocket().sentJson().filter((m) => m.command === command);

/** サーバーが送る形の `topic` フレーム */
const topicFrame = (...titles: string[]) => ({
  type: 'topic',
  state: {
    topic: null,
    generating: false,
    degraded: false,
    aiUnlocked: false,
    list: { items: titles.map((title, i) => ({ id: `t-${i + 1}`, title, votes: null, raised: false })), nextId: titles.length + 1 },
  },
});

describe('お題の一覧を候補にする', () => {
  it('Given 参加した / When 投票の写しの後に一覧が届く / Then ボタンが件数つきで出て、始めると optionKeys つきの vote.open を送る', () => {
    renderRoom(null);
    expect(screen.queryByRole('button', { name: /お題の一覧を候補にする/ })).toBeNull();
    deliver(topicFrame('手順', '待ち'));
    fireEvent.click(screen.getByRole('button', { name: importButton(2) }));
    fireEvent.click(screen.getByRole('button', { name: OPEN_BUTTON }));
    expect(sent('vote.open')).toEqual([
      { command: 'vote.open', question: '', options: ['手順', '待ち'], multiple: false, visibility: 'anonymous', dots: 3, optionKeys: ['t-1', 't-2'] },
    ]);
  });

  it('Given 一覧の無いフレーム（古いサーバー） / When 届く / Then ボタンは出ない', () => {
    renderRoom(null);
    deliver(topicFrame('手順', '待ち'));
    expect(screen.getByRole('button', { name: importButton(2) })).toBeInTheDocument();
    deliver({ type: 'topic', state: { topic: null, generating: false, degraded: false, aiUnlocked: false } });
    expect(screen.queryByRole('button', { name: /お題の一覧を候補にする/ })).toBeNull();
  });
});
