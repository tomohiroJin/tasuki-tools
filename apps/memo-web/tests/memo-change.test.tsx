/**
 * 直す・編集中の表示・消す・元に戻すの画面の流れ（#956・PR 2）。偽の WebSocket で通す。
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveResumeIdentity } from '@tasuki/sync-client';
import { REMOVED_TTL_MS } from '@tasuki/memo-core';
import { connectionNoticeLine } from '@tasuki/web-kit/room';
import { App } from '../src/App';
import {
  ADD_AS_NEW_BUTTON,
  ADD_BUTTON,
  BODY_LABEL,
  CANCEL_BUTTON,
  CHANGED_BY_OTHER,
  COMPOSER_EDIT_LABEL,
  COMPOSER_LABEL,
  currentContent,
  EDITING_NOW,
  editLabel,
  GONE,
  goneContent,
  KEYWORD_LABEL,
  REMOVE_BUTTON,
  removedDetail,
  REMOVED_ONE,
  RESTORE_BLOCKED_EDITING,
  RESTORE_BUTTON,
  SAVE_BUTTON,
  SAVE_OR_CANCEL_FIRST,
  SEE_BUTTON,
  UNCONFIRMED_CHANGE,
  UNDO_BUTTON,
  UNDONE,
  BUSY,
  NOTHING_WRITTEN,
  UNDO_FAILED_GONE,
  PREVIOUS_SAVE_FAILED,
  REMOVE_FAILED,
  UNDO_FAILED,
  UNDO_FAILED_BUSY,
  UNDO_FAILED_FULL,
  LIST_LABEL,
} from '../src/copy';
import { SETTLE_MS } from '../src/press-guard';
import { JOINED, RESUME, ROSTER_FRAME, ScriptedWebSocket, ack, editingFrame, item, latestSocket, memoFrame } from './support/memo-states';

vi.mock('../src/router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/router')>()),
  redirectTo: vi.fn(),
}));

beforeEach(() => {
  vi.useFakeTimers();
  ScriptedWebSocket.instances = [];
  vi.stubGlobal('WebSocket', ScriptedWebSocket);
  localStorage.clear();
  window.history.replaceState(null, '', '/memo/?room=R1');
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const deliver = (msg: unknown): void => act(() => latestSocket().deliver(msg));
const wait = (ms = SETTLE_MS) => act(() => vi.advanceTimersByTime(ms));

const THREE = [item(1), item(2), item(3)];

function enter(items = THREE): void {
  saveResumeIdentity(RESUME);
  render(<App />);
  act(() => latestSocket().open());
  deliver(JOINED);
  deliver(ROSTER_FRAME);
  deliver(memoFrame(items));
}

const keyword = () => screen.getByLabelText<HTMLInputElement>(KEYWORD_LABEL);
const body = () => screen.getByLabelText<HTMLTextAreaElement>(BODY_LABEL);
const type = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } });
const enterKey = (field: HTMLElement, over: Record<string, unknown> = {}) => fireEvent.keyDown(field, { key: 'Enter', keyCode: 13, ...over });
const esc = (field: HTMLElement, over: Record<string, unknown> = {}) => fireEvent.keyDown(field, { key: 'Escape', keyCode: 27, ...over });
const button = (name: string) => screen.getByRole('button', { name });
const queryButton = (name: string) => screen.queryByRole('button', { name });
const press = (name: string) => fireEvent.click(button(name));
const editButton = (n: number) => button(editLabel(`K${n} … B${n}`));
const startEdit = (n: number) => fireEvent.click(editButton(n));
const sent = (command?: string) => latestSocket().sentJson().filter((m) => (command === undefined ? String(m.command).startsWith('memo.') : m.command === command));
const status = () => document.querySelector<HTMLElement>('.memo-status')!;
const tray = () => document.querySelector<HTMLElement>('.memo-tray')!;
const row = (n: number) => document.querySelector<HTMLElement>(`.memo-item[data-id="m-${n}"]`)!;
const drop = () => act(() => latestSocket().drop());
const reconnect = (ms = 60_000) => {
  wait(ms);
  act(() => latestSocket().open());
  deliver(JOINED);
};

describe('直し始める', () => {
  it('Given 足す欄の書きかけ / When 行の「直す」を押す / Then 欄がその 1 件に替わり、キーワードの欄へ移る（字は選ばない）。同じ要素のまま', () => {
    enter();
    type(keyword(), '書きかけ');
    const [k, b] = [keyword(), body()];
    startEdit(2);
    expect([keyword(), body()]).toEqual([k, b]);
    expect([k.value, b.value]).toEqual(['K2', 'B2']);
    expect(k).toHaveFocus();
    expect(k.selectionStart).toBe(k.selectionEnd);
    expect(screen.getByRole('form', { name: COMPOSER_EDIT_LABEL })).toBeInTheDocument();
    expect(button(SAVE_BUTTON)).toBeInTheDocument();
    expect(button(CANCEL_BUTTON)).toBeInTheDocument();
    expect(button(REMOVE_BUTTON)).toBeInTheDocument();
    expect(queryButton(ADD_BUTTON)).toBeNull();
    expect(row(2)).toHaveAttribute('data-editing');
    expect(editButton(2)).toHaveAttribute('aria-current', 'true');
    expect(editButton(1)).not.toHaveAttribute('aria-current');
    expect(status()).toHaveTextContent(EDITING_NOW);
    expect(sent()).toEqual([{ command: 'memo.editing', id: 'm-2' }]);
  });

  it('Given 直している 1 件（変えていない） / When 別の行の「直す」 / Then 移る', () => {
    enter();
    startEdit(1);
    startEdit(3);
    expect(keyword()).toHaveValue('K3');
    expect(sent('memo.editing').at(-1)).toEqual({ command: 'memo.editing', id: 'm-3' });
  });

  it('Given 直している 1 件（変えた） / When 別の行の「直す」 / Then 移らず、理由を出す', () => {
    enter();
    startEdit(1);
    type(body(), '変えた');
    startEdit(3);
    expect(keyword()).toHaveValue('K1');
    expect(body()).toHaveValue('変えた');
    expect(status()).toHaveTextContent(SAVE_OR_CANCEL_FIRST);
  });
});

describe('やめる', () => {
  it.each(['ボタン', 'Esc'])('Given 直している / When %sでやめる / Then 足す欄の書きかけが戻り、元の行の「直す」へ移る', (how) => {
    enter();
    type(keyword(), '書きかけ');
    startEdit(2);
    type(body(), '変えた');
    if (how === 'Esc') esc(body());
    else press(CANCEL_BUTTON);
    expect(keyword()).toHaveValue('書きかけ');
    expect(body()).toHaveValue('');
    expect(editButton(2)).toHaveFocus();
    expect(screen.getByRole('form', { name: COMPOSER_LABEL })).toBeInTheDocument();
    expect(sent('memo.editing').at(-1)).toEqual({ command: 'memo.editing', id: null });
    expect(sent('memo.edit')).toEqual([]);
  });

  it('Given 変換中 / When Esc / Then 何もしない', () => {
    enter();
    startEdit(2);
    esc(body(), { isComposing: true });
    esc(body(), { keyCode: 229 });
    expect(body()).toHaveValue('B2');
    expect(button(CANCEL_BUTTON)).toBeInTheDocument();
  });
});

describe('保存', () => {
  it('Given 直した字 / When 内容の欄で Enter / Then 送り、返事が来るまで閉じない。saved で閉じて元の行の「直す」へ移る', () => {
    enter();
    type(keyword(), '書きかけ');
    startEdit(2);
    type(body(), '直した');
    body().focus();
    enterKey(body());
    expect(sent('memo.edit')).toEqual([{ command: 'memo.edit', seq: 1, id: 'm-2', keyword: 'K2', body: '直した' }]);
    expect(body()).toHaveValue('直した');
    expect(button(SAVE_BUTTON)).toHaveAttribute('aria-disabled', 'true');
    enterKey(body());
    press(SAVE_BUTTON);
    expect(sent('memo.edit')).toHaveLength(1);
    deliver(memoFrame([item(1), item(2, { body: '直した' }), item(3)]));
    expect(status()).not.toHaveTextContent(CHANGED_BY_OTHER);
    deliver(ack(1, 'saved'));
    expect(keyword()).toHaveValue('書きかけ');
    expect(button(ADD_BUTTON)).toBeInTheDocument();
    expect(button(editLabel('K2 … 直した'))).toHaveFocus();
  });

  it('Given 保存を送った後に書き足した / When saved / Then 閉じずに字を残し、もう一度「編集中」を送る', () => {
    enter();
    startEdit(2);
    type(body(), '直した');
    press(SAVE_BUTTON);
    type(body(), '直したと追記');
    deliver(memoFrame([item(1), item(2, { body: '直した' }), item(3)]));
    deliver(ack(1, 'saved'));
    expect(body()).toHaveValue('直したと追記');
    expect(status()).not.toHaveTextContent(CHANGED_BY_OTHER);
    expect(sent('memo.editing')).toHaveLength(2);
  });

  it('Given 両方空にした / When 保存 / Then 送らずに理由を出し、字は残す', () => {
    enter();
    startEdit(2);
    type(keyword(), '');
    type(body(), '');
    press(SAVE_BUTTON);
    expect(screen.getByRole('alert')).toHaveTextContent(NOTHING_WRITTEN);
    expect(sent('memo.edit')).toEqual([]);
  });

  it('Given 保存を断られた / When 返事が届く / Then 理由を状態の行に出し、字は残して直し続けられる', () => {
    enter();
    startEdit(2);
    type(body(), '直した');
    press(SAVE_BUTTON);
    deliver(ack(1, 'RATE_LIMITED'));
    expect(status()).toHaveTextContent(BUSY);
    expect(body()).toHaveValue('直した');
    press(SAVE_BUTTON);
    expect(sent('memo.edit')).toHaveLength(2);
  });

  it('Given 切断中 / When 保存を押す / Then 送らず、接続の状態を出す', () => {
    enter();
    startEdit(2);
    drop();
    press(SAVE_BUTTON);
    expect(status()).toHaveTextContent(connectionNoticeLine('reconnecting'));
    expect(body()).toHaveValue('B2');
  });

  it('Given 返事待ちの保存 / When 切れる / Then 分からないことを出して字を残し、繋ぎ直したら「編集中」を送り直す', () => {
    enter();
    startEdit(2);
    press(SAVE_BUTTON);
    drop();
    expect(status()).toHaveTextContent(UNCONFIRMED_CHANGE);
    expect(body()).toHaveValue('B2');
    reconnect();
    expect(latestSocket().sentJson()).toContainEqual({ command: 'memo.editing', id: 'm-2' });
    press(SAVE_BUTTON);
    expect(sent('memo.edit')).toHaveLength(1);
  });
});

describe('ほかの人が先に直した・消した', () => {
  it('Given 直している間に中身が変わった / When 配信が届く / Then 状態の行と受け皿で今の中身を知らせ、保存は止めない', () => {
    enter();
    startEdit(2);
    type(body(), '自分の字');
    deliver(memoFrame([item(1), item(2, { body: '相手の字' }), item(3)]));
    expect(status()).toHaveTextContent(CHANGED_BY_OTHER);
    expect(tray()).toHaveTextContent(currentContent('K2 … 相手の字'));
    expect(body()).toHaveValue('自分の字');
    press(SAVE_BUTTON);
    expect(sent('memo.edit')).toHaveLength(1);
  });

  it('Given 直している間に、自分の欄と同じ字へほかの人が直した / When 配信が届く / Then 知らせない', () => {
    enter();
    startEdit(2);
    type(body(), '同じ字');
    deliver(memoFrame([item(1), item(2, { body: '同じ字' }), item(3)]));
    expect(status()).not.toHaveTextContent(CHANGED_BY_OTHER);
  });

  it('Given 直している 1 件が消された / When 配信が届く / Then 字を残して知らせ、「保存」が「新しく足す」に替わる。すぐの押下は受けない', () => {
    enter();
    startEdit(2);
    type(body(), '自分の字');
    body().focus();
    deliver(memoFrame([item(1), item(3)]));
    expect(status()).toHaveTextContent(GONE);
    expect(tray()).toHaveTextContent(goneContent('K2 … B2'));
    expect(body()).toHaveValue('自分の字');
    expect(body()).toHaveFocus();
    expect(queryButton(SAVE_BUTTON)).toBeNull();
    // 消された後は、欄の幅を保つ必要が無いので出さない
    expect(queryButton(REMOVE_BUTTON)).toBeNull();
    press(ADD_AS_NEW_BUTTON);
    expect(sent('memo.add')).toEqual([]);
    wait();
    press(ADD_AS_NEW_BUTTON);
    expect(sent('memo.add')).toEqual([{ command: 'memo.add', seq: 1, keyword: 'K2', body: '自分の字', topicId: null }]);
    expect(body()).toHaveValue('');
    expect(keyword()).toHaveFocus();
  });

  it('Given 消された後に戻された / When 配信が届く / Then 「保存」に戻り、「編集中」を送り直す', () => {
    enter();
    startEdit(2);
    deliver(memoFrame([item(1), item(3)]));
    deliver(memoFrame(THREE));
    expect(button(SAVE_BUTTON)).toBeInTheDocument();
    expect(status()).not.toHaveTextContent(GONE);
    expect(sent('memo.editing').at(-1)).toEqual({ command: 'memo.editing', id: 'm-2' });
  });
});

describe('消す・元に戻す', () => {
  const removeSecond = () => {
    enter();
    type(keyword(), '書きかけ');
    startEdit(2);
    press(REMOVE_BUTTON);
    deliver(memoFrame([item(1), item(3)]));
    deliver(ack(1, 'removed'));
  };

  it('Given 直している / When 「消す」を押す / Then 返事の後に足す欄へ戻り、書きかけが戻って、足すキーワードの欄へ移る。状態の行に「元に戻す」、受け皿に中身', () => {
    removeSecond();
    expect(sent('memo.remove')).toEqual([{ command: 'memo.remove', seq: 1, id: 'm-2' }]);
    expect(keyword()).toHaveValue('書きかけ');
    expect(keyword()).toHaveFocus();
    expect(status()).toHaveTextContent(REMOVED_ONE);
    expect(status()).not.toHaveTextContent(GONE);
    expect(button(UNDO_BUTTON)).toBeInTheDocument();
    expect(tray()).toHaveTextContent(removedDetail('K2 … B2'));
  });

  it('Given 「消す」を押した直後（返事の前） / When 一覧が先に届く / Then 「消された」とは出さず、二度目の「消す」は送らない', () => {
    enter();
    startEdit(2);
    press(REMOVE_BUTTON);
    press(REMOVE_BUTTON);
    deliver(memoFrame([item(1), item(3)]));
    expect(sent('memo.remove')).toHaveLength(1);
    expect(status()).not.toHaveTextContent(GONE);
    expect(queryButton(ADD_AS_NEW_BUTTON)).toBeNull();
  });

  it('Given 消した / When 「元に戻す」を押す / Then 送り、restored で「元に戻しました」と知らせて、受け皿の中身を下ろす', () => {
    removeSecond();
    press(UNDO_BUTTON);
    press(UNDO_BUTTON);
    expect(sent('memo.restore')).toEqual([{ command: 'memo.restore', seq: 2, id: 'm-2' }]);
    deliver(memoFrame(THREE));
    deliver(ack(2, 'restored'));
    expect(status()).toHaveTextContent(UNDONE);
    expect(queryButton(UNDO_BUTTON)).toBeNull();
    expect(tray()).toBeEmptyDOMElement();
    expect(keyword()).toHaveFocus();
  });

  it('Given 戻せなかった / When 返事が届く / Then 理由を出す', () => {
    removeSecond();
    press(UNDO_BUTTON);
    deliver(ack(2, 'MEMO_GONE'));
    expect(status()).toHaveTextContent(UNDO_FAILED_GONE);
    expect(queryButton(UNDO_BUTTON)).toBeNull();
  });

  it('Given 混み合って戻せなかった / When 返事が届く / Then もう一度押せる', () => {
    removeSecond();
    press(UNDO_BUTTON);
    deliver(ack(2, 'RATE_LIMITED'));
    type(keyword(), '書きかけ2');
    expect(button(UNDO_BUTTON)).toBeInTheDocument();
  });

  it('Given 消してから 60 秒 / When 待つ / Then 「元に戻す」を下ろす', () => {
    removeSecond();
    wait(REMOVED_TTL_MS - 1);
    expect(button(UNDO_BUTTON)).toBeInTheDocument();
    wait(1);
    expect(queryButton(UNDO_BUTTON)).toBeNull();
    expect(tray()).toBeEmptyDOMElement();
  });

  it('Given 「元に戻す」が出ている / When 別の 1 件を消す / Then 戻せるのは後に消した方', () => {
    removeSecond();
    wait();
    startEdit(3);
    press(REMOVE_BUTTON);
    deliver(ack(2, 'removed'));
    press(UNDO_BUTTON);
    expect(sent('memo.restore').at(-1)).toMatchObject({ id: 'm-3' });
  });

  it('Given 「元に戻す」にフォーカス / When 切れて消える / Then フォーカスは body に落ちず、キーワードの欄へ移る', () => {
    removeSecond();
    button(UNDO_BUTTON).focus();
    drop();
    expect(queryButton(UNDO_BUTTON)).toBeNull();
    expect(keyword()).toHaveFocus();
  });
});

describe('「見る」にフォーカスがある時に切れる（PR 1 からの引き継ぎ）', () => {
  it('Given 「見る」にフォーカス / When 切れて消える / Then キーワードの欄へ移る', () => {
    enter([]);
    type(keyword(), '一');
    enterKey(body());
    type(body(), '書きかけ');
    deliver(ack(1, 'MEMO_FULL'));
    button(SEE_BUTTON).focus();
    drop();
    expect(keyword()).toHaveFocus();
  });
});

describe('替わった直後の押下（二度押し）', () => {
  it('Given 足した直後 / When 「足す」をもう一度押す / Then 受けない（「書いてください」を出さない）。書けば受ける', () => {
    enter([]);
    type(body(), 'a');
    press(ADD_BUTTON);
    press(ADD_BUTTON);
    expect(screen.getByRole('alert')).toHaveTextContent(/^$/);
    type(body(), 'b');
    press(ADD_BUTTON);
    expect(sent('memo.add')).toHaveLength(2);
    wait();
    press(ADD_BUTTON);
    expect(screen.getByRole('alert')).toHaveTextContent(NOTHING_WRITTEN);
  });

  it('Given 保存が済んだ直後（足す欄に書きかけ） / When 同じ場所をもう一度押す・Enter / Then 書きかけを足さない。500 ミリ秒の後は受ける', () => {
    enter();
    type(body(), '書きかけ');
    startEdit(2);
    press(SAVE_BUTTON);
    deliver(ack(1, 'saved'));
    press(ADD_BUTTON);
    enterKey(body());
    expect(sent('memo.add')).toEqual([]);
    wait(SETTLE_MS - 1);
    press(ADD_BUTTON);
    expect(sent('memo.add')).toEqual([]);
    wait(1);
    press(ADD_BUTTON);
    expect(sent('memo.add')).toHaveLength(1);
  });

  it('Given やめた直後 / When 移った先の「直す」をもう一度押す / Then 直し始めない', () => {
    enter();
    startEdit(2);
    press(CANCEL_BUTTON);
    startEdit(2);
    expect(queryButton(CANCEL_BUTTON)).toBeNull();
    wait();
    startEdit(2);
    expect(button(CANCEL_BUTTON)).toBeInTheDocument();
  });

  it.each([ADD_BUTTON, SAVE_BUTTON, CANCEL_BUTTON, REMOVE_BUTTON])('Given 「%s」で Enter を押し続ける / When 繰り返しの分 / Then 既定の動き（押下）を止める', (name) => {
    enter();
    if (name !== ADD_BUTTON) startEdit(2);
    expect(enterKey(button(name))).toBe(true);
    expect(enterKey(button(name), { repeat: true })).toBe(false);
  });

  it('Given 行の「直す」で Enter を押し続ける / When 繰り返しの分 / Then 止める', () => {
    enter();
    expect(enterKey(editButton(1), { repeat: true })).toBe(false);
  });
});

describe('直している間の控えと足す欄', () => {
  it('Given 直している間に足した 1 件が断られる / When 返事が届く / Then 足す欄へは戻さず控えに残し、「欄に戻す」は直し終えるまで使えない', () => {
    enter();
    type(body(), '足す');
    enterKey(body());
    startEdit(2);
    deliver(ack(1, 'RATE_LIMITED'));
    expect(body()).toHaveValue('B2');
    expect(screen.getByText(RESTORE_BLOCKED_EDITING)).toBeInTheDocument();
    expect(button(RESTORE_BUTTON)).toHaveAttribute('aria-disabled', 'true');
    press(CANCEL_BUTTON);
    expect(body()).toHaveValue('');
    press(RESTORE_BUTTON);
    expect(body()).toHaveValue('足す');
  });
});

describe('「このメモを消す」の置き場', () => {
  it('Given 直している / When 画面を読む / Then 状態の行にあり、欄の並びには無い。足す時は無い', () => {
    enter();
    expect(queryButton(REMOVE_BUTTON)).toBeNull();
    startEdit(2);
    expect(status()).toContainElement(button(REMOVE_BUTTON));
    expect(status()).toHaveTextContent(EDITING_NOW);
  });

  it('Given 「このメモを消す」にフォーカス / When ほかの人がその 1 件を消す / Then フォーカスは body に落ちず、キーワードの欄へ移る', () => {
    enter();
    startEdit(2);
    button(REMOVE_BUTTON).focus();
    deliver(memoFrame([item(1), item(3)]));
    expect(queryButton(REMOVE_BUTTON)).toBeNull();
    expect(keyword()).toHaveFocus();
  });
});

describe('編集中の表示と読み上げ', () => {
  const who = (n: number) => row(n).querySelector<HTMLElement>('.memo-who')!;

  it('Given ほかの人の編集中 / When 知らせが届く / Then 書いた人の場所に 1 人なら名前、2 人以上なら人数を出し、書いた人も読める。空になれば戻る', () => {
    enter();
    const author = who(2).querySelector('.memo-by');
    deliver(editingFrame([['m-2', 'ゆう']]));
    expect(who(2).querySelector('.memo-editors')).toHaveTextContent('ゆうさんが編集中');
    // 書いた人は消さない（見えなくするだけで、読み上げには残る。同じ要素のまま）
    expect(who(2).querySelector('.memo-by')).toBe(author);
    expect(who(1).querySelector('.memo-editors')).toBeNull();
    deliver(editingFrame([['m-2', 'ゆう'], ['m-2', 'けん']]));
    expect(who(2)).toHaveTextContent('2 人が編集中');
    deliver(editingFrame([]));
    expect(who(2).querySelector('.memo-editors')).toBeNull();
  });

  it('Given 消された 1 件が戻る / When 少し待つ / Then 足した知らせを読み直さない', () => {
    enter();
    deliver(memoFrame([item(1), item(3)]));
    deliver(memoFrame(THREE));
    wait(5_000);
    expect(document.querySelector('.memo-live')).toHaveTextContent(/^$/);
  });
});

const rowClick = (n: number) => fireEvent.click(editButton(n), { detail: 1 });

describe('返事で、打っている場所を奪わない', () => {
  it('Given 「元に戻す」の返事待ちで内容の欄にいる / When restored / Then フォーカスはそのまま', () => {
    enter();
    startEdit(2);
    press(REMOVE_BUTTON);
    deliver(ack(1, 'removed'));
    deliver(memoFrame([item(1), item(3)]));
    button(UNDO_BUTTON).focus();
    press(UNDO_BUTTON);
    body().focus();
    deliver(memoFrame(THREE));
    deliver(ack(2, 'restored'));
    expect(body()).toHaveFocus();
  });

  it('Given 「元に戻す」にフォーカスがあるまま / When restored / Then キーワードの欄へ移る', () => {
    enter();
    startEdit(2);
    press(REMOVE_BUTTON);
    deliver(ack(1, 'removed'));
    deliver(memoFrame([item(1), item(3)]));
    button(UNDO_BUTTON).focus();
    press(UNDO_BUTTON);
    deliver(ack(2, 'restored'));
    expect(keyword()).toHaveFocus();
  });

  it('Given 保存の返事待ちで入力欄の外にいる / When saved / Then 閉じるがフォーカスは移さない', () => {
    enter();
    startEdit(2);
    press(SAVE_BUTTON);
    const list = screen.getByRole('region', { name: LIST_LABEL });
    list.focus();
    deliver(ack(1, 'saved'));
    expect(button(ADD_BUTTON)).toBeInTheDocument();
    expect(list).toHaveFocus();
  });
});

describe('遅れて届いた返事は、その 1 件にだけ当てる', () => {
  const saveThenSwitch = () => {
    enter();
    startEdit(1);
    type(body(), '直した一');
    press(SAVE_BUTTON);
    press(CANCEL_BUTTON);
    startEdit(3);
  };

  it('Given 保存してやめ、別の 1 件を直している / When saved / Then 閉じず、「先に直されました」も出さず、いまの 1 件は保存できる', () => {
    saveThenSwitch();
    deliver(ack(1, 'saved'));
    expect(keyword()).toHaveValue('K3');
    type(body(), 'x');
    expect(status()).not.toHaveTextContent(CHANGED_BY_OTHER);
    press(SAVE_BUTTON);
    expect(sent('memo.edit').at(-1)).toMatchObject({ id: 'm-3' });
  });

  it('Given 保存してやめ、同じ字の別の 1 件を直している / When saved / Then 直している 1 件は閉じない', () => {
    enter();
    startEdit(1);
    type(keyword(), 'K3');
    type(body(), 'B3');
    press(SAVE_BUTTON);
    press(CANCEL_BUTTON);
    startEdit(3);
    deliver(ack(1, 'saved'));
    expect(button(SAVE_BUTTON)).toBeInTheDocument();
  });

  it('Given 別の 1 件を直している / When 前の保存が断られる / Then 欄には触らず、前の保存のことだと分かる文を出す', () => {
    saveThenSwitch();
    deliver(ack(1, 'RATE_LIMITED'));
    expect(status()).toHaveTextContent(PREVIOUS_SAVE_FAILED);
    expect(body()).toHaveValue('B3');
  });
});

describe('切れて繋ぎ直した後の、返事の分からなくなった保存', () => {
  const lose = () => {
    enter();
    startEdit(2);
    type(body(), '自分の字');
    body().focus();
    press(SAVE_BUTTON);
    drop();
    reconnect();
  };

  it('Given 通っていた / When 一覧が届く / Then 「先に直されました」を出さずに閉じる', () => {
    lose();
    deliver(memoFrame([item(1), item(2, { body: '自分の字' }), item(3)]));
    expect(status()).not.toHaveTextContent(CHANGED_BY_OTHER);
    expect(status()).not.toHaveTextContent(UNCONFIRMED_CHANGE);
    expect(button(ADD_BUTTON)).toBeInTheDocument();
  });

  it('Given 通っていて、繋ぎ直す間に書き足した / When 一覧が届く / Then 開いたまま、比べる元だけが替わる', () => {
    lose();
    type(body(), '自分の字と追記');
    deliver(memoFrame([item(1), item(2, { body: '自分の字' }), item(3)]));
    expect(status()).not.toHaveTextContent(CHANGED_BY_OTHER);
    expect(body()).toHaveValue('自分の字と追記');
    expect(button(SAVE_BUTTON)).toHaveAttribute('aria-disabled', 'false');
  });

  it('Given 通っていなかった / When 一覧が届く / Then 直し続けて、もう一度保存できる', () => {
    lose();
    deliver(memoFrame(THREE));
    press(SAVE_BUTTON);
    expect(sent('memo.edit')).toHaveLength(1);
    expect(body()).toHaveValue('自分の字');
  });
});

describe('替わった後の守りは、同じ場所に別の働きが来るものだけ', () => {
  const saved = () => {
    enter();
    startEdit(2);
    press(SAVE_BUTTON);
    deliver(ack(1, 'saved'));
  };

  it('Given 保存した直後 / When 別の行の「直す」 / Then 開く', () => {
    saved();
    startEdit(3);
    expect(keyword()).toHaveValue('K3');
  });

  it('Given 保存した直後 / When 同じ行の「直す」をマウスで押す / Then 開く（キーボードの 2 度目の Enter だけを受けない）', () => {
    saved();
    rowClick(2);
    expect(keyword()).toHaveValue('K2');
  });

  it.each(['やめる', 'Esc'])('Given 直している 1 件が消された直後 / When %s / Then 効く', (how) => {
    enter();
    startEdit(2);
    deliver(memoFrame([item(1), item(3)]));
    if (how === 'Esc') esc(body());
    else press(CANCEL_BUTTON);
    expect(button(ADD_BUTTON)).toBeInTheDocument();
  });

  it('Given 消された 1 件が戻された直後 / When 現れた「このメモを消す」を押す / Then 受けない。少し後なら受ける', () => {
    enter();
    startEdit(2);
    deliver(memoFrame([item(1), item(3)]));
    wait();
    deliver(memoFrame(THREE));
    press(REMOVE_BUTTON);
    expect(sent('memo.remove')).toEqual([]);
    wait();
    press(REMOVE_BUTTON);
    expect(sent('memo.remove')).toHaveLength(1);
  });
});

describe('フォーカスのある行が消される', () => {
  const focusRow = (n: number) => act(() => editButton(n).focus());

  it.each([
    ['次の行がある', 2, [1, 3], 3],
    ['末尾の行', 3, [1, 2], 2],
  ])('Given %sの「直す」にフォーカス / When ほかの人が消す / Then 隣の行の「直す」へ移る', (_name, from, left, to) => {
    enter();
    focusRow(from);
    deliver(memoFrame(left.map((n) => item(n))));
    expect(editButton(to)).toHaveFocus();
  });

  it('Given 最後の 1 行にフォーカス / When 消される / Then キーワードの欄へ移る', () => {
    enter([item(1)]);
    focusRow(1);
    deliver(memoFrame([]));
    expect(keyword()).toHaveFocus();
  });

  it('Given 行から出た後 / When その行が消される / Then フォーカスを動かさない', () => {
    enter();
    focusRow(2);
    act(() => (document.activeElement as HTMLElement).blur());
    deliver(memoFrame([item(1), item(3)]));
    expect(document.body).toHaveFocus();
  });
});

describe('閉じる時と、保存の結果', () => {
  it('Given 状態の行に理由が出ている / When やめる / Then 理由を下ろす', () => {
    enter();
    startEdit(2);
    type(body(), '');
    type(keyword(), '');
    press(SAVE_BUTTON);
    expect(screen.getByRole('alert')).toHaveTextContent(NOTHING_WRITTEN);
    press(CANCEL_BUTTON);
    expect(screen.getByRole('alert')).toHaveTextContent(/^$/);
  });

  it('Given 保存の返事待ち / When saved が届く / Then 状態の行を窓の中へ送る', () => {
    const into = vi.fn();
    enter();
    status().scrollIntoView = into;
    startEdit(2);
    press(SAVE_BUTTON);
    expect(into).not.toHaveBeenCalled();
    deliver(ack(1, 'saved'));
    expect(into).toHaveBeenCalledWith({ block: 'nearest' });
  });
});

describe('返事の前に先へ進んだ時', () => {
  it('Given 保存してやめ、同じ 1 件を開き直して何も打っていない / When saved / Then 欄も保存された字になる', () => {
    enter();
    startEdit(2);
    type(body(), '直した');
    press(SAVE_BUTTON);
    press(CANCEL_BUTTON);
    rowClick(2);
    deliver(memoFrame([item(1), item(2, { body: '直した' }), item(3)]));
    deliver(ack(1, 'saved'));
    expect(body()).toHaveValue('直した');
    expect(status()).not.toHaveTextContent(CHANGED_BY_OTHER);
  });

  it('Given 「元に戻す」の返事の前に別の 1 件を消した / When 前の restored が届く / Then 後の 1 件の「元に戻す」は残る', () => {
    enter();
    startEdit(1);
    press(REMOVE_BUTTON);
    deliver(ack(1, 'removed'));
    deliver(memoFrame([item(2), item(3)]));
    press(UNDO_BUTTON);
    wait();
    startEdit(3);
    press(REMOVE_BUTTON);
    deliver(ack(3, 'removed'));
    deliver(memoFrame(THREE.slice(0, 2)));
    deliver(ack(2, 'restored'));
    press(UNDO_BUTTON);
    expect(sent('memo.restore').at(-1)).toMatchObject({ id: 'm-3' });
  });
});

describe('フォーカスを移す時に、勝手に送らない', () => {
  /** `focus()` に渡した指定を、当てた先ごとに集める */
  const watchFocus = () => {
    const spy = vi.spyOn(HTMLElement.prototype, 'focus');
    return () => spy.mock.contexts.map((target, i) => [target, spy.mock.calls[i]?.[0]?.preventScroll === true] as const).at(-1);
  };

  it('Given 行の「直す」にフォーカス / When ほかの人が消して隣へ移す / Then 送らない', () => {
    enter();
    act(() => editButton(2).focus());
    const last = watchFocus();
    deliver(memoFrame([item(1), item(3)]));
    expect(last()).toEqual([editButton(3), true]);
  });

  it('Given 最後の 1 行にフォーカス / When 消されてキーワードの欄へ移す / Then 送らない', () => {
    enter([item(1)]);
    act(() => editButton(1).focus());
    const last = watchFocus();
    deliver(memoFrame([]));
    expect(last()).toEqual([keyword(), true]);
  });

  it('Given 「このメモを消す」にフォーカス / When ほかの人がその 1 件を消して欄へ移す / Then 送らない', () => {
    enter();
    startEdit(2);
    act(() => button(REMOVE_BUTTON).focus());
    const last = watchFocus();
    deliver(memoFrame([item(1), item(3)]));
    expect(last()).toEqual([keyword(), true]);
  });

  it('Given 返事の分からなくなった保存 / When 繋ぎ直して通ったと分かり行へ返す / Then 送らない', () => {
    enter();
    startEdit(2);
    type(body(), '自分の字');
    button(SAVE_BUTTON).focus();
    press(SAVE_BUTTON);
    drop();
    reconnect();
    const last = watchFocus();
    deliver(memoFrame([item(1), item(2, { body: '自分の字' }), item(3)]));
    expect(last()).toEqual([row(2).querySelector('.memo-edit'), true]);
  });

  it.each(['保存の返事', 'やめる'])('Given 自分が押した直後 / When %sで行へ返す / Then 見えない所なら見えるように送ってよい', (how) => {
    enter();
    startEdit(2);
    const last = watchFocus();
    if (how === 'やめる') press(CANCEL_BUTTON);
    else {
      button(SAVE_BUTTON).focus();
      press(SAVE_BUTTON);
      deliver(ack(1, 'saved'));
    }
    expect(last()).toEqual([editButton(2), false]);
  });
});

