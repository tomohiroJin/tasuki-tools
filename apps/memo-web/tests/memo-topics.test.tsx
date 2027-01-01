/**
 * お題の話題ごとの区切りの画面（#956・PR 4・設計 §10）。偽の WebSocket で通す。
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveResumeIdentity } from '@tasuki/sync-client';
import type { MemoItem } from '@tasuki/memo-core';
import { App } from '../src/App';
import {
  BODY_LABEL,
  editLabel,
  EDITING_NOW,
  KEYWORD_LABEL,
  LIST_LABEL,
  MOVE_BAR_LABEL,
  MOVE_DOWN,
  MOVE_UP,
  movedTo,
  releasedTo,
  CANCEL_BUTTON,
  ROOM_SECTION,
  SORT_KEYWORD,
  SORT_LABEL,
  SORT_TIME,
  STAGE_CHANGED,
  UNSORT_BUTTON,
  UNSORT_SHORT,
} from '../src/copy';
import { ANNOUNCE_DELAY_MS } from '../src/components/Announcer';
import { TOAST_MS } from '../src/hooks/use-memo-arrange';
import { SETTLE_MS } from '../src/press-guard';
import {
  JOINED,
  RESUME,
  ROSTER_FRAME,
  ScriptedWebSocket,
  ack,
  item,
  latestSocket,
  memoFrame,
  noticeFrame,
  releasedFrame,
  topicFrame,
} from './support/memo-states';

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

const TOPICS = [
  ['t-1', '認証'],
  ['t-2', '配布'],
  ['t-3', '監視'],
] as const;

function enter(items: readonly MemoItem[] = [], stage: string | null = null, topics: readonly (readonly [string, string])[] = TOPICS): void {
  saveResumeIdentity(RESUME);
  render(<App />);
  act(() => latestSocket().open());
  deliver(JOINED);
  deliver(ROSTER_FRAME);
  deliver(topicFrame(topics, stage));
  deliver(memoFrame(items));
}

const keyword = () => screen.getByLabelText<HTMLInputElement>(KEYWORD_LABEL);
const body = () => screen.getByLabelText<HTMLTextAreaElement>(BODY_LABEL);
const type = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } });
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const queryButton = (name: string | RegExp) => screen.queryByRole('button', { name });
const sent = (command: string) => latestSocket().sentJson().filter((m) => m.command === command);
const status = () => document.querySelector<HTMLElement>('.memo-status')!;
const tray = () => document.querySelector<HTMLElement>('.memo-tray')!;
const live = () => document.querySelector<HTMLElement>('.memo-live')!;
const row = (n: number) => document.querySelector<HTMLElement>(`.memo-item[data-id="m-${n}"]`);
const add = (text: string): void => {
  type(keyword(), text);
  fireEvent.click(button('足す'), { detail: 0 });
};
/** 見出しの題の列（画面の順） */
const headings = () => [...document.querySelectorAll('.memo-section-name')].map((el) => el.textContent);
const sectionOf = (n: number) => row(n)!.closest('section')!.querySelector('.memo-section-name')?.textContent;
const toggle = (title: string) => screen.getByRole('button', { name: new RegExp(`^${title} \\d+ 件$`) });
const destination = () => document.querySelector('.memo-destination')?.textContent;
const startEdit = (n: number) => {
  fireEvent.click(button(editLabel(`K${n} … B${n}`)));
  wait();
};
const press = (name: string) => fireEvent.click(button(name), { detail: 0 });

