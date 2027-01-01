/**
 * 話題の区切りがある一覧の、読んでいる位置（#956・PR 4・設計 §10 の表）。
 *
 * 位置を変える入口ごとに「読んでいる 1 件」「直している 1 件」「末尾の人」を見る。
 * jsdom は大きさを持たないので、見出し 20（題が 8 字を超えると 2 段で 40）・行 50・一覧の高さ 200・帯 40 の一覧を作り、
 * 送り位置はブラウザと同じく端で丸める。
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveResumeIdentity } from '@tasuki/sync-client';
import type { MemoItem } from '@tasuki/memo-core';
import { App } from '../src/App';
import { editLabel, KEYWORD_LABEL, ROOM_SECTION, SORT_KEYWORD } from '../src/copy';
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

let resizeObservers: ((entries: never[]) => void)[] = [];
let height = 200;

beforeEach(() => {
  vi.useFakeTimers();
  ScriptedWebSocket.instances = [];
  resizeObservers = [];
  height = 200;
  vi.stubGlobal('WebSocket', ScriptedWebSocket);
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: (entries: never[]) => void) {
        resizeObservers.push(callback);
      }
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    },
  );
  localStorage.clear();
  window.history.replaceState(null, '', '/memo/?room=R1');
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const deliver = (msg: unknown): void => act(() => latestSocket().deliver(msg));
const resize = (): void => act(() => resizeObservers.forEach((observe) => observe([])));
const wait = (ms = SETTLE_MS) => act(() => vi.advanceTimersByTime(ms));

type Topics = readonly (readonly [string, string])[];
const TOPICS: Topics = [
  ['t-1', '認証'],
  ['t-2', '配布'],
  ['t-3', '監視'],
];
const at = (topicId: string | null, ...ns: number[]): MemoItem[] => ns.map((n) => item(n, { topicId }));
/** 認証 1〜3・配布 4〜6・ルーム全体 7〜9（見出し 3 つと行 9 つで 510） */
const ITEMS = [...at('t-1', 1, 2, 3), ...at('t-2', 4, 5, 6), ...at(null, 7, 8, 9)];

const list = () => document.querySelector<HTMLElement>('.memo-scroll')!;

/** 一覧の大きさと位置を作る */
function geometry(): void {
  const parts = () => [...list().querySelectorAll<HTMLElement>('[data-section], .memo-item')];
  const heightOf = (el: Element): number => {
    if (el.classList.contains('memo-item')) return 50;
    // 戻せる区切りは、並べ直すボタンが次の段へ回って見出しが伸びる
    const unsort = el.closest('.memo-section')?.querySelector('[data-sort="unsort"]') ? 40 : 0;
    return ((el.querySelector('.memo-section-name')?.textContent?.length ?? 0) > 8 ? 40 : 20) + unsort;
  };
  const toast = () => (document.querySelector('.memo-toast') === null ? 0 : 35);
  const client = () => height - toast() - (document.querySelector('.memo-movebar') === null ? 0 : 40);
  const full = () => parts().reduce((sum, el) => sum + heightOf(el), 0);
  let position = 0;
  const clamp = (value: number) => Math.min(Math.max(value, 0), Math.max(0, full() - client()));
  Object.defineProperty(list(), 'scrollTop', {
    configurable: true,
    get: () => (position = clamp(position)),
    set: (value: number) => (position = clamp(value)),
  });
  Object.defineProperty(list(), 'clientHeight', { configurable: true, get: client });
  Object.defineProperty(list(), 'scrollHeight', { configurable: true, get: full });
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const rect = (y: number, h: number) => ({ top: y, bottom: y + h, height: h }) as DOMRect;
    if (this.classList.contains('memo-toast')) return rect(0, 35);
    let y = -list().scrollTop;
    for (const el of parts()) {
      if (el === this) return rect(y, heightOf(el));
      y += heightOf(el);
    }
    return rect(0, client());
  });
}

const scrollTo = (top: number): void => {
  list().scrollTop = top;
  fireEvent.scroll(list());
};
const end = () => list().scrollHeight - list().clientHeight;
const topOf = (el: Element) => el.getBoundingClientRect().top;
const rowTop = (n: number) => topOf(list().querySelector(`[data-id="m-${n}"]`)!);
const toggle = (title: string) => screen.getByRole('button', { name: new RegExp(`^${title} \\d+ 件$`) });
const headTop = (title: string) => topOf(toggle(title).closest('[data-section]')!);