describe('返事の分からなくなった・断られた、消すと戻す', () => {
  it('Given 消すの返事の前に切れ、消えていなかった / When 繋ぎ直す / Then 保存も消すも押せる', () => {
    enter();
    startEdit(2);
    press(REMOVE_BUTTON);
    drop();
    reconnect();
    deliver(memoFrame(THREE));
    expect(button(SAVE_BUTTON)).toHaveAttribute('aria-disabled', 'false');
    wait();
    press(REMOVE_BUTTON);
    expect(sent('memo.remove')).toHaveLength(1);
  });

  it('Given 消すの返事の前に内容の欄へ移った / When removed / Then フォーカスはそのまま', () => {
    enter();
    startEdit(2);
    button(REMOVE_BUTTON).focus();
    press(REMOVE_BUTTON);
    act(() => body().focus());
    deliver(memoFrame([item(1), item(3)]));
    deliver(ack(1, 'removed'));
    expect(body()).toHaveFocus();
  });

  it('Given 「元に戻す」が上限で断られた / When 字を打つ / Then 「元に戻す」は残る', () => {
    enter();
    startEdit(2);
    press(REMOVE_BUTTON);
    deliver(memoFrame([item(1), item(3)]));
    deliver(ack(1, 'removed'));
    press(UNDO_BUTTON);
    deliver(ack(2, 'MEMO_FULL'));
    type(keyword(), 'a');
    expect(button(UNDO_BUTTON)).toBeInTheDocument();
  });
});