describe('区切りの見せ方', () => {
  it('Given 話題を使わないルーム / When 出す / Then 見出しは無く、並べ直すの行は 3 本目と同じ', () => {
    enter([item(1), item(2)], null, []);
    expect(headings()).toEqual([]);
    expect(screen.queryByRole('heading', { level: 2 })).toBeNull();
    expect(screen.getByText(SORT_LABEL)).toBeInTheDocument();
    expect(destination()).toBeUndefined();
  });

  it('Given 話題はあるが、場に出ておらずメモも無い / When 出す / Then 見出しは無い', () => {
    enter([item(1)]);
    expect(headings()).toEqual([]);
  });

  it('Given メモのある話題と場の話題 / When 出す / Then 一覧の順、ルーム全体、場の話題の順。件数を持つ本物の見出し', () => {
    enter([item(1), item(2, { topicId: 't-3' }), item(3, { topicId: 't-1' })], '配布');
    expect(headings()).toEqual(['認証', '監視', ROOM_SECTION, '配布']);
    expect(sectionOf(3)).toBe('認証');
    expect(sectionOf(1)).toBe(ROOM_SECTION);
    expect(toggle('配布')).toHaveAccessibleName('配布 0 件');
    expect(toggle('認証').closest('h2')).not.toBeNull();
    expect(toggle('認証')).toHaveAttribute('aria-expanded', 'true');
  });

  it('Given 手元の一覧に無い話題の 1 件 / When 出す / Then ルーム全体に見せて、何も送らない', () => {
    enter([item(1, { topicId: 't-9' }), item(2, { topicId: 't-1' })]);
    expect(sectionOf(1)).toBe(ROOM_SECTION);
    expect(latestSocket().sentJson().filter((m) => String(m.command).startsWith('memo.') && m.command !== 'memo.editing')).toEqual([]);
  });
});

describe('足す先', () => {
  it('Given 場に一覧の話題が出ている / When 見る・足す / Then 先の題が欄のラベルの段に出て、その id を送る', () => {
    enter([], '配布');
    expect(destination()).toBe('足す先: 配布');
    expect(keyword()).toHaveAccessibleDescription('足す先: 配布');
    add('a');
    expect(sent('memo.add')[0]).toMatchObject({ topicId: 't-2' });
  });

  it.each([null, '手で決めた題'])('Given 場が %s / When 足す / Then 先はルーム全体', (stage) => {
    enter([], stage);
    expect(destination()).toBe(`足す先: ${ROOM_SECTION}`);
    add('a');
    expect(sent('memo.add')[0]).toMatchObject({ topicId: null });
  });

  it('Given 打っている途中 / When 場の話題が替わる / Then 字・フォーカスは変わらず、次に足す分から新しい話題へ入る', () => {
    enter([], '認証');
    act(() => body().focus());
    type(body(), '途中');
    deliver(topicFrame(TOPICS, '配布'));
    expect(body()).toHaveValue('途中');
    expect(body()).toHaveFocus();
    expect(destination()).toBe('足す先: 配布');
    press('足す');
    expect(sent('memo.add')[0]).toMatchObject({ body: '途中', topicId: 't-2' });
  });

  it('Given 「ぶら下げる」が入っている / When 先を見る / Then 下げる先の話題が出て、足すとその親を指す', () => {
    enter([], '認証');
    add('a');
    deliver(memoFrame([item(1, { topicId: 't-1' })]));
    deliver(ack(1, 'added', 'm-1'));
    wait();
    fireEvent.click(button(/」にぶら下げる$/));
    expect(destination()).toBe('足す先: 認証');
    add('b');
    expect(sent('memo.add')[1]).toMatchObject({ parentId: 'm-1', topicId: 't-1' });
  });

  it('Given 「ぶら下げる」が入っている / When 場の話題が替わる / Then 切って、状態の行に知らせる', () => {
    enter([], '認証');
    add('a');
    deliver(memoFrame([item(1, { topicId: 't-1' })]));
    deliver(ack(1, 'added', 'm-1'));
    wait();
    fireEvent.click(button(/」にぶら下げる$/));
    deliver(topicFrame(TOPICS, '配布'));
    expect(button(/」にぶら下げる$/)).toHaveAttribute('aria-pressed', 'false');
    expect(status()).toHaveTextContent(STAGE_CHANGED);
    expect(destination()).toBe('足す先: 配布');
    add('b');
    expect(sent('memo.add')[1]).not.toHaveProperty('parentId');
  });

  it('Given 入れたまま別の 1 件を直している / When 場の話題が替わる / Then 直し終えてから知らせる', () => {
    enter([item(9, { topicId: 't-1' })], '認証');
    add('a');
    deliver(memoFrame([item(9, { topicId: 't-1' }), item(1, { topicId: 't-1' })]));
    deliver(ack(1, 'added', 'm-1'));
    wait();
    fireEvent.click(button(/」にぶら下げる$/));
    startEdit(9);
    deliver(topicFrame(TOPICS, '配布'));
    expect(status()).toHaveTextContent(EDITING_NOW);
    expect(destination()).toBeUndefined();
    press('やめる');
    expect(status()).toHaveTextContent(STAGE_CHANGED);
  });
});

