/**
 * ルームを作った本人の玄関が、繋ぎ直しで入り直すこと。同期フックの配線を App 越しに見る。
 *
 * 作った人の URL には、読み込みの時点で `?room=` が無い。入り直しの相手を URL だけで決めると、
 * 繋ぎ直しても `room.join` が飛ばず、古い名簿のまま、押しても通らない画面が残る。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { App } from '../../src/App.js';
import { redirectTo } from '../../src/hub/departure.js';
import { ScriptedWebSocket, latestSocket } from '@tasuki/test-css/scripted-web-socket';

vi.mock('../../src/hub/departure.js', async (original) => ({ ...(await original<object>()), redirectTo: vi.fn() }));

const NOT_FOUND = { type: 'error', code: 'ROOM_NOT_FOUND', message: '指定されたルームコードが見つかりません' };
const savedOf = (code: string): string | null => localStorage.getItem(`tasuki:resume:${code}`);
/** いまの接続で送った、入室と生死の照会。 */
const asked = () =>
  latestSocket()
    .sentJson()
    .filter((c) => c['command'] === 'room.join' || c['command'] === 'room.check');

function create(code = 'NEW'): void {
  fireEvent.change(screen.getByLabelText('ルーム名'), { target: { value: '朝会モブ' } });
  fireEvent.change(screen.getByLabelText('あなたの名前'), { target: { value: 'あや' } });
  fireEvent.submit(screen.getByRole('button', { name: 'ルームを作る' }).closest('form')!);
  act(() => latestSocket().deliver({ type: 'room.created', code, participantId: 'p1', resumeToken: 't1' }));
}

function reconnect(): void {
  act(() => latestSocket().drop());
  act(() => {
    vi.advanceTimersByTime(60_000);
  });
  act(() => latestSocket().open());
}

function openHub(path: string): void {
  window.history.replaceState(null, '', path);
  render(<App />);
  act(() => latestSocket().open());
}

beforeEach(() => {
  vi.useFakeTimers();
  ScriptedWebSocket.instances = [];
  vi.stubGlobal('WebSocket', ScriptedWebSocket);
  localStorage.clear();
  vi.mocked(redirectTo).mockClear();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('ルームを作った本人の繋ぎ直し', () => {
  it('Given ルームを作った / When 接続が切れて繋ぎ直る / Then 作ったルームへ保存済みの組で入り直す', () => {
    openHub('/');
    create();

    reconnect();

    expect(asked()).toEqual([expect.objectContaining({ command: 'room.join', code: 'NEW', resumeToken: 't1' })]);
  });

  it('Given 入り直した後にもう一度切れる / When 繋ぎ直る / Then 新しい組で入り直す', () => {
    openHub('/');
    create();
    reconnect();
    act(() => latestSocket().deliver({ type: 'room.joined', code: 'NEW', participantId: 'p1', resumeToken: 't2' }));

    reconnect();

    expect(asked()).toEqual([expect.objectContaining({ command: 'room.join', code: 'NEW', resumeToken: 't2' })]);
  });

  it('Given 切れている間に作ったルームが消えた / When 入り直して不在と返る / Then そのルームの組を捨てる', () => {
    openHub('/');
    create();
    reconnect();

    act(() => latestSocket().deliver(NOT_FOUND));

    expect(savedOf('NEW')).toBeNull();
  });

  it('Given 古いルームの URL から新しいルームを作った / When 繋ぎ直る / Then 古いルームには尋ねず、新しいルームへ入り直す', () => {
    openHub('/?room=OLD&left=self');
    act(() => latestSocket().deliver(NOT_FOUND));
    create();

    reconnect();

    expect(asked()).toEqual([expect.objectContaining({ command: 'room.join', code: 'NEW' })]);
  });

  it('Given 道具から送り返された URL で新しいルームを作った / When 繋ぎ直して入り直す / Then 玄関に残り、元の道具へ飛ばさない', () => {
    openHub('/?room=OLD&from=timer');
    act(() => latestSocket().deliver({ type: 'room.created', code: 'NEW', participantId: 'p1', resumeToken: 't1' }));
    reconnect();

    act(() => latestSocket().deliver({ type: 'room.joined', code: 'NEW', participantId: 'p1', resumeToken: 't2' }));

    expect(redirectTo).not.toHaveBeenCalled();
    expect(screen.getByRole('list', { name: 'ツール' })).toBeInTheDocument();
  });
});
