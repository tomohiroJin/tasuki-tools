/**
 * 動かす・ぶら下げる・並べ直す・直前の並びに戻すの画面の流れ（#956・PR 3）。偽の WebSocket で通す。
 */
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveResumeIdentity } from '@tasuki/sync-client';
import type { MemoItem } from '@tasuki/memo-core';
import { App } from '../src/App';
import {
  AT_TOP,
  BODY_LABEL,
  BUSY,
  CANCEL_BUTTON,
  ALREADY_SORTED,
  childTarget,
  CHILD_PARENT_GONE,
  editLabel,
  EDITING_NOW,
  HAS_CHILDREN,
  KEYWORD_LABEL,
  MOVE_BAR_LABEL,
  MOVE_DOWN,
  MOVE_FAILED,
  MOVE_UP,
  movedBy,
  NEST,
  REMOVE_BUTTON,
  REMOVED_ONE,
  SORT_FAILED,
  SORT_KEYWORD,
  SORT_TIME,
  sortedBy,
  SORTED,
  UNCONFIRMED_CHANGE,
  CHILD_NOT_ADDED,
  CHILD_NOT_SENT,
  GONE,
  UNDO_BUTTON,
  UNDO_FAILED_BUSY,
  UNDONE,
  UNNEST,
  UNSORT_BUTTON,
  UNSORT_SHORT,
  unsentCount,
  UNSORTED,
  ADD_BUTTON,
  CHANGED_BY_OTHER,
  RESTORE_BUTTON,
  SAVE_BUTTON,
  SEE_BUTTON,
  UNDO_FAILED_FULL,
} from '../src/copy';
import { ANNOUNCE_DELAY_MS } from '../src/components/Announcer';
import { TOAST_MS } from '../src/hooks/use-memo-arrange';
import { SETTLE_MS } from '../src/press-guard';
import { JOINED, RESUME, ROSTER_FRAME, ScriptedWebSocket, ack, editingFrame, item, latestSocket, memoFrame, noticeFrame } from './support/memo-states';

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

function enter(items: readonly MemoItem[] = THREE, canUnsort = false): void {
  saveResumeIdentity(RESUME);
  render(<App />);
  act(() => latestSocket().open());
  deliver(JOINED);
  deliver(ROSTER_FRAME);
  deliver(memoFrame(items, canUnsort));
}

const keyword = () => screen.getByLabelText<HTMLInputElement>(KEYWORD_LABEL);
const body = () => screen.getByLabelText<HTMLTextAreaElement>(BODY_LABEL);
const type = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } });
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const queryButton = (name: string | RegExp) => screen.queryByRole('button', { name });
const sent = (command: string) => latestSocket().sentJson().filter((m) => m.command === command);
const status = () => document.querySelector<HTMLElement>('.memo-status')!;
/** 状態の行の文そのもの */
const said = () => status().querySelector('[role="status"]')!.textContent;
const tray = () => document.querySelector<HTMLElement>('.memo-tray')!;
const live = () => document.querySelector<HTMLElement>('.memo-live')!;
const row = (n: number) => document.querySelector<HTMLElement>(`.memo-item[data-id="m-${n}"]`)!;
const editButton = (n: number) => button(editLabel(`K${n} … B${n}`));
/** 直し始めて、帯の出た直後の守りが明けるまで待つ */
const startEdit = (n: number) => {
  fireEvent.click(editButton(n));
  wait();
};
/** マウスの押下（`detail` は押した回数） */
const click = (name: string) => fireEvent.click(button(name), { detail: 1 });
/** キーボードの押下 */
const press = (name: string) => fireEvent.click(button(name), { detail: 0 });
const moves = () => sent('memo.move').map(({ id, parentId, afterId }) => [id, parentId, afterId]);

describe('入れ子の一覧', () => {
  it('Given 子のある一覧 / When 出す / Then 親の下の ol に子が入り、子にも「直す」がある', () => {
    enter([item(1), item(2, { parentId: 'm-1' }), item(3)]);
    const nested = row(2).closest('ol')!;
    expect(nested).toHaveClass('memo-children');
    expect(nested.parentElement).toContainElement(row(1));
    expect(row(3).closest('ol')).toHaveClass('memo-list');
    expect(editButton(2)).toBeInTheDocument();
  });
});

describe('動かす帯', () => {
  it('Given 足している間 / When 見る / Then 帯は無い。直すと出て、子でなければ「ぶら下げる」だけがある', () => {
    enter();
    expect(screen.queryByRole('group', { name: MOVE_BAR_LABEL })).toBeNull();
    startEdit(2);
    expect(screen.getByRole('group', { name: MOVE_BAR_LABEL })).toBeInTheDocument();
    for (const name of [MOVE_UP, MOVE_DOWN, NEST]) expect(button(name)).toBeInTheDocument();
    expect(queryButton(UNNEST)).toBeNull();
    // 帯は面の中（入力欄を動かさない）
    expect(document.querySelector('.memo-stage')).toContainElement(screen.getByRole('group', { name: MOVE_BAR_LABEL }));
    expect(status()).toHaveTextContent(EDITING_NOW);
  });

  it('Given 直している 1 件が消された / When 見る / Then 帯は無い', () => {
    enter();
    startEdit(2);
    deliver(memoFrame([item(1), item(3)]));
    expect(screen.queryByRole('group', { name: MOVE_BAR_LABEL })).toBeNull();
  });

  it('Given 書いている字 / When 上へ / Then id で送り、字は消えず、フォーカスは押したボタンに残る', () => {
    enter();
    startEdit(2);
    type(body(), '書きかけ');
    button(MOVE_UP).focus();
    press(MOVE_UP);
    expect(moves()).toEqual([['m-2', null, null]]);
    deliver(memoFrame([item(2), item(1), item(3)]));
    deliver(ack(1, 'moved'));
    expect(body()).toHaveValue('書きかけ');
    expect(button(MOVE_UP)).toHaveFocus();
    expect(button(MOVE_UP)).toHaveAttribute('aria-disabled', 'true');
    expect(sent('memo.edit')).toEqual([]);
  });

  it('Given 端 / When 押す / Then 送らず、押せない見た目と理由', () => {
    enter();
    startEdit(1);
    expect(button(MOVE_UP)).toHaveAttribute('aria-disabled', 'true');
    expect(button(MOVE_UP)).toHaveAccessibleDescription(AT_TOP);
    expect(button(MOVE_DOWN)).toHaveAttribute('aria-disabled', 'false');
    press(MOVE_UP);
    expect(moves()).toEqual([]);
    expect(status()).toHaveTextContent(AT_TOP);
  });

  it('Given 子を持つ 1 件 / When ぶら下げる / Then 送らず理由を出す', () => {
    enter([item(1), item(2), item(3, { parentId: 'm-2' })]);
    startEdit(2);
    press(NEST);
    expect(moves()).toEqual([]);
    expect(status()).toHaveTextContent(HAS_CHILDREN);
  });

  it('Given 返事を待っている / When 続けて 2 回押す / Then 返事のたびに、新しい並びから次を送る', () => {
    enter([item(1), item(2), item(3)]);
    startEdit(3);
    press(MOVE_UP);
    press(MOVE_UP);
    expect(moves()).toEqual([['m-3', null, 'm-1']]);
    deliver(memoFrame([item(1), item(3), item(2)]));
    deliver(ack(1, 'moved'));
    expect(moves()).toEqual([
      ['m-3', null, 'm-1'],
      ['m-3', null, null],
    ]);
  });

  it('Given 返事を待っている間にほかの人が並べ替えた / When 次を送る / Then 届いた並びから数える（古い並びの位置へ行かない）', () => {
    enter([item(1), item(2), item(3), item(4)]);
    startEdit(1);
    press(MOVE_DOWN);
    press(MOVE_DOWN);
    deliver(memoFrame([item(4), item(2), item(1), item(3)]));
    deliver(ack(1, 'moved'));
    expect(moves().at(-1)).toEqual(['m-1', null, 'm-3']);
  });

  it('Given 一覧と返事が続けて届き、間に描き直しが無い / When 次を送る / Then 届いた一覧から数える', () => {
    enter([item(1), item(2), item(3), item(4)]);
    startEdit(1);
    press(MOVE_DOWN);
    press(MOVE_DOWN);
    act(() => {
      latestSocket().deliver(memoFrame([item(4), item(2), item(1), item(3)]));
      latestSocket().deliver(ack(1, 'moved'));
    });
    expect(moves().at(-1)).toEqual(['m-1', null, 'm-3']);
  });

  it('Given 断られた / When 返事 / Then 続きは送らず、理由を出す', () => {
    enter();
    startEdit(3);
    press(MOVE_UP);
    press(MOVE_UP);
    deliver(ack(1, 'RATE_LIMITED'));
    expect(moves()).toHaveLength(1);
    expect(status()).toHaveTextContent(BUSY);
    press(MOVE_UP);
    expect(moves()).toHaveLength(2);
    deliver(ack(2, 'MEMO_GONE'));
    expect(status()).toHaveTextContent(MOVE_FAILED);
  });

  it('Given 切れて繋ぎ直した / When また押す / Then 前の返事を待ち続けずに送れる', () => {
    enter();
    startEdit(3);
    press(MOVE_UP);
    act(() => latestSocket().drop());
    wait(60_000);
    act(() => latestSocket().open());
    deliver(JOINED);
    deliver(memoFrame(THREE));
    press(MOVE_UP);
    expect(moves()).toHaveLength(1);
  });

  it('Given ぶら下げる / When 通る / Then 同じ場所には何も来ず、フォーカスは「外に出す」へ。直後のキーの押下は受けない', () => {
    enter();
    startEdit(2);
    button(NEST).focus();
    press(NEST);
    expect(moves()).toEqual([['m-2', 'm-1', null]]);
    deliver(memoFrame([item(1), item(2, { parentId: 'm-1' }), item(3)]));
    deliver(ack(1, 'moved'));
    expect(queryButton(NEST)).toBeNull();
    expect(button(UNNEST)).toHaveFocus();
    // 2 つのボタンは別の升に置く
    expect(button(UNNEST).parentElement!.children).toHaveLength(4);
    expect([...button(UNNEST).parentElement!.children].indexOf(button(UNNEST))).toBe(3);
    press(UNNEST);
    expect(moves()).toHaveLength(1);
    wait();
    press(UNNEST);
    expect(moves().at(-1)).toEqual(['m-2', null, 'm-1']);
  });

  it('Given 「直す」を二度押し / When 帯が出た直後のマウスの押下 / Then 動かさない。少し後は動かす。キーは待たせない', () => {
    enter();
    fireEvent.click(editButton(2));
    click(MOVE_UP);
    expect(moves()).toEqual([]);
    wait();
    click(MOVE_UP);
    expect(moves()).toHaveLength(1);
  });

  it('Given 帯のボタン / When Esc / Then 直すのをやめる（欄と同じ）', () => {
    enter();
    startEdit(2);
    fireEvent.keyDown(button(MOVE_UP), { key: 'Escape', keyCode: 27 });
    expect(queryButton(CANCEL_BUTTON)).toBeNull();
    expect(editButton(2)).toHaveFocus();
  });

  it('Given 帯にフォーカス / When 直している 1 件が消される / Then フォーカスは body に落ちない', () => {
    enter();
    startEdit(2);
    button(MOVE_UP).focus();
    deliver(memoFrame([item(1), item(3)]));
    expect(keyword()).toHaveFocus();
  });

  it('Given 切れている / When 押す / Then 送らず、押せない見た目', () => {
    enter();
    startEdit(2);
    act(() => latestSocket().drop());
    expect(button(MOVE_UP)).toHaveAttribute('aria-disabled', 'true');
    press(MOVE_UP);
    expect(moves()).toEqual([]);
  });
});