describe('区切りの見出し', () => {
  const ITEMS = [item(1, { topicId: 't-1' }), item(2, { topicId: 't-1' }), item(3), item(4), item(5, { topicId: 't-2' })];

  it('Given 2 件以上の区切り / When 並べ直す / Then その話題の id を送り、読み上げ名でどの話題かが分かる', () => {
    enter(ITEMS);
    press(`${SORT_KEYWORD}（認証）`);
    expect(sent('memo.sort')[0]).toMatchObject({ by: 'keyword', topicId: 't-1' });
    deliver(ack(1, 'unchanged'));
    press(`${SORT_TIME}（${ROOM_SECTION}）`);
    expect(sent('memo.sort')[1]).toMatchObject({ by: 'time', topicId: null });
    expect(queryButton(`${SORT_TIME}（配布）`)).toBeNull();
    expect(screen.queryByText(SORT_LABEL)).toBeNull();
  });

  it('Given 戻せる区切りが 1 つ / When 見る / Then そこにだけ「直前の並びに戻す」があり、その id を送る', () => {
    enter(ITEMS);
    deliver(memoFrame(ITEMS, ['t-1']));
    expect(queryButton(`${UNSORT_BUTTON}（${ROOM_SECTION}）`)).toBeNull();
    press(`${UNSORT_BUTTON}（認証）`);
    expect(sent('memo.unsort')[0]).toMatchObject({ topicId: 't-1' });
  });

  it('Given 区切り / When 閉じる・開く / Then 行が出入りし、何も送らない', () => {
    enter(ITEMS);
    const before = latestSocket().sentJson().length;
    fireEvent.click(toggle('認証'));
    expect(toggle('認証')).toHaveAttribute('aria-expanded', 'false');
    expect(row(1)).toBeNull();
    expect(row(3)).not.toBeNull();
    expect(queryButton(`${SORT_TIME}（認証）`)).toBeNull();
    fireEvent.click(toggle('認証'));
    expect(row(1)).not.toBeNull();
    expect(latestSocket().sentJson()).toHaveLength(before);
  });

  it('Given 閉じた区切り / When ほかの人が足す / Then 開かず、件数が変わる', () => {
    enter(ITEMS);
    fireEvent.click(toggle('認証'));
    deliver(memoFrame([...ITEMS, item(6, { topicId: 't-1' })]));
    expect(toggle('認証')).toHaveAttribute('aria-expanded', 'false');
    expect(toggle('認証')).toHaveAccessibleName('認証 3 件');
  });

  it('Given 閉じた区切り / When 自分が足した分が入る / Then 開く', () => {
    enter(ITEMS, '認証');
    fireEvent.click(toggle('認証'));
    add('a');
    deliver(memoFrame([...ITEMS, item(6, { topicId: 't-1' })]));
    deliver(ack(1, 'added', 'm-6'));
    expect(toggle('認証')).toHaveAttribute('aria-expanded', 'true');
    expect(row(6)).not.toBeNull();
    // 一度開いた後に閉じたら、閉じたままにする
    fireEvent.click(toggle('認証'));
    deliver(memoFrame([...ITEMS, item(6, { topicId: 't-1' }), item(7)]));
    expect(toggle('認証')).toHaveAttribute('aria-expanded', 'false');
  });

  it('Given 直している 1 件の区切り / When 閉じる / Then 欄と帯はそのまま直し続けられる', () => {
    enter(ITEMS);
    startEdit(1);
    fireEvent.click(toggle('認証'));
    expect(screen.getByRole('group', { name: MOVE_BAR_LABEL })).toBeInTheDocument();
    expect(keyword()).toHaveValue('K1');
    type(keyword(), 'X');
    press('保存');
    expect(sent('memo.edit')[0]).toMatchObject({ id: 'm-1', keyword: 'X' });
  });
});

