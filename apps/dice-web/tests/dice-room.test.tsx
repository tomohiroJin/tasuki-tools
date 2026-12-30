import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveResumeIdentity } from '@tasuki/sync-client';
import { CUTIN_DURATION_MS } from '@tasuki/web-kit/room';
import type { RollView } from '@tasuki/dice-core';
import { App } from '../src/App';
import { CLOSE_BUTTON } from '../src/copy';
import { NOTATION_LABEL, RAIL_LABEL, ROLL_BUTTON, SECRET_LABEL, patternRollLabel } from '../src/copy-input';
import {
  CUTIN_ALL_MAX,
  LAST_LABEL,
  LOG_HEADING,
  PENDING_VALUE,
  REVEAL_BUTTON,
  REVEAL_CONFIRM_YES,
  STAGE_LABEL,
  TOTAL_LABEL,
} from '../src/copy-result';
import { TRAY_LINGER_MS } from '../src/result/tray-plan';
import { redirectTo } from '../src/router';
import { JOINED, RESUME, ROSTER_FRAME, ScriptedWebSocket, diceFrame, hiddenRoll, latestSocket, openLog, rollView } from './support/dice-states';

vi.mock('../src/router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/router')>()),
  redirectTo: vi.fn(),
}));

beforeEach(() => {
  ScriptedWebSocket.instances = [];
  vi.stubGlobal('WebSocket', ScriptedWebSocket);
  localStorage.clear();
  window.history.replaceState(null, '', '/dice/?room=R1');
  // 偽の時計。画面の時計（performance.now とタイマー）だけを進める
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance'] });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function renderRoom(rolls: RollView[] | null): void {
  saveResumeIdentity(RESUME);
  render(<App />);
  act(() => {
    latestSocket().open();
    if (rolls === null) return;
    latestSocket().deliver(JOINED);
    latestSocket().deliver(ROSTER_FRAME);
    latestSocket().deliver(diceFrame(rolls));
  });
}

/** 開いているログの行の「みんなに見せる」（直前の札にも同じ操作があるので、ログの中で取る） */
const logRevealButton = (): HTMLElement => within(screen.getByRole('region', { name: LOG_HEADING })).getByRole('button', { name: REVEAL_BUTTON });

const advance = (ms: number): void => {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
};

/**
 * @requirements #725 設計 §4.3〜4.6（ルームの画面。経過は受け取った時刻から画面の時計で進める）
 */
describe('ダイスのルーム', () => {
  it('Given 参加の途中 / When 見る / Then 式の入力はまだ無い', () => {
    renderRoom(null);
    expect(screen.queryByLabelText(NOTATION_LABEL)).not.toBeInTheDocument();
  });

  it('Given 振りが無い / When 参加する / Then 入力と「振る」が出る', () => {
    renderRoom([]);
    expect(screen.getByLabelText(NOTATION_LABEL)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: ROLL_BUTTON })).toBeEnabled();
  });

  it('Given 参加した / When DOM の順を見る / Then 盤 → 手元の 2 区画が段組みの直下の子で（持ち帰りの帯は段組みの外）、手元は 直前の札 → 式の順（広い幅の置き場は CSS だけで決め、読み上げと Tab の順は変えない）', () => {
    renderRoom([]);
    const workspace = document.querySelector('.dice-workspace');
    expect(workspace).not.toBeNull();
    const children = [...(workspace?.children ?? [])];
    const stage = screen.getByRole('region', { name: STAGE_LABEL }).closest('.dice-stage-area');
    const rail = screen.getByRole('region', { name: RAIL_LABEL });
    // 持ち帰りの帯（#766）は段組み（`.dice-screen`）の後ろ（main の中）なので、段組みの子は盤と手元の 2 つ
    expect(children).toEqual([stage, rail]);
    const form = screen.getByLabelText(NOTATION_LABEL).closest('form');
    expect(rail).toContainElement(form);
    // Tab で辿る順: 盤 → 直前の札 → 式の欄 → 「振る」
    const position = (a: Node, b: Node): boolean => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    expect(position(screen.getByRole('region', { name: STAGE_LABEL }), screen.getByRole('group', { name: LAST_LABEL }))).toBe(true);
    expect(position(screen.getByRole('group', { name: LAST_LABEL }), screen.getByLabelText(NOTATION_LABEL))).toBe(true);
    expect(position(screen.getByLabelText(NOTATION_LABEL), screen.getByRole('button', { name: ROLL_BUTTON }))).toBe(true);
  });

  it('Given 参加した / When 開く前を見る / Then ログの領域は DOM に無く、「ログ N」で開くと出る', () => {
    renderRoom([rollView({ elapsedMs: 1000 })]);
    expect(screen.queryByRole('region', { name: LOG_HEADING })).not.toBeInTheDocument();
    expect(openLog()).toBeInTheDocument();
  });

  it('Given 式を打つ / When 振る / Then dice.roll を項・修正値・secret つきで送る', () => {
    renderRoom([]);
    fireEvent.change(screen.getByLabelText(NOTATION_LABEL), { target: { value: '2d6+3' } });
    fireEvent.click(screen.getByLabelText(SECRET_LABEL));
    fireEvent.click(screen.getByRole('button', { name: ROLL_BUTTON }));
    const sent = latestSocket().sentJson().filter((m) => m.command === 'dice.roll');
    expect(sent).toEqual([{ command: 'dice.roll', terms: [{ count: 2, sides: 6, color: 'auto' }], modifier: 3, secret: true }]);
  });

  it.each([
    [1500, { power: 'strong' }],
    [300, { power: 'soft' }],
    [900, {}],
  ])('Given 「振る」を %d ms 長押し / When 離す / Then dice.roll に載る強さは %o（ふつうは載せない）', (ms, extra) => {
    // Given
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance'] });
    renderRoom([]);
    fireEvent.change(screen.getByLabelText(NOTATION_LABEL), { target: { value: '1d6' } });
    const button = screen.getByRole('button', { name: ROLL_BUTTON });
    vi.spyOn(button, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, right: 100, bottom: 40 } as DOMRect);
    const pointer = { button: 0, isPrimary: true, pointerId: 1, clientX: 10, clientY: 10 };

    // When
    fireEvent.pointerDown(button, pointer);
    advance(ms);
    fireEvent.pointerUp(button, pointer);

    // Then
    const sent = latestSocket().sentJson().filter((m) => m.command === 'dice.roll');
    expect(sent).toStrictEqual([{ command: 'dice.roll', terms: [{ count: 1, sides: 6, color: 'auto' }], modifier: 0, secret: false, ...extra }]);
  });

  it('Given 転がっている振りを受けた / When 時計が進む / Then ログの行は止まるまで出ず、止まると行と合計が出る', () => {
    renderRoom([rollView({ elapsedMs: 0 })]);
    openLog();
    const log = screen.getByRole('region', { name: LOG_HEADING });
    expect(within(log).queryByRole('listitem', { name: /あや/ })).not.toBeInTheDocument();
    advance(500);
    expect(within(log).queryByRole('listitem', { name: /あや/ })).not.toBeInTheDocument();
    advance(499);
    expect(log).not.toHaveTextContent(TOTAL_LABEL);
    expect(within(log).queryByRole('listitem', { name: /あや/ })).not.toBeInTheDocument();
    advance(1);
    expect(within(log).getByRole('listitem', { name: /あや/ })).toHaveTextContent(`${TOTAL_LABEL} 8`);
  });

  it('Given 押した直後 / When 返事が来ない間 / Then 「振る」は押せず、自分の振りの dice フレームで戻る', () => {
    renderRoom([]);
    fireEvent.change(screen.getByLabelText(NOTATION_LABEL), { target: { value: '1d6' } });
    fireEvent.click(screen.getByRole('button', { name: ROLL_BUTTON }));
    expect(screen.getByRole('button', { name: ROLL_BUTTON })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: ROLL_BUTTON }));
    expect(latestSocket().sentJson().filter((m) => m.command === 'dice.roll')).toHaveLength(1);
    act(() => {
      latestSocket().deliver(diceFrame([rollView({ elapsedMs: 1000 })]));
    });
    expect(screen.getByRole('button', { name: ROLL_BUTTON })).toBeEnabled();
  });

  it('Given 札を押した直後 / When 返事が来ない間に別の札を押す / Then dice.roll は 1 回だけで、式も置き換わらない', () => {
    // Given
    renderRoom([]);
    fireEvent.click(screen.getByRole('button', { name: patternRollLabel('2D6') }));
    // When
    fireEvent.click(screen.getByRole('button', { name: patternRollLabel('1D20') }));
    // Then
    const sent = latestSocket().sentJson().filter((m) => m.command === 'dice.roll');
    expect(sent).toEqual([{ command: 'dice.roll', terms: [{ count: 2, sides: 6, color: 'auto' }], modifier: 0, secret: false }]);
    expect(screen.getByLabelText(NOTATION_LABEL)).toHaveValue('2D6');
  });

  it('Given 押した直後 / When エラーフレームが届く / Then 「振る」は押せる状態に戻る', () => {
    renderRoom([]);
    fireEvent.change(screen.getByLabelText(NOTATION_LABEL), { target: { value: '1d6' } });
    fireEvent.click(screen.getByRole('button', { name: ROLL_BUTTON }));
    expect(screen.getByRole('button', { name: ROLL_BUTTON })).toBeDisabled();
    act(() => {
      latestSocket().deliver({ type: 'error', code: 'RATE_LIMITED', message: 'しばらく待ってから操作してください' });
    });
    expect(screen.getByRole('button', { name: ROLL_BUTTON })).toBeEnabled();
  });

  it('Given 押した直後 / When 返事が来ないまま切れて入り直す / Then 押せないまま固まらない', () => {
    renderRoom([]);
    fireEvent.change(screen.getByLabelText(NOTATION_LABEL), { target: { value: '1d6' } });
    fireEvent.click(screen.getByRole('button', { name: ROLL_BUTTON }));
    act(() => {
      latestSocket().drop();
    });
    expect(screen.getByRole('button', { name: ROLL_BUTTON })).toBeDisabled();
    act(() => {
      latestSocket().deliver(JOINED);
    });
    expect(screen.getByRole('button', { name: ROLL_BUTTON })).toBeEnabled();
  });

  it('Given 他人の伏せた振りに値と合計が誤って載っている / When 受ける / Then ログにも盤にも出ない', () => {
    const leaked = hiddenRoll({
      elapsedMs: 800,
      dice: [{ sides: 20, color: 'ruby', value: 17 }],
      total: 17,
    });
    renderRoom([leaked]);
    openLog();
    expect(screen.getByRole('region', { name: LOG_HEADING })).not.toHaveTextContent('17');
    expect(screen.getByRole('group', { name: /ゆう/ })).not.toHaveTextContent('17');
    expect(screen.getByRole('group', { name: /ゆう/ })).toHaveTextContent('？');
  });

  it('Given 他人の伏せた未公開の振りが盤に残っている / When 公開のフレーム（revealed・値つき）を受ける / Then 盤の札にもログの行にも出目が出る', () => {
    // Given
    renderRoom([hiddenRoll({ elapsedMs: 800 })]);
    openLog();
    expect(screen.getByRole('group', { name: /ゆう/ })).toHaveTextContent('？');

    // When
    act(() => {
      latestSocket().deliver(
        diceFrame([hiddenRoll({ elapsedMs: 800, revealed: true, dice: [{ sides: 20, color: 'ruby', value: 17 }], total: 17 })]),
      );
    });

    // Then
    expect(screen.getByRole('group', { name: /ゆう/ })).toHaveTextContent('17');
    expect(screen.getByRole('group', { name: /ゆう/ })).not.toHaveTextContent('？');
    expect(screen.getByRole('region', { name: LOG_HEADING })).toHaveTextContent(`${TOTAL_LABEL} 17`);
  });

  it('Given 転がっている振りを受けた / When 時計が進む / Then 盤の札は待ちの表示から、止まると数字になる', () => {
    renderRoom([rollView({ elapsedMs: 0 })]);
    const stage = screen.getByRole('group', { name: /あや/ });
    expect(stage).toHaveTextContent(PENDING_VALUE);
    advance(1000);
    expect(screen.getByRole('group', { name: /あや/ })).not.toHaveTextContent(PENDING_VALUE);
    expect(screen.getByRole('group', { name: /あや/ })).toHaveTextContent('4');
  });

  it('Given 自分の振りが転がっている / When 止まる / Then 「振る」は止まるまで押せず、止まると押せる', () => {
    renderRoom([rollView({ elapsedMs: 0 })]);
    expect(screen.getByRole('button', { name: ROLL_BUTTON })).toBeDisabled();
    advance(1000);
    expect(screen.getByRole('button', { name: ROLL_BUTTON })).toBeEnabled();
  });

  it('Given 他人の振りが転がっている / When 見る / Then 自分の「振る」は押せる', () => {
    renderRoom([rollView({ id: 'r9', by: { id: 'p2', name: 'ゆう' }, elapsedMs: 0 })]);
    expect(screen.getByRole('button', { name: ROLL_BUTTON })).toBeEnabled();
  });

  it('Given 動きを減らす設定 / When 転がっている振りを受ける / Then 直後からログに合計が出る', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: true,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    renderRoom([rollView({ elapsedMs: 0 })]);
    openLog();
    expect(screen.getByRole('region', { name: LOG_HEADING })).toHaveTextContent(`${TOTAL_LABEL} 8`);
    expect(screen.getByRole('group', { name: /あや/ })).not.toHaveTextContent(PENDING_VALUE);
  });

  it('Given 他人の伏せた振り / When 止まる時計まで進める / Then 合計も出目も出ない', () => {
    renderRoom([hiddenRoll({ elapsedMs: 0 })]);
    openLog();
    advance(5000);
    const log = screen.getByRole('region', { name: LOG_HEADING });
    expect(log).not.toHaveTextContent(TOTAL_LABEL);
    expect(log).toHaveTextContent('1D20');
    expect(screen.getByRole('group', { name: /ゆう/ })).toHaveTextContent('？');
  });

  it('Given 2 人が転がっている / When 見る / Then 盤は 2 つで pair、あやは slot 0・ゆうは slot 1', () => {
    renderRoom([rollView({ id: 'a', elapsedMs: 0 }), rollView({ id: 'b', by: { id: 'p2', name: 'ゆう' }, elapsedMs: 0 })]);
    expect(screen.getByRole('region', { name: STAGE_LABEL })).toHaveAttribute('data-layout', 'pair');
    expect(screen.getByRole('group', { name: /あや/ })).toHaveAttribute('data-slot', '0');
    expect(screen.getByRole('group', { name: /ゆう/ })).toHaveAttribute('data-slot', '1');
  });

  it('Given 2 人が転がっている・幅が 40rem 未満 / When 見る / Then 盤は新しい方の 1 つだけ', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === '(width < 40rem)',
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    renderRoom([rollView({ id: 'a', elapsedMs: 0 }), rollView({ id: 'b', by: { id: 'p2', name: 'ゆう' }, elapsedMs: 0 })]);
    expect(screen.getByRole('region', { name: STAGE_LABEL })).toHaveAttribute('data-layout', 'single');
    expect(screen.queryByRole('group', { name: /あや/ })).not.toBeInTheDocument();
    expect(screen.getByRole('group', { name: /ゆう/ })).toHaveAttribute('data-slot', '0');
  });

  it('Given 止まった盤 / When TRAY_LINGER_MS 過ぎる / Then 別の人の盤が残っていなければ最新の 1 件が single で残り続ける', () => {
    renderRoom([rollView({ id: 'a', elapsedMs: 0 }), rollView({ id: 'b', by: { id: 'p2', name: 'ゆう' }, elapsedMs: 0 })]);
    expect(screen.getByRole('region', { name: STAGE_LABEL })).toHaveAttribute('data-layout', 'pair');
    advance(1000); // 止まったところ。止まって間もない盤は閉じない
    expect(screen.getByRole('region', { name: STAGE_LABEL })).toHaveAttribute('data-layout', 'pair');
    advance(TRAY_LINGER_MS);
    expect(screen.getByRole('region', { name: STAGE_LABEL })).toHaveAttribute('data-layout', 'single');
    expect(within(screen.getByRole('region', { name: STAGE_LABEL })).getAllByRole('group')).toHaveLength(1);
    expect(screen.getByRole('group', { name: /ゆう/ })).toHaveAttribute('data-slot', '0');
  });

  it('Given サーバーの失敗（振りすぎ・転がっている間） / When 届く / Then 文言を画面に出し、閉じられる', () => {
    renderRoom([]);
    act(() => {
      latestSocket().deliver({ type: 'error', code: 'RATE_LIMITED', message: 'しばらく待ってから操作してください' });
    });
    expect(screen.getByRole('alert')).toHaveTextContent('しばらく待ってから操作してください');
    fireEvent.click(screen.getByRole('button', { name: CLOSE_BUTTON }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('Given 自分の伏せた未公開の止まった振り / When 見せる→見せる / Then dice.reveal を送り、返事が来るまで押せない', () => {
    renderRoom([rollView({ secret: true, revealed: false, elapsedMs: 1000 })]);
    openLog();
    fireEvent.click(logRevealButton());
    fireEvent.click(screen.getByRole('button', { name: REVEAL_CONFIRM_YES }));
    expect(latestSocket().sentJson().filter((m) => m.command === 'dice.reveal')).toEqual([{ command: 'dice.reveal', rollId: 'r1' }]);
    expect(logRevealButton()).toBeDisabled();
    act(() => {
      latestSocket().deliver(diceFrame([rollView({ secret: true, revealed: true, elapsedMs: 1000 })]));
    });
    expect(screen.queryByRole('button', { name: REVEAL_BUTTON })).not.toBeInTheDocument();
    expect(screen.getAllByRole('listitem', { name: /あや/ })).toHaveLength(1);
  });

  it('Given 公開をサーバーが拒む / When 失敗のフレームが届く / Then 文言を出し、「みんなに見せる」を押し直せる', () => {
    renderRoom([rollView({ secret: true, revealed: false, elapsedMs: 1000 })]);
    openLog();
    fireEvent.click(logRevealButton());
    fireEvent.click(screen.getByRole('button', { name: REVEAL_CONFIRM_YES }));
    act(() => {
      latestSocket().deliver({ type: 'error', code: 'DICE_STILL_ROLLING', message: 'まだ転がっています' });
    });
    expect(screen.getByRole('alert')).toHaveTextContent('まだ転がっています');
    expect(logRevealButton()).toBeEnabled();
  });

  it('Given 動きを減らす設定で自分の伏せた振りが転がっている / When 時計が止まる時刻まで進む / Then 止まるまでは「みんなに見せる」が無く、止まると出る', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: true,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    renderRoom([rollView({ secret: true, revealed: false, elapsedMs: 0 })]);
    openLog();
    expect(screen.getByRole('listitem', { name: /あや/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: REVEAL_BUTTON })).not.toBeInTheDocument();
    advance(1000);
    expect(logRevealButton()).toBeInTheDocument();
  });

  it('Given 切断中 / When 自分の伏せた止まった振りを見る / Then 「みんなに見せる」は押せない', () => {
    renderRoom([rollView({ secret: true, revealed: false, elapsedMs: 1000 })]);
    openLog();
    act(() => {
      latestSocket().drop();
    });
    expect(logRevealButton()).toBeDisabled();
  });

  it('Given ログ / When 見る / Then 名前がちょうど「ログ」の region は 1 つ（e2e の logRegion が 1 つに当たる）', () => {
    renderRoom([rollView({ elapsedMs: 1000 })]);
    openLog();
    expect(screen.getAllByRole('region', { name: LOG_HEADING })).toHaveLength(1);
  });

  it('Given ルームのコードの無い URL / When 開く / Then 玄関へ送り返す', () => {
    window.history.replaceState(null, '', '/dice/');
    render(<App />);
    expect(redirectTo).toHaveBeenCalledWith('/');
  });
});

/**
 * @requirements #725 設計 §12.6（カットイン。当たった振りが止まったときだけ・1 度だけ・伏せた振りには出さない）
 */
describe('ダイスのルームのカットイン', () => {
  const dice = (values: number[]) => values.map((value) => ({ sides: 6 as const, color: 'ruby' as const, value }));
  const sixes = (over: Partial<RollView> = {}): RollView =>
    rollView({ id: 's', expr: '2D6', dice: dice([6, 6]), modifier: 0, total: 12, ...over });
  const plain = (over: Partial<RollView> = {}): RollView =>
    rollView({ id: 'p', expr: '2D6', dice: dice([2, 5]), modifier: 0, total: 7, ...over });
  const layer = (): Element | null => document.body.querySelector('.ui-cutin');
  // 合図が決まった描画の後で `CutIn` が張る setTimeout（待ち 0）まで、続けて進める
  const advance = (ms: number): void => {
    act(() => {
      vi.advanceTimersByTime(ms);
    });
    act(() => {
      vi.advanceTimersByTime(1);
    });
  };

  beforeEach(() => {
    // `CutIn` は層を出す・消すのに setTimeout を使うので、この場面だけ setTimeout も偽の時計に乗せる
    vi.useRealTimers();
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'performance'] });
  });

  it('Given 転がっている 2D6 の 6・6 を受けた / When 時計が止まる時刻まで進む / Then 層に「全部最大」と名前が出て、転がっている間は出ない', () => {
    renderRoom([sixes({ elapsedMs: 0 })]);
    advance(500);
    expect(layer()).toBeNull();
    advance(500);
    expect(layer()).not.toBeNull();
    expect(layer()).toHaveTextContent(CUTIN_ALL_MAX);
    expect(layer()).toHaveTextContent('あや');
    expect(layer()).toHaveAttribute('aria-hidden', 'true');
  });

  it('Given 当たった振りの層が出ている / When 当たらない振りが止まる / Then 層は消えない（CUTIN_DURATION_MS が過ぎるまで残る）', () => {
    renderRoom([sixes({ elapsedMs: 0 }), plain({ by: { id: 'p2', name: 'ゆう' }, durationMs: 1500, elapsedMs: 0 })]);
    advance(1000);
    expect(layer()).toHaveTextContent(CUTIN_ALL_MAX);
    advance(500);
    expect(layer()).toHaveTextContent(CUTIN_ALL_MAX);
    advance(CUTIN_DURATION_MS);
    expect(layer()).toBeNull();
  });

  it('Given 当たった振りに出した後 / When 同じフレームを受け直す / Then 層を出し直さない', () => {
    renderRoom([sixes({ elapsedMs: 0 })]);
    advance(1000);
    advance(CUTIN_DURATION_MS);
    expect(layer()).toBeNull();
    act(() => {
      latestSocket().deliver(diceFrame([sixes({ elapsedMs: 1000 })]));
    });
    advance(100);
    expect(layer()).toBeNull();
  });

  it('Given 最初のフレームで既に止まっている当たりの振り / When 見る / Then 層は出ない', () => {
    renderRoom([sixes({ elapsedMs: 1000 })]);
    advance(100);
    expect(layer()).toBeNull();
  });

  it('Given 自分の伏せた 2D6 の 6・6 / When 止まる・公開される / Then 層は出ない', () => {
    renderRoom([sixes({ secret: true, revealed: false, elapsedMs: 0 })]);
    advance(1000);
    expect(layer()).toBeNull();
    act(() => {
      latestSocket().deliver(diceFrame([sixes({ secret: true, revealed: true, elapsedMs: 1000 })]));
    });
    advance(100);
    expect(layer()).toBeNull();
  });

  it('Given 他人の伏せた振りに値が誤って載っている / When 止まる / Then 層は出ない', () => {
    renderRoom([sixes({ by: { id: 'p2', name: 'ゆう' }, secret: true, revealed: false, elapsedMs: 0 })]);
    advance(1000);
    expect(layer()).toBeNull();
    expect(document.body.innerHTML).not.toContain(CUTIN_ALL_MAX);
  });

  it('Given 先に振った 10D6 と後から振った 2D6 がどちらも当たる / When 同じ描画で止まる / Then 後に止まる 10D6 の層', () => {
    const big = rollView({
      id: 'big',
      expr: '10D6',
      dice: dice(Array(10).fill(6)),
      modifier: 0,
      total: 60,
      by: { id: 'p2', name: 'ゆう' },
      durationMs: 1800,
      elapsedMs: 0,
    });
    renderRoom([big, sixes({ durationMs: 1000, elapsedMs: 0 })]);
    advance(1800);
    expect(layer()).toHaveTextContent('ゆう');
  });

  it('Given 名前が HTML の形 / When 層が出る / Then 文字のまま出て、要素にならない', () => {
    renderRoom([sixes({ by: { id: 'p1', name: '<b>あや</b>' }, elapsedMs: 0 })]);
    advance(1000);
    expect(layer()?.querySelector('b')).toBeNull();
    expect(layer()).toHaveTextContent('<b>あや</b>');
  });

  it('Given 動きを減らす設定 / When 当たった振りが止まる / Then 層は出ず、ログの行の印が代わり', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: true,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    renderRoom([sixes({ elapsedMs: 0 })]);
    openLog();
    advance(1000);
    expect(layer()).toBeNull();
    expect(screen.getByRole('listitem', { name: /あや/ })).toHaveTextContent(CUTIN_ALL_MAX);
  });
});

// #638: 名乗り・合言葉は玄関に 1 つだけある。通ったあとに玄関が元の道具へ戻すので、どの道具から来たかを運ぶ
describe('玄関へ送るとき', () => {
  it('Given 復帰の組が無い / When 開く / Then 繋がずに、元の道具を運んで玄関のそのルームへ送る', () => {
    render(<App />);
    expect(ScriptedWebSocket.instances).toHaveLength(0);
    expect(redirectTo).toHaveBeenCalledWith('/?room=R1&from=dice');
  });
});
