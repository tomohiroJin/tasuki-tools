import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RoundView } from '@tasuki/amida-core';
import { saveResumeIdentity } from '@tasuki/sync-client';
import { outsideBase } from '@tasuki/test-css/font-base';
import { App } from '../src/App';
import { CLEAR_ALL, TEMPLATE_TOGGLE, VIEW_LIST, swapButtonLabel } from '../src/copy';
import { JOINED, RESUME, ROSTER_FRAME, ScriptedWebSocket, amidaFrame, latestSocket, pickingRound, revealedRound } from './support/amida-states';

vi.mock('../src/router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/router')>()),
  redirectTo: vi.fn(),
}));

beforeEach(() => {
  ScriptedWebSocket.instances = [];
  vi.stubGlobal('WebSocket', ScriptedWebSocket);
  localStorage.clear();
  window.history.replaceState(null, '', '/amida/?room=R1');
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/** 描いた画面の文字を 1 本にする（名前・行き先は固定データで、ひらがな・カタカナ・常用の字）。SVG の字も含む */
function renderedText(): string {
  return document.body.textContent ?? '';
}

function renderWith(round: RoundView | null | undefined, reduced = false): void {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: reduced,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  saveResumeIdentity(RESUME);
  render(<App />);
  act(() => {
    latestSocket().open();
    if (round === undefined) return;
    latestSocket().deliver(JOINED);
    latestSocket().deliver(ROSTER_FRAME);
    latestSocket().deliver(amidaFrame(round));
  });
}

/**
 * @requirements #735（文言は書体の base 層に収める。画面に直書きした字・amida-core から引いた字も拾う）
 */
describe('描いたあみだくじの文字は書体の常用の層に収まる', () => {
  it('対照: 検査は base 層に無い字を拾う（拾えない検査は常に緑になる）', () => {
    expect(outsideBase(['当番なし'])).not.toEqual([]);
  });

  it.each([
    ['参加の途中', undefined, false],
    ['用意', null, false],
    ['選ぶ（伏せる）', pickingRound(), false],
    ['選ぶ（伏せない・お休みの列）', pickingRound({ hidden: false, destinations: ['朝会', 'レビュー', null, null] }), false],
    ['開いた（演出の途中）', revealedRound(), false],
    ['開いた（結果・手直しあり）', revealedRound({}, { owners: ['p3', 'p2', 'p1'] }), true],
  ] as [string, RoundView | null | undefined, boolean][])('Given %s / When 画面を描く / Then 外れる字は無く、描けている', (_label, round, reduced) => {
    renderWith(round, reduced);
    expect(outsideBase([renderedText()])).toEqual([]);
    expect(renderedText().length).toBeGreaterThan(5);
  });

  it('Given 結果の表 / When 入れ替えを選ぶ・Esc で外す / Then 読み上げの字も外れない', () => {
    renderWith(revealedRound(), true);
    fireEvent.click(screen.getByRole('tab', { name: VIEW_LIST }));
    fireEvent.click(screen.getByRole('button', { name: swapButtonLabel('朝会') }));
    expect(outsideBase([renderedText()])).toEqual([]);
    fireEvent.keyDown(document.body, { key: 'Escape' });
    fireEvent.click(screen.getByRole('button', { name: swapButtonLabel('朝会') }));
    fireEvent.click(screen.getByRole('button', { name: swapButtonLabel('お休み') }));
    expect(outsideBase([renderedText()])).toEqual([]);
  });

  it('Given 用意の画面 / When テンプレートを開き、行き先を入れて全部消す / Then 読み上げの字も外れない', () => {
    renderWith(null);
    fireEvent.click(screen.getByRole('button', { name: TEMPLATE_TOGGLE }));
    fireEvent.change(screen.getByLabelText('行き先を足す'), { target: { value: '朝会' } });
    expect(outsideBase([renderedText()])).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: CLEAR_ALL }));
    expect(outsideBase([renderedText()])).toEqual([]);
  });

  it('Given エラーフレーム / When 受ける / Then 出た文言の字も外れない', () => {
    renderWith(null);
    act(() => {
      latestSocket().deliver({ type: 'error', code: 'AMIDA_STILL_REVEALING', message: 'x' });
    });
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(outsideBase([renderedText()])).toEqual([]);
  });
});
