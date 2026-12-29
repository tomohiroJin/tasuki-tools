/**
 * 「振る」の長押しで転がりの強さを選ぶ（#900）。時計は偽物で進める。
 * jsdom はボタンの大きさを持たないので、押した位置の判定に使う箱は差し替える（実画面の判定は E2E）。
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DiceRail } from '../src/components/DiceRail';
import { HOLD_HINT, HOLD_POWER_LABELS, NOTATION_LABEL, ROLL_BUTTON } from '../src/copy-input';

const INSIDE = { clientX: 50, clientY: 20 };
const OUTSIDE = { clientX: 50, clientY: 200 };
const PRIMARY = { button: 0, isPrimary: true, pointerId: 1, ...INSIDE };
const SPEC = { terms: [{ count: 1, sides: 6, color: 'auto' }], modifier: 0 };

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function setup(over: { reducedMotion?: boolean; notation?: string } = {}) {
  const onRoll = vi.fn();
  const props = {
    rolling: false,
    onRoll,
    rolls: [],
    you: 'p1',
    sinceReceivedMs: 0,
    reducedMotion: over.reducedMotion ?? false,
    canReveal: true,
    onReveal: vi.fn(),
    onQualitySlot: vi.fn(),
  };
  const view = render(<DiceRail {...props} canOperate />);
  const input = screen.getByLabelText(NOTATION_LABEL);
  fireEvent.change(input, { target: { value: over.notation ?? '1D6' } });
  const button = screen.getByRole('button', { name: ROLL_BUTTON });
  vi.spyOn(button, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, right: 100, bottom: 40 } as DOMRect);
  const connect = (canOperate: boolean): void => view.rerender(<DiceRail {...props} canOperate={canOperate} />);
  const reduceMotion = (): void => view.rerender(<DiceRail {...props} canOperate reducedMotion />);
  return { onRoll, button, view, connect, reduceMotion };
}

const wait = (ms: number): void => {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
};
const badge = (): Element | null => document.querySelector('.dice-hold');
/** 離す。ボタンの中で離したときはブラウザが `click` も出す */
const releaseInside = (button: HTMLElement): void => {
  fireEvent.pointerUp(button, PRIMARY);
  fireEvent.click(button, { detail: 1 });
};

describe('短く押す', () => {
  it('Given 300ms 未満 / When 離す / Then 強さを付けずに 1 回だけ振る', () => {
    const { onRoll, button } = setup();
    fireEvent.pointerDown(button, PRIMARY);
    wait(299);
    expect(badge()).toBeNull();
    releaseInside(button);
    expect(onRoll.mock.calls).toEqual([[SPEC, false]]);
  });

  it('Given Space を短く押す / When 離す / Then 強さを付けずに 1 回だけ振る', () => {
    const { onRoll, button } = setup();
    fireEvent.keyDown(button, { key: ' ' });
    wait(100);
    fireEvent.keyUp(button, { key: ' ' });
    fireEvent.click(button, { detail: 0 });
    expect(onRoll.mock.calls).toEqual([[SPEC, false]]);
  });
});

