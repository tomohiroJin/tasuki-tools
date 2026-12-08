/**
 * 持ち帰りに入れる（#741）。結果の札が出ているときだけ、結果の Markdown コピーの隣に「持ち帰りに入れる」が出て、
 * 押すとコピーと同じ文字列を `result` の枠で送る。
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pickStopsMs } from '@tasuki/roulette-core';
import { saveResumeIdentity } from '@tasuki/sync-client';
import { App } from '../src/App';
import { RESULT_COPY_BUTTON } from '../src/copy';
import { parseRouletteTakeawayReceipt } from '../src/server-message';
import { RESUME, ScriptedWebSocket, latestSocket } from './support/scripted-web-socket';

vi.mock('../src/router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/router')>()),
  redirectTo: vi.fn(),
}));

beforeEach(() => {
  ScriptedWebSocket.instances = [];
  vi.useFakeTimers();
  vi.stubGlobal('WebSocket', ScriptedWebSocket);
  localStorage.clear();
  window.history.replaceState(null, '', '/roulette/?room=R1');
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const NAMES = ['あや', 'ゆう', 'れん', 'みお'];
const ROSTER = {
  type: 'roster',
  room: {
    code: 'R1',
    participants: NAMES.map((n, i) => ({ participantId: `p${i + 1}`, displayName: n, presence: 'online', tools: ['roulette'] })),
  },
};
const WHEEL = NAMES.map((n, i) => ({ id: `p${i + 1}`, name: n }));
const STOPS = pickStopsMs(3);

/** れん → あや → みお の順に止まる 3 人の回転 */
function spin3(elapsedMs: number) {
  return {
    pickCount: 3,
    excluded: [],
    guests: [],
    drawn: [],
    spin: {
      seq: 1,
      wheel: WHEEL,
      winnerIndex: 2,
      settle: 0.5,
      picks: [
        { index: 2, settle: 0.5 },
        { index: 0, settle: 0.3 },
        { index: 3, settle: 0.7 },
      ],
      spunBy: 'ゆう',
      durationMs: STOPS.at(-1)!,
      elapsedMs,
    },
  };
}

function enterRoom(state: unknown): void {
  saveResumeIdentity(RESUME);
  render(<App />);
  act(() => {
    latestSocket().open();
    latestSocket().deliver({ type: 'room.joined', code: 'R1', participantId: 'p1', resumeToken: 't1' });
    latestSocket().deliver(ROSTER);
    latestSocket().deliver({ type: 'roulette', state });
  });
}

const PUT = { name: '持ち帰りに入れる' };
const puts = () => latestSocket().sentJson().filter((m) => m.command === 'takeaway.put');

describe('ルーレットの持ち帰り', () => {
  it('Given 全員が止まった / When 持ち帰りに入れるを押す / Then コピーと同じ文字列を result の枠で送る', async () => {
    const writeText = vi.fn((_text: string) => Promise.resolve());
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    enterRoom(spin3(STOPS.at(-1)!));
    fireEvent.click(screen.getByRole('button', PUT));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: RESULT_COPY_BUTTON }));
    });
    const sent = puts();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toEqual({ command: 'takeaway.put', slot: 'result', markdown: writeText.mock.calls[0]![0] });
    expect(sent[0]!.markdown).toContain('  1. れん\n  2. あや\n  3. みお');
  });

  it('Given 回っている間 / When 画面を見る / Then 持ち帰りに入れるは出ない', () => {
    enterRoom(spin3(0));
    expect(screen.queryByRole('button', PUT)).toBeNull();
  });

  it('Given 送った / When 受け取り stored が届く / Then 入れましたを出し 同期の古い印を立てない', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    enterRoom(spin3(STOPS.at(-1)!));
    fireEvent.click(screen.getByRole('button', PUT));
    act(() => latestSocket().deliver({ type: 'takeaway.receipt', slot: 'result', result: 'stored' }));
    expect(screen.getByRole('button', { name: '持ち帰りに入れました' })).toBeTruthy();
    expect(screen.getByText('持ち帰りに入れました。選択画面の「持ち帰り」で見られます。')).toBeTruthy();
    expect(warn).not.toHaveBeenCalled();
  });
});

describe('ルーレットの受け取りの見分け', () => {
  it('Given 受け取りのフレーム / When 見分ける / Then 枠と結果を返す', () => {
    expect(parseRouletteTakeawayReceipt(JSON.stringify({ type: 'takeaway.receipt', slot: 'result', result: 'too-soon' }))).toMatchObject({
      slot: 'result',
      result: 'too-soon',
    });
  });

  it.each([
    ['お題のフレーム', JSON.stringify({ type: 'topic', state: { topic: null } })],
    ['結果が無い受け取り', JSON.stringify({ type: 'takeaway.receipt', slot: 'result' })],
    ['壊れた JSON', '{"type":'],
  ])('Given %s / When 見分ける / Then null', (_label, raw) => {
    expect(parseRouletteTakeawayReceipt(raw)).toBeNull();
  });
});