describe('区切りの端で隣へ移る', () => {
  const ITEMS = [item(1, { topicId: 't-1' }), item(2, { topicId: 't-2' }), item(3)];
  const moved = (n: number, topicId: string | null): MemoItem[] => ITEMS.map((i) => (i.id === `m-${n}` ? { ...i, topicId } : i));

  it('Given 区切りの末尾 / When 下へ / Then 下の区切りの先頭へ送り、移ったら状態の行に先を出す', () => {
    enter(ITEMS);
    startEdit(1);
    press(MOVE_DOWN);
    expect(sent('memo.move')[0]).toMatchObject({ id: 'm-1', topicId: 't-2', parentId: null, afterId: null });
    deliver(memoFrame(moved(1, 't-2')));
    deliver(ack(1, 'moved'));
    expect(status()).toHaveTextContent(movedTo('配布'));
  });

  it('Given ルーム全体の先頭 / When 上へ / Then 上の区切りの末尾へ。最後の区切りから下はルーム全体', () => {
    enter(ITEMS);
    startEdit(3);
    press(MOVE_UP);
    expect(sent('memo.move')[0]).toMatchObject({ id: 'm-3', topicId: 't-2', afterId: 'm-2' });
    deliver(memoFrame(moved(3, 't-2')));
    deliver(ack(1, 'moved'));
    expect(status()).toHaveTextContent(movedTo('配布'));
    press(MOVE_DOWN);
    expect(sent('memo.move')[1]).toMatchObject({ id: 'm-3', topicId: null });
    deliver(memoFrame(ITEMS));
    deliver(ack(2, 'moved'));
    expect(status()).toHaveTextContent(movedTo(ROOM_SECTION));
  });

  it('Given 区切りの中で動かした直後 / When 区切りをまたぐ / Then 溜めた読み上げは消す', () => {
    enter([item(1, { topicId: 't-1' }), item(2, { topicId: 't-1' }), item(3, { topicId: 't-2' })]);
    startEdit(2);
    press(MOVE_UP);
    deliver(ack(1, 'moved'));
    press(MOVE_DOWN);
    deliver(ack(2, 'moved'));
    press(MOVE_DOWN);
    deliver(ack(3, 'moved'));
    wait(1_000);
    expect(document.querySelector('.memo-said')!.textContent).toBe('');
    expect(status()).toHaveTextContent(movedTo('配布'));
  });

  it('Given 閉じた区切り / When 帯で動かした行が入る / Then 開く', () => {
    enter(ITEMS);
    fireEvent.click(toggle('配布'));
    startEdit(1);
    press(MOVE_DOWN);
    deliver(memoFrame(moved(1, 't-2')));
    deliver(ack(1, 'moved'));
    expect(toggle('配布')).toHaveAttribute('aria-expanded', 'true');
  });
});

