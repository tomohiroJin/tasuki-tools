/**
 * メモのルームの画面の流れ（#956・設計 §5）。偽の WebSocket で通す。
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveResumeIdentity } from '@tasuki/sync-client';
import { memoErrorMessageFor } from '@tasuki/memo-core';
import { App } from '../src/App';
import {
  ADD_BUTTON,
  BODY_LABEL,
  DISCARD_BUTTON,
  EMPTY_LIST,
  KEYWORD_LABEL,
  NOTICE_EPHEMERAL,
  NOTICE_SECRET,
  RESTORE_BLOCKED,
  RESTORE_BUTTON,
  UNCONFIRMED,
  ADDED_ONE,
  addedMany,
} from '../src/copy';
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
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const deliver = (msg: unknown): void => {
  act(() => {
    latestSocket().deliver(msg);
  });
};

function enter(items = [] as ReturnType<typeof item>[]): void {
  saveResumeIdentity(RESUME);
  render(<App />);
  act(() => {
    latestSocket().open();
  });
  deliver(JOINED);
  deliver(ROSTER_FRAME);
  deliver(memoFrame(items));
}

const keyword = () => screen.getByLabelText<HTMLInputElement>(KEYWORD_LABEL);
const body = () => screen.getByLabelText<HTMLTextAreaElement>(BODY_LABEL);
const type = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } });
const enterKey = (field: HTMLElement, over: Record<string, unknown> = {}) => fireEvent.keyDown(field, { key: 'Enter', keyCode: 13, ...over });
const adds = () => latestSocket().sentJson().filter((m) => m.command === 'memo.add');
const add = (k: string, b: string) => {
  type(keyword(), k);
  type(body(), b);
  enterKey(body());
};

describe('メモのルーム', () => {
  it('Given ツールの宣言 / When 繋ぐ / Then ?tool=memo で繋ぐ', () => {
    saveResumeIdentity(RESUME);
    render(<App />);
    expect(latestSocket().url).toMatch(/\/ws\?tool=memo$/);
  });

  it('Given 空の一覧 / When 開く / Then 書くものの一言と、消えること・秘密の文が出る', () => {
    enter();
    expect(screen.getByText(EMPTY_LIST)).toBeInTheDocument();
    expect(screen.getByText(NOTICE_EPHEMERAL)).toBeInTheDocument();
    expect(screen.getByText(NOTICE_SECRET)).toBeInTheDocument();
  });

  it('Given 1 件 / When 一覧を描く / Then 時刻・キーワード … 内容・書いた人が並ぶ', () => {
    enter([item(1, { keyword: '認可', body: '確かめる', at: new Date(2026, 0, 1, 9, 5).getTime() })]);
    expect(screen.getByRole('listitem').textContent).toBe('09:05認可 … 確かめるゆう');
  });

  it('Given キーワードの欄 / When Enter / Then 内容の欄へ移り、何も送らない', () => {
    enter();
    type(keyword(), '認可');
    keyword().focus();
    enterKey(keyword());
    expect(body()).toHaveFocus();
    expect(adds()).toEqual([]);
  });

  it('Given 2 つの欄 / When 内容の欄で Enter / Then 送って欄を空にし、キーワードの欄へ戻る', () => {
    enter();
    body().focus();
    add('認可', '確かめる');
    expect(adds()).toEqual([{ command: 'memo.add', seq: 1, keyword: '認可', body: '確かめる' }]);
    expect(keyword()).toHaveValue('');
    expect(body()).toHaveValue('');
    expect(keyword()).toHaveFocus();
  });

  it('Given 欄の字 / When 「足す」を押す / Then 同じように送る', () => {
    enter();
    type(body(), '内容だけ');
    fireEvent.click(screen.getByRole('button', { name: ADD_BUTTON }));
    expect(adds()).toEqual([{ command: 'memo.add', seq: 1, keyword: '', body: '内容だけ' }]);
    expect(keyword()).toHaveFocus();
  });

  it('Given 変換中 / When Enter（isComposing か keyCode 229） / Then 送らず、欄も移らない', () => {
    enter();
    type(keyword(), 'にんか');
    keyword().focus();
    enterKey(keyword(), { isComposing: true });
    enterKey(keyword(), { keyCode: 229 });
    expect(keyword()).toHaveFocus();
    type(body(), 'かくにん');
    body().focus();
    enterKey(body(), { isComposing: true });
    enterKey(body(), { keyCode: 229 });
    expect(adds()).toEqual([]);
    expect(body()).toHaveValue('かくにん');
  });

  it('Given 両方空・長すぎる / When 足す / Then 送らずに理由を出し、字は残す', () => {
    enter();
    add('', '');
    expect(screen.getByRole('alert')).toHaveTextContent(memoErrorMessageFor('MEMO_EMPTY'));
    add('あ'.repeat(41), '');
    expect(screen.getByRole('alert')).toHaveTextContent(memoErrorMessageFor('MEMO_KEYWORD_TOO_LONG'));
    expect(keyword()).toHaveValue('あ'.repeat(41));
    expect(adds()).toEqual([]);
  });

  it('Given 送った 1 件 / When 断られる / Then 理由と「欄に戻す」が出て、押すと字が欄に戻る', () => {
    enter();
    add('認可', '確かめる');
    deliver(ack(1, 'RATE_LIMITED'));
    expect(screen.getByText(memoErrorMessageFor('RATE_LIMITED'))).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: RESTORE_BUTTON }));
    expect(keyword()).toHaveValue('認可');
    expect(body()).toHaveValue('確かめる');
    expect(screen.queryByText(memoErrorMessageFor('RATE_LIMITED'))).toBeNull();
  });

  it('Given 欄に書きかけ / When 「欄に戻す」を押す / Then 上書きせず、戻す 1 件も残る。欄を空にすると戻せる', () => {
    enter();
    add('認可', '確かめる');
    deliver(ack(1, 'RATE_LIMITED'));
    type(body(), '書きかけ');
    const restore = screen.getByRole('button', { name: RESTORE_BUTTON });
    expect(restore).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(restore);
    expect(body()).toHaveValue('書きかけ');
    expect(screen.getByText(RESTORE_BLOCKED)).toBeInTheDocument();
    type(body(), '');
    fireEvent.click(restore);
    expect(body()).toHaveValue('確かめる');
  });

  it('Given 断られた 1 件 / When 「消す」を押す / Then 消える', () => {
    enter();
    add('認可', '');
    deliver(ack(1, 'MEMO_FULL'));
    fireEvent.click(screen.getByRole('button', { name: DISCARD_BUTTON }));
    expect(screen.queryByText(memoErrorMessageFor('MEMO_FULL'))).toBeNull();
  });

  it('Given 返事が来ていない 1 件 / When 切れる / Then 確かめられないことと「欄に戻す」が出て、欄は残り、送れない', () => {
    enter();
    add('認可', '確かめる');
    type(body(), '書きかけ');
    act(() => {
      latestSocket().drop();
    });
    expect(screen.getByText(UNCONFIRMED)).toBeInTheDocument();
    enterKey(body());
    expect(adds()).toHaveLength(1);
    expect(body()).toHaveValue('書きかけ');
  });

  it('Given 返事の代わりに失敗の知らせ（境界の拒否など） / When 届く / Then 送った 1 件は字ごと残る', () => {
    enter();
    add('認可', '確かめる');
    deliver({ type: 'error', code: 'INVALID_COMMAND', message: memoErrorMessageFor('INVALID_COMMAND') });
    fireEvent.click(screen.getByRole('button', { name: RESTORE_BUTTON }));
    expect(body()).toHaveValue('確かめる');
  });

  it('Given 送った 1 件 / When 足せた返事 / Then 何も残らない', () => {
    enter();
    add('認可', '');
    deliver(memoFrame([item(1, { keyword: '認可', by: 'あや' })]));
    deliver(ack(1, 'added'));
    expect(screen.queryByRole('button', { name: RESTORE_BUTTON })).toBeNull();
  });
});

describe('ほかの人の操作で入力欄を変えない', () => {
  it('Given 書きかけ・選択範囲・フォーカス / When ほかの人が 10 件足す / Then 同じ要素のまま、値・選択範囲・フォーカスが変わらない', () => {
    enter();
    type(body(), 'にほんご');
    const field = body();
    field.focus();
    field.setSelectionRange(1, 3);
    fireEvent.compositionStart(field);
    for (let n = 1; n <= 10; n += 1) deliver(memoFrame(Array.from({ length: n }, (_, i) => item(i + 1))));
    expect(body()).toBe(field);
    expect(field).toHaveFocus();
    expect(field).toHaveValue('にほんご');
    expect([field.selectionStart, field.selectionEnd]).toEqual([1, 3]);
    expect(screen.getAllByRole('listitem')).toHaveLength(10);
  });
});

/** jsdom は大きさを持たないので、一覧の寸法を差し込む */
function sizeList(scrollTop: number): HTMLElement {
  const list = document.querySelector<HTMLElement>('.memo-scroll')!;
  Object.defineProperty(list, 'clientHeight', { configurable: true, get: () => 100 });
  Object.defineProperty(list, 'scrollHeight', { configurable: true, get: () => 100 + 50 * list.querySelectorAll('li').length });
  list.scrollTop = scrollTop;
  fireEvent.scroll(list);
  return list;
}