describe('動いた行に居たフォーカス', () => {
  it('Given 行の「直す」にフォーカス / When ほかの人が子にする（別の ol へ移る） / Then 同じ行の「直す」に残る', () => {
    enter();
    editButton(2).focus();
    deliver(memoFrame([item(1), item(2, { parentId: 'm-1' }), item(3)]));
    expect(editButton(2)).toHaveFocus();
    deliver(memoFrame([item(2), item(1), item(3)]));
    expect(editButton(2)).toHaveFocus();
  });
});

describe('ぶら下げて足す', () => {
  const toggle = () => button(/」にぶら下げる$/);
  const addOne = (n: number, items: readonly MemoItem[]) => {
    type(keyword(), `K${n}`);
    fireEvent.keyDown(body(), { key: 'Enter', keyCode: 13 });
    const seq = sent('memo.add').at(-1)!.seq as number;
    deliver(memoFrame(items));
    deliver(ack(seq, 'added', `m-${n}`));
  };

  it('Given まだ足していない / When 見る / Then 切り替えは出ない。足すと出る', () => {
    enter();
    expect(queryButton(/」にぶら下げる$/)).toBeNull();
    addOne(4, [...THREE, item(4)]);
    expect(toggle()).toHaveAttribute('aria-pressed', 'false');
    expect(status()).toContainElement(toggle());
  });

  it('Given 切り替えを入れる / When 続けて足す / Then 押すたびに同じ親へ 1 件送り、先を状態の行に出す。押さなければ親なし', () => {
    enter();
    addOne(4, [...THREE, item(4)]);
    wait();
    fireEvent.click(toggle());
    expect(toggle()).toHaveAttribute('aria-pressed', 'true');
    expect(status()).toHaveTextContent(childTarget('K4'));
    addOne(5, [...THREE, item(4), item(5, { parentId: 'm-4' })]);
    // 子にするのは 1 件ずつ。押し直すと同じ親に付く
    expect(toggle()).toHaveAttribute('aria-pressed', 'false');
    wait();
    fireEvent.click(toggle());
    expect(sent('memo.add').at(-1)).toMatchObject({ parentId: 'm-4' });
    addOne(6, [...THREE, item(4), item(5, { parentId: 'm-4' }), item(6, { parentId: 'm-4' })]);
    expect(sent('memo.add').at(-1)).toMatchObject({ parentId: 'm-4' });
    addOne(7, [...THREE, item(4), item(7)]);
    expect(sent('memo.add').at(-1)).not.toHaveProperty('parentId');
  });

  it('Given 直前に足したのが子 / When 入れる / Then その親が先', () => {
    enter();
    addOne(4, [item(1), item(4, { parentId: 'm-1' }), item(2), item(3)]);
    wait();
    fireEvent.click(toggle());
    expect(status()).toHaveTextContent(childTarget('K1'));
  });

  it('Given 効いている / When ほかの人が先を消す / Then 自動で外し、理由を出す', () => {
    enter();
    addOne(4, [...THREE, item(4)]);
    wait();
    fireEvent.click(toggle());
    deliver(memoFrame(THREE));
    expect(queryButton(/」にぶら下げる$/)).toBeNull();
    expect(status()).toHaveTextContent(CHILD_PARENT_GONE);
    addOne(5, [...THREE, item(5)]);
    expect(sent('memo.add').at(-1)).not.toHaveProperty('parentId');
  });

  it('Given 効いている / When 自分がその先を消す / Then 黙って外し、「元に戻す」を隠さない', () => {
    enter();
    addOne(4, [...THREE, item(4)]);
    wait();
    fireEvent.click(toggle());
    startEdit(4);
    fireEvent.click(button(REMOVE_BUTTON));
    const seq = sent('memo.remove')[0]!.seq as number;
    deliver(memoFrame(THREE));
    deliver(ack(seq, 'removed'));
    expect(status()).toHaveTextContent(REMOVED_ONE);
    expect(button(UNDO_BUTTON)).toBeInTheDocument();
    expect(status()).not.toHaveTextContent(CHILD_PARENT_GONE);
  });

  it('Given 「このメモを消す」を二度押し / When 返事で切り替えが同じ場所に出た直後に押す / Then 入らない', () => {
    enter();
    addOne(4, [...THREE, item(4)]);
    startEdit(2);
    fireEvent.click(button(REMOVE_BUTTON));
    const seq = sent('memo.remove')[0]!.seq as number;
    deliver(memoFrame([item(1), item(3), item(4)]));
    deliver(ack(seq, 'removed'));
    fireEvent.click(toggle());
    expect(toggle()).toHaveAttribute('aria-pressed', 'false');
    wait();
    fireEvent.click(toggle());
    expect(toggle()).toHaveAttribute('aria-pressed', 'true');
  });

  it('Given 直している間 / When 見る / Then 切り替えは出ない', () => {
    enter();
    addOne(4, [...THREE, item(4)]);
    startEdit(2);
    expect(screen.queryByRole('button', { name: /」にぶら下げる$/, pressed: false })).not.toBe(undefined);
    expect(status().querySelector('[aria-pressed]')).toBeNull();
  });
});

describe('並べ直す', () => {
  it('Given 1 件 / When 見る / Then 見出しの行は無い。2 件から出て、戻せない間は「戻す」が無い', () => {
    enter([item(1)]);
    expect(queryButton(SORT_TIME)).toBeNull();
    deliver(memoFrame([item(1), item(2)]));
    expect(button(SORT_TIME)).toBeInTheDocument();
    expect(button(SORT_KEYWORD)).toBeInTheDocument();
    expect(queryButton(UNSORT_BUTTON)).toBeNull();
    // 一覧と一緒に送る
    expect(document.querySelector('.memo-scroll')).toContainElement(button(SORT_TIME));
  });

  it('Given 3 件 / When キーワードの順 → 状態の行の「戻す」 / Then 送って、結果と「戻す」を状態の行に出す', () => {
    enter();
    fireEvent.click(button(SORT_KEYWORD));
    fireEvent.click(button(SORT_KEYWORD));
    expect(sent('memo.sort')).toEqual([{ command: 'memo.sort', seq: 1, by: 'keyword', topicId: null }]);
    deliver(memoFrame([item(3), item(2), item(1)], true));
    deliver(ack(1, 'sorted'));
    expect(said()).toBe(SORTED);
    expect(button(UNSORT_BUTTON)).toBeInTheDocument();
    fireEvent.click(button(UNSORT_SHORT));
    expect(sent('memo.unsort')).toHaveLength(1);
    deliver(memoFrame(THREE));
    deliver(ack(2, 'unsorted'));
    expect(said()).toBe(UNSORTED);
    expect(queryButton(UNSORT_SHORT)).toBeNull();
    expect(queryButton(UNSORT_BUTTON)).toBeNull();
  });

  it('Given 「直前の並びに戻す」にフォーカス / When 戻って消える / Then 一覧の領域へ（並べ直すボタンには移さない）', () => {
    enter(THREE, true);
    button(UNSORT_BUTTON).focus();
    fireEvent.click(button(UNSORT_BUTTON));
    deliver(memoFrame(THREE));
    deliver(ack(1, 'unsorted'));
    expect(document.querySelector('.memo-scroll')).toHaveFocus();
  });

  it('Given 断られた / When 返事 / Then 理由を出す', () => {
    enter();
    fireEvent.click(button(SORT_TIME));
    deliver(ack(1, 'NOT_IN_ROOM'));
    expect(status()).toHaveTextContent(SORT_FAILED);
  });

  it('Given 自分の結果を出している / When ほかの人が並べ直す / Then 自分の結果は下ろす', () => {
    enter();
    fireEvent.click(button(SORT_TIME));
    deliver(memoFrame(THREE, true));
    deliver(ack(1, 'sorted'));
    // サーバーは一覧を配ってから知らせる
    deliver(memoFrame([...THREE].reverse(), true));
    deliver(noticeFrame('ゆう', 'keyword'));
    expect(status()).not.toHaveTextContent(SORTED);
  });

  it('Given 書きかけ / When 字を打つ / Then 結果を下ろす', () => {
    enter();
    fireEvent.click(button(SORT_TIME));
    deliver(ack(1, 'sorted'));
    type(body(), 'x');
    expect(status()).not.toHaveTextContent(SORTED);
  });
});