describe('話題が消えて移った知らせ', () => {
  it('Given 知らせのフレーム / When 届く / Then 件数を受け皿に出して読み上げる（5 秒で下ろす）', () => {
    enter([item(1, { topicId: 't-1' })]);
    deliver(topicFrame([TOPICS[1]]));
    // 一覧の差だけでは知らせない
    expect(tray()).not.toHaveTextContent(releasedTo(1));
    deliver(memoFrame([item(1)]));
    deliver(releasedFrame(1));
    expect(tray()).toHaveTextContent(releasedTo(1));
    wait(ANNOUNCE_DELAY_MS);
    expect(live()).toHaveTextContent(releasedTo(1));
    wait(TOAST_MS);
    expect(tray()).not.toHaveTextContent(releasedTo(1));
  });
});

describe('状態の行の「戻す」は、並べ直した区切りの分', () => {
  const ITEMS = [item(1, { topicId: 't-1' }), item(2, { topicId: 't-1' }), item(3), item(4), item(5, { topicId: 't-2' })];
  const sorted = () => {
    enter(ITEMS);
    press(`${SORT_KEYWORD}（認証）`);
    deliver(memoFrame(ITEMS, ['t-1']));
    deliver(ack(1, 'sorted'));
  };

  it('Given 話題の区切りを並べ直した / When 状態の行の「戻す」 / Then その区切りの id を送る', () => {
    sorted();
    press(UNSORT_SHORT);
    expect(sent('memo.unsort')[0]).toMatchObject({ topicId: 't-1' });
  });

  it.each([
    ['ほかの区切りの順が替わる', [ITEMS[0]!, ITEMS[1]!, ITEMS[3]!, ITEMS[2]!, ITEMS[4]!], true],
    ['ほかの区切りの間で 1 件が移る', [...ITEMS.slice(0, 4), { ...ITEMS[4]!, topicId: null }], true],
    ['並べ直した区切りの順が替わる', [ITEMS[1]!, ITEMS[0]!, ...ITEMS.slice(2)], false],
    ['並べ直した区切りから 1 件が出る', [ITEMS[0]!, ...ITEMS.slice(2), { ...ITEMS[1]!, topicId: null }], false],
    ['並べ直した区切りへ 1 件が入る', [...ITEMS.slice(0, 4), { ...ITEMS[4]!, topicId: 't-1' }], false],
  ])('Given 並べ直した結果の「戻す」 / When %s / Then 表のとおり', (_, next, kept) => {
    sorted();
    deliver(memoFrame(next, ['t-1']));
    expect(queryButton(UNSORT_SHORT) !== null).toBe(kept);
  });
});

describe('ほかの区切りをほかの人が並べ直しても、自分の「戻す」は残る', () => {
  const ITEMS = [item(1, { topicId: 't-1' }), item(2, { topicId: 't-1' }), item(3), item(4)];

  it('Given 認証を並べ直した / When ほかの人がルーム全体を並べ直す（一覧と知らせ） / Then 「戻す」は残り、認証を戻せる', () => {
    enter(ITEMS);
    press(`${SORT_KEYWORD}（認証）`);
    deliver(memoFrame(ITEMS, ['t-1']));
    deliver(ack(1, 'sorted'));
    deliver(memoFrame([ITEMS[0]!, ITEMS[1]!, ITEMS[3]!, ITEMS[2]!], ['t-1', null]));
    deliver(noticeFrame('ゆう', 'keyword'));
    press(UNSORT_SHORT);
    expect(sent('memo.unsort')[0]).toMatchObject({ topicId: 't-1' });
  });
});

describe('別の話題が消えても、自分の「戻す」は残る', () => {
  const ITEMS = [item(1, { topicId: 't-1' }), item(2, { topicId: 't-1' }), item(3), item(5, { topicId: 't-2' })];

  it('Given 認証を並べ直した / When 配布が消える（お題・一覧・知らせ） / Then 「戻す」は残り、認証を戻せる', () => {
    enter(ITEMS);
    press(`${SORT_KEYWORD}（認証）`);
    deliver(memoFrame(ITEMS, ['t-1']));
    deliver(ack(1, 'sorted'));
    deliver(topicFrame(TOPICS.filter(([id]) => id !== 't-2')));
    deliver(memoFrame([...ITEMS.slice(0, 3), { ...ITEMS[3]!, topicId: null }], ['t-1']));
    deliver(releasedFrame(1));
    press(UNSORT_SHORT);
    expect(sent('memo.unsort')[0]).toMatchObject({ topicId: 't-1' });
  });
});

