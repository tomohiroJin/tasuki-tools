/**
 * 前に使ったシナリオ（#672）。進行を始めたときに覚え、組む画面の一覧から下書きへ戻す。
 * 画面はルームを通して描く（同期フックの差し込みと、開始の送信を実際の経路で通すため）。
 */
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveResumeIdentity } from '@tasuki/sync-client';
import type { ScenarioInput } from '@tasuki/agenda-core';
import { App } from '../src/App';
import {
  CLEAR_DRAFT_BUTTON,
  CLEAR_DRAFT_CONFIRM,
  RECENT_CLEARED_NOTE,
  RECENT_DELETE_ALL_CONFIRM,
  RECENT_HEADING,
  RECENT_REMOVED_NOTE,
  RECENT_REPLACE_CONFIRM,
  RECORDS_UNAVAILABLE,
  SAMPLE_MENU_BUTTON,
  SAMPLE_REPLACE_CONFIRM,
  SAVED_HEADING,
  START_BUTTON,
  stepNameLabel,
} from '../src/copy';
import { RECENT_KEY, loadRecent, rememberRecent } from '../src/storage/recent';
import { loadRecords } from '../src/storage/records';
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
  vi.restoreAllMocks();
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

const deliverAgenda = (state: unknown): void => act(() => latestSocket().deliver({ type: 'agenda', state }));

/** 進行中の状態（先頭のステップが進行中） */
function runningOf(input: ScenarioInput) {
  return { ...idleOf(input), phase: 'running', currentId: 's-1', runElapsedMs: 0, stepTimerMs: 0, stepSpentMs: 0 };
}

const nameField = (n: number) => screen.getByRole('textbox', { name: stepNameLabel(n) }) as HTMLInputElement;
const typeName = (n: number, value: string): void => {
  fireEvent.change(nameField(n), { target: { value } });
};
const menuButton = () => screen.getByRole('button', { name: SAMPLE_MENU_BUTTON });
const pickSample = (): void => {
  fireEvent.click(menuButton());
  fireEvent.click(screen.getByRole('button', { name: /サンプル：KPT のふりかえり/ }));
};

const recentSection = () => screen.getByRole('heading', { name: RECENT_HEADING }).closest('section')!;

/**
 * @requirements #672
 */