describe('並びが替わる時の、一覧で読んでいる位置', () => {
  /** jsdom は大きさを持たないので、1 件 50・窓 100 の位置を差し込む */
  function sized(scrollTop: number): HTMLElement {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const list = document.querySelector<HTMLElement>('.memo-scroll')!;
      const index = [...list.querySelectorAll('.memo-item')].indexOf(this);
      const top = index < 0 ? 0 : index * 50 - list.scrollTop;
      return { top, bottom: top + (index < 0 ? 100 : 50) } as DOMRect;
    });
    const list = document.querySelector<HTMLElement>('.memo-scroll')!;
    Object.defineProperty(list, 'clientHeight', { configurable: true, get: () => 100 });
    Object.defineProperty(list, 'scrollHeight', { configurable: true, get: () => 50 * list.querySelectorAll('.memo-item').length });
    list.scrollTop = scrollTop;
    fireEvent.scroll(list);
    return list;
  }
  const FOUR = [item(1), item(2), item(3), item(4)];
  const reversed = [...FOUR].reverse();

  it('Given 末尾を見ている / When ほかの人が並べ直す / Then 末尾へ送らず、見ていた 1 件を保つ', () => {
    enter(FOUR);
    const list = sized(100);
    deliver(memoFrame(reversed));
    // 見ていたのは m-3（上端）。並べ直しの後は 2 番目（上から 50）
    expect(list.scrollTop).toBe(50);
  });

  it('Given 見ていた行がほかの人に 1 件だけ動かされる / When 届く / Then 動いていない行を保つ', () => {
    enter([item(1), item(2), item(3), item(4), item(5)]);
    const list = sized(50);
    deliver(memoFrame([item(1), item(3), item(4), item(5), item(2)]));
    expect(list.scrollTop).toBe(0);
  });

  it('Given 自分が並べ直した / When 届く / Then 送り位置を変えない', () => {
    enter(FOUR);
    const list = sized(20);
    fireEvent.click(button(SORT_KEYWORD));
    deliver(memoFrame(reversed, true));
    deliver(ack(1, 'sorted'));
    expect(list.scrollTop).toBe(20);
    // 次のほかの人の並べ直しは、位置を保つ
    deliver(memoFrame(FOUR));
    expect(list.scrollTop).not.toBe(20);
  });

  it.each(['返事で断られた', '返事の前に切れた'])('Given 自分の並べ直しが%s / When ほかの人が並べ直す / Then 位置を保つ', (how) => {
    enter(FOUR);
    const list = sized(20);
    fireEvent.click(button(SORT_KEYWORD));
    if (how === '返事で断られた') deliver(ack(1, 'RATE_LIMITED'));
    else {
      act(() => latestSocket().drop());
      wait(60_000);
      act(() => latestSocket().open());
      deliver(JOINED);
    }
    deliver(memoFrame(reversed));
    expect(list.scrollTop).not.toBe(20);
  });

  it('Given 送った直後で scroll の知らせがまだ / When 並べ替えが届く / Then 送った後の位置で見ていた 1 件を保つ', () => {
    enter(FOUR);
    const list = sized(0);
    // フォーカスなどで送られた直後（scroll の知らせは次の描画で届く）
    list.scrollTop = 100;
    deliver(memoFrame(reversed));
    // 見ていた m-3 は、並べ直しの後は 2 番目（上から 50）
    expect(list.scrollTop).toBe(50);
  });

  it('Given 見えていない 1 件を直している / When 自分が動かす / Then 一覧の中で、その 1 件を見える所へ送る', () => {
    enter(FOUR);
    const list = sized(0);
    startEdit(4);
    // 直し始めた時に行が見える所へ送るので、読み直して上へ戻る
    list.scrollTop = 0;
    fireEvent.scroll(list);
    press(MOVE_UP);
    deliver(memoFrame([item(1), item(2), item(4), item(3)]));
    expect(list.scrollTop).toBe(0);
    deliver(ack(1, 'moved'));
    expect(list.scrollTop).toBe(50);
  });
});

describe('直し始めた行を見える所へ送る', () => {
  /** 帯が出ると一覧が縮む（窓 100。直していない間は 200） */
  function shrinking(): HTMLElement {
    const list = document.querySelector<HTMLElement>('.memo-scroll')!;
    const height = () => (document.querySelector('.memo-movebar') === null ? 200 : 100);
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const index = [...list.querySelectorAll('.memo-item')].indexOf(this);
      const top = index < 0 ? 0 : index * 50 - list.scrollTop;
      return { top, bottom: top + (index < 0 ? height() : 50) } as DOMRect;
    });
    Object.defineProperty(list, 'clientHeight', { configurable: true, get: height });
    Object.defineProperty(list, 'scrollHeight', { configurable: true, get: () => 50 * list.querySelectorAll('.memo-item').length });
    list.scrollTop = 0;
    fireEvent.scroll(list);
    return list;
  }

  it('Given 帯が出ると隠れる行 / When 自分が直し始める / Then 帯が出た後の大きさで、その行が見える所まで一覧を送る', () => {
    enter([item(1), item(2), item(3), item(4), item(5), item(6)]);
    const list = shrinking();
    startEdit(4);
    // 4 件目（150〜200）が窓 100 の下端に収まる
    expect(list.scrollTop).toBe(100);
  });

  it('Given 直している / When ほかの人が足す・直している行が下へ移る / Then 直している行を追わない', () => {
    enter([item(1), item(2), item(3), item(4), item(5), item(6)]);
    const list = shrinking();
    startEdit(1);
    deliver(memoFrame([item(2), item(3), item(4), item(5), item(6), item(1)]));
    // jsdom は送り位置を 0 で止めないので、下へ送っていないことだけを見る
    expect(list.scrollTop).toBeLessThanOrEqual(0);
  });

  it('Given 直して変えた / When 別の行の「直す」を断られる / Then 送らない', () => {
    enter([item(1), item(2), item(3), item(4), item(5), item(6)]);
    const list = shrinking();
    startEdit(1);
    type(body(), '変えた');
    fireEvent.click(editButton(6));
    expect(list.scrollTop).toBe(0);
  });
});

describe('ぶら下げる切り替えと欄のフォーカス', () => {
  it('Given 欄で書いている / When 切り替えをマウスや指で押す / Then 既定の動き（フォーカスを移す）を止める', () => {
    enter([]);
    fireEvent.change(body(), { target: { value: '足した' } });
    fireEvent.keyDown(body(), { key: 'Enter' });
    deliver(memoFrame([item(1)]));
    deliver(ack(1, 'added', 'm-1'));
    // fireEvent は、既定の動きが止められると false を返す
    expect(fireEvent.mouseDown(button(/」にぶら下げる$/))).toBe(false);
  });
});

describe('並びが変わらない並べ直し', () => {
  it('Given もうその順 / When 並べ直す / Then 変わらなかったと分かる文で、「戻す」は出さない', () => {
    enter(THREE, true);
    fireEvent.click(button(SORT_TIME));
    deliver(ack(1, 'unchanged'));
    expect(status()).toHaveTextContent(ALREADY_SORTED);
    expect(status()).not.toHaveTextContent(SORTED);
    expect(queryButton(UNSORT_SHORT)).toBeNull();
  });
});

describe('返事の前に切れた動かす・並べ直す', () => {
  /** 切って、繋ぎ直して、最初の一覧を届ける */
  const reconnect = (items: readonly MemoItem[]) => {
    act(() => latestSocket().drop());
    expect(status()).toHaveTextContent(UNCONFIRMED_CHANGE);
    wait(60_000);
    act(() => latestSocket().open());
    deliver(JOINED);
    deliver(memoFrame(items, true));
  };

  it('Given 積んだ移動の返事待ち / When 切れて繋ぎ直す / Then 理由を出し、続きは送らず、また押せる', () => {
    enter();
    startEdit(3);
    press(MOVE_UP);
    press(MOVE_UP);
    reconnect([item(1), item(3), item(2)]);
    expect(moves()).toEqual([]);
    expect(status()).not.toHaveTextContent(UNDONE);
    press(MOVE_UP);
    expect(moves()).toEqual([['m-3', null, null]]);
  });

  it.each([
    ['並べ直し', SORT_KEYWORD, 'memo.sort'],
    ['直前の並びに戻す', UNSORT_BUTTON, 'memo.unsort'],
  ])('Given %sの返事待ち / When 切れて繋ぎ直す / Then 「元に戻しました」を出さず、また押せる', (_, name, command) => {
    enter(THREE, true);
    fireEvent.click(button(name));
    reconnect([item(3), item(2), item(1)]);
    expect(status()).not.toHaveTextContent(UNDONE);
    expect(status()).not.toHaveTextContent(SORTED);
    fireEvent.click(button(name));
    // 繋ぎ直した後の接続に、1 通だけ
    expect(sent(command)).toHaveLength(1);
  });

  it('Given 移動の返事待ち / When 境界の失敗の知らせが届く / Then 待ちを捨てて、また押せる', () => {
    enter();
    startEdit(3);
    press(MOVE_UP);
    deliver({ type: 'error', code: 'INVALID_MESSAGE', message: '受け付けられません' });
    press(MOVE_UP);
    expect(moves()).toHaveLength(2);
  });

  it('Given 「元に戻す」が断られて理由が出ている / When 並べ直しが通る / Then 前の断りの理由は下りる（「元に戻す」は残る）', () => {
    enter();
    startEdit(3);
    fireEvent.click(button(REMOVE_BUTTON));
    deliver(memoFrame([item(1), item(2)]));
    deliver(ack(1, 'removed'));
    wait();
    fireEvent.click(button(UNDO_BUTTON));
    deliver(ack(2, 'RATE_LIMITED'));
    expect(status()).toHaveTextContent(UNDO_FAILED_BUSY);
    fireEvent.click(button(SORT_KEYWORD));
    deliver(ack(3, 'sorted'));
    expect(status()).not.toHaveTextContent(UNDO_FAILED_BUSY);
    expect(status()).toHaveTextContent(REMOVED_ONE);
  });
});