describe('ほかの人の操作で区切りが作り直されても、フォーカスは落ちない', () => {
  const ITEMS = [item(1), item(2), item(3, { topicId: 't-1' }), item(4, { topicId: 't-1' })];
  const focus = (element: HTMLElement) => act(() => element.focus());
  const listRegion = () => screen.getByRole('region', { name: LIST_LABEL });

  it('Given 区切りの無い一覧の並べ直すボタン / When 話題が場に出て見出しが現れる / Then 同じ区切りの同じボタンへ', () => {
    enter([item(1), item(2)]);
    focus(button(SORT_KEYWORD));
    deliver(topicFrame(TOPICS, '認証'));
    expect(button(`${SORT_KEYWORD}（${ROOM_SECTION}）`)).toHaveFocus();
  });

  it('Given 見出しのある区切りの並べ直すボタン / When 話題が場から下りて見出しが消える / Then 同じボタンへ', () => {
    enter([item(1), item(2)], '認証');
    focus(button(`${SORT_TIME}（${ROOM_SECTION}）`));
    deliver(topicFrame(TOPICS, null));
    expect(button(SORT_TIME)).toHaveFocus();
  });

  it('Given 話題の区切りの並べ直すボタン / When その話題が消える / Then 一覧へ', () => {
    enter(ITEMS);
    focus(button(`${SORT_KEYWORD}（認証）`));
    deliver(topicFrame(TOPICS.slice(1)));
    expect(listRegion()).toHaveFocus();
  });

  it.each([
    ['認証の並べ直すボタン', () => button(`${SORT_KEYWORD}（認証）`)],
    ['ルーム全体の並べ直すボタン', () => button(`${SORT_KEYWORD}（${ROOM_SECTION}）`)],
    ['認証の見出し', () => toggle('認証')],
    ['ルーム全体の見出し', () => toggle(ROOM_SECTION)],
  ])('Given %s / When 場の話題が替わって区切りの順が替わる / Then そのまま', (_, target) => {
    enter(ITEMS);
    focus(target());
    deliver(topicFrame(TOPICS, '認証'));
    expect(headings()).toEqual([ROOM_SECTION, '認証']);
    expect(target()).toHaveFocus();
  });
});

describe('ぶら下げる親の区切りが、場の話題と違う', () => {
  const nestAfterSwitch = (acked: boolean) => {
    enter([], '認証');
    add('a');
    if (acked) {
      deliver(memoFrame([item(1, { topicId: 't-1' })]));
      deliver(ack(1, 'added', 'm-1'));
      wait();
    }
    deliver(topicFrame(TOPICS, '配布'));
    fireEvent.click(button(/」にぶら下げる$/));
  };

  it('Given 足した後に場が替わった / When 「ぶら下げる」を入れて足す / Then 先の表示も送る先も、親の区切り', () => {
    nestAfterSwitch(true);
    expect(destination()).toBe('足す先: 認証');
    add('b');
    expect(sent('memo.add')[1]).toMatchObject({ parentId: 'm-1', topicId: 't-1' });
  });

  it('Given 足した分の返事がまだで場が替わった / When 「ぶら下げる」を入れる / Then 先の表示は、親を送った区切り', () => {
    nestAfterSwitch(false);
    expect(destination()).toBe('足す先: 認証');
    add('b');
    deliver(memoFrame([item(1, { topicId: 't-1' })]));
    deliver(ack(1, 'added', 'm-1'));
    expect(sent('memo.add')[1]).toMatchObject({ parentId: 'm-1', topicId: 't-1' });
  });
});