const removeSecond = () => {
  enter();
  startEdit(2);
  press(REMOVE_BUTTON);
  deliver(memoFrame([item(1), item(3)]));
  deliver(ack(1, 'removed'));
};

describe('断られた「元に戻す」は、理由と操作が並ぶ', () => {
  it.each([
    ['RATE_LIMITED', UNDO_FAILED_BUSY],
    ['MEMO_FULL', UNDO_FAILED_FULL],
  ])('Given %s で断られた / When 字を打たずにもう一度押す / Then 理由の横の「元に戻す」で戻せる', (outcome, reason) => {
    removeSecond();
    press(UNDO_BUTTON);
    deliver(ack(2, outcome));
    expect(status()).toHaveTextContent(reason);
    press(UNDO_BUTTON);
    expect(sent('memo.restore')).toHaveLength(2);
    expect(status()).not.toHaveTextContent(reason);
    deliver(memoFrame(THREE));
    deliver(ack(3, 'restored'));
    expect(status()).toHaveTextContent(UNDONE);
  });

  it('Given 戻すの返事待ちで別の 1 件を直し、先に直された / When 断られる / Then 理由と「元に戻す」が出る', () => {
    removeSecond();
    press(UNDO_BUTTON);
    wait();
    startEdit(3);
    deliver(memoFrame([item(1), item(3, { body: '別の人' })]));
    deliver(ack(2, 'RATE_LIMITED'));
    expect(status()).toHaveTextContent(UNDO_FAILED_BUSY);
    expect(button(UNDO_BUTTON)).toBeInTheDocument();
  });

  it('Given 戻せなかった理由が出ている / When 字を打つ / Then 理由を下ろして「消しました」に戻る', () => {
    removeSecond();
    press(UNDO_BUTTON);
    deliver(ack(2, 'RATE_LIMITED'));
    type(keyword(), 'a');
    expect(status()).not.toHaveTextContent(UNDO_FAILED_BUSY);
    expect(status()).toHaveTextContent(REMOVED_ONE);
  });

  it('Given 戻すを断られた理由が出ている / When 別の 1 件を消す / Then 前の理由でなく「消しました」', () => {
    removeSecond();
    press(UNDO_BUTTON);
    deliver(ack(2, 'RATE_LIMITED'));
    wait();
    startEdit(3);
    press(REMOVE_BUTTON);
    deliver(memoFrame([item(1)]));
    deliver(ack(3, 'removed'));
    expect(status()).toHaveTextContent(REMOVED_ONE);
    expect(status()).not.toHaveTextContent(UNDO_FAILED_BUSY);
  });

  it('Given 前の理由が出ている / When 消すが通る / Then 理由を下ろして「元に戻す」を出す', () => {
    enter();
    startEdit(2);
    press(REMOVE_BUTTON);
    press(CANCEL_BUTTON);
    startEdit(1);
    type(body(), '直した');
    startEdit(3);
    deliver(memoFrame([item(1), item(3)]));
    deliver(ack(1, 'removed'));
    expect(button(UNDO_BUTTON)).toBeInTheDocument();
  });
});

