/**
 * お題の一覧から時間割を作る（#423 段 2）。組む画面はルームを通して描き、`topic` フレームも実際の経路で受ける。
 */
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveResumeIdentity } from '@tasuki/sync-client';
import { App } from '../src/App';
import {
  ADD_STEP_BUTTON,
  IMPORT_MINUTES_LABEL,
  IMPORT_UNDO_BUTTON,
  IMPORT_UNDONE_STATUS,
  LIST_RAISED_MARK,
  importAddButton,
  importAddedStatus,
  importBlockText,
  importMinutesRangeText,
  importOpenButton,
  stepMinutesLabel,
  stepNameLabel,
  stepRemoveLabel,
} from '../src/copy';
import { IDLE_AGENDA, RESUME, ScriptedWebSocket, latestSocket } from './support/scripted-web-socket';

vi.mock('../src/router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/router')>()),
  redirectTo: vi.fn(),
}));

beforeEach(() => {
  ScriptedWebSocket.instances = [];
  vi.stubGlobal('WebSocket', ScriptedWebSocket);
  localStorage.clear();
  window.history.replaceState(null, '', '/agenda/?room=R1');
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function joinedRoom(): void {
  saveResumeIdentity(RESUME);
  render(<App />);
  act(() => {
    latestSocket().open();
    latestSocket().deliver({ type: 'room.joined', code: 'R1', participantId: 'p1', resumeToken: 't1' });
    latestSocket().deliver({ type: 'agenda', state: IDLE_AGENDA });
  });
}

const item = (title: string, i: number, raised = false) => ({ id: `t-${i + 1}`, title, votes: null, raised });

function deliverList(titles: readonly string[], raisedIndex = -1): void {
  const list = { items: titles.map((t, i) => item(t, i, i === raisedIndex)), nextId: titles.length + 1 };
  act(() => latestSocket().deliver({ type: 'topic', state: { topic: null, generating: false, degraded: false, aiUnlocked: false, list } }));
}

const openButton = (n: number) => screen.queryByRole('button', { name: importOpenButton(n) });
const open = (n: number): void => {
  fireEvent.click(screen.getByRole('button', { name: importOpenButton(n) }));
};
const addButton = (n: number, m: number) => screen.getByRole('button', { name: importAddButton(n, m) });
const panelTitles = () => within(screen.getByRole('list', { name: '足すお題' })).getAllByRole('listitem').map((li) => li.textContent);
const nameValue = (n: number): string => (screen.getByRole('textbox', { name: stepNameLabel(n) }) as HTMLInputElement).value;
const minutesField = () => screen.getByRole('spinbutton', { name: IMPORT_MINUTES_LABEL }) as HTMLInputElement;
const undoButton = () => screen.queryByRole('button', { name: IMPORT_UNDO_BUTTON });
const builder = (): Element => document.querySelector('.builder')!;

const THREE = ['甲の話', '乙の話', '丙の話'];

/**
 * @requirements #423 段 2
 */
describe('お題の一覧から時間割を作る', () => {
  it('Given 一覧が空・まだ届いていない / When 組む画面 / Then 何も出ない', () => {
    joinedRoom();
    expect(screen.queryByRole('button', { name: /お題の一覧から足す/ })).toBeNull();
    deliverList([]);
    expect(screen.queryByRole('button', { name: /お題の一覧から足す/ })).toBeNull();
  });

  it('Given 一覧 3 件 / When 開く / Then 件数つきのボタンの下に並び・分・まとめて足すが出る', () => {
    joinedRoom();
    deliverList(THREE, 1);
    const toggle = openButton(3)!;
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(panelTitles()).toEqual(['甲の話', `乙の話${LIST_RAISED_MARK}`, '丙の話']);
    expect(minutesField().value).toBe('5');
    expect(addButton(3, 15)).toBeEnabled();
  });

  it('Given 開いた画面 / When 分を足し引きする / Then ボタンの合計の分が追う', () => {
    joinedRoom();
    deliverList(THREE);
    open(3);
    fireEvent.click(screen.getByRole('button', { name: '1 件を 1 分ふやす' }));
    expect(addButton(3, 18)).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: '1 件を 1 分へらす' }));
    fireEvent.click(screen.getByRole('button', { name: '1 件を 1 分へらす' }));
    expect(addButton(3, 12)).toBeEnabled();
    fireEvent.change(minutesField(), { target: { value: '' } });
    expect(screen.getByRole('button', { name: importAddButton(3, null) })).toBeDisabled();
    expect(screen.getByText(importMinutesRangeText())).toBeInTheDocument();
  });

  it('Given 開いた画面 / When 足す / Then 末尾に足して閉じ、伝えて、最初に足した行へフォーカス', () => {
    joinedRoom();
    fireEvent.click(screen.getByRole('button', { name: ADD_STEP_BUTTON }));
    deliverList(THREE);
    open(3);
    fireEvent.click(addButton(3, 15));
    expect(nameValue(2)).toBe('甲の話');
    expect(nameValue(4)).toBe('丙の話');
    expect((screen.getByRole('spinbutton', { name: stepMinutesLabel(4) }) as HTMLInputElement).value).toBe('5');
    expect(screen.queryByRole('list', { name: '足すお題' })).toBeNull();
    expect(screen.getAllByText(importAddedStatus(3)).length).toBeGreaterThan(0);
    const first = screen.getByRole('textbox', { name: stepNameLabel(2) }) as HTMLInputElement;
    expect(document.activeElement).toBe(first);
    // 狭い幅で題の先頭が隠れないように、カーソルは先頭へ
    expect([first.selectionStart, first.selectionEnd]).toEqual([0, 0]);
    expect(undoButton()).toBeInTheDocument();
  });

  it('Given 足した直後 / When 二度押しの 2 回目を受ける間 / Then 組む画面は押下を受け付けず、少しで戻る', () => {
    vi.useFakeTimers();
    joinedRoom();
    deliverList(THREE);
    open(3);
    fireEvent.click(addButton(3, 15));
    expect(builder()).toHaveAttribute('data-guard');
    // 2 回目の押し下げが何も無い所に当たっても、移したフォーカスは外さない（既定の動きを止める）
    expect(fireEvent.mouseDown(builder())).toBe(false);
    act(() => {
      vi.advanceTimersByTime(600);
    });
    expect(builder()).not.toHaveAttribute('data-guard');
    expect(fireEvent.mouseDown(builder())).toBe(true);
  });

  it('Given 足した直後 / When 元に戻す / Then 足す前の下書きになり、戻したと伝えて開くボタンへフォーカス', () => {
    joinedRoom();
    fireEvent.click(screen.getByRole('button', { name: ADD_STEP_BUTTON }));
    fireEvent.change(screen.getByRole('textbox', { name: stepNameLabel(1) }), { target: { value: '元の行' } });
    deliverList(THREE);
    open(3);
    fireEvent.click(addButton(3, 15));
    fireEvent.click(undoButton()!);
    expect(nameValue(1)).toBe('元の行');
    expect(screen.queryByRole('textbox', { name: stepNameLabel(2) })).toBeNull();
    expect(screen.getByText(IMPORT_UNDONE_STATUS)).toBeInTheDocument();
    expect(undoButton()).toBeNull();
    expect(document.activeElement).toBe(openButton(3));
  });

  it('Given 足した後に手で直した / When 見る / Then 元に戻すは出さない（知らせの行は残り、位置は動かない）', () => {
    joinedRoom();
    deliverList(THREE);
    open(3);
    fireEvent.click(addButton(3, 15));
    fireEvent.change(screen.getByRole('textbox', { name: stepNameLabel(1) }), { target: { value: '直した' } });
    expect(undoButton()).toBeNull();
    expect(document.querySelector('.builder-added')).not.toBeNull();
  });

  it('Given 足した行 / When 全部消す / Then 知らせの行も消える', () => {
    joinedRoom();
    deliverList(['甲の話']);
    open(1);
    fireEvent.click(addButton(1, 5));
    fireEvent.click(screen.getByRole('button', { name: stepRemoveLabel(1) }));
    expect(document.querySelector('.builder-added')).toBeNull();
  });

  it('Given 上限を超える / When 開く / Then 押せず、理由と次の一手が出る', () => {
    joinedRoom();
    fireEvent.click(screen.getByRole('button', { name: ADD_STEP_BUTTON }));
    fireEvent.change(screen.getByRole('spinbutton', { name: stepMinutesLabel(1) }), { target: { value: '120' } });
    deliverList(Array.from({ length: 30 }, (_, i) => `話 ${i + 1}`));
    open(30);
    fireEvent.change(minutesField(), { target: { value: '30' } });
    const button = addButton(30, 900);
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription(importBlockText('total'));
  });

  it('Given 開いている / When ほかの人が一覧を変える / Then 件数と並びが追い、空になったら閉じてフォーカスはステップを追加', () => {
    joinedRoom();
    deliverList(THREE);
    open(3);
    addButton(3, 15).focus();
    deliverList([...THREE, '丁の話']);
    expect(panelTitles()).toHaveLength(4);
    expect(addButton(4, 20)).toHaveFocus();
    deliverList([]);
    expect(screen.queryByRole('list', { name: '足すお題' })).toBeNull();
    expect(screen.getByRole('button', { name: ADD_STEP_BUTTON })).toHaveFocus();
    deliverList(THREE);
    expect(openButton(3)).toHaveAttribute('aria-expanded', 'false');
  });

  it('Given 開いていて外にフォーカス / When 一覧が空になる / Then フォーカスは奪わない', () => {
    joinedRoom();
    deliverList(THREE);
    open(3);
    const title = document.querySelector<HTMLInputElement>('.builder-title-input')!;
    title.focus();
    deliverList([]);
    expect(title).toHaveFocus();
  });

  it('Given 開いた画面 / When Esc / Then 閉じて開くボタンへ戻る', () => {
    joinedRoom();
    deliverList(THREE);
    open(3);
    addButton(3, 15).focus();
    fireEvent.keyDown(addButton(3, 15), { key: 'Escape' });
    expect(screen.queryByRole('list', { name: '足すお題' })).toBeNull();
    expect(openButton(3)).toHaveFocus();
  });
});
