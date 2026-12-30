/**
 * 保存したパターンの札の長押しで転がりの強さを選ぶ（#907）。時計は偽物で進める。
 * jsdom は大きさを持たないので、札と段の札の箱は差し替える（実画面の判定は E2E）。
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DiceRail } from '../src/components/DiceRail';
import { HOLD_HINT, HOLD_POWER_LABELS, PATTERNS_HEADING, patternRollLabel } from '../src/copy-input';
import { DICE_PATTERNS_KEY } from '../src/storage/dice-patterns';

const INSIDE = { clientX: 50, clientY: 20 };
const PRIMARY = { button: 0, isPrimary: true, pointerId: 1, ...INSIDE };
/** 指の押下（`PRIMARY` は種類を持たない） */
const FINGER = { ...PRIMARY, pointerType: 'touch' };
const MOUSE = { ...PRIMARY, pointerType: 'mouse' };
const spec = (sides: number) => ({ terms: [{ count: 2, sides, color: 'auto' }], modifier: 0 });
const PATTERNS = [
  { id: 'a', name: '攻撃', spec: spec(6) },
  { id: 'b', name: '防御', spec: spec(8) },
];

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem(DICE_PATTERNS_KEY, JSON.stringify({ version: 1, items: PATTERNS }));
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function setup(over: { reducedMotion?: boolean; canOperate?: boolean } = {}) {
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
    onClear: vi.fn(),
    cleared: 0,
    onQualitySlot: vi.fn(),
  };
  const canOperate = over.canOperate ?? true;
  const view = render(<DiceRail {...props} canOperate={canOperate} />);
  const card = (name: string): HTMLElement => {
    const found = screen.getByRole('button', { name: new RegExp(`^${name} `) });
    vi.spyOn(found, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, right: 100, bottom: 44, width: 100, height: 44 } as DOMRect);
    return found;
  };
  const connect = (next: boolean): void => view.rerender(<DiceRail {...props} canOperate={next} />);
  return { onRoll, view, card, connect };
}

const wait = (ms: number): void => {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
};
const badge = (): HTMLElement | null => document.querySelector('.dice-hold');
const live = (): HTMLElement => {
  const found = document.querySelectorAll<HTMLElement>('.dice-pattern-live[aria-live="polite"]');
  if (found.length !== 1) throw new Error(`札の段を伝える live 領域が 1 つではない: ${found.length}`);
  return found[0]!;
};
const release = (target: HTMLElement, at = INSIDE): void => {
  fireEvent.pointerUp(target, { ...PRIMARY, ...at });
  fireEvent.click(target, { detail: 1 });
};
/** 指が動いた。止められたら false（ブラウザは列もページも送らない） */
const touchMove = (target: HTMLElement): boolean => fireEvent.touchMove(target, { cancelable: true });

describe('札を短く押す', () => {
  it('Given 300ms 未満 / When 離す / Then 強さを付けずに、その札の式で 1 回だけ振る', () => {
    // Given
    const { onRoll, card } = setup();
    const target = card('防御');

    // When
    fireEvent.pointerDown(target, PRIMARY);
    wait(299);
    const badgeWhileHeld = badge();
    release(target);

    // Then
    expect(badgeWhileHeld).toBeNull();
    expect(onRoll.mock.calls).toEqual([[spec(8), false, undefined, '防御']]);
  });

  it('Given 札にフォーカス / When Enter を長く押して離す / Then 段は出ず、強さを付けずに 1 回', () => {
    // Given
    const { onRoll, card } = setup();
    const target = card('攻撃');

    // When
    fireEvent.keyDown(target, { key: 'Enter' });
    fireEvent.click(target, { detail: 0 });
    wait(1500);
    const badgeWhileHeld = badge();
    fireEvent.keyUp(target, { key: 'Enter' });

    // Then
    expect(badgeWhileHeld).toBeNull();
    expect(onRoll.mock.calls).toEqual([[spec(6), false, undefined, '攻撃']]);
  });
});