describe('ほかの人が動かした・並べ直した', () => {
  it('Given 並べ直しの知らせ / When 届く / Then 受け皿に短い間だけ出し、欄とフォーカスは変えない', () => {
    enter();
    type(body(), '書きかけ');
    body().focus();
    deliver(memoFrame([item(3), item(2), item(1)], true));
    deliver(noticeFrame('ゆう', 'keyword'));
    expect(tray()).toHaveTextContent(sortedBy('ゆう', 'keyword'));
    expect(body()).toHaveValue('書きかけ');
    expect(body()).toHaveFocus();
    wait(TOAST_MS);
    expect(tray()).not.toHaveTextContent(sortedBy('ゆう', 'keyword'));
  });

  it('Given 動かした知らせ / When 届く / Then 受け皿には出さず、読み上げだけ', () => {
    enter();
    deliver(noticeFrame('ゆう', 'move'));
    expect(tray()).toHaveTextContent('');
    wait(ANNOUNCE_DELAY_MS);
    expect(live()).toHaveTextContent(movedBy('ゆう'));
  });

  it('Given 短い間に続く / When まとめる / Then 読み上げは 1 回', () => {
    enter();
    deliver(noticeFrame('ゆう', 'keyword'));
    wait(ANNOUNCE_DELAY_MS / 3);
    deliver(noticeFrame('ゆう', 'keyword'));
    wait(ANNOUNCE_DELAY_MS);
    expect(live()).toHaveTextContent(sortedBy('ゆう', 'keyword'));
    const first = live().firstElementChild;
    wait(ANNOUNCE_DELAY_MS * 2);
    expect(live().firstElementChild).toBe(first);
    // 次の知らせは、新しい 1 回
    deliver(noticeFrame('ゆう', 'time'));
    wait(ANNOUNCE_DELAY_MS);
    expect(live()).toHaveTextContent(sortedBy('ゆう', 'time'));
  });
});

/** 大きさのある一覧。1 件 50・窓 100。並べ直しの知らせが受け皿に出ている間は 35 縮む。送り位置は端で止まる */
function pane() {
  const observers: ResizeObserverCallback[] = [];
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: ResizeObserverCallback) {
        observers.push(callback);
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  /** 知らせのほかの理由（欄が伸びる等）で縮んでいる分 */
  let grown = 0;
  return {
    shrink: (by: number) => (grown = by),
    resize: () => act(() => observers.forEach((callback) => callback([], {} as ResizeObserver))),
    /** `bar` は直している間の帯が取る高さ、`tail` は最後の行の下の余白 */
    attach(at: number, top = 0, height = 100, bar = 0, tail = 0): HTMLElement {
      const list = document.querySelector<HTMLElement>('.memo-scroll')!;
      const toast = () => (document.querySelector('.memo-toast') === null ? 0 : 35);
      const client = () => height - toast() - grown - (document.querySelector('.memo-movebar') === null ? 0 : bar);
      const full = () => 50 * list.querySelectorAll('.memo-item').length + tail;
      let position = 0;
      const clamp = (value: number) => Math.min(Math.max(value, 0), Math.max(0, full() - client()));
      Object.defineProperty(list, 'scrollTop', { configurable: true, get: () => (position = clamp(position)), set: (value: number) => (position = clamp(value)) });
      Object.defineProperty(list, 'clientHeight', { configurable: true, get: client });
      Object.defineProperty(list, 'scrollHeight', { configurable: true, get: full });
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
        const rect = (y: number, h: number) => ({ top: y, bottom: y + h, height: h }) as DOMRect;
        if (this.classList.contains('memo-toast')) return rect(0, 35);
        const index = [...list.querySelectorAll('.memo-item')].indexOf(this);
        return index < 0 ? rect(top, client()) : rect(top + index * 50 - list.scrollTop, 50);
      });
      list.scrollTop = at;
      fireEvent.scroll(list);
      return list;
    },
  };
}

const FIVE = [item(1), item(2), item(3), item(4), item(5)];

describe('末尾を見ている人は、知らせや欄で大きさが変わっても末尾を見ている', () => {
  /** 上の 2 件だけを入れ替える並べ直し（末尾の見え方は変わらない） */
  const swapped = [item(2), item(1), item(3), item(4)];
  const FOUR = swapped.slice().sort((a, b) => a.id.localeCompare(b.id));

  it.each(['1 回の描画', '別々の描画'])('Given 末尾を見ている / When 並べ直しと知らせが%sで届く / Then 送らず、知らせが消えた後に足された 1 件は末尾へ送る', (how) => {
    const view = pane();
    enter(FOUR);
    const list = view.attach(100);
    const frames = [memoFrame(swapped), noticeFrame('ゆう', 'keyword')];
    if (how === '1 回の描画') act(() => frames.forEach((frame) => latestSocket().deliver(frame)));
    else frames.forEach(deliver);
    view.resize();
    expect(list.scrollTop).toBe(100);
    wait(TOAST_MS);
    view.resize();
    expect(list.scrollTop).toBe(100);
    deliver(memoFrame([...swapped, item(5)]));
    expect(list.scrollTop).toBe(150);
  });

  it('Given 末尾を見ている / When 大きさが変わるのと同じ描画で足される / Then 末尾へ送る', () => {
    const view = pane();
    enter(FOUR);
    const list = view.attach(100);
    view.shrink(35);
    deliver(memoFrame([...swapped.slice().sort((a, b) => a.id.localeCompare(b.id)), item(5)]));
    expect(list.scrollTop).toBe(250 - 65);
  });

  it('Given 知らせが出ている / When ほかの人が足す / Then 足された 1 件が見える所まで送る', () => {
    const view = pane();
    enter(FOUR);
    const list = view.attach(100);
    deliver(memoFrame(swapped));
    deliver(noticeFrame('ゆう', 'keyword'));
    view.resize();
    deliver(memoFrame([...swapped, item(5)]));
    expect(list.scrollTop).toBe(250 - 65);
  });

  it('Given 末尾を見ている / When 並べ直しで見ていた 1 件が上へ移る / Then そこに残り、足されても末尾へ送らない', () => {
    const view = pane();
    enter(FOUR);
    const list = view.attach(100);
    deliver(memoFrame([...FOUR].reverse()));
    expect(list.scrollTop).toBe(50);
    deliver(memoFrame([...[...FOUR].reverse(), item(5)]));
    expect(list.scrollTop).toBe(50);
  });

  it('Given 末尾を見ている / When 自分が上の行を直し始めて一覧が送られる / Then 足されても末尾へ戻さない', () => {
    const view = pane();
    enter(FIVE);
    const list = view.attach(150);
    startEdit(1);
    expect(list.scrollTop).toBe(0);
    deliver(memoFrame([...FIVE, item(6)]));
    expect(list.scrollTop).toBe(0);
  });

  it('Given 一覧が窓の下へはみ出している / When 直し始める / Then 窓の中に見える所まで一覧を送る', () => {
    const view = pane();
    enter([...FIVE, item(6), item(7), item(8)]);
    // 窓は 768。一覧は 700 から 200
    const list = view.attach(0, window.innerHeight - 68, 200);
    startEdit(4);
    expect(list.scrollTop).toBe(200 - 68);
  });

  it('Given 自分の並べ直しの返事待ち / When 間にほかの人の並べ替えが届く / Then 自分の分では送り位置を変えない', () => {
    const view = pane();
    enter(FIVE);
    const list = view.attach(60);
    fireEvent.click(button(SORT_KEYWORD));
    deliver(memoFrame([item(2), item(1), item(3), item(4), item(5)], true));
    const held = list.scrollTop;
    deliver(memoFrame([item(3), item(5), item(4), item(2), item(1)], true));
    deliver(ack(1, 'sorted'));
    expect(list.scrollTop).toBe(held);
  });

  it('Given 自分の並べ直し / When 一覧と返事が 1 回の描画で届く / Then 送り位置を変えない', () => {
    const view = pane();
    enter(FIVE);
    const list = view.attach(60);
    fireEvent.click(button(SORT_KEYWORD));
    act(() => {
      latestSocket().deliver(memoFrame([item(3), item(5), item(4), item(2), item(1)], true));
      latestSocket().deliver(ack(1, 'sorted'));
    });
    expect(list.scrollTop).toBe(60);
  });

  it('Given ぶら下げて足した 1 件が見えない所に入る / When 返事 / Then 見える所へ送る', () => {
    const view = pane();
    enter(FIVE);
    const list = view.attach(150);
    const add = (keywordText: string, items: readonly MemoItem[], id: string) => {
      type(keyword(), keywordText);
      fireEvent.keyDown(body(), { key: 'Enter', keyCode: 13 });
      const seq = sent('memo.add').at(-1)!.seq as number;
      deliver(memoFrame(items));
      deliver(ack(seq, 'added', id));
    };
    add('K6', [...FIVE, item(6)], 'm-6');
    wait();
    fireEvent.click(button(/」にぶら下げる$/));
    list.scrollTop = 0;
    fireEvent.scroll(list);
    add('K7', [...FIVE, item(6), item(7, { parentId: 'm-6' })], 'm-7');
    expect(list.scrollTop).toBe(350 - 100);
  });
});

