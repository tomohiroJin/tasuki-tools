/**
 * @requirements #896
 *
 * ログの件数。サーバーは見せる件数（`LOG_VIEW_LIMIT`）に、同時に転がりうる分の余白を足して持ち、
 * 画面は止まった振りの新しい方から `LOG_VIEW_LIMIT` 件だけを出す。上限に届いた後に誰が振っても、件数は動かない。
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { INITIAL_DICE_STATE, LOG_LIMIT, LOG_VIEW_LIMIT, roll, toView } from '@tasuki/dice-core';
import type { DiceState, RollSpec, RollView } from '@tasuki/dice-core';
import { RollLog } from '../src/components/RollLog';
import { COPY_BUTTON, COPY_DONE, CSV_BUTTON, CSV_DONE } from '../src/copy-result';
import { shownRollsOf } from '../src/dice-view';
import { logExportRowsOf } from '../src/result/export-rows';
import { rollView } from './support/dice-states';

vi.mock('../src/platform/download', () => ({ downloadTextFile: vi.fn() }));

const spec: RollSpec = { terms: [{ count: 2, sides: 6, color: 'ruby' }], modifier: 0 };
/** 2D6 が止まるより長い間隔（ms） */
const APART = 10_000;

function rollBy(state: DiceState, person: string, now: number): DiceState {
  return roll(state, { by: { id: person, name: person }, spec, secret: false, now, randomInt: () => 0 })._unsafeUnwrap();
}

/** サーバーの上限まで埋まった状態。どれも `now` より前に止まっている */
function fullState(): { state: DiceState; now: number } {
  let state = INITIAL_DICE_STATE;
  let now = 0;
  for (let i = 0; i < LOG_LIMIT + 3; i += 1) {
    now += APART;
    state = rollBy(state, 'filler', now);
  }
  return { state, now: now + APART };
}

const shownIds = (state: DiceState, now: number): string[] => shownRollsOf(toView(state, 'me', now).rolls, 0, false).map((r) => r.id);

describe('上限に届いた後の件数（ドメインと画面の導出）', () => {
  it('Given 上限まで埋まったログ / When 1 人が振る / Then 転がっている間も件数は変わらず、行が出た時に初めていちばん古い行が消える', () => {
    // Given
    const { state, now } = fullState();
    const before = shownIds(state, now);
    expect(before).toHaveLength(LOG_VIEW_LIMIT);

    // When
    const next = rollBy(state, 'solo', now);

    // Then
    expect(shownIds(next, now), '転がっている間は、出ている行がそのまま').toEqual(before);

    const settled = shownIds(next, now + APART);
    expect(settled).toHaveLength(LOG_VIEW_LIMIT);
    expect(settled.slice(1), '新しい行が先頭に出て、いちばん古い行だけが消える').toEqual(before.slice(0, -1));
  });

  it('Given 上限まで埋まったログ / When 余白と同じ 20 人が同時に振る / Then 転がっている間も止まった後も件数は変わらない', () => {
    // Given
    const full = fullState();
    let { state } = full;
    const before = shownIds(state, full.now);

    // When / Then
    for (let i = 0; i < 20; i += 1) {
      state = rollBy(state, `p${i}`, full.now);
      expect(shownIds(state, full.now), `${i + 1} 人が転がしている`).toEqual(before);
    }
    expect(shownIds(state, full.now + APART)).toHaveLength(LOG_VIEW_LIMIT);
  });
});

/** 古い順に `count` 件の止まった振り */
const settledRolls = (count: number): RollView[] => Array.from({ length: count }, (_, i) => rollView({ id: `r${i + 1}`, elapsedMs: 1000 }));