describe('押し続ける', () => {
  it('Given 押したまま / When 時間が経つ / Then 札と読み上げの段が 弱 → ふつう → 強 と進み、強のまま', () => {
    const { button } = setup();
    fireEvent.pointerDown(button, PRIMARY);
    const live = document.querySelector('[aria-live="polite"].dice-hold-live')!;
    expect(live).toHaveTextContent('');
    for (const [ms, label, filled] of [[300, HOLD_POWER_LABELS.soft, 1], [600, HOLD_POWER_LABELS.normal, 2], [600, HOLD_POWER_LABELS.strong, 3], [5000, HOLD_POWER_LABELS.strong, 3]] as const) {
      wait(ms);
      expect(badge()).toHaveTextContent(label);
      expect(badge()!.querySelectorAll('.dice-hold-step[data-filled="true"]')).toHaveLength(filled);
      expect(badge()!.querySelectorAll('.dice-hold-step')).toHaveLength(3);
      expect(live).toHaveTextContent(label);
    }
  });

  it.each([
    [300, 'soft'],
    [900, 'normal'],
    [1500, 'strong'],
  ] as const)('Given %d ms 押した / When 中で離す / Then %s で 1 回だけ振り、後から出る click は捨てる', (ms, power) => {
    const { onRoll, button } = setup();
    fireEvent.pointerDown(button, PRIMARY);
    wait(ms);
    releaseInside(button);
    expect(onRoll.mock.calls).toEqual([[SPEC, false, power]]);
    expect(badge()).toBeNull();
  });

  it('Given 長押し / When click が出ない端末で離し、次に欄の Enter / Then 長押しの分と、ふつうの 1 回', () => {
    const { onRoll, button } = setup();
    fireEvent.pointerDown(button, PRIMARY);
    wait(1500);
    fireEvent.pointerUp(button, PRIMARY);
    fireEvent.click(button, { detail: 0 });
    expect(onRoll.mock.calls).toEqual([[SPEC, false, 'strong'], [SPEC, false]]);
  });

  // 実物では、振った直後にボタンが無効になって `click` が出ない。捨て残しが次の操作を消さないことを見る
  it('Given 長押しの後に click が出なかった / When 短く押す / Then その 1 回も振る', () => {
    const { onRoll, button } = setup();
    fireEvent.pointerDown(button, PRIMARY);
    wait(1500);
    fireEvent.pointerUp(button, PRIMARY);
    fireEvent.pointerDown(button, PRIMARY);
    releaseInside(button);
    expect(onRoll.mock.calls).toEqual([[SPEC, false, 'strong'], [SPEC, false]]);
  });

  it('Given 長押しの後に click が出ず、動きを減らす設定になった / When 短く押す / Then その 1 回も振る', () => {
    const { onRoll, button, reduceMotion } = setup();
    fireEvent.pointerDown(button, PRIMARY);
    wait(1500);
    fireEvent.pointerUp(button, PRIMARY);
    reduceMotion();
    fireEvent.pointerDown(button, PRIMARY);
    releaseInside(button);
    expect(onRoll.mock.calls).toEqual([[SPEC, false, 'strong'], [SPEC, false]]);
  });

  it('Given Space の長押しの後に click が出なかった / When 欄の Enter / Then その 1 回も振る', () => {
    const { onRoll, button } = setup();
    fireEvent.keyDown(button, { key: ' ' });
    wait(1500);
    fireEvent.keyUp(button, { key: ' ' });
    wait(0);
    fireEvent.click(button, { detail: 0 });
    expect(onRoll.mock.calls).toEqual([[SPEC, false, 'strong'], [SPEC, false]]);
  });

  it('Given Space を押し続ける / When 離す / Then その強さで 1 回だけ振る（押しっぱなしの繰り返しは数えない）', () => {
    const { onRoll, button } = setup();
    fireEvent.keyDown(button, { key: ' ' });
    wait(1000);
    fireEvent.keyDown(button, { key: ' ', repeat: true });
    wait(500);
    fireEvent.keyUp(button, { key: ' ' });
    fireEvent.click(button, { detail: 0 });
    expect(onRoll.mock.calls).toEqual([[SPEC, false, 'strong']]);
    // 次の Enter は捨てない
    wait(0);
    fireEvent.click(button, { detail: 0 });
    expect(onRoll).toHaveBeenCalledTimes(2);
  });

  it('Given 式が誤り / When 長押しで離す / Then 短押しと同じ知らせを出し、送らない', () => {
    const { onRoll, button } = setup({ notation: 'abc' });
    const notice = (): string => document.querySelector('.dice-notice')?.textContent ?? '';
    expect(notice()).toBe('');
    fireEvent.pointerDown(button, PRIMARY);
    wait(1500);
    releaseInside(button);
    expect(onRoll).not.toHaveBeenCalled();
    expect(notice()).not.toBe('');
  });
});