function enter(items: readonly MemoItem[] = ITEMS, stage: string | null = null): void {
  saveResumeIdentity(RESUME);
  render(<App />);
  act(() => latestSocket().open());
  deliver(JOINED);
  deliver(ROSTER_FRAME);
  deliver(topicFrame(TOPICS, stage));
  deliver(memoFrame(items));
  geometry();
}

const startEdit = (n: number) => {
  fireEvent.click(screen.getByRole('button', { name: editLabel(`K${n} … B${n}`) }));
  wait();
  resize();
};
const moveTo = (n: number, topicId: string | null): MemoItem[] => {
  const moved = ITEMS.find((i) => i.id === `m-${n}`)!;
  return [...ITEMS.filter((i) => i !== moved), { ...moved, topicId }];
};
const RETITLED: Topics = [['t-1', '認証のとても長い題の話題'], ...TOPICS.slice(1)];
const REVERSED = [...at('t-1', 1, 2, 3), ...at('t-2', 6, 5, 4), ...at(null, 7, 8, 9)];

/** ほかの人・サーバーがきっかけの入口。`end` は末尾の人が末尾のままか（`keep` は見ていた 1 件を保つ） */
const REMOTE: readonly { name: string; stage?: string; run: () => void; end: 'bottom' | 'keep' }[] = [
  { name: '区切りが現れる', run: () => deliver(topicFrame(TOPICS, '監視')), end: 'bottom' },
  { name: '区切りが消える', stage: '監視', run: () => deliver(topicFrame(TOPICS)), end: 'bottom' },
  { name: '題が長くなって折り返す', run: () => deliver(topicFrame(RETITLED)), end: 'bottom' },
  {
    name: '区切りをまたいで動く',
    run: () => {
      deliver(memoFrame(moveTo(1, null)));
      deliver(noticeFrame('ゆう', 'move'));
    },
    end: 'keep',
  },
  {
    name: 'ほかの区切りの並べ直し',
    run: () => {
      deliver(memoFrame(REVERSED));
      deliver(noticeFrame('ゆう', 'keyword'));
      resize();
    },
    end: 'keep',
  },
  { name: '足される（上の区切り）', run: () => deliver(memoFrame([...ITEMS, ...at('t-1', 10)])), end: 'keep' },
  {
    name: '知らせが出る・消える',
    run: () => {
      deliver(releasedFrame(1));
      resize();
    },
    end: 'keep',
  },
];

describe('ほかの人の操作: 読んでいる 1 件は動かない', () => {
  it.each(REMOTE)('Given 配布の 5 を読んでいる / When $name / Then 5 の位置は変わらない', ({ run, stage }) => {
    enter(ITEMS, stage ?? null);
    // 区切りが消える場合は、監視の空の見出しの分だけ下がっている
    scrollTo(200);
    const before = rowTop(5);
    run();
    resize();
    expect(rowTop(5)).toBe(before);
  });

  it.each(REMOTE)('Given 配布の 5 を直している / When $name / Then 5 の位置は変わらない', ({ run, stage }) => {
    enter(ITEMS, stage ?? null);
    startEdit(5);
    scrollTo(200);
    const before = rowTop(5);
    run();
    resize();
    expect(rowTop(5)).toBe(before);
    expect(screen.getByLabelText(KEYWORD_LABEL)).toHaveValue('K5');
  });

  it.each(REMOTE)('Given 末尾の人 / When $name / Then $end', ({ run, stage, end: expected }) => {
    enter(ITEMS, stage ?? null);
    scrollTo(end());
    const before = rowTop(9);
    run();
    resize();
    if (expected === 'bottom') expect(list().scrollTop).toBe(end());
    else expect(rowTop(9)).toBe(before);
  });
});

describe('話題が消えてまとめて移る', () => {
  /** サーバーは、お題を配ってから一覧を配る */
  const remove = () => {
    deliver(topicFrame([TOPICS[0]!, TOPICS[2]!]));
    deliver(memoFrame([...at('t-1', 1, 2, 3), ...at(null, 7, 8, 9, 4, 5, 6)]));
    deliver(releasedFrame(3));
    resize();
  };

  it('Given 残る区切りの 2 を読んでいる / When 消える / Then 位置は変わらない', () => {
    enter();
    scrollTo(60);
    const before = rowTop(2);
    remove();
    expect(rowTop(2)).toBe(before);
  });

  it('Given 消える区切りの 5 を読んでいる / When 消える / Then 移った先でも見えている', () => {
    enter();
    scrollTo(200);
    remove();
    expect(rowTop(5)).toBeGreaterThanOrEqual(0);
    expect(rowTop(5)).toBeLessThanOrEqual(list().clientHeight - 50);
  });

  it('Given 消える区切りの 5 を直している / When 消える / Then 見えていて、欄は直し続ける', () => {
    enter();
    startEdit(5);
    scrollTo(200);
    remove();
    expect(rowTop(5)).toBeGreaterThanOrEqual(0);
    expect(rowTop(5)).toBeLessThanOrEqual(list().clientHeight - 50);
    expect(screen.getByLabelText(KEYWORD_LABEL)).toHaveValue('K5');
  });

  it('Given 末尾の人 / When 消える / Then 見ていた 9 を保ち、後で大きさが変わっても飛ばない', () => {
    enter();
    scrollTo(end());
    const before = rowTop(9);
    remove();
    expect(rowTop(9)).toBe(before);
    height = 190;
    resize();
    expect(rowTop(9)).toBe(before);
  });
});