describe('末尾を見ている人は、直して終えても末尾を見ている', () => {
  const add = () => deliver(memoFrame([...FIVE, item(6)]));

  it.each([
    ['最後の行', 5, 'やめる'],
    ['1 つ上の行', 4, 'やめる'],
    ['1 つ上の行', 4, '保存'],
  ])('Given 末尾を見ている / When %sを直して%s後に足される / Then 足された 1 件が見える', (_, n, how) => {
    const view = pane();
    enter(FIVE);
    const list = view.attach(150, 0, 100, 40);
    startEdit(n);
    view.resize();
    if (how === 'やめる') fireEvent.click(button(CANCEL_BUTTON));
    else {
      type(body(), '直した');
      fireEvent.submit(screen.getByRole('form'));
      deliver(memoFrame(FIVE.map((i) => (i.id === `m-${n}` ? { ...i, body: '直した' } : i))));
      deliver(ack(1, 'saved'));
    }
    view.resize();
    add();
    expect(list.scrollTop).toBe(200);
  });

  it('Given 知らせの間の並べ直しで、末尾の位置へ着いた / When 足される / Then 末尾へ送る', () => {
    const view = pane();
    enter(FIVE);
    const list = view.attach(100);
    deliver(noticeFrame('ゆう', 'keyword'));
    deliver(memoFrame([item(1), item(2), item(5), item(3), item(4)]));
    expect(list.scrollTop).toBe(150);
    deliver(memoFrame([item(1), item(2), item(5), item(3), item(4), item(6)]));
    expect(list.scrollTop).toBe(235);
  });

  it('Given 末尾の下に余白がある / When 末尾の行を直してやめ、足される / Then 足された分が見える', () => {
    const view = pane();
    enter(FIVE);
    const list = view.attach(162, 0, 100, 40, 12);
    startEdit(5);
    view.resize();
    fireEvent.click(button(CANCEL_BUTTON));
    view.resize();
    deliver(memoFrame([...FIVE, item(6)]));
    expect(list.scrollTop).toBe(212);
  });

  it('Given 末尾の下に余白がある / When 末尾の行を直している間に足されて、やめる / Then 足された分が見える', () => {
    const view = pane();
    enter(FIVE);
    const list = view.attach(162, 0, 100, 40, 12);
    startEdit(5);
    view.resize();
    deliver(memoFrame([...FIVE, item(6)]));
    fireEvent.click(button(CANCEL_BUTTON));
    view.resize();
    expect(list.scrollTop).toBe(212);
  });

  it.each(['描き直し', '大きさの変化'])('Given 途中へ送って scroll の知らせがまだ / When %sが重なってから足される / Then 末尾へ引き戻さない', (what) => {
    const view = pane();
    enter(FIVE);
    const list = view.attach(150);
    list.scrollTop = 0;
    if (what === '描き直し') type(body(), '書いている');
    else view.resize();
    add();
    expect(list.scrollTop).toBe(0);
  });
});

describe('末尾へ送り直しても、直している行は見えたまま', () => {
  const more = [...FIVE, item(6), item(7), item(8)];
  const rowTop = (list: HTMLElement, n: number) => list.querySelector(`[data-id="m-${n}"]`)!.getBoundingClientRect().top - list.getBoundingClientRect().top;

  /** 末尾を見ていて、末尾の 1 つ上の行を直し始める（一覧は 100 から 60 へ縮む） */
  function editing(bar = 40) {
    const view = pane();
    enter(FIVE);
    const list = view.attach(150, 0, 100, bar);
    startEdit(4);
    view.resize();
    return { view, list };
  }

  it('Given 末尾の 1 つ上の行を直し始める / When 一覧が縮み、ほかの人が 3 件足す / Then 直している行は見えたまま', () => {
    const { view, list } = editing();
    expect(rowTop(list, 4)).toBe(0);
    deliver(memoFrame(more));
    view.resize();
    expect(rowTop(list, 4)).toBe(0);
  });

  it.each(['やめる', '保存'])('Given 直している間に足された / When %s / Then 末尾が見え、その後に足された分も見える', (how) => {
    const { view, list } = editing();
    deliver(memoFrame(more));
    if (how === 'やめる') fireEvent.click(button(CANCEL_BUTTON));
    else {
      type(body(), '直した');
      fireEvent.submit(screen.getByRole('form'));
      deliver(memoFrame(more.map((i) => (i.id === 'm-4' ? { ...i, body: '直した' } : i))));
      deliver(ack(1, 'saved'));
    }
    // 大きさの観察を待たなくても、末尾へ送る
    expect(list.scrollTop).toBe(300);
    view.resize();
    deliver(memoFrame([...more, item(9)]));
    expect(list.scrollTop).toBe(350);
  });

  it('Given 足された分が下に隠れている間に、上の 1 件が消される / When やめる / Then 末尾へ戻る', () => {
    const { list } = editing();
    deliver(memoFrame(more));
    deliver(memoFrame(more.slice(1)));
    fireEvent.click(button(CANCEL_BUTTON));
    expect(list.scrollTop).toBe(250);
  });

  it('Given 直している間に自分で末尾まで送った / When ほかの人が足す / Then 行へ引き戻さず、末尾を追う', () => {
    const { list } = editing();
    list.scrollTop = 190;
    fireEvent.scroll(list);
    deliver(memoFrame([...FIVE, item(6)]));
    expect(list.scrollTop).toBe(240);
  });

  it('Given 直している行が一覧より高い / When 大きさが変わる / Then 行の上端が見える', () => {
    const { view, list } = editing(70);
    view.resize();
    expect(rowTop(list, 4)).toBe(0);
  });

  it('Given 直している間に、上の 1 件がほかの人に消される / When 届く / Then 直している行は見えたまま', () => {
    const { list } = editing();
    deliver(memoFrame(FIVE.slice(1)));
    expect(rowTop(list, 4)).toBe(0);
  });

  it('Given 並べ直しの知らせが出ている / When 直し始めて足される / Then 直している行は見えたまま', () => {
    const view = pane();
    enter(FIVE);
    const list = view.attach(150, 0, 100, 40);
    deliver(noticeFrame('ゆう', 'keyword'));
    startEdit(4);
    view.resize();
    deliver(memoFrame([...FIVE, item(6)]));
    view.resize();
    expect(rowTop(list, 4)).toBe(0);
  });
});

describe('途中を読んでいる人は、大きさや中身が替わるだけでは末尾へ送られない', () => {
  const FOUR = FIVE.slice(0, 4);

  it.each([
    ['先頭', 0],
    ['途中', 50],
  ])('Given %sへ送った / When 枠が伸びて全部入り、また縮んで、足される / Then 末尾へ送らない', (_, at) => {
    const view = pane();
    enter(FOUR);
    const list = view.attach(100);
    list.scrollTop = at;
    fireEvent.scroll(list);
    view.shrink(-200);
    view.resize();
    view.shrink(0);
    view.resize();
    expect(list.scrollTop).toBe(0);
    deliver(memoFrame(FIVE));
    expect(list.scrollTop).toBe(0);
  });

  it('Given 知らせが出て末尾まで送った後、20px 上へ送った / When ほかの人が足す / Then 動かない', () => {
    const view = pane();
    enter(FIVE);
    const list = view.attach(150);
    deliver(noticeFrame('ゆう', 'keyword'));
    view.resize();
    list.scrollTop = 185;
    fireEvent.scroll(list);
    list.scrollTop = 165;
    fireEvent.scroll(list);
    deliver(memoFrame([...FIVE, item(6)]));
    expect(list.scrollTop).toBe(165);
  });

  it('Given 末尾から 40px 上 / When ほかの人が末尾の 1 件を消して戻す / Then 末尾へ送らない', () => {
    const view = pane();
    enter(FIVE);
    const list = view.attach(110);
    deliver(memoFrame(FOUR));
    view.resize();
    deliver(memoFrame(FIVE));
    view.resize();
    // 消えている間は端（100）で止まる
    expect(list.scrollTop).toBe(100);
  });

  it('Given 途中を読んでいる / When 自分が並べ直し、その後に足される / Then 送り位置を保ち、末尾へ送らない', () => {
    const view = pane();
    enter(FOUR);
    const list = view.attach(20);
    const reversed = [...FOUR].reverse();
    fireEvent.click(button(SORT_KEYWORD));
    deliver(memoFrame(reversed, true));
    deliver(ack(1, 'sorted'));
    expect(list.scrollTop).toBe(20);
    deliver(memoFrame([...reversed, item(5)], true));
    expect(list.scrollTop).toBe(20);
  });
});