describe('札を押し続ける', () => {
  it('Given 押したまま / When 時間が経つ / Then 段の札と 1 つの読み上げが 弱 → ふつう → 強 と進む', () => {
    // Given
    const { card } = setup();
    const region = live();

    // When
    fireEvent.pointerDown(card('攻撃'), PRIMARY);
    const atStart = region.textContent;
    const seen = [300, 600, 600].map((ms) => {
      wait(ms);
      return [badge()?.textContent, region.textContent];
    });

    // Then
    const { soft, normal, strong } = HOLD_POWER_LABELS;
    expect(atStart).toBe('');
    expect(seen).toEqual([[soft, soft], [normal, normal], [strong, strong]]);
  });

  it('Given 段が出た / When 置き場を見る / Then 一覧の外（body 直下）にあり、読み上げからは隠す', () => {
    // Given
    const { card } = setup();

    // When
    fireEvent.pointerDown(card('攻撃'), PRIMARY);
    wait(300);
    const float = badge()?.parentElement;

    // Then
    expect(float).toHaveClass('dice-hold-float');
    expect(float?.parentElement).toBe(document.body);
    expect(float).toHaveAttribute('aria-hidden', 'true');
  });

  it.each([
    [300, 'soft'],
    [900, 'normal'],
    [1500, 'strong'],
  ] as const)('Given %d ms 押した / When 中で離す / Then 押した札の式を %s で 1 回だけ振る', (ms, power) => {
    // Given
    const { onRoll, card } = setup();
    const target = card('防御');

    // When
    fireEvent.pointerDown(target, PRIMARY);
    wait(ms);
    release(target);

    // Then
    expect(onRoll.mock.calls).toEqual([[spec(8), false, power, '防御']]);
    expect(badge()).toBeNull();
    expect(live().textContent).toBe('');
  });

  it('Given 札を長押しで離した / When 別の札を短く押す / Then それぞれの式で 1 回ずつ', () => {
    // Given
    const { onRoll, card } = setup();
    const first = card('攻撃');
    const second = card('防御');
    fireEvent.pointerDown(first, PRIMARY);
    wait(1500);
    release(first);

    // When
    fireEvent.pointerDown(second, PRIMARY);
    release(second);

    // Then
    expect(onRoll.mock.calls).toEqual([[spec(6), false, 'strong', '攻撃'], [spec(8), false, undefined, '防御']]);
  });

  it('Given 長押し / When 外で離す / Then 振らない', () => {
    // Given
    const { onRoll, card } = setup();
    const target = card('攻撃');
    fireEvent.pointerDown(target, PRIMARY);
    wait(1500);

    // When
    release(target, { clientX: 50, clientY: 200 });

    // Then
    expect(onRoll).not.toHaveBeenCalled();
    expect(badge()).toBeNull();
  });

  it('Given 長押し / When 札の箱の中でも、手前に別のものが見える所で離す / Then 振らない（端で切れた札の隠れた部分）', () => {
    // Given
    const { onRoll, card } = setup();
    const target = card('攻撃');
    const covering = document.body.appendChild(document.createElement('div'));
    fireEvent.pointerDown(target, PRIMARY);
    wait(1500);
    vi.spyOn(document, 'elementFromPoint').mockReturnValue(covering);

    // When
    release(target);
    covering.remove();

    // Then
    expect(onRoll).not.toHaveBeenCalled();
    expect(badge()).toBeNull();
  });

  it('Given 長押し / When 札の中の字の上で離す / Then 振る', () => {
    // Given
    const { onRoll, card } = setup();
    const target = card('攻撃');
    fireEvent.pointerDown(target, PRIMARY);
    wait(1500);
    const seen = vi.spyOn(document, 'elementFromPoint').mockReturnValue(target.querySelector('code'));

    // When
    release(target);

    // Then
    expect(seen).toHaveBeenCalledWith(INSIDE.clientX, INSIDE.clientY);
    expect(onRoll.mock.calls).toEqual([[spec(6), false, 'strong', '攻撃']]);
  });

  it('Given Space を押し続ける / When 離す / Then その札の式を strong で 1 回だけ振る', () => {
    // Given
    const { onRoll, card } = setup();
    const target = card('防御');

    // When
    fireEvent.keyDown(target, { key: ' ' });
    wait(1500);
    fireEvent.keyUp(target, { key: ' ' });
    fireEvent.click(target, { detail: 0 });

    // Then
    expect(onRoll.mock.calls).toEqual([[spec(8), false, 'strong', '防御']]);
  });

  it('Given 切断中 / When 長押しして離す / Then 段は出ず、振らない', () => {
    // Given
    const { onRoll, card } = setup({ canOperate: false });
    const target = card('攻撃');

    // When
    fireEvent.pointerDown(target, PRIMARY);
    wait(1500);
    const badgeWhileHeld = badge();
    release(target);

    // Then
    expect(badgeWhileHeld).toBeNull();
    expect(onRoll).not.toHaveBeenCalled();
  });

  it('Given 長押しの途中で切断 / When つながり直してから離す / Then 段が消え、振らない', () => {
    // Given
    const { onRoll, card, connect } = setup();
    const target = card('攻撃');
    fireEvent.pointerDown(target, PRIMARY);
    wait(1500);
    connect(false);
    const badgeWhileDisconnected = badge();

    // When
    connect(true);
    release(target);

    // Then
    expect(badgeWhileDisconnected).toBeNull();
    expect(onRoll).not.toHaveBeenCalled();
  });

  it('Given 動きを減らす設定 / When 長押しして離す / Then 段は出ず、強さを付けずに振る', () => {
    // Given
    const { onRoll, card } = setup({ reducedMotion: true });
    const target = card('攻撃');

    // When
    fireEvent.pointerDown(target, PRIMARY);
    wait(1500);
    const badgeWhileHeld = badge();
    release(target);

    // Then
    expect(badgeWhileHeld).toBeNull();
    expect(onRoll.mock.calls).toEqual([[spec(6), false, undefined, '攻撃']]);
  });
});