describe('足される 1 件の区切りで、末尾の人の扱いが替わる', () => {
  /** ルーム全体は 1 件だけ。末尾では、配布の行も見えている */
  const FEW = [...at('t-1', 1, 2, 3), ...at('t-2', 4, 5, 6), ...at(null, 7)];

  it('Given 末尾の人 / When いちばん下の区切りに足される / Then 末尾へ送る', () => {
    enter(FEW);
    scrollTo(end());
    deliver(memoFrame([...FEW, ...at(null, 10)]));
    expect(list().scrollTop).toBe(end());
  });

  it('Given 末尾の人 / When 上の区切りに足される / Then 送り位置を変えず、後で大きさが変わっても末尾へ飛ばない', () => {
    enter(FEW);
    scrollTo(end());
    const top = list().scrollTop;
    deliver(memoFrame([...FEW, ...at('t-2', 10)]));
    expect(list().scrollTop).toBe(top);
    height = 190;
    resize();
    expect(list().scrollTop).toBe(top);
  });

  it('Given 末尾の人 / When いちばん下の区切りが閉じていて足される / Then 見出しの件数だけが変わる', () => {
    enter(FEW);
    fireEvent.click(toggle('ルーム全体'));
    scrollTo(end());
    const top = list().scrollTop;
    deliver(memoFrame([...FEW, ...at(null, 10)]));
    expect(list().scrollTop).toBe(top);
  });

  it('Given 上の方を読んでいる / When 自分が上の区切りに足した分の返事が届く / Then その 1 件が見える所へ送る', () => {
    enter(ITEMS, '認証');
    scrollTo(end());
    fireEvent.change(screen.getByLabelText(KEYWORD_LABEL), { target: { value: 'a' } });
    fireEvent.click(screen.getByRole('button', { name: '足す' }), { detail: 0 });
    deliver(memoFrame([...ITEMS, ...at('t-1', 10)]));
    deliver(ack(1, 'added', 'm-10'));
    expect(rowTop(10)).toBeGreaterThanOrEqual(0);
    expect(rowTop(10)).toBeLessThanOrEqual(list().clientHeight - 50);
  });
});

describe('自分の操作: 開く・閉じる', () => {
  it.each([
    ['読んでいる', () => {}],
    ['直している', () => startEdit(3)],
  ])('Given 認証の 3 を%s / When 下の区切りを閉じて開く / Then 3 も押した見出しも動かない', (_, prepare) => {
    enter();
    prepare();
    scrollTo(100);
    const row = rowTop(3);
    const head = headTop('配布');
    for (let i = 0; i < 2; i += 1) {
      fireEvent.click(toggle('配布'));
      resize();
      expect(rowTop(3)).toBe(row);
      expect(headTop('配布')).toBe(head);
    }
  });

  it('Given 末尾の人 / When 閉じた区切りを開く / Then 押した見出しはそこに残り、大きさが変わっても末尾へ飛ばない', () => {
    enter();
    fireEvent.click(toggle('ルーム全体'));
    scrollTo(end());
    const head = headTop('ルーム全体');
    fireEvent.click(toggle('ルーム全体'));
    expect(headTop('ルーム全体')).toBe(head);
    height = 190;
    resize();
    expect(headTop('ルーム全体')).toBe(head);
  });

  it('Given 末尾の人 / When 区切りを閉じる / Then 末尾のまま', () => {
    enter();
    scrollTo(end());
    fireEvent.click(toggle('ルーム全体'));
    expect(list().scrollTop).toBe(end());
  });
});

describe('自分の操作: 並べ直し（区切りごと）', () => {
  it('Given 配布の見出しを押して並べ直す / When 結果が届く / Then 見出しの位置は変わらない', () => {
    enter();
    scrollTo(150);
    const head = headTop('配布');
    fireEvent.click(screen.getByRole('button', { name: `${SORT_KEYWORD}（配布）` }));
    deliver(memoFrame(REVERSED, ['t-2']));
    deliver(ack(1, 'sorted'));
    expect(headTop('配布')).toBe(head);
  });
});