describe('初めて見る 1 件が入る直前に端に居れば、末尾を見ている', () => {
  const add = () => deliver(memoFrame([...FIVE, item(6)]));
  const addOwn = () => {
    fireEvent.change(body(), { target: { value: '自分の' } });
    fireEvent.keyDown(body(), { key: 'Enter' });
    add();
    deliver(ack(1, 'added', 'm-6'));
  };
  const scrollTo = (list: HTMLElement, top: number) => {
    list.scrollTop = top;
    fireEvent.scroll(list);
  };

  it.each([
    ['ほかの人', add],
    ['自分', addOwn],
  ])('Given 直す間に 20px 上へ送り、やめて端に着いた / When %sが足す / Then 足された 1 件が見える', (_, how) => {
    const view = pane();
    enter(FIVE);
    const list = view.attach(150, 0, 100, 40);
    startEdit(5);
    view.resize();
    scrollTo(list, 170);
    fireEvent.click(button(CANCEL_BUTTON));
    view.resize();
    expect(list.scrollTop).toBe(150);
    how();
    expect(list.scrollTop).toBe(200);
  });

  it('Given 知らせの間に 20px 上へ送り、知らせが消えて端に着いた / When 足される / Then 足された 1 件が見える', () => {
    const view = pane();
    enter(FIVE);
    const list = view.attach(150);
    deliver(noticeFrame('ゆう', 'keyword'));
    view.resize();
    scrollTo(list, 185);
    scrollTo(list, 165);
    wait(TOAST_MS);
    view.resize();
    expect(list.scrollTop).toBe(150);
    add();
    expect(list.scrollTop).toBe(200);
  });

  it('Given 20px 上を読む間に末尾の 1 件が消え、端に着いた / When 足される / Then 足された 1 件が見える', () => {
    const view = pane();
    enter(FIVE);
    const list = view.attach(150);
    scrollTo(list, 130);
    deliver(memoFrame(FIVE.slice(0, 4)));
    view.resize();
    expect(list.scrollTop).toBe(100);
    deliver(memoFrame([...FIVE.slice(0, 4), item(6)]));
    expect(list.scrollTop).toBe(150);
  });

  it('Given 末尾を見ていて、上の行を直し始めて上へ送られた / When やめた後に足される / Then 送った先に残る', () => {
    const view = pane();
    enter(FIVE);
    const list = view.attach(150, 0, 100, 40);
    startEdit(1);
    view.resize();
    expect(list.scrollTop).toBe(0);
    fireEvent.click(button(CANCEL_BUTTON));
    view.resize();
    add();
    expect(list.scrollTop).toBe(0);
  });
});

describe('状態の行は、後から起きた結果を先に出す', () => {
  const addSome = (text: string) => {
    fireEvent.change(body(), { target: { value: text } });
    fireEvent.keyDown(body(), { key: 'Enter' });
  };
  /** 足して「ぶら下げる」を入れる */
  const nesting = () => {
    enter([item(1)]);
    addSome('足した');
    deliver(memoFrame([item(1), item(2)]));
    deliver(ack(1, 'added', 'm-2'));
    fireEvent.click(button(/」にぶら下げる$/));
    expect(status()).toHaveTextContent(childTarget('K2'));
  };
  const removeFirst = () => {
    startEdit(1);
    wait(1_000);
    fireEvent.click(button(REMOVE_BUTTON));
    deliver(memoFrame([item(2)]));
    deliver(ack(2, 'removed'));
  };

  it('Given 「ぶら下げる」を入れている / When 別の 1 件を消す / Then 「元に戻す」を出し、切り替えは入れたまま', () => {
    nesting();
    removeFirst();
    expect(status()).toHaveTextContent(REMOVED_ONE);
    expect(button(UNDO_BUTTON)).toBeInTheDocument();
    expect(button(/」にぶら下げる$/)).toHaveAttribute('aria-pressed', 'true');
  });

  it('Given 「元に戻す」を押した後に「ぶら下げる」を入れ直した / When 戻った返事 / Then 戻したことを出す', () => {
    nesting();
    removeFirst();
    wait(1_000);
    fireEvent.click(button(UNDO_BUTTON));
    fireEvent.click(button(/」にぶら下げる$/));
    wait(1_000);
    fireEvent.click(button(/」にぶら下げる$/));
    expect(status()).toHaveTextContent(childTarget('K2'));
    deliver(memoFrame([item(1), item(2)]));
    deliver(ack(3, 'restored'));
    expect(status()).toHaveTextContent(UNDONE);
  });

  it('Given 「欄に戻す」で子の選びが戻った / When 別の分も足せずに受け皿に残る / Then 残った件数を出す', () => {
    nesting();
    addSome('子');
    wait();
    addSome('別');
    type(body(), '書きかけ');
    deliver(ack(2, 'MEMO_FULL'));
    type(body(), '');
    fireEvent.click(button(RESTORE_BUTTON));
    expect(status()).toHaveTextContent(childTarget('K2'));
    deliver(ack(3, 'MEMO_FULL'));
    expect(status()).toHaveTextContent(unsentCount(1));
  });

  const sortThenMove = (outcome: string) => {
    enter();
    fireEvent.click(button(SORT_TIME));
    deliver(memoFrame(THREE, true));
    deliver(ack(1, 'sorted'));
    startEdit(2);
    wait(1_000);
    press(MOVE_UP);
    if (outcome === 'moved') deliver(memoFrame([item(2), item(1), item(3)], true));
    deliver(ack(2, outcome));
    fireEvent.click(button(CANCEL_BUTTON));
  };

  it('Given 並べ直した結果の「戻す」 / When 自分の動きが通る / Then 結果と「戻す」を下ろし、見出しの行の口は残す', () => {
    sortThenMove('moved');
    expect(status()).not.toHaveTextContent(SORTED);
    expect(queryButton(UNSORT_SHORT)).toBeNull();
    expect(button(UNSORT_BUTTON)).toBeInTheDocument();
  });

  it.each(['MEMO_GONE', 'unchanged'])('Given 並べ直した結果の「戻す」 / When 自分の動きの返事が %s / Then 残す', (outcome) => {
    sortThenMove(outcome);
    expect(said()).toBe(SORTED);
    expect(button(UNSORT_SHORT)).toBeInTheDocument();
  });
});

describe('並べ直した後にだれかが手で並びを変えたら、結果と「戻す」を下ろす', () => {
  const sorted = () => {
    enter();
    fireEvent.click(button(SORT_TIME));
    deliver(memoFrame(THREE, true));
    deliver(ack(1, 'sorted'));
    expect(button(UNSORT_SHORT)).toBeInTheDocument();
  };
  const dropped = () => {
    expect(status()).not.toHaveTextContent(SORTED);
    expect(queryButton(UNSORT_SHORT)).toBeNull();
    expect(button(UNSORT_BUTTON)).toBeInTheDocument();
  };

  const child = { ...item(2), parentId: 'm-1' };

  it('Given 並べ直した結果の「戻す」 / When 切れている間にほかの人が動かして、繋ぎ直す / Then 下ろす', () => {
    sorted();
    act(() => latestSocket().drop());
    wait(60_000);
    act(() => latestSocket().open());
    deliver(JOINED);
    deliver(memoFrame([item(3), item(1), item(2)], true));
    dropped();
  });

  it('Given 並べ直した結果の「戻す」 / When ぶら下げただけ（平らな順は同じ） / Then 下ろし、元へ戻っても出し直さない', () => {
    sorted();
    deliver(memoFrame([item(1), child, item(3)], true));
    dropped();
    deliver(memoFrame(THREE, true));
    dropped();
  });

  it.each([
    ['足される', [[...THREE, item(4)]]],
    ['消される', [[item(1), item(3)]]],
    ['字を直される', [[item(1), { ...item(2), body: '直した' }, item(3)]]],
    ['消して戻される', [[item(1), item(3)], THREE]],
    ['繋ぎ直して同じ並びが届く', [THREE]],
  ])('Given 並べ直した結果の「戻す」 / When %sだけ / Then 残す', (_, frames) => {
    sorted();
    for (const items of frames) deliver(memoFrame(items, true));
    expect(said()).toBe(SORTED);
    expect(button(UNSORT_SHORT)).toBeInTheDocument();
  });

  it('Given 並べ直した後に足された 1 件 / When それが動かされる / Then 下ろす', () => {
    sorted();
    deliver(memoFrame([...THREE, item(4)], true));
    expect(button(UNSORT_SHORT)).toBeInTheDocument();
    deliver(memoFrame([item(1), item(4), item(2), item(3)], true));
    dropped();
  });

  it('Given 並べ直した後に足された 1 件 / When 字を直されるだけ / Then 残す', () => {
    sorted();
    deliver(memoFrame([...THREE, item(4)], true));
    deliver(memoFrame([...THREE, { ...item(4), body: '直した' }], true));
    expect(button(UNSORT_SHORT)).toBeInTheDocument();
  });

  it('Given 並べ直した結果の「戻す」 / When ほかの人が動かす / Then 下ろし、見出しの行の口は残す', () => {
    sorted();
    deliver(memoFrame([item(2), item(1), item(3)], true));
    deliver(noticeFrame('ゆう', 'move'));
    dropped();
  });

  it('Given 並べ直した結果の「戻す」 / When 自分の動かすが返事の前に切れる / Then 繋ぎ直した後も下ろしたまま', () => {
    sorted();
    startEdit(2);
    wait(1_000);
    press(MOVE_UP);
    act(() => latestSocket().drop());
    wait(60_000);
    act(() => latestSocket().open());
    deliver(JOINED);
    deliver(memoFrame([item(2), item(1), item(3)], true));
    fireEvent.click(button(CANCEL_BUTTON));
    dropped();
  });
});

