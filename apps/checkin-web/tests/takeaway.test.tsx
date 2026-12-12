/**
 * 持ち帰りに入れる（#741）。札が開いた後の結果の Markdown コピーの隣に「持ち帰りに入れる」が出て、
 * 押すとコピーと同じ文字列を、やり方の側（checkin / checkout）の枠で送る。匿名の回は名前を 1 文字も送らない。
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { saveResumeIdentity } from '@tasuki/sync-client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { revealMarkdown } from '../src/reveal-markdown';
import { parseCheckinTakeawayReceipt } from '../src/server-message';
import { CheckinRoom } from '../src/screens/CheckinRoom';
import { RESUME, ROSTER_FRAME, ScriptedWebSocket, latestSocket, openCheckin } from './support/scripted-web-socket';

vi.mock('../src/router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/router')>()),
  redirectTo: vi.fn(),
}));

const NOW = Date.UTC(2026, 10, 23, 5, 5, 30);

beforeEach(() => {
  ScriptedWebSocket.instances = [];
  vi.stubGlobal('WebSocket', ScriptedWebSocket);
  vi.spyOn(Date, 'now').mockReturnValue(NOW);
  localStorage.clear();
  saveResumeIdentity(RESUME);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const seats = [
  { id: 'p1', name: 'あや', played: true },
  { id: 'p2', name: 'ゆう', played: true },
];
const namedPiles = [
  { card: 'sunny', count: 2, names: ['あや', 'ゆう'] },
  { card: 'cloudy', count: 0, names: [] },
  { card: 'rain', count: 0, names: [] },
  { card: 'thunder', count: 0, names: [] },
];
const anonymousPiles = namedPiles.map(({ card, count }) => ({ card, count }));
const rotiPiles = ['1', '2', '3', '4', '5'].map((card) => ({ card, count: card === '4' ? 2 : 0 }));

function enterRevealed(round: { method: string; visibility: 'named' | 'anonymous'; piles: unknown[] }): void {
  render(<CheckinRoom roomCode="R1" />);
  const s = openCheckin();
  act(() => {
    latestSocket().open();
    latestSocket().deliver({ type: 'room.joined', code: 'R1', participantId: 'p1', resumeToken: 't1' });
    latestSocket().deliver(ROSTER_FRAME);
    latestSocket().deliver({ type: 'checkin', state: { ...s, round: { ...s.round, ...round, status: 'revealed', seq: 3, seats } } });
  });
}

const PUT = { name: '持ち帰りに入れる' };
const puts = () => latestSocket().sentJson().filter((m) => m.command === 'takeaway.put');
const expectedMarkdown = (method: string, visibility: 'named' | 'anonymous', piles: unknown[]) =>
  revealMarkdown({ method: method as 'weather', visibility, piles: piles as never, nowMs: NOW, tzOffsetMin: -new Date(NOW).getTimezoneOffset() });

describe('チェックインの持ち帰り', () => {
  it('Given 名前つきで開いた / When 持ち帰りに入れるを押す / Then コピーと同じ文字列を checkin の枠で送る', () => {
    enterRevealed({ method: 'weather', visibility: 'named', piles: namedPiles });
    fireEvent.click(screen.getByRole('button', PUT));
    expect(puts()).toEqual([{ command: 'takeaway.put', slot: 'checkin', markdown: expectedMarkdown('weather', 'named', namedPiles) }]);
    expect(puts()[0]!.markdown).toContain('- 晴れ: 2 人\n  - あや\n  - ゆう');
  });

  it('Given 終わりの側のやり方で開いた / When 持ち帰りに入れるを押す / Then checkout の枠で送る', () => {
    enterRevealed({ method: 'roti', visibility: 'anonymous', piles: rotiPiles });
    fireEvent.click(screen.getByRole('button', PUT));
    expect(puts()).toEqual([{ command: 'takeaway.put', slot: 'checkout', markdown: expectedMarkdown('roti', 'anonymous', rotiPiles) }]);
  });

  it.each([
    ['名前を持たない山', anonymousPiles],
    ['名前を持っている山（サーバーの誤りでも書かない）', namedPiles],
  ])('Given 匿名で開いた・%s / When 持ち帰りに入れるを押す / Then 送る文字列に参加者の名前が 1 文字も無い', (_label, piles) => {
    enterRevealed({ method: 'weather', visibility: 'anonymous', piles });
    fireEvent.click(screen.getByRole('button', PUT));
    const markdown = puts()[0]!.markdown as string;
    expect(markdown).toContain('公開の仕方: 匿名');
    for (const name of ['あや', 'ゆう']) expect(markdown).not.toContain(name);
  });

  it('Given 札がまだ開いていない回 / When 画面を見る / Then 持ち帰りに入れるは出ない', () => {
    render(<CheckinRoom roomCode="R1" />);
    act(() => {
      latestSocket().open();
      latestSocket().deliver({ type: 'room.joined', code: 'R1', participantId: 'p1', resumeToken: 't1' });
      latestSocket().deliver(ROSTER_FRAME);
      latestSocket().deliver({ type: 'checkin', state: openCheckin() });
    });
    expect(screen.queryByRole('button', PUT)).toBeNull();
  });

  it('Given 送った / When 受け取り stored が届く / Then 入れましたを出し 同期の古い印を立てない', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    enterRevealed({ method: 'weather', visibility: 'named', piles: namedPiles });
    fireEvent.click(screen.getByRole('button', PUT));
    act(() => latestSocket().deliver({ type: 'takeaway.receipt', slot: 'checkin', result: 'stored' }));
    expect(screen.getByRole('button', { name: '持ち帰りに入れました' })).toBeTruthy();
    expect(screen.getByText('持ち帰りに入れました。選択画面の「持ち帰り」で見られます。')).toBeTruthy();
    expect(warn).not.toHaveBeenCalled();
  });
});

describe('チェックインの受け取りの見分け', () => {
  it('Given 受け取りのフレーム / When 見分ける / Then 枠と結果を返す', () => {
    expect(parseCheckinTakeawayReceipt(JSON.stringify({ type: 'takeaway.receipt', slot: 'checkin', result: 'full' }))).toMatchObject({
      slot: 'checkin',
      result: 'full',
    });
  });

  it.each([
    ['お題のフレーム', JSON.stringify({ type: 'topic', state: { topic: null } })],
    ['結果が無い受け取り', JSON.stringify({ type: 'takeaway.receipt', slot: 'checkin' })],
    ['壊れた JSON', '{"type":'],
  ])('Given %s / When 見分ける / Then null', (_label, raw) => {
    expect(parseCheckinTakeawayReceipt(raw)).toBeNull();
  });
});