describe('自分の操作: 直し始める・終える', () => {
  it('Given 5 を読んでいる / When 直し始めてやめる / Then 5 の位置は変わらない', () => {
    enter();
    scrollTo(200);
    const before = rowTop(5);
    startEdit(5);
    expect(rowTop(5)).toBe(before);
    fireEvent.click(screen.getByRole('button', { name: 'やめる' }));
    resize();
    expect(rowTop(5)).toBe(before);
  });

  it('Given 末尾の人 / When 直し始めてやめる / Then どちらも末尾', () => {
    enter();
    scrollTo(end());
    startEdit(8);
    expect(list().scrollTop).toBe(end());
    fireEvent.click(screen.getByRole('button', { name: 'やめる' }));
    resize();
    expect(list().scrollTop).toBe(end());
  });
});

describe('窓の大きさ', () => {
  it.each([
    ['読んでいる', () => {}],
    ['直している', () => startEdit(5)],
  ])('Given 5 を%s / When 一覧が低くなる / Then 5 の位置は変わらない', (_, prepare) => {
    enter();
    prepare();
    scrollTo(200);
    const before = rowTop(5);
    height = 170;
    resize();
    expect(rowTop(5)).toBe(before);
  });

  it('Given 末尾の人 / When 一覧が低くなる / Then 末尾のまま', () => {
    enter();
    scrollTo(end());
    height = 170;
    resize();
    expect(list().scrollTop).toBe(end());
  });
});

describe('場の話題が替わって、区切りの順が替わる', () => {
  /** 配布は下に 5 行あるので、いちばん下へ回っても、5 を同じ所に置ける */
  const DEEP = [...at('t-1', 1, 2, 3), ...at('t-2', 4, 5, 6, 10, 11, 12, 13, 14), ...at(null, 7, 8, 9)];
  const switchStage = (title: string) => {
    deliver(topicFrame(TOPICS, title));
    resize();
  };
  /** 足す先は、いつもいちばん下 */
  const lastHead = () => [...list().querySelectorAll('.memo-section-name')].at(-1)?.textContent;

  it.each(['認証', '配布', '監視'])('Given 5 を読んでいる / When 場が %s になる / Then 5 の位置は変わらない', (title) => {
    enter(DEEP);
    scrollTo(200);
    const before = rowTop(5);
    switchStage(title);
    expect(lastHead()).toBe(title);
    expect(rowTop(5)).toBe(before);
  });

  it.each(['認証', '配布'])('Given 5 を直している / When 場が %s になる / Then 5 の位置は変わらない', (title) => {
    enter(DEEP);
    startEdit(5);
    scrollTo(200);
    const before = rowTop(5);
    switchStage(title);
    expect(rowTop(5)).toBe(before);
    expect(screen.getByLabelText(KEYWORD_LABEL)).toHaveValue('K5');
  });

  it.each(['認証', '配布', '監視'])('Given 末尾の人 / When 場が %s になる / Then 新しい足す先が見える末尾へ', (title) => {
    enter();
    scrollTo(end());
    switchStage(title);
    expect(list().scrollTop).toBe(end());
    expect(headTop(title)).toBeLessThan(list().clientHeight);
  });

  it('Given 末尾で直している / When 場が替わる / Then 直している行を保つ', () => {
    enter();
    startEdit(8);
    scrollTo(end());
    const before = rowTop(8);
    switchStage('認証');
    expect(rowTop(8)).toBe(before);
  });

  it('Given 場の話題の区切りが長く、ルーム全体にも 1 件 / When 末尾の人に、場の話題へ足される / Then 見える', () => {
    const items = [...at(null, 1), ...at('t-1', 2, 3, 4, 5, 6, 7)];
    enter(items, '認証');
    scrollTo(end());
    deliver(memoFrame([...items, ...at('t-1', 10)]));
    expect(list().scrollTop).toBe(end());
    expect(rowTop(10)).toBeLessThanOrEqual(list().clientHeight - 50);
  });

  it('Given 末尾の人 / When 足す先でなくなった区切りに足される / Then 動かさない', () => {
    enter(ITEMS, '認証');
    scrollTo(end());
    const before = rowTop(3);
    deliver(memoFrame([...ITEMS, ...at('t-2', 10)]));
    expect(rowTop(3)).toBe(before);
  });
});

