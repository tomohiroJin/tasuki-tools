/**
 * 描いた画面の文字を当てる（`copy.ts` を経ない直書きの文言もここで拾う）。
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveResumeIdentity } from '@tasuki/sync-client';
import { outsideBase } from '@tasuki/test-css/font-base';
import { App } from '../src/App';
import { BODY_LABEL } from '../src/copy';
import { JOINED, RESUME, ROSTER_FRAME, ScriptedWebSocket, ack, item, latestSocket, memoFrame } from './support/memo-states';

vi.mock('../src/router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/router')>()),
  redirectTo: vi.fn(),
}));

beforeEach(() => {
  ScriptedWebSocket.instances = [];
  vi.stubGlobal('WebSocket', ScriptedWebSocket);
  localStorage.clear();
  window.history.replaceState(null, '', '/memo/?room=R1');
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/** 利用者の入力（表示名・キーワード・内容）。判定の外にするため差し引く */
const USER_TEXTS = ['あや', 'ゆう', 'K1', 'B1', '書いた字'];

const renderedText = (): string =>
  USER_TEXTS.reduce((text, user) => text.split(user).join(''), document.body.textContent ?? '');

const deliver = (msg: unknown): void => act(() => latestSocket().deliver(msg));

function enter(items: ReturnType<typeof item>[]): void {
  saveResumeIdentity(RESUME);
  render(<App />);
  act(() => latestSocket().open());
  deliver(JOINED);
  deliver(ROSTER_FRAME);
  deliver(memoFrame(items));
}

const pressEnter = () => fireEvent.keyDown(screen.getByLabelText(BODY_LABEL), { key: 'Enter', keyCode: 13 });

describe('描いたメモの画面の文字は書体の常用の層に収まる', () => {
  it.each([
    ['空の一覧', []],
    ['1 件', [item(1)]],
  ])('Given %s / When 画面を描く / Then 外れる字は無く、描けている', (_label, items) => {
    enter(items);
    expect(outsideBase([renderedText()])).toEqual([]);
    expect(renderedText().length).toBeGreaterThan(20);
  });

  it('Given 送る前の失敗と、断られて残った 1 件と切断 / When 画面を描く / Then 外れる字は無い', () => {
    enter([]);
    pressEnter();
    expect(outsideBase([renderedText()])).toEqual([]);
    fireEvent.change(screen.getByLabelText(BODY_LABEL), { target: { value: '書いた字' } });
    pressEnter();
    deliver(ack(1, 'RATE_LIMITED'));
    fireEvent.change(screen.getByLabelText(BODY_LABEL), { target: { value: '書いた字' } });
    pressEnter();
    act(() => latestSocket().drop());
    expect(outsideBase([renderedText()])).toEqual([]);
  });
});
