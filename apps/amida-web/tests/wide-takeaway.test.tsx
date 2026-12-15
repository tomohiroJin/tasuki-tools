/**
 * 持ち帰りの帯の置き場（#784・設計 §9.2）。広い幅（64rem 以上）は枠の下の帯（`.amida-strip`）の中、狭い幅は枠の外・下。
 * 選ぶ段には、広い幅でだけ同じ大きさの見えない写しを置き、段の間で帯・盤の高さを動かさない。
 */
import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RoundView } from '@tasuki/amida-core';
import { saveResumeIdentity } from '@tasuki/sync-client';
import { App } from '../src/App';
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
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** 幅が 64rem 以上かだけを答える matchMedia（動きを減らす設定は「いいえ」） */
function stubWidth(wide: boolean): void {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: wide && query === '(min-width: 64rem)',
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

function renderRoom(round: RoundView): void {
  saveResumeIdentity(RESUME);
  render(<App />);
  act(() => {
    latestSocket().open();
    latestSocket().deliver(JOINED);
    latestSocket().deliver(ROSTER_FRAME);
    latestSocket().deliver(amidaFrame(round));
  });
}

/** 演出の時計を終わりまで進める（結果の段の持ち帰りの帯が押せる状態になるまで） */
const finishReveal = (): void => {
  act(() => {
    vi.advanceTimersByTime(60_000);
  });
};

const real = (): HTMLElement | null => document.querySelector<HTMLElement>('.amida-takeaway:not(.amida-ghost)');
const ghost = (): HTMLElement | null => document.querySelector<HTMLElement>('.amida-takeaway.amida-ghost');

describe('持ち帰りの帯の置き場', () => {
  it('Given 広い幅の結果の段 / When 帯を探す / Then 枠の下の帯（.amida-strip）の中にあり、枠の外には無い', () => {
    stubWidth(true);
    renderRoom(revealedRound());
    finishReveal();
    expect(real()?.closest('.amida-strip')).not.toBeNull();
    expect(real()?.closest('.amida-strip-extra')).not.toBeNull();
    expect(document.querySelectorAll('.amida-takeaway:not(.amida-ghost)')).toHaveLength(1);
  });

  it('Given 狭い幅の結果の段 / When 帯を探す / Then 枠（.amida-frame）の外・下に 1 つだけある（今のまま）', () => {
    stubWidth(false);
    renderRoom(revealedRound());
    finishReveal();
    const takeaway = real();
    expect(takeaway).not.toBeNull();
    expect(takeaway?.closest('.amida-frame')).toBeNull();
    expect(document.querySelector('.amida-strip-extra')).toBeNull();
    expect(document.querySelectorAll('.amida-takeaway:not(.amida-ghost)')).toHaveLength(1);
  });

  it('Given 広い幅の選ぶ段 / When 帯を探す / Then 持ち帰りの帯の見えない写しが帯の中にあり、読み上げからは隠れ、操作できない', () => {
    stubWidth(true);
    renderRoom(pickingRound());
    const copy = ghost();
    expect(copy).not.toBeNull();
    expect(copy?.closest('.amida-strip-extra')).not.toBeNull();
    expect(copy?.getAttribute('aria-hidden')).toBe('true');
    expect(copy?.querySelector('button')).toBeDisabled();
    expect(real()).toBeNull();
  });

  it('Given 狭い幅の選ぶ段 / When 帯を探す / Then 持ち帰りの帯の写しは置かない（帯は枠の下に出るだけで、段の間の高さは枠の外）', () => {
    stubWidth(false);
    renderRoom(pickingRound());
    expect(ghost()).toBeNull();
    expect(document.querySelector('.amida-strip-extra')).toBeNull();
  });
});
