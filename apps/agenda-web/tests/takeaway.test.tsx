/**
 * 持ち帰りに入れる（#741）。終了の一覧の Markdown コピーの隣に「持ち帰りに入れる」が出て、
 * 押すとコピーと同じ文字列を `summary` の枠で送る。
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveResumeIdentity } from '@tasuki/sync-client';
import { App } from '../src/App';
import { RecordsScreen } from '../src/screens/RecordsScreen';
import { addRecord } from '../src/storage/records';
import { parseAgendaTakeawayReceipt } from '../src/server-message';
import { summaryMarkdown } from '../src/summary-markdown';
import { Driver } from './support/agenda-states';
import { RESUME, ScriptedWebSocket, latestSocket } from './support/scripted-web-socket';

vi.mock('../src/router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/router')>()),
  redirectTo: vi.fn(),
}));

vi.mock('../src/platform/sound', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/platform/sound')>()),
  preloadChime: vi.fn(),
  installAudioUnlock: vi.fn(),
  unlockAudio: vi.fn(),
  playChime: vi.fn(),
  isAudioUnlocked: () => false,
  subscribeAudioState: () => () => undefined,
}));

/** 書き出す日時を固定する（日付だけ偽にして、タイマーは本物のまま） */
const NOW = Date.UTC(2026, 10, 23, 5, 5, 30);

beforeEach(() => {
  ScriptedWebSocket.instances = [];
  vi.stubGlobal('WebSocket', ScriptedWebSocket);
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  localStorage.clear();
  window.history.replaceState(null, '', '/agenda/?room=R1');
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function joinedRoom(state: unknown): void {
  saveResumeIdentity(RESUME);
  render(<App />);
  act(() => {
    latestSocket().open();
    latestSocket().deliver({ type: 'room.joined', code: 'R1', participantId: 'p1', resumeToken: 't1' });
    latestSocket().deliver({ type: 'agenda', state });
  });
}

const finished = () => new Driver([1, 2], '朝会').next(90_000).next(250_000).view(250_000);
const expected = () => summaryMarkdown(finished(), { wallMs: NOW, tzOffsetMin: -new Date(NOW).getTimezoneOffset() });
const PUT = { name: '持ち帰りに入れる' };

describe('進行タイマーの持ち帰り', () => {
  it('Given 終了した / When 持ち帰りに入れるを押す / Then コピーと同じ文字列を summary の枠で送る', () => {
    joinedRoom(finished());
    fireEvent.click(screen.getByRole('button', PUT));
    const sent = latestSocket().sentJson().filter((m) => m.command === 'takeaway.put');
    expect(sent).toEqual([{ command: 'takeaway.put', slot: 'summary', markdown: expected() }]);
    expect(expected()).toContain('## 進行タイマー（');
  });

  it('Given 会が終わる前 / When 画面を見る / Then 持ち帰りに入れるは出ない', () => {
    joinedRoom(new Driver([1, 2], '朝会').view(30_000));
    expect(screen.queryByRole('button', PUT)).toBeNull();
  });

  it('Given 送った / When 受け取り stored が届く / Then 入れましたを出し 同期の古い印を立てない', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    joinedRoom(finished());
    fireEvent.click(screen.getByRole('button', PUT));
    act(() => latestSocket().deliver({ type: 'takeaway.receipt', slot: 'summary', result: 'stored' }));
    expect(screen.getByRole('button', { name: '持ち帰りに入れました' })).toBeTruthy();
    expect(screen.getByText('持ち帰りに入れました。選択画面の「持ち帰り」で見られます。')).toBeTruthy();
    expect(warn).not.toHaveBeenCalled();
  });

  it('Given この端末の記録の画面 / When 1 件を開く / Then 持ち帰りに入れるを描かない', () => {
    addRecord(localStorage, { id: 'id-1', savedAtMs: NOW, title: '会', markdown: '## 進行タイマー（記録）\n' });
    render(<RecordsScreen roomCode={null} />);
    fireEvent.click(screen.getByRole('button', { name: /会 を開く/ }));
    expect(screen.queryByRole('button', PUT)).toBeNull();
  });
});

describe('進行タイマーの受け取りの見分け', () => {
  it('Given 受け取りのフレーム / When 見分ける / Then 枠と結果を返す', () => {
    expect(parseAgendaTakeawayReceipt(JSON.stringify({ type: 'takeaway.receipt', slot: 'summary', result: 'stored' }))).toMatchObject({
      slot: 'summary',
      result: 'stored',
    });
  });

  it.each([
    ['進行タイマーのフレーム', JSON.stringify({ type: 'agenda', state: {} })],
    ['結果が無い受け取り', JSON.stringify({ type: 'takeaway.receipt', slot: 'summary' })],
    ['壊れた JSON', '{"type":'],
  ])('Given %s / When 見分ける / Then null', (_label, raw) => {
    expect(parseAgendaTakeawayReceipt(raw)).toBeNull();
  });
});
