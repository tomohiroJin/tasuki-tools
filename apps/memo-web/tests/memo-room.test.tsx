/**
 * メモのルームの画面の流れ（#956・設計 §5）。偽の WebSocket で通す。
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveResumeIdentity } from '@tasuki/sync-client';
import { memoErrorMessageFor, type MemoRejectedOutcome } from '@tasuki/memo-core';
import { connectionNoticeLine } from '@tasuki/web-kit/room';
import { App } from '../src/App';
import {
  BUSY,
  NOTHING_WRITTEN,
  ADD_BUTTON,
  BODY_LABEL,
  DISCARD_BUTTON,
  EMPTY_LIST,
  KEYWORD_LABEL,
  NOTICE_EPHEMERAL,
  NOTICE_SECRET,
  RESTORE_BLOCKED,
  RESTORE_BUTTON,
  SENDING,
  UNCONFIRMED,
  ADDED_ONE,
  addedMany,
  CLOSE_BUTTON,
  SEE_BUTTON,
  REJOINING,
  unsentCount,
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
  vi.restoreAllMocks();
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
/** 書きかけがある所へ断られた返事が届く（欄へ戻らず、控えに残る） */
const refuseKept = (seq: number, outcome: MemoRejectedOutcome) => {
  if (body().value === '') type(body(), '書きかけ');
  deliver(ack(seq, outcome));
};
const status = () => document.querySelector<HTMLElement>('.memo-status')!;
const drop = () => act(() => latestSocket().drop());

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

  it('Given 1 件 / When 一覧を描く / Then 端末の現地時刻・キーワード … 内容・書いた人が並ぶ', () => {
    // 端末の時間帯を差し替える（実行機が UTC でも、UTC のまま出す形と見分ける）
    vi.spyOn(Date.prototype, 'getTimezoneOffset').mockReturnValue(-540);
    enter([item(1, { keyword: '認可', body: '確かめる', at: Date.UTC(2026, 0, 1, 0, 5) })]);
    expect(screen.getByRole('listitem').textContent).toBe('09:05認可 … 確かめるゆう直す');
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
    expect(adds()).toEqual([{ command: 'memo.add', seq: 1, keyword: '認可', body: '確かめる', topicId: null }]);
    expect(keyword()).toHaveValue('');
    expect(body()).toHaveValue('');
    expect(keyword()).toHaveFocus();
  });

  it('Given 欄の字 / When 「足す」を押す / Then 同じように送る', () => {
    enter();
    type(body(), '内容だけ');
    fireEvent.click(screen.getByRole('button', { name: ADD_BUTTON }));
    expect(adds()).toEqual([{ command: 'memo.add', seq: 1, keyword: '', body: '内容だけ', topicId: null }]);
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
    expect(screen.getByRole('alert')).toHaveTextContent(NOTHING_WRITTEN);
    add('あ'.repeat(41), '');
    expect(screen.getByRole('alert')).toHaveTextContent(memoErrorMessageFor('MEMO_KEYWORD_TOO_LONG'));
    expect(keyword()).toHaveValue('あ'.repeat(41));
    expect(adds()).toEqual([]);
  });

  it('Given 欄が空 / When 断られる / Then 字をそのまま欄へ戻し、理由を状態の行に出す。控えは残さず、フォーカスは動かさない', () => {
    enter();
    add('認可', '確かめる');
    expect(keyword()).toHaveFocus();
    deliver(ack(1, 'RATE_LIMITED'));
    expect(keyword()).toHaveValue('認可');
    expect(body()).toHaveValue('確かめる');
    expect(keyword()).toHaveFocus();
    expect(status()).toHaveTextContent(BUSY);
    expect(screen.queryByRole('button', { name: RESTORE_BUTTON })).toBeNull();
    expect(tray()).toBeEmptyDOMElement();
  });

  it('Given 欄に戻った 1 件 / When 書き直す / Then 理由は消える', () => {
    enter();
    add('認可', '確かめる');
    deliver(ack(1, 'RATE_LIMITED'));
    type(body(), '確かめた');
    expect(status()).toHaveTextContent(/^$/);
  });

  it('Given 欄に書きかけ / When 断られる / Then 上書きせず控えに残し、欄を空にしても自動では戻さない。「欄に戻す」で戻り、キーワードの欄へ移る', () => {
    enter();
    add('認可', '確かめる');
    type(body(), '書きかけ');
    deliver(ack(1, 'RATE_LIMITED'));
    const restore = screen.getByRole('button', { name: RESTORE_BUTTON });
    expect(restore).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(restore);
    expect(body()).toHaveValue('書きかけ');
    expect(screen.getByText(RESTORE_BLOCKED)).toBeInTheDocument();
    type(body(), '');
    expect(body()).toHaveValue('');
    body().focus();
    fireEvent.click(restore);
    expect(keyword()).toHaveValue('認可');
    expect(body()).toHaveValue('確かめる');
    expect(keyword()).toHaveFocus();
    expect(screen.queryByRole('button', { name: RESTORE_BUTTON })).toBeNull();
  });

  it('Given 断られた 1 件 / When 「消す」を押す / Then 消える', () => {
    enter();
    add('認可', '');
    refuseKept(1, 'MEMO_FULL');
    fireEvent.click(screen.getByRole('button', { name: DISCARD_BUTTON }));
    expect(screen.queryByText(memoErrorMessageFor('MEMO_FULL'))).toBeNull();
  });

  it.each([RESTORE_BUTTON, DISCARD_BUTTON])('Given 残った 1 件 / When 「%s」で Enter を押し続ける / Then 繰り返しの分は既定の動き（押下）を止める', (name) => {
    enter();
    add('認可', '');
    refuseKept(1, 'MEMO_FULL');
    type(body(), '');
    const button = screen.getByRole('button', { name });
    expect(enterKey(button)).toBe(true);
    expect(enterKey(button, { repeat: true })).toBe(false);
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

  it('Given 欄が空で返事待ち / When 切れる / Then 欄へは自動で戻さない（二重に足す元になる）', () => {
    enter();
    add('認可', '確かめる');
    drop();
    expect(screen.getByText(UNCONFIRMED)).toBeInTheDocument();
    expect(keyword()).toHaveValue('');
    expect(body()).toHaveValue('');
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

  it('Given 送った 1 件 / When 3 秒たっても返事が無い / Then 受け皿に字ごと「送っています」と出し、「欄に戻す」は出さない。返事が来たら消える', () => {
    vi.useFakeTimers();
    enter();
    add('認可', '確かめる');
    act(() => vi.advanceTimersByTime(2999));
    expect(screen.queryByText(SENDING)).toBeNull();
    act(() => vi.advanceTimersByTime(1));
    expect(screen.getByText(SENDING)).toBeInTheDocument();
    expect(tray()).toHaveTextContent('認可 … 確かめる');
    expect(screen.queryByRole('button', { name: RESTORE_BUTTON })).toBeNull();
    expect(screen.queryByRole('button', { name: DISCARD_BUTTON })).toBeNull();
    expect(screen.queryByText(RESTORE_BLOCKED)).toBeNull();
    deliver(ack(1, 'added'));
    expect(screen.queryByText(SENDING)).toBeNull();
    expect(tray()).toBeEmptyDOMElement();
  });

  it('Given 入り直しが混雑で断られた / When 待つ / Then 待っていることを出す（「足す」が黙って効かない形にしない）', () => {
    enter();
    deliver({ type: 'error', code: 'JOIN_RATE_LIMITED', message: 'x' });
    expect(status()).toHaveTextContent('参加を待っています…');
    expect(tray()).toBeEmptyDOMElement();
  });

  it.each(['keyword', 'body'] as const)('Given %s の欄 / When Enter を押し続ける（repeat） / Then 何もせず、既定の動きは止める', (which) => {
    enter();
    type(keyword(), '認可');
    type(body(), '確かめる');
    const field = which === 'keyword' ? keyword() : body();
    field.focus();
    expect(enterKey(field, { repeat: true })).toBe(false);
    expect(field).toHaveFocus();
    expect(adds()).toEqual([]);
  });

  it.each(['keyword', 'body'] as const)('Given %s の欄 / When Enter（変換中も） / Then 既定の動き（改行・送信）を止める', (which) => {
    enter();
    const field = which === 'keyword' ? keyword() : body();
    expect(enterKey(field)).toBe(false);
    expect(enterKey(field, { isComposing: true })).toBe(false);
  });

  it('Given 入っている間と切れた後 / When 「足す」を見る / Then 切れた後は aria-disabled が立つ', () => {
    enter();
    const button = screen.getByRole('button', { name: ADD_BUTTON });
    expect(button).toHaveAttribute('aria-disabled', 'false');
    act(() => {
      latestSocket().drop();
    });
    expect(button).toHaveAttribute('aria-disabled', 'true');
  });

  it('Given 断られた 2 件 / When 1 件目を「消す」 / Then 次の「消す」へ移り、最後を消すとキーワードの欄へ移る', () => {
    enter();
    add('一', '');
    add('二', '');
    refuseKept(1, 'MEMO_FULL');
    refuseKept(2, 'MEMO_FULL');
    const [first, second] = screen.getAllByRole('button', { name: DISCARD_BUTTON });
    first!.focus();
    fireEvent.click(first!);
    expect(second).toHaveFocus();
    fireEvent.click(second!);
    expect(keyword()).toHaveFocus();
  });
});

const tray = () => document.querySelector<HTMLElement>('.memo-tray')!;

describe('知らせの受け皿', () => {
  it('Given 知らせが無い / When 面を見る / Then 一覧と、空の受け皿の 2 つだけがある', () => {
    enter([item(1)]);
    const stage = document.querySelector('.memo-stage')!;
    expect([...stage.children].map((el) => el.className)).toEqual(['memo-scroll', 'memo-tray']);
    expect(tray().childNodes).toHaveLength(0);
  });

  it('Given 断られた 1 件・呼びかけ・失敗 / When 並びを見る / Then 失敗・残った 1 件・呼びかけの順で、面の子は増えない', () => {
    enter();
    add('認可', '');
    refuseKept(1, 'RATE_LIMITED');
    deliver({ type: 'room.call', call: { fromName: 'ゆう', fromParticipantId: 'p2', tool: 'timer' } });
    deliver({ type: 'error', code: 'INTERNAL_ERROR', message: '失敗の一言' });
    const kinds = [...tray().children].map((el) => ['memo-failure', 'memo-unsent', 'ui-call'].find((c) => el.classList.contains(c)));
    expect(kinds).toEqual(['memo-failure', 'memo-unsent', 'ui-call']);
    expect(document.querySelector('.memo-stage')!.children).toHaveLength(2);
  });

  it.each(['失敗', '呼びかけ'])('Given %s の知らせ / When 「閉じる」を押す / Then キーワードの欄へ移る', (which) => {
    enter();
    deliver(
      which === '失敗'
        ? { type: 'error', code: 'INTERNAL_ERROR', message: '失敗の一言' }
        : { type: 'room.call', call: { fromName: 'ゆう', fromParticipantId: 'p2', tool: 'timer' } },
    );
    const close = screen.getByRole('button', { name: CLOSE_BUTTON });
    close.focus();
    fireEvent.click(close);
    expect(tray()).toBeEmptyDOMElement();
    expect(keyword()).toHaveFocus();
  });
});

describe('状態の行', () => {
  it('Given 何も無い / When 入力欄を見る / Then 一番上に、空の読み上げの領域（alert と status）が置いてある', () => {
    enter();
    const form = screen.getByRole('form');
    expect(form.firstElementChild).toBe(status());
    expect([...status().children].map((el) => el.getAttribute('role'))).toEqual(['alert', 'status']);
    expect(status()).toHaveTextContent(/^$/);
  });

  it('Given 送る前の理由 / When 読み上げの役割を見る / Then alert に出し、断られた理由は status に出す', () => {
    enter();
    add('', '');
    expect(screen.getByRole('alert')).toHaveTextContent(NOTHING_WRITTEN);
    add('認可', '');
    deliver(ack(1, 'RATE_LIMITED'));
    expect(screen.getByRole('alert')).toHaveTextContent(/^$/);
    expect(status().querySelector('[role="status"]')).toHaveTextContent(BUSY);
  });

  it('Given 切れた / When 状態の行を見る / Then 押さなくても再接続中と出し、接続の帯はどこにも出さない', () => {
    enter();
    drop();
    expect(status()).toHaveTextContent(connectionNoticeLine('reconnecting'));
    expect(document.querySelector('.ui-banner')).toBeNull();
  });

  it('Given 繋ぎ直したが入り直していない / When 状態の行を見る / Then 参加し直していると出し、入れたら消える', () => {
    vi.useFakeTimers();
    enter();
    drop();
    act(() => vi.advanceTimersByTime(60_000));
    act(() => latestSocket().open());
    expect(status()).toHaveTextContent(REJOINING);
    deliver(JOINED);
    expect(status()).toHaveTextContent(/^$/);
  });

  it('Given 契約に合わないフレーム / When 状態の行を見る / Then 表示が古いと出す', () => {
    enter();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    deliver({ type: 'unknown' });
    expect(status()).toHaveTextContent(connectionNoticeLine('stale'));
  });

  it('Given 自分の操作の結果 / When 状態の行に出す / Then その行を窓の中へ送る。接続が切れただけでは送らない', () => {
    const scrolled: [Element, unknown][] = [];
    Element.prototype.scrollIntoView = function (this: Element, options?: unknown) {
      scrolled.push([this, options]);
    };
    const shown = () => scrolled.splice(0).filter(([el]) => el === status()).map(([, options]) => options);
    enter();
    drop();
    expect(shown()).toEqual([]);
    enterKey(body());
    expect(shown()).toEqual([{ block: 'nearest' }]);
    deliver(JOINED);
    enterKey(body());
    expect(shown()).toEqual([{ block: 'nearest' }]);
    add('認可', '');
    expect(shown()).toEqual([]);
    deliver(ack(1, 'RATE_LIMITED'));
    expect(shown()).toEqual([{ block: 'nearest' }]);
    delete (Element.prototype as Partial<Element>).scrollIntoView;
  });

  it('Given 送る前の理由が出ている / When 切れて「足す」 / Then 理由を下ろして接続の状態を出し、字は残す', () => {
    enter();
    add('あ'.repeat(41), '');
    drop();
    enterKey(body());
    expect(status()).toHaveTextContent(connectionNoticeLine('reconnecting'));
    expect(keyword()).toHaveValue('あ'.repeat(41));
  });

  it('Given 書きかけのまま 2 件断られた / When 状態の行を見る / Then 件数と「見る」が出て、押すと 1 件目へ送ってフォーカスを移す', () => {
    enter();
    add('一', '');
    add('二', '');
    refuseKept(1, 'MEMO_FULL');
    refuseKept(2, 'MEMO_FULL');
    expect(status()).toHaveTextContent(unsentCount(2));
    const first = screen.getAllByRole('listitem').find((li) => li.closest('.memo-unsent'))!;
    const scrolled: [Element, unknown][] = [];
    Element.prototype.scrollIntoView = function (this: Element, options?: unknown) {
      scrolled.push([this, options]);
    };
    fireEvent.click(screen.getByRole('button', { name: SEE_BUTTON }));
    // ページは最小に送る。上端へ送ると、持ち出しの分だけ長いページが動いて欄がずれる
    expect(scrolled).toEqual([[first, { block: 'nearest' }]]);
    expect(first).toHaveFocus();
    delete (Element.prototype as Partial<Element>).scrollIntoView;
  });

  it('Given 件数が出ている / When 送る前の理由・切断が重なる / Then 上の 1 つだけを出す', () => {
    enter();
    add('一', '');
    refuseKept(1, 'MEMO_FULL');
    type(body(), '');
    enterKey(body());
    expect(status()).toHaveTextContent(NOTHING_WRITTEN);
    expect(screen.queryByRole('button', { name: SEE_BUTTON })).toBeNull();
    type(body(), 'x');
    drop();
    expect(status()).toHaveTextContent(connectionNoticeLine('reconnecting'));
    expect(screen.queryByRole('button', { name: SEE_BUTTON })).toBeNull();
  });
});

/** 状態の行の読み上げの領域の中身（要素そのものを比べる） */
const spoken = (role: 'alert' | 'status') => status().querySelector(`[role="${role}"]`)!.firstElementChild;

describe('状態の行の読み直し', () => {
  it('Given 切れている / When 「足す」を 2 回押す / Then status の子の要素が毎回入れ替わる', () => {
    enter();
    type(body(), '書きかけ');
    drop();
    const atDrop = spoken('status');
    enterKey(body());
    const first = spoken('status');
    fireEvent.click(screen.getByRole('button', { name: ADD_BUTTON }));
    const second = spoken('status');
    expect(first).not.toBe(atDrop);
    expect(second).not.toBe(first);
    expect(second).toHaveTextContent(connectionNoticeLine('reconnecting'));
  });

  it('Given 件数が出ている / When 件数が変わる / Then 要素は差し替えず、文だけが変わる', () => {
    enter();
    add('一', '');
    add('二', '');
    refuseKept(1, 'MEMO_FULL');
    const first = spoken('status');
    refuseKept(2, 'MEMO_FULL');
    expect(spoken('status')).toBe(first);
    expect(first).toHaveTextContent(unsentCount(2));
  });

  it('Given 同じ送る前の理由 / When 2 回続けて出る / Then alert の要素が入れ替わる', () => {
    enter();
    add('', '');
    const first = spoken('alert');
    enterKey(body());
    expect(spoken('alert')).not.toBe(first);
    expect(spoken('alert')).toHaveTextContent(NOTHING_WRITTEN);
  });

  it('Given 同じ理由で断られて欄へ戻る / When 送り直してまた断られる / Then status の要素が入れ替わる', () => {
    enter();
    add('認可', '');
    deliver(ack(1, 'RATE_LIMITED'));
    const first = spoken('status');
    enterKey(body());
    deliver(ack(2, 'RATE_LIMITED'));
    expect(spoken('status')).not.toBe(first);
    expect(spoken('status')).toHaveTextContent(BUSY);
  });
});

describe('断られた返事の扱い', () => {
  it('Given 欄へ戻した 1 件 / When 3 秒たつ / Then 控えは残っておらず、受け皿は空のまま', () => {
    vi.useFakeTimers();
    enter();
    add('認可', '確かめる');
    deliver(ack(1, 'RATE_LIMITED'));
    act(() => vi.advanceTimersByTime(3000));
    expect(tray()).toBeEmptyDOMElement();
  });

  it('Given 欄が空で返事待ちが 2 件 / When 断られた返事が 2 通まとめて届く / Then 欄に 1 件目、控えに 2 件目', () => {
    enter();
    add('一', '');
    add('二', '');
    act(() => {
      latestSocket().deliver(ack(1, 'RATE_LIMITED'));
      latestSocket().deliver(ack(2, 'RATE_LIMITED'));
    });
    expect(keyword()).toHaveValue('一');
    expect(tray().querySelector('.memo-unsent .memo-text')).toHaveTextContent('二');
  });

  it('Given 切れて繋ぎ直した / When 入り直しが混雑で断られる / Then 待っていることを出す（入り直し中の文ではない）', () => {
    vi.useFakeTimers();
    enter();
    drop();
    act(() => vi.advanceTimersByTime(60_000));
    act(() => latestSocket().open());
    deliver({ type: 'error', code: 'JOIN_RATE_LIMITED', message: 'x' });
    expect(status()).toHaveTextContent('参加を待っています…');
    expect(status()).not.toHaveTextContent(REJOINING);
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

  it.each([
    ['末尾を見ている', 100, 150],
    ['途中を読んでいる', 20, 20],
  ])('Given %s / When 一覧の大きさが変わる / Then 末尾を見ていた人だけ末尾へ送る', (_who, from, to) => {
    const observed: { target: Element; notify: () => void }[] = [];
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(private readonly notify: () => void) {}
        observe(target: Element) {
          observed.push({ target, notify: this.notify });
        }
        unobserve() {}
        disconnect() {}
      },
    );
    enter([item(1), item(2)]);
    const list = sizeList(from);
    Object.defineProperty(list, 'scrollHeight', { configurable: true, get: () => 250 });
    act(() => observed.filter((o) => o.target === list).forEach((o) => o.notify()));
    expect(list.scrollTop).toBe(to === 150 ? 250 : to);
  });

  it('Given 途中を読んでいる / When 上の 1 件が消される / Then 読んでいる 1 件の位置を保つ（ブラウザの補正に頼らない）', () => {
    enter([item(1), item(2), item(3), item(4)]);
    // jsdom は大きさを持たないので、1 件 50 の高さで位置を差し込む
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const list = document.querySelector<HTMLElement>('.memo-scroll')!;
      const index = [...list.querySelectorAll('.memo-item')].indexOf(this);
      const top = index < 0 ? 0 : index * 50 - list.scrollTop;
      return { top, bottom: top + (index < 0 ? 100 : 50) } as DOMRect;
    });
    const list = sizeList(100);
    list.scrollTop = 60;
    fireEvent.scroll(list);
    deliver(memoFrame([item(2), item(3), item(4)]));
    expect(list.scrollTop).toBe(10);
  });

  it('Given 途中を読んでいて行の高さが変わる（画面を回す） / When 次に足される / Then 回す前の位置へ飛ばない', () => {
    let resized = (): void => {};
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(private readonly callback: (entries: unknown[]) => void) {}
        observe(target: Element) {
          if (target.classList.contains('memo-scroll')) resized = () => this.callback([]);
        }
        unobserve() {}
        disconnect() {}
      },
    );
    let rowHeight = 50;
    enter([item(1), item(2), item(3), item(4)]);
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const list = document.querySelector<HTMLElement>('.memo-scroll')!;
      const index = [...list.querySelectorAll('.memo-item')].indexOf(this);
      const top = index < 0 ? 0 : index * rowHeight - list.scrollTop;
      return { top, bottom: top + (index < 0 ? 100 : rowHeight) } as DOMRect;
    });
    const list = sizeList(100);
    list.scrollTop = 60;
    fireEvent.scroll(list);
    rowHeight = 80;
    resized();
    deliver(memoFrame([item(1), item(2), item(3), item(4), item(5)]));
    expect(list.scrollTop).toBe(60);
    vi.unstubAllGlobals();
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

  it('Given 自分が足した分（一覧の後に返事が届く） / When 少し待つ / Then 読まない', () => {
    vi.useFakeTimers();
    enter();
    add('認可', '');
    deliver(memoFrame([item(1, { by: 'あや' })]));
    deliver(ack(1, 'added', 'm-1'));
    act(() => vi.advanceTimersByTime(2000));
    expect(live()).toBe('');
  });

  it('Given 同じ表示名のほかの人が足した分 / When 少し待つ / Then 読む', () => {
    vi.useFakeTimers();
    enter();
    add('認可', '');
    deliver(memoFrame([item(1, { by: 'あや' })]));
    deliver(ack(1, 'added', 'm-1'));
    deliver(memoFrame([item(1, { by: 'あや' }), item(2, { by: 'あや' })]));
    act(() => vi.advanceTimersByTime(2000));
    expect(live()).toBe(ADDED_ONE('あや', 'K2 B2'));
  });
});

