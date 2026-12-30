import { act, fireEvent, render, screen } from '@testing-library/react';
import { LIST_ADD_BUTTON, LIST_ADD_LABEL, LIST_CLEAR_BUTTON, LIST_CLEAR_TEXT_SUFFIX, LIST_REJECTED_HEADING, LIST_LISTED_SUFFIX, LIST_MORE_PREFIX, LIST_REMOVE_BUTTON } from '../src/copy';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveResumeIdentity } from '@tasuki/sync-client';
import { App } from '../src/App';
import { outsideBase } from '@tasuki/test-css/font-base';
import { IDLE_STATE, RESUME, ScriptedWebSocket, latestSocket } from './support/scripted-web-socket';

vi.mock('../src/router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/router')>()),
  redirectTo: vi.fn(),
}));

beforeEach(() => {
  ScriptedWebSocket.instances = [];
  vi.stubGlobal('WebSocket', ScriptedWebSocket);
  localStorage.clear();
  window.history.replaceState(null, '', '/topic/?room=R1');
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/** 利用者の内容（ルームコード・表示名・お題）は ASCII にして、判定から外れるようにする。 */
const TOPIC = { title: 'FizzBuzz', body: 'fizz', source: 'manual' as const };

/** 描いた画面の文字（見出し・ボタン・ラベル・選択肢・知らせ）を 1 本にする。 */
function renderedText(): string {
  return document.body.textContent ?? '';
}

/**
 * @requirements #91 spec §5.4（UI 文言は書体の base 層に収める）
 */
describe('描いたお題ツールの文字は書体の常用の層に収まる', () => {
  it.each([
    ['お題なし・未解錠', IDLE_STATE],
    ['お題あり・生成中・解錠済み', { ...IDLE_STATE, topic: TOPIC, generating: true, aiUnlocked: true }],
    ['定型に落ちた', { ...IDLE_STATE, topic: { ...TOPIC, source: 'fallback' as const }, degraded: true }],
    ['一覧あり', { ...IDLE_STATE, list: { items: [{ id: 't-1', title: 'a', votes: null, raised: false }], nextId: 2 } }],
    [
      '場に出た印のある一覧',
      {
        ...IDLE_STATE,
        topic: TOPIC,
        list: {
          items: [
            { id: 't-1', title: TOPIC.title, votes: null, raised: true },
            { id: 't-2', title: 'a', votes: null, raised: true },
          ],
          nextId: 3,
        },
      },
    ],
  ])('Given %s / When 画面を描く / Then 外れる字は無い', (_label, state) => {
    // Given
    saveResumeIdentity(RESUME);
    render(<App />);
    // When
    act(() => {
      latestSocket().open();
      latestSocket().deliver({ type: 'room.joined', code: 'R1', participantId: 'p1', resumeToken: 't1' });
      latestSocket().deliver({ type: 'topic', state });
    });
    // Then（描けていることも固定する。空の画面なら何も外れない）
    expect(outsideBase([renderedText()])).toEqual([]);
    expect(renderedText().length).toBeGreaterThan(40);
  });

  // 一覧（#448）は、押して初めて出る字（操作・足せなかった理由・確かめ）がある
  it('Given 一覧の操作・足せなかった行・確かめを出した / When 画面を描く / Then 外れる字は無い', () => {
    saveResumeIdentity(RESUME);
    render(<App />);
    act(() => {
      latestSocket().open();
      latestSocket().deliver({ type: 'room.joined', code: 'R1', participantId: 'p1', resumeToken: 't1' });
      latestSocket().deliver({ type: 'topic', state: { ...IDLE_STATE, list: { items: [{ id: 't-1', title: 'a', votes: null, raised: false }], nextId: 2 } } });
    });
    fireEvent.change(screen.getByLabelText(LIST_ADD_LABEL), { target: { value: `a\n${'x'.repeat(41)}\n${'y'.repeat(41)}\n${'z'.repeat(41)}\n${'w'.repeat(41)}` } });
    fireEvent.click(screen.getByRole('button', { name: LIST_ADD_BUTTON }));
    fireEvent.click(screen.getByRole('button', { name: 'a' }));
    fireEvent.click(screen.getByRole('button', { name: LIST_CLEAR_BUTTON }));
    expect(renderedText()).toContain(LIST_REJECTED_HEADING);
    expect(renderedText()).toContain(LIST_LISTED_SUFFIX);
    expect(renderedText()).toContain(LIST_MORE_PREFIX);
    expect(renderedText()).toContain(LIST_REMOVE_BUTTON);
    expect(renderedText()).toContain(LIST_CLEAR_TEXT_SUFFIX);
    expect(outsideBase([renderedText()])).toEqual([]);
  });
});