describe('返事の前の「ぶら下げる」', () => {
  const adds = () => sent('memo.add').map((m) => [m.keyword, m.parentId]);
  const write = (text: string) => {
    type(keyword(), text);
    fireEvent.keyDown(body(), { key: 'Enter', keyCode: 13 });
  };
  /** K4 は足せた。K5 を送って返事を待っている間に切り替えを入れる */
  const pending = () => {
    enter();
    write('K4');
    deliver(memoFrame([...THREE, item(4)]));
    deliver(ack(1, 'added', 'm-4'));
    write('K5');
    wait();
    fireEvent.click(button(/」にぶら下げる$/));
  };

  it('Given 返事待ち / When 切り替えを入れて続けて書く / Then 先は返事待ちの 1 件。返事が届いてから、その下へ順に送る', () => {
    pending();
    expect(status()).toHaveTextContent(childTarget('K5'));
    write('K6');
    wait();
    fireEvent.click(button(/」にぶら下げる$/));
    write('K7');
    expect(adds()).toEqual([['K4', undefined], ['K5', undefined]]);
    expect(keyword()).toHaveValue('');
    deliver(memoFrame([...THREE, item(4), item(5)]));
    deliver(ack(2, 'added', 'm-5'));
    expect(adds().slice(2)).toEqual([['K6', 'm-5'], ['K7', 'm-5']]);
    wait();
    fireEvent.click(button(/」にぶら下げる$/));
    expect(status()).toHaveTextContent(childTarget('K5'));
    write('K8');
    expect(adds().at(-1)).toEqual(['K8', 'm-5']);
  });

  it('Given 待たせた 1 件がある / When 切り替えを切って足す / Then 順を保って後から送る', () => {
    pending();
    write('K6');
    write('K7');
    expect(adds()).toHaveLength(2);
    deliver(memoFrame([...THREE, item(4), item(5)]));
    deliver(ack(2, 'added', 'm-5'));
    expect(adds().slice(2)).toEqual([['K6', 'm-5'], ['K7', undefined]]);
  });

  it('Given 先の 1 件が断られる / When 返事 / Then 下の分は送らず欄に戻せる形で残し、切り替えは切る', () => {
    pending();
    write('K6');
    wait();
    fireEvent.click(button(/」にぶら下げる$/));
    type(body(), '書きかけ');
    deliver(ack(2, 'MEMO_FULL'));
    expect(adds()).toHaveLength(2);
    expect(tray()).toHaveTextContent(CHILD_NOT_ADDED);
    expect(tray()).toHaveTextContent('K6');
    expect(status().querySelector('[aria-pressed="true"]')).toBeNull();
    write('K9');
    expect(adds().at(-1)).toEqual(['K9', undefined]);
  });

  it('Given 下の分の後ろに、親なしの 2 件が並んで待つ / When 先が断られる / Then 下の分は送らず、後ろの 2 件は順に全部送る', () => {
    pending();
    write('K6');
    write('K7');
    write('K8');
    deliver(ack(2, 'MEMO_FULL'));
    expect(adds().slice(2)).toEqual([['K7', undefined], ['K8', undefined]]);
  });

  it('Given 待たせた 1 件がある / When 返事の前に切れる / Then 送っていないと出し、繋ぎ直しても送らない', () => {
    pending();
    write('K6');
    wait();
    fireEvent.click(button(/」にぶら下げる$/));
    act(() => latestSocket().drop());
    wait(60_000);
    act(() => latestSocket().open());
    deliver(JOINED);
    expect(tray()).toHaveTextContent(CHILD_NOT_SENT);
    expect(sent('memo.add')).toHaveLength(0);
    expect(status().querySelector('[aria-pressed="true"]')).toBeNull();
    // 次の 1 件は、残った分の後ろに並ばず、すぐ送る
    write('K7');
    expect(adds()).toEqual([['K7', undefined]]);
  });
});

describe('直している間に、下げる先が消される', () => {
  const nested = () => {
    enter();
    type(keyword(), 'K4');
    fireEvent.keyDown(body(), { key: 'Enter', keyCode: 13 });
    deliver(memoFrame([...THREE, item(4)]));
    deliver(ack(1, 'added', 'm-4'));
    wait();
    fireEvent.click(button(/」にぶら下げる$/));
  };

  it('Given 先の 1 件を直している / When ほかの人が消す / Then 消されたと出し、直し終えたら切り替えが外れたと分かる', () => {
    nested();
    startEdit(4);
    deliver(memoFrame(THREE));
    expect(status()).toHaveTextContent(GONE);
    expect(status()).not.toHaveTextContent(CHILD_PARENT_GONE);
    fireEvent.click(button(CANCEL_BUTTON));
    expect(status()).toHaveTextContent(CHILD_PARENT_GONE);
  });
});

describe('消すを送った 1 件の、積んだ動き', () => {
  it('Given 動かすの返事待ちと積んだ続き / When 消す / Then 続きは捨て、後から届く断りも出さない', () => {
    enter();
    startEdit(3);
    press(MOVE_UP);
    press(MOVE_UP);
    fireEvent.click(button(REMOVE_BUTTON));
    deliver(ack(1, 'MEMO_GONE'));
    expect(status()).not.toHaveTextContent(MOVE_FAILED);
    deliver(memoFrame([item(1), item(2)]));
    deliver(ack(2, 'removed'));
    expect(moves()).toHaveLength(1);
    expect(status()).toHaveTextContent(REMOVED_ONE);
  });

  it('Given 積んだ続き / When 消してから、送った分が通る / Then 続きは送らない', () => {
    enter();
    startEdit(3);
    press(MOVE_UP);
    press(MOVE_UP);
    fireEvent.click(button(REMOVE_BUTTON));
    deliver(memoFrame([item(1), item(3), item(2)]));
    deliver(ack(1, 'moved'));
    expect(moves()).toHaveLength(1);
  });
});

describe('続けて押した動きと、状態の行', () => {
  it('Given 積んだ中に押せなくなった分がある / When 返事 / Then 飛ばして次を送る', () => {
    enter();
    startEdit(2);
    press(MOVE_UP);
    press(MOVE_UP);
    press(MOVE_DOWN);
    deliver(memoFrame([item(2), item(1), item(3)]));
    deliver(ack(1, 'moved'));
    expect(moves()).toEqual([['m-2', null, null], ['m-2', null, 'm-1']]);
  });

  it('Given 押せない理由を出している / When 別の向きを押す / Then 理由を下ろす', () => {
    enter();
    startEdit(1);
    press(MOVE_UP);
    expect(status()).toHaveTextContent(AT_TOP);
    press(MOVE_DOWN);
    expect(status()).not.toHaveTextContent(AT_TOP);
  });

  const addFourth = () => {
    type(keyword(), 'K4');
    fireEvent.keyDown(body(), { key: 'Enter', keyCode: 13 });
    const seq = sent('memo.add').at(-1)!.seq as number;
    deliver(memoFrame([...THREE, item(4)]));
    deliver(ack(seq, 'added', 'm-4'));
  };

  it('Given 「消しました」が出ている / When 切り替えを入れる / Then 先の名前を先に出す', () => {
    enter();
    addFourth();
    startEdit(2);
    fireEvent.click(button(REMOVE_BUTTON));
    deliver(memoFrame([item(1), item(3), item(4)]));
    deliver(ack(2, 'removed'));
    wait();
    fireEvent.click(button(/」にぶら下げる$/));
    expect(status()).toHaveTextContent(childTarget('K4'));
  });

  it('Given 切り替えを入れた直後 / When 並べ直しが通る / Then 結果を出す', () => {
    enter();
    addFourth();
    wait();
    fireEvent.click(button(/」にぶら下げる$/));
    fireEvent.click(button(SORT_TIME));
    deliver(ack(2, 'sorted'));
    expect(said()).toBe(SORTED);
  });

  it('Given 読み上げた知らせ / When 次の知らせが届く / Then 前の分は読み直さない', () => {
    enter();
    deliver(noticeFrame('ゆう', 'move'));
    wait(ANNOUNCE_DELAY_MS);
    deliver(noticeFrame('けん', 'unsort'));
    wait(ANNOUNCE_DELAY_MS);
    expect(live()).toHaveTextContent(new RegExp(`^${sortedBy('けん', 'unsort')}$`));
  });
});

describe('省略された名前のフォーカス', () => {
  it('Given 省略された名前にフォーカス / When 別の ol へ移る / Then 同じ名前に残る', () => {
    vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockImplementation(function (this: Element) {
      return this.classList.contains('memo-by') ? 40 : 0;
    });
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockImplementation(function (this: Element) {
      return this.classList.contains('memo-by') ? 20 : 0;
    });
    enter();
    const by = () => row(2).querySelector<HTMLElement>('.memo-by')!;
    expect(by()).toHaveAttribute('tabindex', '0');
    act(() => by().focus());
    deliver(memoFrame([item(1), item(2, { parentId: 'm-1' }), item(3)]));
    expect(by()).toHaveFocus();
  });
});

describe('足した後の「ぶら下げる」', () => {
  it('Given 子として足した 1 件が断られた時に、親がもう消えている / Then 字だけを戻し、切り替えは入れない', () => {
    enter([]);
    type(body(), 'P');
    press(ADD_BUTTON);
    deliver(memoFrame([item(1)]));
    deliver(ack(1, 'added', 'm-1'));
    fireEvent.click(button(/」にぶら下げる$/));
    type(body(), '子');
    press(ADD_BUTTON);
    deliver(memoFrame([item(9)]));
    deliver(ack(2, 'MEMO_FULL'));
    expect(body()).toHaveValue('子');
    // 消えた親を選ぶと、次の一覧で「下げる先が消されました」が出る
    type(body(), '子 2');
    deliver(memoFrame([item(9), item(10)]));
    expect(status()).not.toHaveTextContent(CHILD_PARENT_GONE);
    press(ADD_BUTTON);
    expect(sent('memo.add')[2]).not.toHaveProperty('parentId');
  });

  const toggle = () => button(/」にぶら下げる$/);

  it('Given 入れて 1 件足した / Then 切り替えは外れ、次の 1 件は子にしない。押し直せば同じ親に付く', () => {
    enter([]);
    type(body(), 'P');
    press(ADD_BUTTON);
    deliver(memoFrame([item(1)]));
    deliver(ack(1, 'added', 'm-1'));
    fireEvent.click(toggle());
    type(body(), '子');
    press(ADD_BUTTON);
    expect(toggle()).toHaveAttribute('aria-pressed', 'false');
    deliver(memoFrame([item(1), item(2, { parentId: 'm-1' })]));
    deliver(ack(2, 'added', 'm-2'));
    type(body(), '別');
    press(ADD_BUTTON);
    expect(sent('memo.add')[2]).not.toHaveProperty('parentId');
    deliver(memoFrame([item(1), item(2, { parentId: 'm-1' }), item(3, { parentId: 'm-1' })]));
    deliver(ack(3, 'added', 'm-3'));
    // 直前に自分が足した 1 件が子なら、相手はその親
    expect(toggle()).toHaveAccessibleName('「K1」にぶら下げる');
    fireEvent.click(toggle());
    type(body(), '子 2');
    press(ADD_BUTTON);
    expect(sent('memo.add')[3]).toMatchObject({ parentId: 'm-1' });
  });

  it.each([
    ['欄へ戻る', false],
    ['受け皿に残り「欄に戻す」', true],
  ])('Given 子として足した 1 件が断られた（%s） / Then 字と一緒に切り替えも戻る', (_, kept) => {
    enter([]);
    type(body(), 'P');
    press(ADD_BUTTON);
    deliver(memoFrame([item(1)]));
    deliver(ack(1, 'added', 'm-1'));
    fireEvent.click(toggle());
    type(body(), '子');
    press(ADD_BUTTON);
    if (kept) type(body(), '書きかけ');
    deliver(ack(2, 'MEMO_FULL'));
    if (kept) {
      type(body(), '');
      fireEvent.click(button(RESTORE_BUTTON));
    }
    expect(body()).toHaveValue('子');
    expect(toggle()).toHaveAttribute('aria-pressed', 'true');
    press(ADD_BUTTON);
    expect(sent('memo.add')[2]).toMatchObject({ parentId: 'm-1' });
  });

  it('Given 相手の長い 1 件 / Then 見える字も読み上げ名も相手を含み、読み上げ名は頭だけにする', () => {
    enter([]);
    const long = 'あいうえおかきくけこさしすせそたちつてとなにぬねの';
    type(keyword(), long);
    press(ADD_BUTTON);
    deliver(memoFrame([item(1, { keyword: long })]));
    deliver(ack(1, 'added', 'm-1'));
    expect(toggle()).toHaveAccessibleName('「あいうえおかきくけこさしすせそたちつてと…」にぶら下げる');
    expect(toggle().querySelector('.memo-child-name')).toHaveTextContent(long);
    expect(toggle()).toHaveTextContent(`「${long}」にぶら下げる`);
  });
});