describe('消す・戻すの返事の前に切れた', () => {
  const lostRemove = () => {
    enter();
    startEdit(2);
    button(REMOVE_BUTTON).focus();
    press(REMOVE_BUTTON);
    drop();
    reconnect();
  };

  it('Given 消すが通っていた / When 繋ぎ直して一覧が届く / Then 閉じて「元に戻す」を出し、消されたとは言わない', () => {
    lostRemove();
    const spy = vi.spyOn(HTMLElement.prototype, 'focus');
    deliver(memoFrame([item(1), item(3)]));
    expect(status()).toHaveTextContent(REMOVED_ONE);
    expect(status()).not.toHaveTextContent(GONE);
    expect(button(ADD_BUTTON)).toBeInTheDocument();
    expect(keyword()).toHaveFocus();
    expect(spy.mock.calls.every(([options]) => options?.preventScroll === true)).toBe(true);
    press(UNDO_BUTTON);
    expect(sent('memo.restore')).toMatchObject([{ id: 'm-2' }]);
  });

  it('Given 消すが通っていなかった / When 一覧が届く / Then 直し続けて理由を出し、もう一度消せる', () => {
    lostRemove();
    deliver(memoFrame(THREE));
    expect(status()).toHaveTextContent(REMOVE_FAILED);
    expect(button(SAVE_BUTTON)).toBeInTheDocument();
    wait();
    press(REMOVE_BUTTON);
    expect(sent('memo.remove')).toHaveLength(1);
  });

  const lostRestore = () => {
    removeSecond();
    press(UNDO_BUTTON);
    drop();
    // 「元に戻す」の期限（60 秒）より前に繋ぎ直す
    reconnect(30_000);
  };

  it('Given 戻すが通っていた / When 一覧に戻っている / Then 「元に戻しました」', () => {
    lostRestore();
    deliver(memoFrame(THREE));
    expect(status()).toHaveTextContent(UNDONE);
    expect(queryButton(UNDO_BUTTON)).toBeNull();
  });

  it('Given 戻すが通っていた・フォーカスはどこにも無い / When 一覧が届いて欄へ移す / Then 送らない', () => {
    removeSecond();
    press(UNDO_BUTTON);
    act(() => (document.activeElement as HTMLElement).blur());
    drop();
    reconnect(30_000);
    const spy = vi.spyOn(HTMLElement.prototype, 'focus');
    deliver(memoFrame(THREE));
    expect(keyword()).toHaveFocus();
    expect(spy.mock.calls.at(-1)?.[0]?.preventScroll).toBe(true);
  });

  it('Given 戻すが通っていなかった / When 一覧に無いまま / Then 理由と「元に戻す」が出る', () => {
    lostRestore();
    deliver(memoFrame([item(1), item(3)]));
    expect(status()).toHaveTextContent(UNDO_FAILED);
    press(UNDO_BUTTON);
    expect(sent('memo.restore')).toHaveLength(1);
  });
});
