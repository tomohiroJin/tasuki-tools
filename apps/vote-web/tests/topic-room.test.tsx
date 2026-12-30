/**
 * ルームの画面でのお題の一覧とのつなぎ（#423 段 3b）。偽の WebSocket で、届く `topic` フレームと送るコマンドを見る。
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveResumeIdentity } from '@tasuki/sync-client';
import type { PollView } from '@tasuki/vote-core';
import { App } from '../src/App';
import { APPLY_BUTTON, APPLY_DONE, APPLY_NOTE, APPLY_TOPIC_LINK, OPEN_BUTTON, RESULT_LABEL, importButton } from '../src/copy';
import { JOINED, RESUME, ROSTER_FRAME, ScriptedWebSocket, closedPoll, latestSocket, voteFrame } from './support/vote-states';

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

const css = readFileSync(resolve(import.meta.dirname, '../src/index.css'), 'utf8');

describe('戻す前の置き場の CSS', () => {
  it('Given 行き先と写し / When 規則を読む / Then 場所を残して隠す（display: none にすると下の並びが動く）', () => {
    expect(css).toMatch(/\.vote-apply-sizer,\s*\.vote-apply-slot > a\[data-hidden\]\s*\{\s*visibility:\s*hidden;\s*\}/);
  });
});

/** 順を戻せる、開票した持ち票の投票 */
const dotsClosed = (over: Partial<PollView> = {}): PollView =>
  closedPoll({ dots: 3, canApply: true, applied: false, yourChoices: [0], ...over });
const applyButton = (): HTMLElement => screen.getByRole('button', { name: APPLY_BUTTON });
const note = (): string => document.querySelector('.vote-apply-status')?.textContent ?? '';
const applySends = () => sent('vote.applyOrder');

describe('この順をお題の一覧に戻す', () => {
  it('Given 戻せる投票 / When 見る / Then 結果の並びの下に操作と、今の順が消えることの 1 文がある', () => {
    renderRoom(dotsClosed());
    const list = screen.getByRole('list', { name: RESULT_LABEL });
    expect(applyButton().compareDocumentPosition(list) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
    expect(note()).toBe(APPLY_NOTE);
    // 行き先の場所は取っておくが、戻すまでは見せない（CSS が data-hidden を visibility: hidden にする）
    expect(document.querySelector('.vote-apply-slot > a')).toHaveAttribute('data-hidden');
  });

  it('Given 戻せない投票（canApply が無い） / When 開票を見る / Then 操作は出ない', () => {
    renderRoom(closedPoll({ dots: 3 }));
    expect(screen.queryByRole('button', { name: APPLY_BUTTON })).toBeNull();
  });

  it('Given 戻せる投票 / When 続けて 2 回押す / Then 1 回だけ送り、返事まで aria-disabled（disabled にせずフォーカスを保つ）', () => {
    renderRoom(dotsClosed());
    applyButton().focus();
    fireEvent.click(applyButton());
    fireEvent.click(applyButton());
    expect(applySends()).toEqual([{ command: 'vote.applyOrder', seq: 1 }]);
    expect(applyButton()).toHaveAttribute('aria-disabled', 'true');
    expect(applyButton()).not.toBeDisabled();
    expect(applyButton()).toHaveFocus();
  });

  it('Given 送った / When 戻した返事 / Then できたことと、お題の一覧への行き方が出て、押し直せる', () => {
    renderRoom(dotsClosed());
    fireEvent.click(applyButton());
    deliver(voteFrame(dotsClosed({ applied: true })));
    expect(note()).toBe(APPLY_DONE);
    expect(screen.getByRole('link', { name: APPLY_TOPIC_LINK })).toHaveAttribute('href', '/topic/?room=R1');
    expect(screen.getByRole('link', { name: APPLY_TOPIC_LINK })).not.toHaveAttribute('data-hidden');
    expect(applyButton()).toHaveAttribute('aria-disabled', 'false');
  });

  it('Given ほかの人が戻した / When 届く / Then 同じ表示になる', () => {
    renderRoom(dotsClosed());
    deliver(voteFrame(dotsClosed({ applied: true })));
    expect(note()).toBe(APPLY_DONE);
    expect(screen.getByRole('link', { name: APPLY_TOPIC_LINK })).toBeInTheDocument();
  });

  it('Given 一度戻した / When もう一度押して返事を受ける / Then 同じ字のまま知らせを作り直し、ボタンは同じ要素のまま', () => {
    renderRoom(dotsClosed({ applied: true }));
    const before = document.querySelector('.vote-apply-status > *')!;
    const button = applyButton();
    fireEvent.click(button);
    expect(applySends()).toEqual([{ command: 'vote.applyOrder', seq: 1 }]);
    deliver(voteFrame(dotsClosed({ applied: true })));
    expect(document.querySelector('.vote-apply-status > *')).not.toBe(before);
    expect(note()).toBe(APPLY_DONE);
    expect(applyButton()).toBe(button);
    expect(applyButton()).toHaveAttribute('aria-disabled', 'false');
  });

  it('Given 送った / When 失敗が返る / Then 送信中を下ろし、理由を出して押し直せる', () => {
    renderRoom(dotsClosed());
    fireEvent.click(applyButton());
    deliver({ type: 'error', code: 'VOTE_CANNOT_APPLY', message: 'この投票の順は戻せません' });
    expect(screen.getByRole('alert')).toHaveTextContent('この投票の順は戻せません');
    expect(applyButton()).toHaveAttribute('aria-disabled', 'false');
  });

  it('Given 送った / When 切れて入り直す / Then 送信中のまま固まらない', () => {
    renderRoom(dotsClosed());
    fireEvent.click(applyButton());
    deliver(JOINED);
    deliver(voteFrame(dotsClosed()));
    expect(applyButton()).toHaveAttribute('aria-disabled', 'false');
  });
});