describe('振らないとき', () => {
  const cancels: readonly (readonly [string, (button: HTMLElement) => void])[] = [
    ['Escape', () => fireEvent.keyDown(window, { key: 'Escape' })],
    ['フォーカスが外れる', (button) => fireEvent.blur(button)],
    ['ウィンドウが裏へ回る', () => fireEvent.blur(window)],
    [
      'タブが裏へ回る',
      () => {
        vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
        fireEvent(document, new Event('visibilitychange'));
      },
    ],
  ];

  it.each(cancels)('Given 長押しの途中 / When %s / Then たまりが消え、中で離しても振らない', (_label, cancel) => {
    const { onRoll, button } = setup();
    fireEvent.pointerDown(button, PRIMARY);
    wait(1000);
    act(() => cancel(button));
    expect(badge()).toBeNull();
    wait(1000);
    expect(badge()).toBeNull();
    releaseInside(button);
    expect(onRoll).not.toHaveBeenCalled();
  });

  it('Given 300ms 前に Escape / When 中で離す / Then 振らない', () => {
    const { onRoll, button } = setup();
    fireEvent.pointerDown(button, PRIMARY);
    fireEvent.keyDown(window, { key: 'Escape' });
    releaseInside(button);
    expect(onRoll).not.toHaveBeenCalled();
  });

  it('Given 取りやめた後 / When もう一度短く押す / Then 振る', () => {
    const { onRoll, button } = setup();
    fireEvent.pointerDown(button, PRIMARY);
    fireEvent.keyDown(window, { key: 'Escape' });
    releaseInside(button);
    fireEvent.pointerDown(button, PRIMARY);
    releaseInside(button);
    expect(onRoll).toHaveBeenCalledTimes(1);
  });

  it('Given 長押し / When 外へ外れて離す / Then 振らない（タッチは pointerup がボタンに届くので、位置で見る）', () => {
    const { onRoll, button } = setup();
    fireEvent.pointerDown(button, PRIMARY);
    wait(1500);
    fireEvent.pointerUp(button, { ...PRIMARY, ...OUTSIDE });
    expect(onRoll).not.toHaveBeenCalled();
    expect(badge()).toBeNull();
  });

  it('Given 長押し / When pointercancel / Then 振らない', () => {
    const { onRoll, button } = setup();
    fireEvent.pointerDown(button, PRIMARY);
    wait(1500);
    fireEvent.pointerCancel(button, PRIMARY);
    expect(badge()).toBeNull();
    fireEvent.pointerUp(button, PRIMARY);
    expect(onRoll).not.toHaveBeenCalled();
  });

  it('Given 長押しの途中で切断 / When つながり直してから離す / Then 振らない', () => {
    const { onRoll, button, connect } = setup();
    fireEvent.pointerDown(button, PRIMARY);
    wait(1500);
    connect(false);
    expect(badge()).toBeNull();
    connect(true);
    releaseInside(button);
    expect(onRoll).not.toHaveBeenCalled();
  });

  it.each([
    ['右ボタン', { button: 2 }],
    ['2 本目の指', { isPrimary: false, pointerId: 2 }],
  ])('Given %s / When 押し続ける / Then たまらない', (_label, over) => {
    const { onRoll, button } = setup();
    fireEvent.pointerDown(button, { ...PRIMARY, ...over });
    wait(1500);
    expect(badge()).toBeNull();
    fireEvent.pointerUp(button, { ...PRIMARY, ...over });
    expect(onRoll).not.toHaveBeenCalled();
  });

  it('Given 長押しの途中 / When 別の指を離す / Then 続く', () => {
    const { onRoll, button } = setup();
    fireEvent.pointerDown(button, PRIMARY);
    wait(1500);
    fireEvent.pointerUp(button, { ...PRIMARY, pointerId: 2 });
    expect(onRoll).not.toHaveBeenCalled();
    expect(badge()).not.toBeNull();
  });

  it('Given 長押しの途中 / When 画面が外れる / Then タイマーも受け口も残らない', () => {
    const { onRoll, button, view } = setup();
    fireEvent.pointerDown(button, PRIMARY);
    view.unmount();
    expect(vi.getTimerCount()).toBe(0);
    fireEvent.pointerUp(window, PRIMARY);
    expect(onRoll).not.toHaveBeenCalled();
  });
});

describe('ボタンの作り', () => {
  it('Given 画面 / When ボタンを見る / Then 名前は「振る」のまま、長押しできることを説明で伝え、長押しのメニューは出さない', () => {
    const { button } = setup();
    expect(button).toHaveAccessibleName(ROLL_BUTTON);
    expect(button).toHaveAccessibleDescription(HOLD_HINT);
    expect(fireEvent.contextMenu(button)).toBe(false);
  });

  it('Given 動きを減らす設定 / When 長押しして離す / Then 札は出ず、強さを付けずに振り、説明も無い', () => {
    const { onRoll, button } = setup({ reducedMotion: true });
    expect(button).not.toHaveAccessibleDescription();
    fireEvent.pointerDown(button, PRIMARY);
    wait(1500);
    expect(badge()).toBeNull();
    releaseInside(button);
    expect(onRoll.mock.calls).toEqual([[SPEC, false]]);
  });
});
