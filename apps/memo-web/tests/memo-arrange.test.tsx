/**
 * 動かす・ぶら下げる・並べ直す・直前の並びに戻すの画面の流れ（#956・PR 3）。偽の WebSocket で通す。
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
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
  UNDO_BUTTON,
  UNDO_FAILED_BUSY,
  UNDONE,
  UNNEST,
  UNSORT_BUTTON,
  UNSORT_SHORT,
  UNSORTED,
} from '../src/copy';
import { ANNOUNCE_DELAY_MS } from '../src/components/Announcer';
import { TOAST_MS } from '../src/hooks/use-memo-arrange';
import { SETTLE_MS } from '../src/press-guard';
import { JOINED, RESUME, ROSTER_FRAME, ScriptedWebSocket, ack, item, latestSocket, memoFrame, noticeFrame } from './support/memo-states';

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
const button = (name: string) => screen.getByRole('button', { name });
const queryButton = (name: string) => screen.queryByRole('button', { name });
const sent = (command: string) => latestSocket().sentJson().filter((m) => m.command === command);
const status = () => document.querySelector<HTMLElement>('.memo-status')!;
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
  const toggle = () => button(NEST);
  const addOne = (n: number, items: readonly MemoItem[]) => {
    type(keyword(), `K${n}`);
    fireEvent.keyDown(body(), { key: 'Enter', keyCode: 13 });
    const seq = sent('memo.add').at(-1)!.seq as number;
    deliver(memoFrame(items));
    deliver(ack(seq, 'added', `m-${n}`));
  };

  it('Given まだ足していない / When 見る / Then 切り替えは出ない。足すと出る', () => {
    enter();
    expect(queryButton(NEST)).toBeNull();
    addOne(4, [...THREE, item(4)]);
    expect(toggle()).toHaveAttribute('aria-pressed', 'false');
    expect(status()).toContainElement(toggle());
  });

  it('Given 切り替えを入れる / When 続けて足す / Then その 1 件の下へ送り続け、先を状態の行に出す。切ると親なし', () => {
    enter();
    addOne(4, [...THREE, item(4)]);
    wait();
    fireEvent.click(toggle());
    expect(toggle()).toHaveAttribute('aria-pressed', 'true');
    expect(status()).toHaveTextContent(childTarget('K4'));
    addOne(5, [...THREE, item(4), item(5, { parentId: 'm-4' })]);
    expect(sent('memo.add').at(-1)).toMatchObject({ parentId: 'm-4' });
    addOne(6, [...THREE, item(4), item(5, { parentId: 'm-4' }), item(6, { parentId: 'm-4' })]);
    expect(sent('memo.add').at(-1)).toMatchObject({ parentId: 'm-4' });
    fireEvent.click(toggle());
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
    expect(queryButton(NEST)).toBeNull();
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
    expect(screen.queryByRole('button', { name: NEST, pressed: false })).not.toBe(undefined);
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
    expect(sent('memo.sort')).toEqual([{ command: 'memo.sort', seq: 1, by: 'keyword' }]);
    deliver(memoFrame([item(3), item(2), item(1)], true));
    deliver(ack(1, 'sorted'));
    expect(status()).toHaveTextContent(SORTED);
    expect(button(UNSORT_BUTTON)).toBeInTheDocument();
    fireEvent.click(button(UNSORT_SHORT));
    expect(sent('memo.unsort')).toHaveLength(1);
    deliver(memoFrame(THREE));
    deliver(ack(2, 'unsorted'));
    expect(status()).toHaveTextContent(UNSORTED);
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
    expect(fireEvent.mouseDown(button(NEST))).toBe(false);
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