describe('ほかの人が直している 1 件', () => {
  it('Given 相手が直している 1 件 / When 直し始める / Then 状態の行で言い、相手が終えたら下ろす', () => {
    enter();
    deliver(editingFrame([['m-2', 'みなと']]));
    startEdit(2);
    expect(said()).toBe('みなとさんも直しています');
    deliver(editingFrame([]));
    expect(said()).toBe(EDITING_NOW);
    deliver(editingFrame([['m-2', 'みなと'], ['m-2', 'ゆう'], ['m-1', 'あや']]));
    expect(said()).toBe('ほかの 2 人も直しています');
    // 保存は止めない
    type(body(), '直した');
    press(SAVE_BUTTON);
    expect(sent('memo.edit')).toHaveLength(1);
  });

  it('Given 相手も直している / When 先に直される / Then 「先に直されました」が上', () => {
    enter();
    deliver(editingFrame([['m-2', 'みなと']]));
    startEdit(2);
    deliver(memoFrame([item(1), item(2, { body: '相手の字' }), item(3)]));
    expect(said()).toBe(CHANGED_BY_OTHER);
  });
});

describe('自分が動かした結果の読み上げ', () => {
  const own = () => document.querySelector('.memo-said')!.textContent;

  it.each([
    [MOVE_UP, [item(1), item(2), item(3)], 2, '上へ動かしました'],
    [MOVE_DOWN, [item(1), item(2), item(3)], 2, '下へ動かしました'],
    [NEST, [item(1), item(2), item(3)], 2, 'ぶら下げました'],
    [UNNEST, [item(1), item(2, { parentId: 'm-1' }), item(3)], 2, '外に出しました'],
  ])('Given 直している 1 件 / When 「%s」 / Then 見た目を増やさず自分にだけ読む', (name, items, n, text) => {
    enter(items);
    startEdit(n);
    press(name);
    expect(own()).toBe('');
    deliver(ack(1, 'moved'));
    wait();
    expect(own()).toBe(text);
    expect(document.querySelector('.memo-said')).toHaveClass('ui-visually-hidden');
    expect(document.querySelector('.memo-said')).toHaveAttribute('aria-live', 'polite');
  });

  it('Given 返事を待たずに続けて押した / Then 最後の 1 つだけを読む', () => {
    enter();
    startEdit(2);
    press(MOVE_UP);
    press(MOVE_DOWN);
    deliver(ack(1, 'moved'));
    deliver(ack(2, 'moved'));
    wait();
    expect(own()).toBe('下へ動かしました');
  });
});

describe('ほかの人も直している知らせは、自分の結果と操作より下', () => {
  const others = () => deliver(editingFrame([['m-2', 'みなと']]));
  const removeOne = () => {
    startEdit(1);
    wait(1_000);
    fireEvent.click(button(REMOVE_BUTTON));
    deliver(memoFrame([item(2), item(3)]));
    deliver(ack(1, 'removed'));
  };

  it('Given 「元に戻す」にフォーカス / When ほかの人が同じ 1 件を直し始める / Then 「元に戻す」は残り、フォーカスは動かない', () => {
    enter();
    removeOne();
    startEdit(2);
    button(UNDO_BUTTON).focus();
    others();
    expect(said()).toBe(REMOVED_ONE);
    expect(button(UNDO_BUTTON)).toHaveFocus();
  });

  it('Given 並べ直しの「戻す」 / When ほかの人が直し始める / Then 「戻す」は残る', () => {
    enter();
    fireEvent.click(button(SORT_TIME));
    deliver(memoFrame(THREE, true));
    deliver(ack(1, 'sorted'));
    startEdit(2);
    others();
    expect(said()).toBe(SORTED);
    expect(button(UNSORT_SHORT)).toBeInTheDocument();
  });

  it('Given 足せずに残った 1 件 / When 直していてほかの人もいる / Then 件数と「見る」が上', () => {
    enter();
    type(body(), '待たせる');
    press(ADD_BUTTON);
    type(body(), '書きかけ');
    deliver(ack(1, 'MEMO_FULL'));
    startEdit(2);
    others();
    expect(said()).toBe(unsentCount(1));
    expect(button(SEE_BUTTON)).toBeInTheDocument();
  });

  it('Given ほかの人も直している / When 直している 1 件が消される / Then 「消されました」が上', () => {
    enter();
    startEdit(2);
    others();
    deliver(memoFrame([item(1), item(3)]));
    expect(said()).toBe(GONE);
  });

  it('Given ほかの人も直している / When 「元に戻す」が断られる / Then 理由が上', () => {
    enter();
    removeOne();
    startEdit(2);
    others();
    press(UNDO_BUTTON);
    deliver(ack(2, 'MEMO_FULL'));
    expect(said()).toBe(UNDO_FAILED_FULL);
  });
});

describe('親なしの 1 件が欄へ戻る時は、選びも外す', () => {
  /** 親なしの 2 件を続けて送り、返事の前に切り替えを入れる（相手は後の 1 件） */
  const pressed = () => {
    enter([]);
    type(body(), 'P');
    press(ADD_BUTTON);
    deliver(memoFrame([item(1)]));
    deliver(ack(1, 'added', 'm-1'));
    type(body(), '親なし');
    press(ADD_BUTTON);
    type(body(), '後の 1 件');
    press(ADD_BUTTON);
    wait();
    fireEvent.click(button(/」にぶら下げる$/));
  };

  it.each([
    ['自分で欄へ戻る', false],
    ['「欄に戻す」', true],
  ])('Given 返事の前に「ぶら下げる」 / When 断られる（%s） / Then 次の 1 件は親なし', (_, kept) => {
    pressed();
    if (kept) type(body(), '書きかけ');
    deliver(ack(2, 'MEMO_FULL'));
    if (kept) {
      type(body(), '');
      fireEvent.click(button(RESTORE_BUTTON));
    }
    expect(body()).toHaveValue('親なし');
    expect(status().querySelector('[aria-pressed="true"]')).toBeNull();
    press(ADD_BUTTON);
    expect(sent('memo.add').at(-1)).toMatchObject({ body: '親なし' });
    expect(sent('memo.add').at(-1)).not.toHaveProperty('parentId');
  });

  it('Given 親も子も足せなかった / When 子を「欄に戻す」 / Then 無い親は選ばない', () => {
    enter([]);
    type(body(), '親');
    press(ADD_BUTTON);
    wait();
    fireEvent.click(button(/」にぶら下げる$/));
    type(body(), '子');
    press(ADD_BUTTON);
    type(body(), '書きかけ');
    deliver(ack(1, 'MEMO_FULL'));
    type(body(), '');
    fireEvent.click(within(tray()).getAllByRole('button', { name: RESTORE_BUTTON })[1]!);
    expect(body()).toHaveValue('子');
    expect(status().querySelector('[aria-pressed="true"]')).toBeNull();
    press(ADD_BUTTON);
    // 足せなかった親の後ろに並ばず、すぐ送る
    expect(sent('memo.add')).toHaveLength(2);
    expect(sent('memo.add').at(-1)).not.toHaveProperty('parentId');
  });
});

describe('動かした結果の読み上げを溜めない・要らない時は読まない', () => {
  const own = () => document.querySelector('.memo-said')!.textContent;

  it('Given 間を置かず 2 回動かした / Then 前の分は一度も読まない', () => {
    enter();
    startEdit(2);
    press(MOVE_UP);
    deliver(ack(1, 'moved'));
    wait(200);
    press(MOVE_DOWN);
    deliver(ack(2, 'moved'));
    wait(200);
    expect(own()).toBe('');
    wait(200);
    expect(own()).toBe('下へ動かしました');
  });

  it('Given 動かなかった / Then 読まない', () => {
    enter();
    startEdit(2);
    press(MOVE_UP);
    deliver(ack(1, 'unchanged'));
    wait();
    expect(own()).toBe('');
  });
});
