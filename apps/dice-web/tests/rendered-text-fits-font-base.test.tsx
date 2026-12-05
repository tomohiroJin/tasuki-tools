import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveResumeIdentity } from '@tasuki/sync-client';
import type { RollView } from '@tasuki/dice-core';
import { outsideBase } from '@tasuki/test-css/font-base';
import { App } from '../src/App';
import { PAGE_HEADING } from '../src/copy';
import { NOTATION_LABEL, ROLL_BUTTON } from '../src/copy-input';
import { JOINED, RESUME, ROSTER_FRAME, ScriptedWebSocket, diceFrame, hiddenRoll, latestSocket, rollView } from './support/dice-states';

vi.mock('../src/router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/router')>()),
  redirectTo: vi.fn(),
}));

beforeEach(() => {
  ScriptedWebSocket.instances = [];
  vi.stubGlobal('WebSocket', ScriptedWebSocket);
  localStorage.clear();
  window.history.replaceState(null, '', '/dice/?room=R1');
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/** 描いた画面の文字を 1 本にする（名前は固定データで、ひらがな・カタカナ・漢字の常用の字） */
function renderedText(): string {
  return document.body.textContent ?? '';
}

function renderWith(rolls: RollView[] | null): void {
  saveResumeIdentity(RESUME);
  render(<App />);
  act(() => {
    latestSocket().open();
    if (rolls === null) return;
    latestSocket().deliver(JOINED);
    latestSocket().deliver(ROSTER_FRAME);
    latestSocket().deliver(diceFrame(rolls));
  });
}

/**
 * @requirements #725 設計 §6.3（文言は書体の base 層に収める）
 */
describe('描いたダイスの文字は書体の常用の層に収まる', () => {
  it('対照: 検査は base 層に無い字を拾う（拾えない検査は常に緑になる）', () => {
    expect(outsideBase(['議論'])).not.toEqual([]);
  });

  it.each([
    ['参加の途中', null],
    ['振りが無い', []],
    ['転がっている', [rollView({ elapsedMs: 0 })]],
    ['止まっている', [rollView({ elapsedMs: 1000 })]],
    ['他人の伏せた振り', [hiddenRoll({ elapsedMs: 800 })]],
    ['修正値が負', [rollView({ modifier: -2, total: 5, expr: '2D6-2', elapsedMs: 1000 })]],
  ] as [string, RollView[] | null][])('Given %s / When 画面を描く / Then 外れる字は無く、描けている', (_label, rolls) => {
    renderWith(rolls);
    expect(outsideBase([renderedText()])).toEqual([]);
    expect(renderedText().length).toBeGreaterThan(5);
  });

  it('Given 読めない式 / When 振る / Then 出たエラーの文言の字も外れない', () => {
    renderWith([]);
    expect(renderedText()).toContain(PAGE_HEADING);
    fireEvent.change(screen.getByLabelText(NOTATION_LABEL), { target: { value: 'abc' } });
    fireEvent.click(screen.getByRole('button', { name: ROLL_BUTTON }));
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(outsideBase([renderedText()])).toEqual([]);
  });
});
