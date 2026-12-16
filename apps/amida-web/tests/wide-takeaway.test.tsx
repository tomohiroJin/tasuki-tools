/**
 * 持ち帰りの帯の置き場（#784・設計 §9.2）。どの幅でも、枠（`.amida-frame`）の下の 1 か所に置く。
 * 幅（64rem）で置き場を替えると、幅をまたぐたびに帯が付け直されてボタンが外れる（スクロールや押下の最中に「Element is not attached」になる）ので、
 * 置き場は替えず、広い幅で文書を縦に送らせないのは CSS（舞台の高さの予算）で行う。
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

const takeaways = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>('.amida-takeaway')];

describe('持ち帰りの帯の置き場', () => {
  it.each([
    ['広い', true],
    ['狭い', false],
  ])('Given %s幅の結果の段 / When 帯を探す / Then 枠（.amida-frame）の外・下に 1 つだけあり、帯の中には無い', (_label, wide) => {
    stubWidth(wide);
    renderRoom(revealedRound());
    finishReveal();
    expect(takeaways()).toHaveLength(1);
    expect(takeaways()[0]?.closest('.amida-frame')).toBeNull();
    expect(document.querySelector('.amida-strip-extra')).toBeNull();
  });

  it.each([
    ['広い', true],
    ['狭い', false],
  ])('Given %s幅の選ぶ段 / When 帯を探す / Then 持ち帰りの帯も写しも置かない', (_label, wide) => {
    stubWidth(wide);
    renderRoom(pickingRound());
    expect(takeaways()).toHaveLength(0);
    expect(document.querySelector('.amida-strip-extra')).toBeNull();
  });
});
