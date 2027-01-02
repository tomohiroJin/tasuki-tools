import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveResumeIdentity } from '@tasuki/sync-client';
import type { PollView } from '@tasuki/vote-core';
import { outsideBase } from '@tasuki/test-css/font-base';
import { App } from '../src/App';
import { CLOSE_POLL_BUTTON, DOTS_EMPTY_RECAST, DOTS_FULL, MODE_OWN, NEW_POLL_BUTTON, OPEN_BUTTON, QUESTION_LABEL, addDotLabel, removeDotLabel } from '../src/copy';
import { JOINED, RESUME, ROSTER_FRAME, ScriptedWebSocket, closedPoll, latestSocket, namedClosedPoll, openPoll, voteFrame, allVotedPoll } from './support/vote-states';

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

/** 利用者の入力（表示名・問い・候補）。判定の外にするため差し引く */
const USER_TEXTS = ['あや', 'ゆう', 'お昼は', 'そば', 'カレー', 'パン', '長い問い'];

/** 描いた画面の文字を 1 本にする（利用者の入力は差し引く）。 */
function renderedText(): string {
  return USER_TEXTS.reduce((text, user) => text.split(user).join(''), document.body.textContent ?? '');
}

function enter(poll: PollView | null | undefined): void {
  saveResumeIdentity(RESUME);
  render(<App />);
  act(() => {
    latestSocket().open();
    if (poll === undefined) return;
    latestSocket().deliver(JOINED);
    latestSocket().deliver(ROSTER_FRAME);
    latestSocket().deliver(voteFrame(poll));
  });
}

/**
 * 描いた画面の文字を当てる（`copy.ts` を経ない直書きの文言もここで拾う）。
 *
 * @requirements #573 設計 §6（文言が書体の base 層に収まる）
 */
describe('描いた投票の画面の文字は書体の常用の層に収まる', () => {
  it('対照: 検査は base 層に無い字を拾う（拾えない検査は常に緑になる）', () => {
    expect(outsideBase(['議論'])).not.toEqual([]);
  });

  it.each([
    ['参加の途中', undefined],
    ['投票が無い（始める形）', null],
    ['投票中（1 つ選ぶ・匿名・未投票）', openPoll()],
    [
      '投票中（いくつでも選ぶ・記名・入れた後・全員）',
      openPoll({ multiple: true, visibility: 'named', yourChoices: [0, 2], votedCount: 2, voters: [{ id: 'p1', name: 'あや', voted: true }, { id: 'p2', name: 'ゆう', voted: true }] }),
    ],
    ['開票後（匿名・同数）', closedPoll()],
    ['開票後（記名）', namedClosedPoll()],
    ['投票中（問い無し・ひな形と同じ候補・入れた後）', openPoll({ question: '', options: ['いいね', 'いまいち'], yourChoices: [1] })],
    ['投票中（問い無し・書いた候補）', openPoll({ question: '', options: ['そば', 'カレー'] })],
    ['開票後（問い無し・1〜5）', closedPoll({ question: '', options: ['1', '2', '3', '4', '5'], yourChoices: [4], result: { ballots: 2, tallies: [{ count: 0 }, { count: 0 }, { count: 0 }, { count: 1 }, { count: 1 }] } })],
    ['開票後（0 票）', closedPoll({ result: { ballots: 0, tallies: [{ count: 0 }, { count: 0 }, { count: 0 }] } })],
    ['持ち票の投票中（未投票）', openPoll({ dots: 3 })],
    ['持ち票の投票中（入れた後）', openPoll({ dots: 3, yourChoices: [0, 0, 2] })],
    ['持ち票の開票後（匿名）', closedPoll({ dots: 3, yourChoices: [0, 0, 1], result: { ballots: 2, tallies: [{ count: 3 }, { count: 2 }, { count: 0 }] } })],
    [
      '持ち票の開票後（記名・自分は入れていない）',
      closedPoll({
        dots: 3,
        visibility: 'named',
        yourChoices: null,
        result: { ballots: 1, tallies: [{ count: 2, names: ['ゆう'], voters: [{ name: 'ゆう', count: 2 }] }, { count: 0, names: [], voters: [] }, { count: 0, names: [], voters: [] }] },
      }),
    ],
    ['持ち票の開票後（0 票）', closedPoll({ dots: 3, yourChoices: null, result: { ballots: 0, tallies: [{ count: 0 }, { count: 0 }, { count: 0 }] } })],
  ])('Given %s / When 画面を描く / Then 外れる字は無く、描けている', (_label, poll) => {
    enter(poll);
    expect(outsideBase([renderedText()])).toEqual([]);
    expect(renderedText().length).toBeGreaterThan(5);
  });

  it('Given 始める形（自分で書く）で空のまま・長すぎる問い / When 始めるを押す / Then 理由の文も外れる字が無い', () => {
    enter(null);
    fireEvent.click(screen.getByRole('radio', { name: MODE_OWN }));
    fireEvent.change(screen.getByLabelText(QUESTION_LABEL), { target: { value: '長い問い'.repeat(40) } });
    fireEvent.click(screen.getByRole('button', { name: OPEN_BUTTON }));
    expect(outsideBase([renderedText()])).toEqual([]);
  });

  it('Given 持ち票の投票中 / When 使い切って [+] を押す・入れた後に全部戻す / Then その一言も外れる字が無い', () => {
    enter(openPoll({ dots: 1, yourChoices: null }));
    fireEvent.click(screen.getByRole('button', { name: addDotLabel('そば') }));
    fireEvent.click(screen.getByRole('button', { name: addDotLabel('カレー') }));
    expect(renderedText()).toContain(DOTS_FULL);
    expect(outsideBase([renderedText()])).toEqual([]);
    act(() => {
      latestSocket().deliver(voteFrame(openPoll({ dots: 1, yourChoices: [0] })));
    });
    fireEvent.click(screen.getByRole('button', { name: removeDotLabel('そば') }));
    expect(renderedText()).toContain(DOTS_EMPTY_RECAST);
    expect(outsideBase([renderedText()])).toEqual([]);
  });

  // 確かめの文は分岐を持つ（文言の検査は関数を 1 通りしか呼ばない）ので、画面に出して当てる
  it('Given 入れていない人がいる投票中 / When 開票する・全員が入れる / Then 確かめの文も外れる字が無い', () => {
    enter(openPoll());
    fireEvent.click(screen.getByRole('button', { name: CLOSE_POLL_BUTTON }));
    expect(renderedText()).toContain('まだ 1 人が入れていません');
    expect(outsideBase([renderedText()])).toEqual([]);
    act(() => {
      latestSocket().deliver(voteFrame(allVotedPoll()));
    });
    expect(renderedText()).toContain('全員が入れました。開票しますか');
    expect(outsideBase([renderedText()])).toEqual([]);
  });

  it('Given 開票後 / When 新しく始める / Then 始める形（結果に戻る）の文字も外れない', () => {
    enter(closedPoll());
    fireEvent.click(screen.getByRole('button', { name: NEW_POLL_BUTTON }));
    expect(outsideBase([renderedText()])).toEqual([]);
  });

  it('Given ルームが消えていた / When 画面を描く / Then 外れる字は無い', () => {
    enter(undefined);
    act(() => {
      latestSocket().deliver({ type: 'error', code: 'ROOM_NOT_FOUND', message: 'x' });
    });
    expect(renderedText()).toContain('見つかりません');
    expect(outsideBase([renderedText()])).toEqual([]);
  });
});
