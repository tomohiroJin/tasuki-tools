/**
 * 持ち帰りに入れる（#741）。持ち帰りの欄の Markdown コピーの隣に「持ち帰りに入れる」が出て、
 * 押すとコピーと同じ文字列を `breakdown` の枠で送る。記録が無いときは押せない。
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveResumeIdentity } from '@tasuki/sync-client';
import type { TrackView } from '@tasuki/track-core';
import { App } from '../src/App';
import { COPY_BUTTON } from '../src/copy';
import { parseTrackTakeawayReceipt } from '../src/server-message';
import { EMPTY_TRACK, JOINED, RESUME, ROSTER_FRAME, ScriptedWebSocket, latestSocket, stoppedTrack, trackFrame } from './support/track-states';

beforeEach(() => {
  ScriptedWebSocket.instances = [];
  vi.stubGlobal('WebSocket', ScriptedWebSocket);
  vi.spyOn(performance, 'now').mockReturnValue(50_000);
  localStorage.clear();
  window.history.replaceState(null, '', '/track/?room=R1');
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function renderRoom(state: TrackView): void {
  saveResumeIdentity(RESUME);
  render(<App />);
  act(() => {
    latestSocket().open();
    latestSocket().deliver(JOINED);
    latestSocket().deliver(ROSTER_FRAME);
    latestSocket().deliver(trackFrame(state));
  });
}

const PUT = { name: '持ち帰りに入れる' };
const puts = () => latestSocket().sentJson().filter((m) => m.command === 'takeaway.put');

describe('うちわけの持ち帰り', () => {
  it('Given 記録がある / When 持ち帰りに入れるを押す / Then コピーと同じ文字列を breakdown の枠で送る', async () => {
    const writeText = vi.fn((_text: string) => Promise.resolve());
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    renderRoom(stoppedTrack());
    fireEvent.click(screen.getByRole('button', PUT));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: COPY_BUTTON }));
    });
    const sent = puts();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toEqual({ command: 'takeaway.put', slot: 'breakdown', markdown: writeText.mock.calls[0]![0] });
    expect(sent[0]!.markdown).toContain('Review');
  });

  it('Given 記録が無い / When 画面を見る / Then 持ち帰りに入れるは押せない', () => {
    renderRoom(EMPTY_TRACK);
    expect(screen.getByRole('button', PUT)).toBeDisabled();
  });

  it('Given 送った / When 受け取り stored が届く / Then 入れましたを出し 同期の古い印を立てない', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    renderRoom(stoppedTrack());
    fireEvent.click(screen.getByRole('button', PUT));
    act(() => latestSocket().deliver({ type: 'takeaway.receipt', slot: 'breakdown', result: 'stored' }));
    expect(screen.getByRole('button', { name: '持ち帰りに入れました' })).toBeTruthy();
    expect(screen.getByText('持ち帰りに入れました。選択画面の「持ち帰り」で見られます。')).toBeTruthy();
    expect(warn).not.toHaveBeenCalled();
  });
});

describe('うちわけの受け取りの見分け', () => {
  it('Given 受け取りのフレーム / When 見分ける / Then 枠と結果を返す', () => {
    expect(parseTrackTakeawayReceipt(JSON.stringify({ type: 'takeaway.receipt', slot: 'breakdown', result: 'full' }))).toMatchObject({
      slot: 'breakdown',
      result: 'full',
    });
  });

  it.each([
    ['お題のフレーム', JSON.stringify({ type: 'topic', state: { topic: null } })],
    ['結果が無い受け取り', JSON.stringify({ type: 'takeaway.receipt', slot: 'breakdown' })],
    ['壊れた JSON', '{"type":'],
  ])('Given %s / When 見分ける / Then null', (_label, raw) => {
    expect(parseTrackTakeawayReceipt(raw)).toBeNull();
  });
});