describe('区切りをまたいで動かされた行は、目印にしない', () => {
  it.each([null, 't-1'])('Given いちばん上に見えている 5 / When ほかの人が %s へ動かす / Then 次の 6 は動かない', (topicId) => {
    enter();
    scrollTo(240);
    expect(rowTop(5)).toBeGreaterThanOrEqual(0);
    expect(rowTop(4)).toBeLessThan(0);
    const before = rowTop(6);
    deliver(memoFrame(moveTo(5, topicId)));
    deliver(noticeFrame('ゆう', 'move'));
    resize();
    expect(rowTop(6)).toBe(before);
  });
});

describe('切り替え・並べ直し・開閉の後の位置', () => {
  const DEEP = [...at('t-1', 1, 2, 3), ...at('t-2', 4, 5, 6, 10, 11, 12, 13, 14), ...at(null, 7, 8, 9)];

  it('Given いちばん上に見えている行でない 4 を直している / When 場が 配布 になる / Then 4 の位置は変わらない', () => {
    enter(DEEP);
    startEdit(4);
    scrollTo(120);
    expect(rowTop(3)).toBe(0);
    const before = rowTop(4);
    deliver(topicFrame(TOPICS, '配布'));
    resize();
    expect(rowTop(4)).toBe(before);
  });

  it('Given いちばん上の行の下にある 5 を直している / When 間の 4 がほかの区切りへ移る / Then 5 の位置は変わらない', () => {
    enter(DEEP);
    startEdit(5);
    scrollTo(120);
    expect(rowTop(3)).toBe(0);
    const before = rowTop(5);
    deliver(memoFrame(DEEP.map((i) => (i.id === 'm-4' ? { ...i, topicId: null } : i))));
    deliver(noticeFrame('ゆう', 'move'));
    resize();
    expect(rowTop(5)).toBe(before);
  });

  it('Given 直している 14 を画面の外に置いて、先頭のほうを読んでいる / When ほかの人がその上の 5 を別の区切りへ動かす / Then 読んでいる行は動かない', () => {
    enter(DEEP);
    startEdit(14);
    scrollTo(70);
    expect(rowTop(14)).toBeGreaterThan(list().clientHeight);
    const before = rowTop(2);
    deliver(memoFrame(DEEP.map((i) => (i.id === 'm-5' ? { ...i, topicId: null } : i))));
    deliver(noticeFrame('ゆう', 'move'));
    resize();
    expect(rowTop(2)).toBe(before);
  });

  it('Given 末尾の人 / When ほかの人が下の区切りを並べ直して見出しが伸びる / Then 大きさが変わっても末尾へ飛ばさない', () => {
    // 上の区切りの行が、いちばん上に見えている高さ（目印は、伸びる見出しより上）
    height = 300;
    enter();
    scrollTo(end());
    const before = list().scrollTop;
    deliver(memoFrame([...at('t-1', 1, 2, 3),...at('t-2', 4, 5, 6), ...at(null, 9, 8, 7)], [null]));
    deliver(noticeFrame('ゆう', 'keyword'));
    resize();
    resize();
    expect(list().scrollTop).toBe(before);
  });

  it('Given 区切りを全部閉じて見出しだけ / When ほかの人の分で上に区切りが現れる / Then 見ている見出しは動かない', () => {
    const items = [...at('t-2', 4), ...at(null, 7)];
    enter(items);
    fireEvent.click(toggle('配布'));
    fireEvent.click(toggle(ROOM_SECTION));
    height = 30;
    resize();
    scrollTo(0);
    const before = headTop('配布');
    deliver(memoFrame([...items, ...at('t-1', 10)]));
    resize();
    expect(headTop('配布')).toBeCloseTo(before);
  });

  it('Given 足す先の区切りを閉じて先頭を見ている / When 自分で足す / Then 開いて、足した行が見える', () => {
    enter();
    fireEvent.click(toggle(ROOM_SECTION));
    scrollTo(0);
    fireEvent.change(screen.getByLabelText(KEYWORD_LABEL), { target: { value: 'K20' } });
    fireEvent.submit(screen.getByLabelText(KEYWORD_LABEL).closest('form')!);
    deliver(memoFrame([...ITEMS, ...at(null, 20)]));
    deliver(ack(1, 'added', 'm-20'));
    wait();
    resize();
    expect(rowTop(20)).toBeLessThan(list().clientHeight);
    expect(rowTop(20)).toBeGreaterThanOrEqual(0);
  });

  it('Given 話題の見出しにフォーカス / When その話題が消える / Then 一覧へ', () => {
    enter();
    act(() => toggle('認証').focus());
    deliver(topicFrame(TOPICS.slice(1)));
    expect(list()).toHaveFocus();
  });
});
