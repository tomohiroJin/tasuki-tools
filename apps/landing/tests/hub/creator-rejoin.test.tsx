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

const LIMITED = { type: 'error', code: 'JOIN_RATE_LIMITED', message: '試行が多すぎます' };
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

const limited = (): void => act(() => latestSocket().deliver(LIMITED));
const wait = (): void =>
  act(() => {
    vi.advanceTimersByTime(60_000);
  });

function join(name: string, passphrase?: string): void {
  fireEvent.change(screen.getByLabelText('あなたの名前'), { target: { value: name } });
  if (passphrase !== undefined) fireEvent.change(screen.getByLabelText('合言葉'), { target: { value: passphrase } });
  fireEvent.submit(screen.getByRole('button', { name: '参加する' }).closest('form')!);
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
  vi.restoreAllMocks();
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

/** 組を付けずに送り直すと、サーバーは別の人として入れ、名簿に同じ名前が 2 人並ぶ。 */
describe('入り直しが混雑で弾かれたとき', () => {
  it('Given 作った人の入り直しが弾かれた / When 待って送り直す / Then 保存済みの組を付けて送る', () => {
    openHub('/');
    create();
    reconnect();
    limited();

    wait();

    expect(asked()).toHaveLength(2);
    expect(asked()[1]).toEqual(expect.objectContaining({ command: 'room.join', code: 'NEW', resumeToken: 't1' }));
  });

  it('Given URL から入った人の入り直しが弾かれた / When 待って送り直す / Then 保存済みの組を付けて送る', () => {
    openHub('/?room=R1');
    join('あや');
    act(() => latestSocket().deliver({ type: 'room.joined', code: 'R1', participantId: 'p1', resumeToken: 't1' }));
    reconnect();
    limited();

    wait();

    expect(asked()).toHaveLength(2);
    expect(asked()[1]).toEqual(expect.objectContaining({ command: 'room.join', code: 'R1', resumeToken: 't1' }));
  });

  it('Given 送り直しを待っている / When もう一度切れて繋ぎ直る / Then 入り直しは 1 通だけ', () => {
    openHub('/');
    create();
    reconnect();
    limited();

    reconnect();

    expect(asked()).toEqual([expect.objectContaining({ command: 'room.join', code: 'NEW', resumeToken: 't1' })]);
  });

  it('Given 送り直しを使い切った / When もう一度切れて繋ぎ直り、また弾かれる / Then 数え直して送り直す', () => {
    openHub('/');
    create();
    reconnect();
    for (let i = 0; i < 10; i += 1) {
      limited();
      wait();
    }

    reconnect();
    limited();
    wait();

    expect(asked()).toHaveLength(2);
  });

  it('Given 保存済みの組で入れず合言葉を打って入ろうとした / When 弾かれて送り直す / Then 打った合言葉のまま送る', () => {
    localStorage.setItem('tasuki:resume:R1', JSON.stringify({ code: 'R1', participantId: 'p1', resumeToken: 'old', displayName: 'あや' }));
    openHub('/?room=R1');
    act(() => latestSocket().deliver({ type: 'error', code: 'PASSPHRASE_REQUIRED', message: '合言葉が要ります' }));
    join('あや', 'ひみつ');
    limited();

    wait();

    expect(asked().at(-1)).toEqual({ command: 'room.join', code: 'R1', displayName: 'あや', passphrase: 'ひみつ' });
  });

  it('Given 組の無い人が名乗って弾かれた / When 送り直しの前に切れて繋ぎ直る / Then 打った名前と合言葉を送り直す', () => {
    openHub('/?room=R1');
    act(() => latestSocket().deliver({ type: 'error', code: 'PASSPHRASE_REQUIRED', message: '合言葉が要ります' }));
    join('いお', 'ひみつ');
    limited();

    reconnect();

    expect(asked()).toContainEqual({ command: 'room.join', code: 'R1', displayName: 'いお', passphrase: 'ひみつ' });
  });

  it('Given 失効した組を持つ人が合言葉を打って弾かれた / When 繋ぎ直しの入り直しも弾かれて送り直す / Then どちらにも打った名前と合言葉が載る', () => {
    localStorage.setItem('tasuki:resume:R1', JSON.stringify({ code: 'R1', participantId: 'p1', resumeToken: 'old', displayName: 'あや' }));
    openHub('/?room=R1');
    act(() => latestSocket().deliver({ type: 'error', code: 'PASSPHRASE_REQUIRED', message: '合言葉が要ります' }));
    join('いお', 'ひみつ');
    limited();
    reconnect();
    const both = { command: 'room.join', code: 'R1', displayName: 'いお', resumeToken: 'old', passphrase: 'ひみつ' };
    expect(asked(), '繋ぎ直しの入り直しは 1 通').toEqual([both]);
    limited();

    wait();

    expect(asked().at(-1), '送り直し').toEqual(both);
  });

  it('Given 入り直しの送り直しを待っている / When 別のタブで抜けて組が消えた / Then 新しい人として入り直さない', () => {
    openHub('/');
    create();
    reconnect();
    limited();
    localStorage.removeItem('tasuki:resume:NEW');

    wait();

    expect(asked()).toHaveLength(1);
  });

  it('Given 送り直しを待っている / When その前に入れた / Then もう送らない', () => {
    openHub('/?room=R1');
    join('あや');
    limited();
    const before = asked().length;
    act(() => latestSocket().deliver({ type: 'room.joined', code: 'R1', participantId: 'p1', resumeToken: 't1' }));

    wait();

    expect(asked()).toHaveLength(before);
  });
});