describe('指が動いたとき', () => {
  it('Given 段が出る前 / When 指が動く / Then 止めず（列やページを送れる）、取られたら振らない', () => {
    // Given
    const { onRoll, card } = setup();
    const target = card('攻撃');
    fireEvent.pointerDown(target, FINGER);
    wait(299);

    // When
    const notPrevented = touchMove(target);
    fireEvent.pointerCancel(target, FINGER);
    wait(1500);

    // Then
    expect(notPrevented).toBe(true);
    expect(badge()).toBeNull();
    expect(onRoll).not.toHaveBeenCalled();
  });

  it('Given 段が出た後 / When 指が動く / Then 送らせない', () => {
    // Given
    const { card } = setup();
    const target = card('攻撃');
    fireEvent.pointerDown(target, FINGER);
    wait(300);

    // When
    const notPrevented = touchMove(target);

    // Then
    expect(notPrevented).toBe(false);
  });

  it.each([
    ['離した', (target: HTMLElement) => release(target)],
    ['取られた', (target: HTMLElement) => fireEvent.pointerCancel(target, FINGER)],
    [
      'Escape でやめて離した',
      (target: HTMLElement) => {
        fireEvent.keyDown(window, { key: 'Escape' });
        release(target);
      },
    ],
  ] as const)('Given 長押しを%s後 / When 指が動く / Then 止める受け口は残っていない', (_label, finish) => {
    // Given
    const { card } = setup();
    const target = card('攻撃');
    const added = vi.spyOn(target, 'addEventListener');
    fireEvent.pointerDown(target, FINGER);
    wait(1500);
    finish(target);
    wait(1500);

    // When
    const notPrevented = touchMove(target);
    const signals = added.mock.calls.filter(([type]) => type === 'touchmove').map(([, , options]) => (options as AddEventListenerOptions).signal);

    // Then
    expect(notPrevented).toBe(true);
    expect(signals.map((signal) => signal?.aborted)).toEqual([true]);
  });

  it('Given Escape でやめて、指は置いたまま / When 指が動く / Then 止めない', () => {
    // Given
    const { card } = setup();
    const target = card('攻撃');
    fireEvent.pointerDown(target, FINGER);
    wait(1500);
    fireEvent.keyDown(window, { key: 'Escape' });

    // When
    const notPrevented = touchMove(target);

    // Then
    expect(notPrevented).toBe(true);
  });

  it('Given 札 / When 描く / Then 押す前から、送りを止められる形（passive でない）で指の動きを受けている', () => {
    // Given
    const added = vi.spyOn(HTMLButtonElement.prototype, 'addEventListener');

    // When
    setup();
    const receivers = added.mock.calls.filter(([type, , options]) => type === 'touchmove' && (options as AddEventListenerOptions).passive === false);

    // Then
    expect(receivers).toHaveLength(PATTERNS.length);
  });
});

