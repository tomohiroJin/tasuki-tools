/**
 * ログのリセット。参加者の誰でも、確かめの後に全員のログから止まった振りを消せる。
 * 画面全体を組み、台本つきの偽の WebSocket で送ったコマンドと返事を見る。
 * @requirements #909
 */
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveResumeIdentity } from '@tasuki/sync-client';
import { CUTIN_DURATION_MS } from '@tasuki/web-kit/room';
import type { RollView } from '@tasuki/dice-core';
import { App } from '../src/App';
import { CLOSE_BUTTON } from '../src/copy';
import {
  CUTIN_ALL_MAX,
  LOG_CLEAR_BUTTON,
  LOG_CLEAR_CONFIRM_TEXT,
  LOG_CLEAR_NO,
  LOG_CLEAR_YES,
  LOG_CLEARED,
  LOG_EMPTY,
  LOG_HEADING,
  LOG_SCOPE_ALL,
  LOG_SCOPE_MINE,
  logTabLabel,
} from '../src/copy-result';
import { JOINED, RESUME, ROSTER_FRAME, ScriptedWebSocket, diceFrame, latestSocket, openLog, rollView } from './support/dice-states';

vi.mock('../src/router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/router')>()),
  redirectTo: vi.fn(),
}));

beforeEach(() => {
  ScriptedWebSocket.instances = [];
  vi.stubGlobal('WebSocket', ScriptedWebSocket);
  localStorage.clear();
  window.history.replaceState(null, '', '/dice/?room=R1');
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance'] });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const settled = (over: Partial<RollView> = {}): RollView => rollView({ elapsedMs: 1000, ...over });
const rolling = (over: Partial<RollView> = {}): RollView => rollView({ id: 'r2', by: { id: 'p2', name: 'ゆう' }, ...over });

/** ルームに入り、ログを開く */
function openRoom(rolls: RollView[]): HTMLElement {
  saveResumeIdentity(RESUME);
  render(<App />);
  act(() => {
    latestSocket().open();
    latestSocket().deliver(JOINED);
    latestSocket().deliver(ROSTER_FRAME);
    latestSocket().deliver(diceFrame(rolls));
  });
  return openLog();
}

const deliver = (frame: unknown): void => {
  act(() => {
    latestSocket().deliver(frame as never);
  });
};
const advance = (ms: number): void => {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
};

const button = (log: HTMLElement, name: string): HTMLElement => within(log).getByRole('button', { name });
const sentClears = (): unknown[] => latestSocket().sentJson().filter((m) => m.command === 'dice.clear');
const confirmReset = (log: HTMLElement): void => {
  fireEvent.click(button(log, LOG_CLEAR_BUTTON));
  fireEvent.click(button(log, LOG_CLEAR_YES));
};

describe('リセットの確かめ', () => {
  it('Given 止まった振りがあるログ / When 「リセット」を押す / Then 全員の分が消えて戻せないと示し、まだ何も送らず、「やめる」にフォーカスが来る', () => {
    // Given
    const log = openRoom([settled()]);

    // When
    fireEvent.click(button(log, LOG_CLEAR_BUTTON));

    // Then
    expect(within(log).getByRole('group', { name: LOG_CLEAR_CONFIRM_TEXT })).toBeInTheDocument();
    expect(sentClears()).toEqual([]);
    expect(button(log, LOG_CLEAR_NO)).toHaveFocus();
  });

  it('Given 確かめ中 / When 「やめる」 / Then 何も送らず、ログは残り、「リセット」へフォーカスが戻る', () => {
    // Given
    const log = openRoom([settled()]);
    fireEvent.click(button(log, LOG_CLEAR_BUTTON));

    // When
    fireEvent.click(button(log, LOG_CLEAR_NO));

    // Then
    expect(sentClears()).toEqual([]);
    expect(within(log).getByRole('listitem', { name: /あや/ })).toBeInTheDocument();
    expect(button(log, LOG_CLEAR_BUTTON)).toHaveFocus();
  });

  it('Given 確かめ中 / When 「リセットする」 / Then dice.clear を 1 回送り、押せない「リセット」でなく選んでいる側の切り替えにフォーカスが移る', () => {
    // Given
    const log = openRoom([settled()]);
    fireEvent.click(button(log, LOG_SCOPE_MINE));

    // When
    confirmReset(log);

    // Then
    expect(sentClears()).toEqual([{ command: 'dice.clear' }]);
    expect(button(log, LOG_CLEAR_BUTTON)).toBeDisabled();
    expect(button(log, LOG_SCOPE_MINE)).toHaveFocus();
    expect(button(log, LOG_SCOPE_ALL)).not.toHaveFocus();
  });
});

describe('「リセット」を押せない時', () => {
  it.each([
    ['振りが無い', []],
    ['転がっている振りしか無い', [rolling()]],
  ])('Given %s / When ログを見る / Then 「リセット」は押せない', (_, rolls) => {
    // Given / When
    const log = openRoom(rolls);

    // Then
    expect(button(log, LOG_CLEAR_BUTTON)).toBeDisabled();
  });

  it('Given 転がっている振りが止まる / When 時計が進む / Then 「リセット」が押せるようになる', () => {
    // Given
    const log = openRoom([rolling()]);

    // When
    advance(1000);

    // Then
    expect(button(log, LOG_CLEAR_BUTTON)).toBeEnabled();
  });

  it('Given ほかの人の振りだけで「自分」に絞っている / When ログを見る / Then 全員分が消えるので「リセット」は押せる', () => {
    // Given
    const log = openRoom([settled({ by: { id: 'p2', name: 'ゆう' } })]);

    // When
    fireEvent.click(button(log, LOG_SCOPE_MINE));

    // Then
    expect(button(log, LOG_CLEAR_BUTTON)).toBeEnabled();
  });

  it('Given 接続が切れた / When ログを見る / Then 「リセット」は押せない', () => {
    // Given
    const log = openRoom([settled()]);

    // When
    act(() => {
      latestSocket().drop();
    });

    // Then
    expect(button(log, LOG_CLEAR_BUTTON)).toBeDisabled();
  });

  it('Given リセットを送って返事が無い / When ログを見る / Then 「リセット」は押せない', () => {
    // Given
    const log = openRoom([settled()]);

    // When
    confirmReset(log);

    // Then
    expect(button(log, LOG_CLEAR_BUTTON)).toBeDisabled();
  });
});

describe('リセットできたことの知らせ', () => {
  it('Given リセットを送った / When 返事の前 / Then まだ知らせない', () => {
    // Given
    const log = openRoom([settled()]);

    // When
    confirmReset(log);

    // Then
    expect(log).not.toHaveTextContent(LOG_CLEARED);
  });

  it('Given リセットを送った / When 消えた記録が届く / Then 知らせを role=status に出し、一覧は空の文になる', () => {
    // Given
    const log = openRoom([settled()]);
    confirmReset(log);

    // When
    deliver(diceFrame([]));

    // Then
    expect(within(log).getByRole('status')).toHaveTextContent(LOG_CLEARED);
    expect(log).toHaveTextContent(LOG_EMPTY);
  });

  it('Given リセットを送った / When 先にほかの人の振りで古い記録が届き、後で消えた記録が届く / Then 消えてから知らせる', () => {
    // Given
    const log = openRoom([settled()]);
    confirmReset(log);
    deliver(diceFrame([settled(), rolling()]));
    if (log.textContent?.includes(LOG_CLEARED)) throw new Error('前提の構築に失敗した: 消える前に知らせが出た');

    // When
    deliver(diceFrame([rolling()]));

    // Then
    expect(within(log).getByRole('status')).toHaveTextContent(LOG_CLEARED);
  });

  it('Given リセットが拒まれた / When 後からほかの人のリセットが届く / Then 成功の知らせは出さない', () => {
    // Given
    const log = openRoom([settled()]);
    confirmReset(log);
    deliver({ type: 'error', code: 'INVALID_COMMAND', message: '操作を受け付けられませんでした' });

    // When
    deliver(diceFrame([]));

    // Then
    expect(log).not.toHaveTextContent(LOG_CLEARED);
  });

  it('Given 返事が来ないまま切れて入り直した / When 空の記録が届く / Then 成功の知らせは出さない', () => {
    // Given
    const log = openRoom([settled()]);
    confirmReset(log);
    act(() => {
      latestSocket().drop();
    });
    deliver(JOINED);

    // When
    deliver(diceFrame([]));

    // Then
    expect(log).not.toHaveTextContent(LOG_CLEARED);
  });

  it('Given ほかの人がリセットした / When 空の記録が届く / Then 知らせない', () => {
    // Given
    const log = openRoom([settled()]);

    // When
    deliver(diceFrame([]));

    // Then
    expect(log).not.toHaveTextContent(LOG_CLEARED);
  });

  it('Given 知らせが出ている / When 次の振りが止まって時間が経つ / Then 知らせは消え、また空になっても戻らない', () => {
    // Given
    const log = openRoom([settled()]);
    confirmReset(log);
    deliver(diceFrame([]));
    deliver(diceFrame([settled({ id: 'r3' })]));
    advance(2000);

    // When
    deliver(diceFrame([]));

    // Then
    expect(log).not.toHaveTextContent(LOG_CLEARED);
  });

  it('Given 転がっている振りがすぐ止まる / When 知らせの直後に行が出る / Then 読めるよう 2 秒は知らせを残す', () => {
    // Given
    const log = openRoom([settled(), rolling({ durationMs: 500 })]);
    confirmReset(log);
    deliver(diceFrame([rolling({ durationMs: 500 })]));

    // When
    advance(1999);

    // Then
    expect(within(log).getByRole('status')).toHaveTextContent(LOG_CLEARED);
  });
});

describe('「自分」に絞っている時の知らせ', () => {
  it('Given 「自分」でリセットが通った / When ほかの人の振りだけが出て時間が経つ / Then 知らせは消える', () => {
    // Given
    const log = openRoom([settled()]);
    fireEvent.click(button(log, LOG_SCOPE_MINE));
    confirmReset(log);
    deliver(diceFrame([]));
    deliver(diceFrame([settled({ id: 'r3', by: { id: 'p2', name: 'ゆう' } })]));

    // When
    advance(2000);

    // Then
    expect(log).not.toHaveTextContent(LOG_CLEARED);
  });
});

describe('確かめを開いている間に、消せなくなった時', () => {
  it.each([
    ['ほかの人がログを消す', () => deliver(diceFrame([]))],
    [
      '接続が切れる',
      () =>
        act(() => {
          latestSocket().drop();
        }),
    ],
  ])('Given 「リセットする」にフォーカス / When %s / Then フォーカスは「やめる」へ移る', (_, happen) => {
    // Given
    const log = openRoom([settled()]);
    fireEvent.click(button(log, LOG_CLEAR_BUTTON));
    button(log, LOG_CLEAR_YES).focus();

    // When
    happen();

    // Then
    expect(button(log, LOG_CLEAR_NO)).toHaveFocus();
  });

  it('Given ほかの場所にフォーカス / When ほかの人がログを消す / Then フォーカスは奪わない', () => {
    // Given
    const log = openRoom([settled()]);
    fireEvent.click(button(log, LOG_CLEAR_BUTTON));
    screen.getByRole('button', { name: CLOSE_BUTTON }).focus();

    // When
    deliver(diceFrame([]));

    // Then
    expect(screen.getByRole('button', { name: CLOSE_BUTTON })).toHaveFocus();
  });

  it('Given ほかの人が消した後の確かめ / When 「やめる」 / Then 押せない「リセット」でなく、選んでいる側の切り替えにフォーカスが移る', () => {
    // Given
    const log = openRoom([settled()]);
    fireEvent.click(button(log, LOG_CLEAR_BUTTON));
    deliver(diceFrame([]));

    // When
    fireEvent.click(button(log, LOG_CLEAR_NO));

    // Then
    expect(button(log, LOG_SCOPE_ALL)).toHaveFocus();
  });
});

describe('リセットの後の盤とログ', () => {
  it('Given 当たりの振りのカットインが出ている / When リセットした記録が届く / Then カットインは消える', () => {
    // Given
    const allMax = {
      dice: [
        { sides: 6 as const, color: 'ruby' as const, value: 6 },
        { sides: 6 as const, color: 'ruby' as const, value: 6 },
      ],
      total: 13,
    };
    openRoom([rollView(allMax)]);
    advance(1000);
    if (!document.body.textContent?.includes(CUTIN_ALL_MAX)) throw new Error('前提の構築に失敗した: カットインが出ていない');

    // When
    deliver(diceFrame([]));
    advance(CUTIN_DURATION_MS / 2);

    // Then
    expect(document.querySelector('.ui-cutin')).toBeNull();
  });

  it('Given 転がっている振りがある / When リセットの記録が届き、止まる / Then 転がっていた振りだけが出て、件数は 1', () => {
    // Given
    const log = openRoom([settled(), rolling()]);
    confirmReset(log);
    deliver(diceFrame([rolling()]));

    // When
    advance(1000);

    // Then
    const items = within(screen.getByRole('region', { name: LOG_HEADING })).getAllByRole('listitem', { name: /2D6/ });
    expect(items.map((item) => item.getAttribute('data-roll'))).toEqual(['r2']);
    expect(screen.getByRole('button', { name: logTabLabel(1), hidden: true })).toBeInTheDocument();
  });
});