describe('出力の行はログの行と同じ件数', () => {
  it('Given 見せる件数を超える振り / When 出力の行を作る / Then 古い分は入らず、通し番号は出ている行の古い方から 1', () => {
    // Given
    const rolls = settledRolls(LOG_VIEW_LIMIT + 5).map((r, i) => ({ ...r, expr: `e${i + 1}` }));

    // When
    const rows = logExportRowsOf(rolls, 0, false);

    // Then
    expect(rows).toHaveLength(LOG_VIEW_LIMIT);
    expect(rows[0]).toMatchObject({ seq: 1, expr: 'e6' });
    expect(rows.at(-1)).toMatchObject({ seq: LOG_VIEW_LIMIT, expr: `e${LOG_VIEW_LIMIT + 5}` });
  });

  it('Given 動きを減らす設定で転がっている振り / When 出力の行を作る / Then 受け取った直後から入り、その分いちばん古い行が外れる', () => {
    // Given
    const rolls = [...settledRolls(LOG_VIEW_LIMIT), rollView({ id: 'new', expr: 'new', elapsedMs: 0 })];

    // When
    const rows = logExportRowsOf(rolls, 0, true);

    // Then
    expect(rows).toHaveLength(LOG_VIEW_LIMIT);
    expect(rows.at(-1)).toMatchObject({ expr: 'new' });
  });
});

describe('ログの件数の知らせ', () => {
  const renderLog = (count: number) =>
    render(<RollLog rolls={settledRolls(count)} you="p1" sinceReceivedMs={0} reducedMotion={false} canOperate scope="all" onScopeChange={() => undefined} onReveal={() => undefined} onClear={() => undefined} cleared={0} />);
  const notice = (container: HTMLElement): Element | null => container.querySelector('.dice-log-limit');

  it('Given 179 件 / When 見る / Then 知らせの要素が無い', () => {
    const { container } = renderLog(179);
    expect(notice(container)).toBeNull();
  });

  it.each([180, 199])('Given %i 件 / When 見る / Then もうすぐ消えるので書き出しで残せる、と知らせる', (count) => {
    const { container } = renderLog(count);
    expect(notice(container)).toHaveTextContent('もうすぐ 200 件。コピー・リセット可');
  });

  it.each([200, 205])('Given %i 件 / When 見る / Then 上限に届いていると知らせ、行は 200 件', (count) => {
    // Given / When
    const { container } = renderLog(count);

    // Then
    expect(notice(container)).toHaveTextContent('直近 200 件まで。コピー・リセット可');
    expect(container.querySelectorAll('.dice-entry')).toHaveLength(LOG_VIEW_LIMIT);
  });

  /** 知らせは行の上に置かない。一覧の中身が変わると、出る・文が変わる・消えるで読んでいる行がずれる */
  it.each([0, 179, 180, 200])('Given %i 件 / When 一覧の中を見る / Then 子は行の一覧（空なら空の一言）だけ', (count) => {
    // Given
    const { container } = renderLog(count);

    // When
    const children = [...container.querySelector('.dice-log-scroll')!.children].map((el) => el.className);

    // Then
    expect(children).toEqual([count === 0 ? 'dice-hint ui-note' : 'dice-entries']);
  });

  it('Given 知らせがある / When 置き場を見る / Then 書き出しの知らせと同じ行の箱にあり、読み上げの要素（role=status）の外', () => {
    // Given / When
    const { container } = renderLog(200);
    const status = screen.getByRole('status');

    // Then
    expect(notice(container)).not.toBeNull();
    expect(notice(container)!.parentElement).toBe(status.parentElement);
    expect(status.parentElement).toHaveClass('dice-log-status-line');
    expect(status).toBeEmptyDOMElement();
  });
});