describe('自分の並べ直しの結果の区切り', () => {
  const ITEMS_OF = [item(1, { topicId: 't-1' }), item(2, { topicId: 't-1' }), item(3), item(4)];

  it.each([
    ['認証', 't-1', '「認証」を並べ直しました', '「認証」の並びを戻しました'],
    [ROOM_SECTION, null, `「${ROOM_SECTION}」を並べ直しました`, `「${ROOM_SECTION}」の並びを戻しました`],
  ])('Given 区切りのあるルーム / When 「%s」を並べ直して戻す / Then どの区切りかを言う', (title, topicId, sorted, unsorted) => {
    enter(ITEMS_OF);
    press(`${SORT_TIME}（${title}）`);
    deliver(memoFrame(ITEMS_OF, [topicId]));
    deliver(ack(1, 'sorted'));
    expect(status()).toHaveTextContent(sorted);
    press(UNSORT_SHORT);
    deliver(memoFrame(ITEMS_OF));
    deliver(ack(2, 'unsorted'));
    expect(status()).toHaveTextContent(unsorted);
  });

  it('Given 区切りの名前つきの結果 / When 別の区切りの 1 件を動かす / Then 結果と「戻す」は残る', () => {
    enter(ITEMS_OF);
    press(`${SORT_TIME}（認証）`);
    deliver(memoFrame(ITEMS_OF, ['t-1']));
    deliver(ack(1, 'sorted'));
    startEdit(4);
    press(MOVE_UP);
    expect(sent('memo.move')).toHaveLength(1);
    press(CANCEL_BUTTON);
    expect(status()).toHaveTextContent('「認証」を並べ直しました');
    expect(button(UNSORT_SHORT)).toBeInTheDocument();
  });
});