describe('画面 1 枚分の大きさ', () => {
  /** jsdom は大きさを持たないので、フッターと画面 1 枚分の高さを差し込む */
  function sized(pageHeight: number): () => void {
    const footer = document.createElement('footer');
    footer.className = 'ui-site-footer';
    document.body.append(footer);
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe(): void {}
        disconnect(): void {}
      },
    );
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      if (this.classList.contains('ui-site-footer')) return new DOMRect(0, 0, 320, 112);
      return new DOMRect(0, 0, 320, this.classList.contains('memo-page') ? pageHeight : 0);
    });
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(800);
    return () => footer.remove();
  }
  const page = () => document.querySelector('.memo-page')!;

  it('Given フッターのある画面 / Then 測った高さを CSS の変数へ渡す', () => {
    const remove = sized(688);
    enter();
    expect(document.documentElement.style.getPropertyValue('--memo-footer')).toBe('112px');
    remove();
  });

  it('Given 画面 1 枚分が「窓 − フッター」に収まる / Then 流す印を付けない', () => {
    const remove = sized(688);
    enter();
    expect(page()).not.toHaveAttribute('data-flow');
    remove();
  });

  it('Given 画面 1 枚分が収まらない / Then 流す印を付け、窓が高くなって収まれば外す', () => {
    const remove = sized(700);
    enter();
    expect(page()).toHaveAttribute('data-flow');
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(900);
    act(() => {
      window.dispatchEvent(new Event('resize'));
    });
    expect(page()).not.toHaveAttribute('data-flow');
    remove();
  });
});

describe('「見る」の受け皿の送り', () => {
  it('Given 受け皿の下にある残った 1 件 / When 「見る」 / Then 受け皿の中を、その 1 件が上端に来るまで送る', () => {
    enter();
    add('一', '');
    refuseKept(1, 'MEMO_FULL');
    const tray = document.querySelector<HTMLElement>('.memo-tray')!;
    tray.scrollTop = 10;
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      return new DOMRect(0, this === tray ? 100 : 260, 100, 40);
    });
    fireEvent.click(screen.getByRole('button', { name: SEE_BUTTON }));
    expect(tray.scrollTop).toBe(170);
  });
});
