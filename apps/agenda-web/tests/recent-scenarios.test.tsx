/**
 * 前に使ったシナリオ（#672）。進行を始めたときに覚え、組む画面の一覧から下書きへ戻す。
 * 画面はルームを通して描く（同期フックの差し込みと、開始の送信を実際の経路で通すため）。
 */
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveResumeIdentity } from '@tasuki/sync-client';
import type { ScenarioInput } from '@tasuki/agenda-core';
import { App } from '../src/App';
import { RECENT_HEADING, SAVED_HEADING, START_BUTTON, stepNameLabel } from '../src/copy';
import { RECENT_KEY, loadRecent, rememberRecent } from '../src/storage/recent';
import { SAVED_SCENARIOS_KEY } from '../src/storage/saved-scenarios';
import { IDLE_AGENDA, RESUME, ScriptedWebSocket, latestSocket } from './support/scripted-web-socket';

vi.mock('../src/router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/router')>()),
  redirectTo: vi.fn(),
}));

beforeEach(() => {
  ScriptedWebSocket.instances = [];
  vi.stubGlobal('WebSocket', ScriptedWebSocket);
  localStorage.clear();
  window.history.replaceState(null, '', '/agenda/?room=R1');
});
afterEach(() => {
  vi.unstubAllGlobals();
});

const scenarioOf = (title: string, first = '確認', min = 5): ScenarioInput => ({
  title,
  steps: [
    { name: first, durationSec: min * 60, onTimeout: 'wait' },
    { name: '議論', durationSec: 600, onTimeout: 'wait' },
  ],
});

/** 開始前の状態（ルームのシナリオ） */
function idleOf(input: ScenarioInput) {
  return {
    ...IDLE_AGENDA,
    title: input.title,
    steps: input.steps.map((s, i) => ({ id: `s-${i + 1}`, ...s, round: 1, skipped: false, extensionSec: 0, spentMs: null })),
  };
}

function joinedRoom(state: unknown = IDLE_AGENDA): void {
  saveResumeIdentity(RESUME);
  render(<App />);
  act(() => {
    latestSocket().open();
    latestSocket().deliver({ type: 'room.joined', code: 'R1', participantId: 'p1', resumeToken: 't1' });
    latestSocket().deliver({ type: 'agenda', state });
  });
}

const recentSection = () => screen.getByRole('heading', { name: RECENT_HEADING }).closest('section')!;

/**
 * @requirements #672
 */
describe('前に使ったシナリオ', () => {
  it('Given 覚えたシナリオが無い / When 組む画面を見る / Then 「前に使ったシナリオ」の欄は出ない', () => {
    joinedRoom();
    expect(screen.queryByRole('heading', { name: RECENT_HEADING })).toBeNull();
  });

  it('Given 組んだシナリオがルームと同じ / When 開始を押す / Then シナリオの中身が端末に残り、開始も送られる', () => {
    joinedRoom(idleOf(scenarioOf('朝会')));
    fireEvent.click(screen.getByRole('button', { name: START_BUTTON }));
    expect(loadRecent(localStorage).map((r) => r.scenario)).toEqual([scenarioOf('朝会')]);
    expect(latestSocket().sentJson().filter((m) => m['command'] === 'agenda.start')).toHaveLength(1);
  });

  it('Given 同じシナリオで 2 回始めた / When 一覧を読む / Then 1 件で、別のシナリオは先頭に積まれる', () => {
    const s = localStorage;
    rememberRecent(s, scenarioOf('朝会'), 1000);
    rememberRecent(s, scenarioOf('夕会'), 2000);
    rememberRecent(s, scenarioOf('朝会'), 3000);
    expect(loadRecent(s).map((r) => r.scenario.title)).toEqual(['朝会', '夕会']);
  });

  it('Given 覚えたシナリオが 2 件 / When 組む画面を見る / Then 新しい順に、名前・区切りの数・合計の分・日時が出る', () => {
    rememberRecent(localStorage, scenarioOf('朝会'), Date.UTC(2026, 10, 20, 3, 0));
    rememberRecent(localStorage, scenarioOf('夕会', '確認', 10), Date.UTC(2026, 10, 21, 3, 0));
    joinedRoom();
    const list = within(recentSection()).getByRole('list', { name: RECENT_HEADING });
    const rows = within(list).getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(rows[0]?.textContent).toContain('夕会');
    expect(rows[0]?.textContent).toContain('2 ステップ・20 分');
    expect(rows[0]?.textContent).toMatch(/2026-11-2\d \d\d:\d\d/);
    expect(rows[1]?.textContent).toContain('朝会');
    expect(rows[1]?.textContent).toContain('2 ステップ・15 分');
  });

  it('Given 一覧 / When 戻すを押す / Then 下書きに入り、ルームへは何も送らない・保存済みの一覧も変わらない', () => {
    rememberRecent(localStorage, scenarioOf('朝会', '確認 A'), 1000);
    joinedRoom();
    fireEvent.click(within(recentSection()).getByRole('button', { name: '朝会 を下書きに戻す' }));
    expect((screen.getByRole('textbox', { name: stepNameLabel(1) }) as HTMLInputElement).value).toBe('確認 A');
    expect((screen.getByRole('textbox', { name: '会の名前' }) as HTMLInputElement).value).toBe('朝会');
    expect(latestSocket().sentJson().filter((m) => String(m['command']).startsWith('agenda.'))).toHaveLength(0);
    expect(localStorage.getItem(SAVED_SCENARIOS_KEY)).toBeNull();
    expect(screen.getByRole('heading', { name: SAVED_HEADING })).toBeTruthy();
  });

  it('Given 一覧 / When 消すを押す / Then その 1 件だけが一覧と保存から消え、0 件になれば欄ごと消える', () => {
    rememberRecent(localStorage, scenarioOf('朝会'), 1000);
    rememberRecent(localStorage, scenarioOf('夕会'), 2000);
    joinedRoom();
    fireEvent.click(within(recentSection()).getByRole('button', { name: '朝会 を前に使った一覧から消す' }));
    expect(loadRecent(localStorage).map((r) => r.scenario.title)).toEqual(['夕会']);
    expect(within(recentSection()).queryByText('朝会')).toBeNull();
    fireEvent.click(within(recentSection()).getByRole('button', { name: '夕会 を前に使った一覧から消す' }));
    expect(screen.queryByRole('heading', { name: RECENT_HEADING })).toBeNull();
    expect(loadRecent(localStorage)).toEqual([]);
  });

  it('Given 読めない保存 / When 開始する・組む画面を見る / Then 上書きせず、欄は出ない', () => {
    localStorage.setItem(RECENT_KEY, '{oops');
    joinedRoom(idleOf(scenarioOf('朝会')));
    expect(screen.queryByRole('heading', { name: RECENT_HEADING })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: START_BUTTON }));
    expect(localStorage.getItem(RECENT_KEY)).toBe('{oops');
  });
});