describe('前に使ったシナリオ', () => {
  it('Given 覚えたシナリオが無い / When 組む画面を見る / Then 「前に使ったシナリオ」の欄は出ない', () => {
    joinedRoom();
    expect(screen.queryByRole('heading', { name: RECENT_HEADING })).toBeNull();
  });

  it('Given 開始前の組む画面 / When 開始を押す / Then 開始は送られるが、覚えるのは進行が始まったのを見たとき（押しただけでは残さない）', () => {
    joinedRoom(idleOf(scenarioOf('朝会')));
    fireEvent.click(screen.getByRole('button', { name: START_BUTTON }));
    expect(latestSocket().sentJson().filter((m) => m['command'] === 'agenda.start')).toHaveLength(1);
    expect(localStorage.getItem(RECENT_KEY)).toBeNull();
  });

  it('Given 進行が始まった（押した端末でも、他の人の開始を見た端末でも）/ When 進行中の写しが届く / Then シナリオの中身が端末に残る', () => {
    joinedRoom(idleOf(scenarioOf('朝会')));
    deliverAgenda(runningOf(scenarioOf('朝会')));
    expect(loadRecent(localStorage).map((r) => r.scenario)).toEqual([scenarioOf('朝会')]);
  });

  it('Given 進行中に延長・次へで写しが何度も届く / When 一覧を読む / Then 1 件のまま（始まりの 1 度だけ覚える）', () => {
    joinedRoom(idleOf(scenarioOf('朝会')));
    deliverAgenda(runningOf(scenarioOf('朝会')));
    const first = loadRecent(localStorage)[0];
    deliverAgenda({ ...runningOf(scenarioOf('朝会')), currentId: 's-2', runElapsedMs: 5000 });
    expect(loadRecent(localStorage)).toEqual([first]);
  });

  it('Given 同じシナリオで 2 回始めた / When 一覧を読む / Then 1 件で、別のシナリオは先頭に積まれる', () => {
    const s = localStorage;
    rememberRecent(s, scenarioOf('朝会'), 1000);
    rememberRecent(s, scenarioOf('夕会'), 2000);
    rememberRecent(s, scenarioOf('朝会'), 3000);
    expect(loadRecent(s).map((r) => r.scenario.title)).toEqual(['朝会', '夕会']);
  });

  it('Given 中身のある別の下書き / When 戻すを押す / Then 確かめが出て、やめれば下書きは変わらず、消して戻せば置き換わる', () => {
    rememberRecent(localStorage, scenarioOf('朝会', '確認 A'), 1000);
    joinedRoom();
    pickSample();
    const before = (screen.getByRole('textbox', { name: '会の名前' }) as HTMLInputElement).value;
    fireEvent.click(within(recentSection()).getByRole('button', { name: '朝会 を下書きに戻す' }));
    const group = screen.getByRole('group', { name: RECENT_REPLACE_CONFIRM });
    expect((screen.getByRole('textbox', { name: '会の名前' }) as HTMLInputElement).value).toBe(before);
    fireEvent.click(within(group).getByRole('button', { name: 'やめる' }));
    expect(screen.queryByRole('group', { name: RECENT_REPLACE_CONFIRM })).toBeNull();
    expect((screen.getByRole('textbox', { name: '会の名前' }) as HTMLInputElement).value).toBe(before);
    expect(document.activeElement).toBe(within(recentSection()).getByRole('button', { name: '朝会 を下書きに戻す' }));
    fireEvent.click(within(recentSection()).getByRole('button', { name: '朝会 を下書きに戻す' }));
    fireEvent.click(within(screen.getByRole('group', { name: RECENT_REPLACE_CONFIRM })).getByRole('button', { name: '消して戻す' }));
    expect((screen.getByRole('textbox', { name: '会の名前' }) as HTMLInputElement).value).toBe('朝会');
    expect(nameField(1).value).toBe('確認 A');
    expect(screen.queryByRole('group', { name: RECENT_REPLACE_CONFIRM })).toBeNull();
  });

  it('Given 下書きがルームの写しのまま / When 戻すを押す / Then 確かめずに入る（消えても取り戻せる）', () => {
    rememberRecent(localStorage, scenarioOf('朝会', '確認 A'), 1000);
    joinedRoom(idleOf(scenarioOf('夕会', '別')));
    fireEvent.click(within(recentSection()).getByRole('button', { name: '朝会 を下書きに戻す' }));
    expect(screen.queryByRole('group', { name: RECENT_REPLACE_CONFIRM })).toBeNull();
    expect(nameField(1).value).toBe('確認 A');
  });

  it('Given 下書きが戻すものと同じ / When 戻すを押す / Then 確かめない', () => {
    rememberRecent(localStorage, scenarioOf('朝会', '確認 A'), 1000);
    joinedRoom(idleOf(scenarioOf('夕会', '別')));
    typeName(1, '手で直した');
    fireEvent.click(within(recentSection()).getByRole('button', { name: '朝会 を下書きに戻す' }));
    // 手で直した下書きは捨てるので確かめが出る。戻した直後の同じ下書きなら、もう一度押しても確かめない
    fireEvent.click(within(screen.getByRole('group', { name: RECENT_REPLACE_CONFIRM })).getByRole('button', { name: '消して戻す' }));
    fireEvent.click(within(recentSection()).getByRole('button', { name: '朝会 を下書きに戻す' }));
    expect(screen.queryByRole('group', { name: RECENT_REPLACE_CONFIRM })).toBeNull();
  });

  it('Given 戻すの確かめを開いている / When 「サンプルから選ぶ」で別の確かめを開く / Then 同時に 2 つ並ばない', () => {
    rememberRecent(localStorage, scenarioOf('朝会', '確認 A'), 1000);
    joinedRoom();
    pickSample();
    fireEvent.click(within(recentSection()).getByRole('button', { name: '朝会 を下書きに戻す' }));
    expect(screen.getByRole('group', { name: RECENT_REPLACE_CONFIRM })).toBeTruthy();
    fireEvent.click(menuButton());
    fireEvent.click(screen.getByRole('button', { name: /サンプル：リファインメント/ }));
    expect(screen.queryByRole('group', { name: RECENT_REPLACE_CONFIRM })).toBeNull();
    expect(screen.getByRole('group', { name: SAMPLE_REPLACE_CONFIRM })).toBeTruthy();
  });

  it('Given 一覧 / When すべて消すを押す / Then 確かめが出て、やめれば残り、確かめた後に全部消えて欄ごと消える', () => {
    rememberRecent(localStorage, scenarioOf('朝会'), 1000);
    rememberRecent(localStorage, scenarioOf('夕会'), 2000);
    joinedRoom();
    fireEvent.click(within(recentSection()).getByRole('button', { name: 'すべて消す' }));
    const group = screen.getByRole('group', { name: RECENT_DELETE_ALL_CONFIRM });
    fireEvent.click(within(group).getByRole('button', { name: 'やめる' }));
    expect(loadRecent(localStorage)).toHaveLength(2);
    expect(document.activeElement).toBe(within(recentSection()).getByRole('button', { name: 'すべて消す' }));
    fireEvent.click(within(recentSection()).getByRole('button', { name: 'すべて消す' }));
    fireEvent.click(within(screen.getByRole('group', { name: RECENT_DELETE_ALL_CONFIRM })).getByRole('button', { name: 'すべて消す' }));
    expect(loadRecent(localStorage)).toEqual([]);
    expect(screen.queryByRole('heading', { name: RECENT_HEADING })).toBeNull();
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

  it('Given 読めない保存 / When 開始する・組む画面を見る / Then 上書きせず、一覧は空で「この端末には記録を残せません」が欄の近くに出る', () => {
    localStorage.setItem(RECENT_KEY, '{oops');
    joinedRoom(idleOf(scenarioOf('朝会')));
    expect(within(recentSection()).queryByRole('listitem')).toBeNull();
    expect(within(recentSection()).getByText(RECORDS_UNAVAILABLE)).toBeTruthy();
    deliverAgenda(runningOf(scenarioOf('朝会')));
    expect(localStorage.getItem(RECENT_KEY)).toBe('{oops');
  });

  it('Given 前に使った一覧のキーだけ書けない（QuotaExceededError）/ When 進行を始めて開始前へ戻る / Then 覚えられず、欄の近くに「この端末には記録を残せません」が出る', () => {
    const real = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key: string, value: string) {
      if (key === RECENT_KEY) throw new DOMException('quota', 'QuotaExceededError');
      return real.call(this, key, value);
    });
    joinedRoom(idleOf(scenarioOf('朝会')));
    expect(screen.queryByText(RECORDS_UNAVAILABLE)).toBeNull();
    deliverAgenda(runningOf(scenarioOf('朝会')));
    deliverAgenda(idleOf(scenarioOf('朝会')));
    expect(localStorage.getItem(RECENT_KEY)).toBeNull();
    expect(within(recentSection()).getByText(RECORDS_UNAVAILABLE)).toBeTruthy();
  });

  it('Given 進行中の部屋へ後から入った端末 / When 進行中の写しだけを見る / Then 覚えない（始まりを見た端末だけが覚える）', () => {
    joinedRoom(runningOf(scenarioOf('朝会')));
    deliverAgenda({ ...runningOf(scenarioOf('朝会')), currentId: 's-2', runElapsedMs: 5000 });
    expect(localStorage.getItem(RECENT_KEY)).toBeNull();
  });

  it('Given 後から入った端末が最初からのやり直しを見た / When もう一度始まる / Then その始まりは覚える', () => {
    joinedRoom(runningOf(scenarioOf('朝会')));
    deliverAgenda(idleOf(scenarioOf('朝会')));
    expect(localStorage.getItem(RECENT_KEY)).toBeNull();
    deliverAgenda(runningOf(scenarioOf('朝会')));
    expect(loadRecent(localStorage).map((r) => r.scenario.title)).toEqual(['朝会']);
  });

  it('Given 2 件 / When 先頭を消す / Then 「消しました」を知らせ、フォーカスは次の行の「戻す」へ移る。末尾を消すと前の行へ', () => {
    rememberRecent(localStorage, scenarioOf('朝会'), 1000);
    rememberRecent(localStorage, scenarioOf('夕会'), 2000);
    rememberRecent(localStorage, scenarioOf('昼会'), 3000);
    joinedRoom();
    fireEvent.click(within(recentSection()).getByRole('button', { name: '昼会 を前に使った一覧から消す' }));
    expect(screen.getByText(RECENT_REMOVED_NOTE)).toBeTruthy();
    expect(document.activeElement).toBe(within(recentSection()).getByRole('button', { name: '夕会 を下書きに戻す' }));
    fireEvent.click(within(recentSection()).getByRole('button', { name: '朝会 を前に使った一覧から消す' }));
    expect(document.activeElement).toBe(within(recentSection()).getByRole('button', { name: '夕会 を下書きに戻す' }));
  });

  it('Given 進行中を見ていて回線が切れた / When 切れている間に終わり、入り直して終了の写しが届く / Then 記録が 1 件残る（同じ画面のまま）', () => {
    joinedRoom(idleOf(scenarioOf('朝会')));
    deliverAgenda(runningOf(scenarioOf('朝会')));
    act(() => latestSocket().drop());
    act(() => {
      latestSocket().open();
      latestSocket().deliver({ type: 'room.joined', code: 'R1', participantId: 'p1', resumeToken: 't1' });
    });
    const done = { ...runningOf(scenarioOf('朝会')), phase: 'finished', currentId: null, runElapsedMs: 900_000 };
    deliverAgenda({ ...done, steps: done.steps.map((st) => ({ ...st, spentMs: 60_000 })) });
    expect(loadRecords(localStorage)).toHaveLength(1);
  });

  it('Given 開始前を見ていて切れ、切れている間に始まって終わった / When 入り直して終了の写しが届く / Then 前に使ったシナリオも記録も 1 件ずつ残る', () => {
    joinedRoom(idleOf(scenarioOf('朝会')));
    act(() => latestSocket().drop());
    act(() => {
      latestSocket().open();
      latestSocket().deliver({ type: 'room.joined', code: 'R1', participantId: 'p1', resumeToken: 't1' });
    });
    const done = { ...runningOf(scenarioOf('朝会')), phase: 'finished', currentId: null, runElapsedMs: 900_000 };
    deliverAgenda({ ...done, steps: done.steps.map((st) => ({ ...st, spentMs: 60_000 })) });
    expect({ recent: loadRecent(localStorage).length, records: loadRecords(localStorage).length }).toEqual({ recent: 1, records: 1 });
  });

  it('Given 終わった部屋へ入っただけ（開始前を見ていない） / When 終了の写しが届く / Then どちらも残さない', () => {
    joinedRoom({ ...runningOf(scenarioOf('朝会')), phase: 'finished', currentId: null, runElapsedMs: 900_000 });
    expect({ recent: loadRecent(localStorage).length, records: loadRecords(localStorage).length }).toEqual({ recent: 0, records: 0 });
  });

  it('Given すべて消すの確かめで「すべて消す」を押したが書けなかった / When 確かめが閉じる / Then フォーカスは残った「すべて消す」へ戻り、失敗を知らせる', () => {
    rememberRecent(localStorage, scenarioOf('朝会'), 1000);
    rememberRecent(localStorage, scenarioOf('夕会'), 2000);
    joinedRoom();
    const real = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key: string, value: string) {
      if (key === RECENT_KEY) throw new DOMException('quota', 'QuotaExceededError');
      return real.call(this, key, value);
    });
    fireEvent.click(within(recentSection()).getByRole('button', { name: 'すべて消す' }));
    const yes = within(screen.getByRole('group', { name: RECENT_DELETE_ALL_CONFIRM })).getByRole('button', { name: 'すべて消す' });
    yes.focus();
    fireEvent.click(yes);
    expect(document.activeElement).toBe(within(recentSection()).getByRole('button', { name: 'すべて消す' }));
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(loadRecent(localStorage)).toHaveLength(2);
  });

  it('Given 戻すの確かめを開いている / When その行を消す / Then 確かめは閉じ、消した行は戻せず、フォーカスは残る行の「戻す」へ移る', () => {
    rememberRecent(localStorage, scenarioOf('朝会', '確認 A'), 1000);
    rememberRecent(localStorage, scenarioOf('夕会', '確認 B'), 2000);
    joinedRoom();
    pickSample();
    fireEvent.click(within(recentSection()).getByRole('button', { name: '夕会 を下書きに戻す' }));
    expect(screen.getByRole('group', { name: RECENT_REPLACE_CONFIRM })).toBeTruthy();
    fireEvent.click(within(recentSection()).getByRole('button', { name: '夕会 を前に使った一覧から消す' }));
    expect(screen.queryByRole('group', { name: RECENT_REPLACE_CONFIRM })).toBeNull();
    expect(screen.queryByText('夕会')).toBeNull();
    expect(document.activeElement).toBe(within(recentSection()).getByRole('button', { name: '朝会 を下書きに戻す' }));
  });

  it('Given 同じ ms に 2 件覚えた / When 1 件消す / Then もう 1 件は残る（識別が重ならない）', () => {
    rememberRecent(localStorage, scenarioOf('朝会'), 5000);
    rememberRecent(localStorage, scenarioOf('夕会'), 5000);
    const ids = loadRecent(localStorage).map((r) => r.id);
    expect(new Set(ids).size).toBe(2);
    joinedRoom();
    fireEvent.click(within(recentSection()).getByRole('button', { name: '夕会 を前に使った一覧から消す' }));
    expect(loadRecent(localStorage).map((r) => r.scenario.title)).toEqual(['朝会']);
  });

  it('Given 1 件 / When 消して欄が無くなる / Then 知らせを出し、フォーカスは組む画面の会の名前へ移る（body に落ちない）', () => {
    rememberRecent(localStorage, scenarioOf('朝会'), 1000);
    joinedRoom();
    fireEvent.click(within(recentSection()).getByRole('button', { name: '朝会 を前に使った一覧から消す' }));
    expect(screen.queryByRole('heading', { name: RECENT_HEADING })).toBeNull();
    expect(screen.getByText(RECENT_REMOVED_NOTE)).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole('textbox', { name: '会の名前' }));
  });

  it('Given 2 件 / When すべて消す / Then 「すべて消しました」を知らせ、フォーカスは会の名前へ移る', () => {
    rememberRecent(localStorage, scenarioOf('朝会'), 1000);
    rememberRecent(localStorage, scenarioOf('夕会'), 2000);
    joinedRoom();
    fireEvent.click(within(recentSection()).getByRole('button', { name: 'すべて消す' }));
    fireEvent.click(within(screen.getByRole('group', { name: RECENT_DELETE_ALL_CONFIRM })).getByRole('button', { name: 'すべて消す' }));
    expect(screen.getByText(RECENT_CLEARED_NOTE)).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole('textbox', { name: '会の名前' }));
  });

  it('Given 戻すの確かめを開いている / When 「下書きを空にする」を開く / Then 片方しか出ない（後から開いた方）', () => {
    rememberRecent(localStorage, scenarioOf('朝会', '確認 A'), 1000);
    joinedRoom();
    pickSample();
    fireEvent.click(within(recentSection()).getByRole('button', { name: '朝会 を下書きに戻す' }));
    expect(screen.getByRole('group', { name: RECENT_REPLACE_CONFIRM })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: CLEAR_DRAFT_BUTTON }));
    expect(screen.getByRole('group', { name: CLEAR_DRAFT_CONFIRM })).toBeTruthy();
    expect(screen.queryByRole('group', { name: RECENT_REPLACE_CONFIRM })).toBeNull();
  });

  it('Given 「下書きを空にする」の確かめを開いている / When 戻すを押す / Then 片方しか出ない（後から開いた方）', () => {
    rememberRecent(localStorage, scenarioOf('朝会', '確認 A'), 1000);
    joinedRoom();
    pickSample();
    fireEvent.click(screen.getByRole('button', { name: CLEAR_DRAFT_BUTTON }));
    fireEvent.click(within(recentSection()).getByRole('button', { name: '朝会 を下書きに戻す' }));
    expect(screen.getByRole('group', { name: RECENT_REPLACE_CONFIRM })).toBeTruthy();
    expect(screen.queryByRole('group', { name: CLEAR_DRAFT_CONFIRM })).toBeNull();
  });

  it('Given サンプルの置き換えの確かめを開いている / When 戻すを押す / Then 片方しか出ない（後から開いた戻す）', () => {
    rememberRecent(localStorage, scenarioOf('朝会', '確認 A'), 1000);
    joinedRoom();
    pickSample();
    fireEvent.click(menuButton());
    fireEvent.click(screen.getByRole('button', { name: /サンプル：リファインメント/ }));
    expect(screen.getByRole('group', { name: SAMPLE_REPLACE_CONFIRM })).toBeTruthy();
    fireEvent.click(within(recentSection()).getByRole('button', { name: '朝会 を下書きに戻す' }));
    expect(screen.getByRole('group', { name: RECENT_REPLACE_CONFIRM })).toBeTruthy();
    expect(screen.queryByRole('group', { name: SAMPLE_REPLACE_CONFIRM })).toBeNull();
  });

  it('Given すべて消すの確かめを開いて「やめる」で閉じた / When サンプルの置き換えを開く / Then 確かめは出る（閉じたことが持ち主へ伝わっている）', () => {
    rememberRecent(localStorage, scenarioOf('朝会', '確認 A'), 1000);
    joinedRoom();
    pickSample();
    fireEvent.click(within(recentSection()).getByRole('button', { name: 'すべて消す' }));
    fireEvent.click(within(screen.getByRole('group', { name: RECENT_DELETE_ALL_CONFIRM })).getByRole('button', { name: 'やめる' }));
    fireEvent.click(menuButton());
    fireEvent.click(screen.getByRole('button', { name: /サンプル：リファインメント/ }));
    expect(screen.getByRole('group', { name: SAMPLE_REPLACE_CONFIRM })).toBeTruthy();
  });

  it('Given すべて消すの確かめを開いている / When 「下書きを空にする」を開く・サンプルの置き換えを開く / Then 前に使った一覧の確かめは閉じる。逆に開いても片方しか出ない', () => {
    rememberRecent(localStorage, scenarioOf('朝会', '確認 A'), 1000);
    joinedRoom();
    pickSample();
    fireEvent.click(within(recentSection()).getByRole('button', { name: 'すべて消す' }));
    expect(screen.getByRole('group', { name: RECENT_DELETE_ALL_CONFIRM })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: CLEAR_DRAFT_BUTTON }));
    expect(screen.queryByRole('group', { name: RECENT_DELETE_ALL_CONFIRM })).toBeNull();
    expect(screen.getByRole('group', { name: CLEAR_DRAFT_CONFIRM })).toBeTruthy();
    // 逆: すべて消すを開くと、他の確かめが閉じる（持ち主を通す）
    fireEvent.click(within(recentSection()).getByRole('button', { name: 'すべて消す' }));
    expect(screen.getByRole('group', { name: RECENT_DELETE_ALL_CONFIRM })).toBeTruthy();
    expect(screen.queryByRole('group', { name: CLEAR_DRAFT_CONFIRM })).toBeNull();
  });
});