describe('段の札の置き場所', () => {
  /** 札の箱と段の札の大きさを差し替えて、押して段を出し、置いた位置を返す */
  function placedAt(cardBox: { left: number; top: number }): { left: string; top: string } {
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(120);
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(50);
    vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(320);
    const { card } = setup();
    const target = card('攻撃');
    vi.spyOn(target, 'getBoundingClientRect').mockReturnValue({ ...cardBox, width: 100, height: 44, right: cardBox.left + 100, bottom: cardBox.top + 44 } as DOMRect);
    fireEvent.pointerDown(target, PRIMARY);
    wait(300);
    const float = badge()?.parentElement;
    if (!float) throw new Error('段の札の置き場が無い');
    return { left: float.style.left, top: float.style.top };
  }

  it.each([
    ['中ほどの札', { left: 100, top: 400 }, { left: '90px', top: '350px' }],
    ['左端の札', { left: -40, top: 400 }, { left: '0px', top: '350px' }],
    ['右端の札', { left: 280, top: 400 }, { left: '200px', top: '350px' }],
    ['上端の札', { left: 100, top: 20 }, { left: '90px', top: '0px' }],
  ])('Given %s / When 段が出る / Then 札の上の中央に置き、画面の外へは出さない', (_label, cardBox, expected) => {
    // Given（札の箱は表の値。差し替えて押すまでを補助が行う）
    // When
    const at = placedAt(cardBox);

    // Then
    expect(at).toEqual(expected);
  });
});

describe('札の作り', () => {
  it('Given 札の一覧 / When 読み上げの説明を見る / Then 長押しの説明は一覧に 1 回だけで、札の名前は変わらない', () => {
    // Given
    setup();

    // When
    const list = screen.getByRole('list', { name: PATTERNS_HEADING });
    const cards = screen.getAllByRole('button', { name: /を振る$/ });

    // Then
    expect(list).toHaveAccessibleDescription(HOLD_HINT);
    expect(cards.map((found) => found.getAttribute('aria-label'))).toEqual([patternRollLabel('攻撃 2D6'), patternRollLabel('防御 2D8')]);
    for (const found of cards) expect(found).not.toHaveAttribute('aria-describedby');
  });

  it('Given 動きを減らす設定 / When 一覧を見る / Then 長押しの説明は無い', () => {
    // Given
    setup({ reducedMotion: true });

    // When
    const list = screen.getByRole('list', { name: PATTERNS_HEADING });

    // Then
    expect(list).not.toHaveAccessibleDescription();
  });

  it('Given 札 / When 長押しのメニューが出ようとする / Then 出さない', () => {
    // Given
    const { card } = setup();

    // When
    const menuAllowed = fireEvent.contextMenu(card('攻撃'));

    // Then
    expect(menuAllowed).toBe(false);
  });
});

describe('送られている最中に指で押したとき', () => {
  const list = (): HTMLElement => screen.getByRole('list', { name: PATTERNS_HEADING });
  /** 押して 1.5 秒置いて離し、そのあいだに出た段を返す。流れを指で止めた時、ブラウザは `click` を出さない */
  const holdAndRelease = (target: HTMLElement): string | null => {
    fireEvent.pointerDown(target, FINGER);
    wait(1500);
    const seen = badge()?.textContent ?? null;
    fireEvent.pointerUp(target, FINGER);
    return seen;
  };

  it.each([
    ['札の列', () => list()],
    ['ページ', () => document],
  ] as const)('Given %sが送られた直後 / When 札を押し続けて離す / Then 段は出ず、振らない', (_label, scrolled) => {
    // Given
    const { onRoll, card } = setup();
    const target = card('攻撃');
    fireEvent.scroll(scrolled());
    wait(149);

    // When
    const seen = holdAndRelease(target);

    // Then
    expect(seen).toBeNull();
    expect(onRoll).not.toHaveBeenCalled();
  });

  it('Given 列が送られた直後 / When マウスで押し続けて離す / Then 強さを付けて振る', () => {
    // Given
    const { onRoll, card } = setup();
    const target = card('攻撃');
    fireEvent.scroll(list());

    // When
    fireEvent.pointerDown(target, MOUSE);
    wait(1500);
    release(target);

    // Then
    expect(onRoll.mock.calls).toEqual([[spec(6), false, 'strong', '攻撃']]);
  });

  it('Given 送りが止まって 150ms / When 札を押し続けて離す / Then 強さを付けて振る', () => {
    // Given
    const { onRoll, card } = setup();
    const target = card('攻撃');
    fireEvent.scroll(list());
    wait(150);

    // When
    holdAndRelease(target);

    // Then
    expect(onRoll.mock.calls).toEqual([[spec(6), false, 'strong', '攻撃']]);
  });

  it('Given 札を含まない領域が送られた直後 / When 札を押し続けて離す / Then 強さを付けて振る', () => {
    // Given
    const { onRoll, card } = setup();
    const target = card('攻撃');
    const elsewhere = document.body.appendChild(document.createElement('div'));
    fireEvent.scroll(elsewhere);

    // When
    holdAndRelease(target);
    elsewhere.remove();

    // Then
    expect(onRoll.mock.calls).toEqual([[spec(6), false, 'strong', '攻撃']]);
  });

  it('Given 列が送られた直後 / When 札を短く押す / Then 今までどおり 1 回振る', () => {
    // Given
    const { onRoll, card } = setup();
    const target = card('攻撃');
    fireEvent.scroll(list());

    // When
    fireEvent.pointerDown(target, FINGER);
    release(target);

    // Then
    expect(onRoll.mock.calls).toEqual([[spec(6), false, undefined, '攻撃']]);
  });

  it('Given フォーカスで列が送られた直後 / When Space を押し続けて離す / Then 強さを付けて振る', () => {
    // Given
    const { onRoll, card } = setup();
    const target = card('攻撃');
    fireEvent.scroll(list());

    // When
    fireEvent.keyDown(target, { key: ' ' });
    wait(1500);
    fireEvent.keyUp(target, { key: ' ' });

    // Then
    expect(onRoll.mock.calls).toEqual([[spec(6), false, 'strong', '攻撃']]);
  });
});

