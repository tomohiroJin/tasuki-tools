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

/**
 * 幅（64rem）の違いは、jsdom では測れない。広い幅で文書が縦に送れないこと・帯の大きさは E2E（`amida-layout`・`takeaway-put-size`）が見ている。
 * ここは、置き場が幅で分かれていない（どの幅でも 1 か所）ことだけを見る。
 */
describe('持ち帰りの帯の置き場', () => {
  it('Given 結果の段 / When 帯を探す / Then どの幅でも置き場は 1 か所: 枠（.amida-frame）の外・下に 1 つだけで、帯の中には無い', () => {
    renderRoom(revealedRound());
    finishReveal();
    expect(takeaways()).toHaveLength(1);
    expect(takeaways()[0]?.closest('.amida-frame')).toBeNull();
    expect(document.querySelector('.amida-strip-extra')).toBeNull();
  });

  it('Given 選ぶ段 / When 帯を探す / Then 持ち帰りの帯も見えない写しも置かない', () => {
    renderRoom(pickingRound());
    expect(takeaways()).toHaveLength(0);
    expect(document.querySelector('.amida-strip-extra')).toBeNull();
  });
});