/** 知らせの行は 1 つ。書き出しの知らせが出ている間は、件数の知らせを出さない */
describe('件数の知らせと書き出しの知らせの入れ替わり', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const logOf = (rolls: RollView[]) => <RollLog rolls={rolls} you="p1" sinceReceivedMs={0} reducedMotion={false} canOperate scope="all" onScopeChange={() => undefined} onReveal={() => undefined} onClear={() => undefined} cleared={0} />;
  const log = logOf(settledRolls(200));
  /** 誰かの振りが止まり、出ている行が変わった後 */
  const logWithNext = logOf([...settledRolls(200), rollView({ id: 'next', expr: '1D20', elapsedMs: 1000 })]);
  const notice = (container: HTMLElement): Element | null => container.querySelector('.dice-log-limit');
  const press = async (name: string): Promise<void> => {
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name }));
    });
  };

  it('Given 200 件 / When コピーする・2 秒たつ / Then 「コピーしました」の間だけ件数の知らせが消え、戻る。読み上げの要素は同じもののまま', async () => {
    // Given
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText: () => Promise.resolve() } });
    const { container } = render(log);
    const status = screen.getByRole('status');

    // When
    await press(COPY_BUTTON);

    // Then
    expect(status).toHaveTextContent(COPY_DONE);
    expect(notice(container)).toBeNull();

    // When
    await act(async () => {
      vi.advanceTimersByTime(2000);
    });

    // Then
    expect(screen.getByRole('status')).toBe(status);
    expect(status).toBeEmptyDOMElement();
    expect(notice(container)).not.toBeNull();
  });

  /** 「保存しました」は、保存した中身と今の行が同じ間だけ残る。残り続けると、次の振りで古い行が消えても件数の知らせが出ない */
  it('Given 200 件 / When CSV で保存し、続けて誰かが振る / Then 「保存しました」は振るまで残り、行が変わると件数の知らせに戻る', async () => {
    // Given
    const { container, rerender } = render(log);

    // When
    await press(CSV_BUTTON);
    await act(async () => {
      vi.advanceTimersByTime(60_000);
    });

    // Then
    expect(screen.getByRole('status')).toHaveTextContent(CSV_DONE);
    expect(notice(container)).toBeNull();

    // When
    rerender(logWithNext);

    // Then
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    expect(notice(container)).not.toBeNull();
  });

  /** 何人かで振っていると、押した直後に行が変わる。結果を読む前に消さない（「コピーしました」と同じ 2 秒は残す） */
  it('Given 200 件 / When CSV で保存した直後に行が変わる / Then 「保存しました」は押してから 2 秒残り、その後で件数の知らせに戻る', async () => {
    // Given
    const { container, rerender } = render(log);

    // When
    await press(CSV_BUTTON);
    rerender(logWithNext);
    await act(async () => {
      vi.advanceTimersByTime(1999);
    });

    // Then
    expect(screen.getByRole('status')).toHaveTextContent(CSV_DONE);
    expect(notice(container)).toBeNull();

    // When
    await act(async () => {
      vi.advanceTimersByTime(1);
    });

    // Then
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    expect(notice(container)).not.toBeNull();
  });

  it('Given CSV で保存して 1.5 秒 / When もう一度保存し、行が変わる / Then 2 秒は押し直した時から数える', async () => {
    // Given
    const { rerender } = render(log);
    await press(CSV_BUTTON);
    await act(async () => {
      vi.advanceTimersByTime(1500);
    });

    // When
    await press(CSV_BUTTON);
    rerender(logWithNext);
    await act(async () => {
      vi.advanceTimersByTime(1500);
    });

    // Then
    expect(screen.getByRole('status')).toHaveTextContent(CSV_DONE);
  });

  /** コピーの後に読み進めた人を、前に押した CSV の時計が知らせの位置へ引き戻さない */
  it('Given CSV で保存した後に行が変わり、続けてコピーした / When CSV から 2 秒たつ / Then 知らせの位置へ送り直さない', async () => {
    // Given
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText: () => Promise.resolve() } });
    const reveal = vi.fn();
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, writable: true, value: reveal });
    const { rerender } = render(log);
    await press(CSV_BUTTON);
    rerender(logWithNext);
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    await press(COPY_BUTTON);
    const pressedCount = reveal.mock.calls.length;
    expect(pressedCount).toBeGreaterThan(0);

    // When
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });

    // Then
    expect(screen.getByRole('status')).toHaveTextContent(COPY_DONE);
    expect(reveal).toHaveBeenCalledTimes(pressedCount);
  });
});