describe('段の札が出ている間に画面が動いたとき', () => {
  /** 札の位置を差し替えられる形で、段を出す */
  function shown() {
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(120);
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(50);
    vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(320);
    const added = vi.spyOn(window, 'addEventListener');
    const { card } = setup();
    const target = card('攻撃');
    const moveTo = (top: number): void => {
      vi.spyOn(target, 'getBoundingClientRect').mockReturnValue({ left: 100, top, width: 100, height: 44, right: 200, bottom: top + 44 } as DOMRect);
    };
    moveTo(400);
    fireEvent.pointerDown(target, PRIMARY);
    wait(300);
    const top = (): string | undefined => badge()?.parentElement?.style.top;
    return { target, moveTo, top, added };
  }

  it.each([
    ['一覧が送られる', () => fireEvent.scroll(screen.getByRole('list', { name: PATTERNS_HEADING }))],
    ['画面の大きさが変わる', () => fireEvent(window, new Event('resize'))],
  ] as const)('Given 段が出ている / When 札が動いて%s / Then 段の札も追いかける', (_label, happen) => {
    // Given
    const { moveTo, top } = shown();
    moveTo(300);

    // When
    happen();

    // Then
    expect(top()).toBe('250px');
  });

  it('Given 段を出して離した後 / When 受け口を見る / Then 置き直しの受け口は残っていない', () => {
    // Given
    const { target, added } = shown();

    // When
    release(target);
    const signals = added.mock.calls
      .filter(([type]) => type === 'scroll' || type === 'resize')
      .map(([, , options]) => (options as AddEventListenerOptions | undefined)?.signal?.aborted);

    // Then
    expect(signals).toEqual([true, true]);
  });

  it('Given 右端の札 / When 段が進んで段の札の幅が変わる / Then そのたびに画面の内側へ置き直す', () => {
    // Given
    const widths: Readonly<Record<string, number>> = { [HOLD_POWER_LABELS.soft]: 100, [HOLD_POWER_LABELS.normal]: 130, [HOLD_POWER_LABELS.strong]: 110 };
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) {
      return widths[this.textContent ?? ''] ?? 0;
    });
    vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(320);
    const { card } = setup();
    const target = card('攻撃');
    vi.spyOn(target, 'getBoundingClientRect').mockReturnValue({ left: 280, top: 400, width: 100, height: 44, right: 380, bottom: 444 } as DOMRect);

    // When
    fireEvent.pointerDown(target, PRIMARY);
    const lefts = [300, 600, 600].map((ms) => {
      wait(ms);
      return badge()?.parentElement?.style.left;
    });

    // Then
    expect(lefts).toEqual(['220px', '190px', '210px']);
  });
});