describe('足す先が替わった知らせ', () => {
  const toasts = () => [...tray().querySelectorAll('.memo-toast')].map((el) => el.textContent);
  const stageNotice = (title: string) => `足す先が「${title}」に替わりました`;

  it('Given 入った時 / Then 場に話題が出ていても知らせない', () => {
    enter([item(1)], '認証');
    expect(toasts()).toEqual([]);
  });

  it('Given 書きかけ / When 場の話題が替わる・下がる / Then 受け皿と読み上げで知らせ、字は残り、少しして下ろす', () => {
    enter([item(1)], '認証');
    type(body(), '書きかけ');
    deliver(topicFrame(TOPICS, '配布'));
    expect(toasts()).toEqual([stageNotice('配布')]);
    expect(body()).toHaveValue('書きかけ');
    wait(ANNOUNCE_DELAY_MS);
    expect(live()).toHaveTextContent(stageNotice('配布'));
    wait(TOAST_MS);
    expect(toasts()).toEqual([]);
    deliver(topicFrame(TOPICS, null));
    expect(toasts()).toEqual([stageNotice(ROOM_SECTION)]);
  });

  it('Given 足す先の知らせ / When ほかの人の並べ直しが届く / Then どちらも出す', () => {
    enter([item(1), item(2)], '認証');
    deliver(topicFrame(TOPICS, '配布'));
    deliver(noticeFrame('けんじ', 'keyword'));
    expect(toasts()).toEqual([stageNotice('配布'), 'けんじさんがキーワードの順に並べ直しました']);
  });

  it.each([
    ['お題が先', () => [topicFrame([TOPICS[1]]), memoFrame([item(1)]), releasedFrame(1)]],
    ['移った件数が先', () => [memoFrame([item(1)]), releasedFrame(1), topicFrame([TOPICS[1]])]],
  ])('Given 描き直す前に続けて届く（%s） / Then 知らせは 1 つにまとめる', (_, frames) => {
    enter([item(1, { topicId: 't-1' })], '認証');
    act(() => {
      for (const frame of frames()) latestSocket().deliver(frame);
    });
    expect(toasts()).toEqual([`${stageNotice(ROOM_SECTION)}。${releasedTo(1)}`]);
  });

  it.each([
    ['足す先の知らせ', () => topicFrame(TOPICS, '配布'), () => topicFrame(TOPICS, '監視'), stageNotice('監視')],
    ['ほかの知らせ', () => releasedFrame(1), () => releasedFrame(2), releasedTo(2)],
  ])('Given %sの 5 秒が切れる時に次が届く / Then 次の知らせは消さない', (_, first, second, text) => {
    enter([item(1, { topicId: 't-1' })], '認証');
    deliver(first());
    wait(TOAST_MS - 1);
    // 描く前に、次が届いて時計が切れる
    act(() => {
      latestSocket().deliver(second());
      vi.advanceTimersByTime(1);
    });
    expect(toasts()).toEqual([text]);
    wait(TOAST_MS);
    expect(toasts()).toEqual([]);
  });

  it('Given 同じ話題のまま一覧だけ替わる / Then 知らせない', () => {
    enter([item(1)], '認証');
    deliver(topicFrame([...TOPICS, ['t-4', '追加']], '認証'));
    expect(toasts()).toEqual([]);
  });

  it('Given 場の話題が消えて 1 件が移る / Then 知らせは 1 つにまとめる', () => {
    enter([item(1, { topicId: 't-1' })], '認証');
    deliver(topicFrame([TOPICS[1]]));
    deliver(memoFrame([item(1)]));
    deliver(releasedFrame(1));
    expect(toasts()).toEqual([`${stageNotice(ROOM_SECTION)}。${releasedTo(1)}`]);
    wait(ANNOUNCE_DELAY_MS);
    expect(live()).toHaveTextContent(`${stageNotice(ROOM_SECTION)}。${releasedTo(1)}`);
  });

  it.each([
    ['替わっていた', '配布', [stageNotice('配布')]],
    ['同じ', '認証', []],
  ])('Given 繋ぎ直しの前後で場の話題が%s / Then 替わっていた時だけ知らせる', (_, after, expected) => {
    enter([item(1)], '認証');
    act(() => latestSocket().drop());
    wait(30_000);
    act(() => latestSocket().open());
    deliver(JOINED);
    deliver(ROSTER_FRAME);
    deliver(topicFrame(TOPICS, after));
    deliver(memoFrame([item(1)]));
    expect(toasts()).toEqual(expected);
  });
});

describe('ほかの人の並べ直しの区切り', () => {
  const notice = (action: 'time' | 'keyword' | 'unsort', topicId?: string | null) => ({
    ...noticeFrame('けんじ', action),
    ...(topicId !== undefined && { topicId }),
  });
  const toasts = () => [...tray().querySelectorAll('.memo-toast')].map((el) => el.textContent);
  const ITEMS_OF = [item(1, { topicId: 't-1' }), item(2)];

  it.each([
    ['keyword', 't-1', 'けんじさんが「認証」をキーワードの順に並べ直しました'],
    ['time', null, `けんじさんが「${ROOM_SECTION}」を時刻の順に並べ直しました`],
    ['unsort', 't-1', 'けんじさんが「認証」の並びを戻しました'],
    ['keyword', 't-9', 'けんじさんがキーワードの順に並べ直しました'],
    ['unsort', undefined, 'けんじさんが並びを戻しました'],
  ] as const)('Given 区切りのあるルーム / When %s（%s） / Then %s', (action, topicId, text) => {
    enter(ITEMS_OF);
    deliver(notice(action, topicId));
    expect(toasts()).toEqual([text]);
  });

  it('Given 話題を使わないルーム / Then 区切りの名前は付けない', () => {
    enter([item(1), item(2)], null, []);
    deliver(notice('keyword', null));
    expect(toasts()).toEqual(['けんじさんがキーワードの順に並べ直しました']);
  });
});