describe('一覧の位置', () => {
  it('Given 末尾を見ている / When 足される / Then 新しい末尾へ送る', () => {
    enter([item(1), item(2)]);
    const list = sizeList(100);
    deliver(memoFrame([item(1), item(2), item(3)]));
    expect(list.scrollTop).toBe(250);
  });

  it('Given 途中を読んでいる / When 足される / Then 位置を保つ', () => {
    enter([item(1), item(2)]);
    const list = sizeList(20);
    deliver(memoFrame([item(1), item(2), item(3)]));
    expect(list.scrollTop).toBe(20);
  });
});

const live = () => document.querySelector('[aria-live="polite"].memo-live')?.textContent ?? '';

describe('ほかの人が足した知らせ', () => {
  it('Given 参加直後の一覧 / When 待つ / Then 読まない', () => {
    vi.useFakeTimers();
    enter([item(1)]);
    act(() => vi.advanceTimersByTime(5000));
    expect(live()).toBe('');
  });

  it('Given ほかの人が 1 件 / When 少し待つ / Then 書いた人と中身を知らせる', () => {
    vi.useFakeTimers();
    enter();
    deliver(memoFrame([item(1)]));
    act(() => vi.advanceTimersByTime(2000));
    expect(live()).toBe(ADDED_ONE('ゆう', 'K1 B1'));
  });

  it('Given 短い間に 3 件 / When 少し待つ / Then 件数にまとめる', () => {
    vi.useFakeTimers();
    enter();
    for (let n = 1; n <= 3; n += 1) {
      deliver(memoFrame(Array.from({ length: n }, (_, i) => item(i + 1))));
      act(() => vi.advanceTimersByTime(200));
    }
    act(() => vi.advanceTimersByTime(2000));
    expect(live()).toBe(addedMany(3));
  });

  it('Given 自分が足した分 / When 少し待つ / Then 読まない', () => {
    vi.useFakeTimers();
    enter();
    deliver(memoFrame([item(1, { by: 'あや' })]));
    act(() => vi.advanceTimersByTime(2000));
    expect(live()).toBe('');
  });
});
