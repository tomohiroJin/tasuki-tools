/** 自分の伏せた振り: 直前の札の印と公開の操作、「伏せて振る」を外す時期（ルームの画面と台本つきの WebSocket） */
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveResumeIdentity } from '@tasuki/sync-client';
import type { RollView } from '@tasuki/dice-core';
import { App } from '../src/App';
import { NOTATION_LABEL, ROLL_BUTTON, SECRET_LABEL, patternRollLabel } from '../src/copy-input';
import { LAST_LABEL, REVEAL_BUTTON, REVEAL_CONFIRM_TEXT, REVEAL_CONFIRM_YES, SECRET_MARK } from '../src/copy-result';
import { JOINED, RESUME, ROSTER_FRAME, ScriptedWebSocket, diceFrame, hiddenRoll, latestSocket, rollView } from './support/dice-states';

vi.mock('../src/router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/router')>()),
  redirectTo: vi.fn(),
}));

let reducedMotion = false;

beforeEach(() => {
  reducedMotion = false;
  ScriptedWebSocket.instances = [];
  vi.stubGlobal('WebSocket', ScriptedWebSocket);
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: reducedMotion && query.includes('prefers-reduced-motion'),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  localStorage.clear();
  window.history.replaceState(null, '', '/dice/?room=R1');
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance'] });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** 自分の伏せた 1D6（止まっている） */
const own = (over: Partial<RollView> = {}): RollView =>
  rollView({ id: 's1', expr: '1D6', dice: [{ sides: 6, color: 'ruby', value: 5 }], modifier: 0, total: 5, secret: true, elapsedMs: 1000, ...over });

function renderRoom(rolls: RollView[]): void {
  saveResumeIdentity(RESUME);
  render(<App />);
  act(() => {
    latestSocket().open();
    latestSocket().deliver(JOINED);
    latestSocket().deliver(ROSTER_FRAME);
    latestSocket().deliver(diceFrame(rolls));
  });
}

const deliver = (frame: object): void => {
  act(() => {
    latestSocket().deliver(frame);
  });
};

const card = (): HTMLElement => screen.getByRole('group', { name: LAST_LABEL });
const revealInCard = (): HTMLElement | null => within(card()).queryByRole('button', { name: REVEAL_BUTTON });
const secretBox = (): HTMLInputElement => screen.getByLabelText(SECRET_LABEL) as HTMLInputElement;

/** 「伏せて振る」を付けて 1D6 を振る */
function rollSecret(): void {
  fireEvent.change(screen.getByLabelText(NOTATION_LABEL), { target: { value: '1d6' } });
  fireEvent.click(secretBox());
  fireEvent.click(screen.getByRole('button', { name: ROLL_BUTTON }));
}

const tooFast = { type: 'error', code: 'RATE_LIMITED', message: 'しばらく待ってから操作してください' };
const stillRolling = { type: 'error', code: 'DICE_STILL_ROLLING', message: '前のダイスが止まるまで待ってください' };

describe('直前の札の伏せ中の印と公開', () => {
  it('Given 直前の振りが自分の伏せた未公開 / When 札を見る / Then 「伏せ中」と「みんなに見せる」がある', () => {
    // Given / When
    renderRoom([own()]);

    // Then
    expect(card()).toHaveTextContent(SECRET_MARK);
    expect(revealInCard()).toBeEnabled();
  });

  it.each([
    ['伏せていない自分の振り', rollView({ elapsedMs: 1000 })],
    ['公開した自分の振り', own({ revealed: true })],
    ['他人の伏せた振り', hiddenRoll({ elapsedMs: 800 })],
  ])('Given 直前が%s / When 札を見る / Then 印も操作も無い', (_, roll) => {
    // Given / When
    renderRoom([roll]);

    // Then
    expect(card()).not.toHaveTextContent(SECRET_MARK);
    expect(revealInCard()).toBeNull();
  });

  it('Given 直前の札の公開の操作 / When 字と名前を読む / Then 見える字は「見せる」で、名前は「みんなに見せる」', () => {
    // Given
    renderRoom([own()]);

    // When
    const reveal = within(card()).getByRole('button', { name: 'みんなに見せる' });

    // Then
    expect(reveal.textContent).toBe('見せる');
  });

  it('Given 動きを減らす設定で自分の伏せた振りが転がっている / When 札を見る / Then 印はあるが公開の操作は止まるまで無い', () => {
    // Given
    reducedMotion = true;

    // When
    renderRoom([own({ elapsedMs: 0 })]);

    // Then
    expect(card()).toHaveTextContent(SECRET_MARK);
    expect(revealInCard()).toBeNull();
  });

  it('Given 伏せ中の札 / When 「みんなに見せる」→「見せる」 / Then 確かめの文を出してから dice.reveal を 1 回送る', () => {
    // Given
    renderRoom([own()]);

    // When
    fireEvent.click(revealInCard()!);
    const confirm = within(card()).getByRole('group', { name: REVEAL_CONFIRM_TEXT });
    fireEvent.click(within(confirm).getByRole('button', { name: REVEAL_CONFIRM_YES }));

    // Then
    expect(latestSocket().sentJson().filter((m) => m.command === 'dice.reveal')).toEqual([{ command: 'dice.reveal', rollId: 's1' }]);
  });

  it('Given 見せる操作をした / When 公開のフレームが届く / Then 印と操作が消え、フォーカスは札に残る', () => {
    // Given
    renderRoom([own()]);
    fireEvent.click(revealInCard()!);
    fireEvent.click(within(card()).getByRole('button', { name: REVEAL_CONFIRM_YES }));

    // When
    deliver(diceFrame([own({ revealed: true })]));

    // Then
    expect(card()).not.toHaveTextContent(SECRET_MARK);
    expect(revealInCard()).toBeNull();
    expect(card()).toHaveFocus();
  });

  it('Given 確かめを開いている / When 自分の新しい伏せた振りが直前になる / Then 確かめは閉じる（別の振りを公開しない）', () => {
    // Given
    renderRoom([own()]);
    fireEvent.click(revealInCard()!);

    // When
    deliver(diceFrame([own(), own({ id: 's2' })]));

    // Then
    expect(within(card()).queryByRole('button', { name: REVEAL_CONFIRM_YES })).toBeNull();
    expect(revealInCard()).not.toBeNull();
  });

  it.each([
    ['ほかの人の振り', [own(), hiddenRoll({ elapsedMs: 800 })]],
    ['自分の次の伏せた振り', [own(), own({ id: 's2' })]],
  ])('Given 確かめを開いてフォーカスがある / When %sが直前になる / Then フォーカスは札へ移る', (_, rolls) => {
    // Given
    renderRoom([own()]);
    fireEvent.click(revealInCard() as HTMLElement);
    expect(card().contains(document.activeElement)).toBe(true);
    expect(card()).not.toHaveFocus();

    // When
    deliver(diceFrame(rolls));

    // Then
    expect(card()).toHaveFocus();
  });

  it('Given 札の外にフォーカスがある / When 直前が替わる / Then フォーカスは動かさない', () => {
    // Given
    renderRoom([own()]);
    screen.getByLabelText(NOTATION_LABEL).focus();

    // When
    deliver(diceFrame([own(), hiddenRoll({ elapsedMs: 800 })]));

    // Then
    expect(screen.getByLabelText(NOTATION_LABEL)).toHaveFocus();
  });

  it('Given 伏せ中の札 / When 切れる / Then 公開の操作は押せない', () => {
    // Given
    renderRoom([own()]);

    // When
    act(() => {
      latestSocket().drop();
    });

    // Then
    expect(revealInCard()).toBeDisabled();
  });

  it('Given 伏せ中の札 / When 振って返事を待っている / Then 公開の操作は押せない', () => {
    // Given
    renderRoom([own()]);

    // When
    fireEvent.click(screen.getByRole('button', { name: patternRollLabel('2D6') }));

    // Then
    expect(revealInCard()).toBeDisabled();
  });
});

describe('「伏せて振る」を外す時期', () => {
  it('Given 伏せて振った / When 返事を待っている / Then 付いたまま', () => {
    // Given
    renderRoom([]);

    // When
    rollSecret();

    // Then
    expect(secretBox()).toBeChecked();
  });

  it('Given 送る前からある自分の伏せた振り / When 同じ内容のログがもう一度届く / Then 付いたまま', () => {
    // Given
    renderRoom([own({ id: 'old' })]);
    rollSecret();

    // When
    deliver(diceFrame([own({ id: 'old' })]));

    // Then
    expect(secretBox()).toBeChecked();
  });

  it.each([
    ['式が違う', { expr: '1D20', dice: [{ sides: 20, color: 'ruby', value: 5 }] }],
    ['修正値が違う', { modifier: 1, total: 6 }],
    ['強さが違う', { power: 'strong' }],
    ['伏せていない', { secret: false }],
    ['ほかの人の', { by: { id: 'p2', name: 'ゆう' } }],
  ] as [string, Partial<RollView>][])('Given 伏せて振った / When %s振りが届く / Then 付いたまま', (_, over) => {
    // Given
    renderRoom([]);
    rollSecret();

    // When
    deliver(diceFrame([own(over)]));

    // Then
    expect(secretBox()).toBeChecked();
  });

  it('Given ほかの人の振りで送信中が下りた後に、別の式を伏せて振った / When 前の式の行が届き、次に今の式の行が届く / Then 今の式で外れる', () => {
    // Given
    renderRoom([]);
    rollSecret();
    deliver(diceFrame([hiddenRoll({ elapsedMs: 0 })]));
    fireEvent.change(screen.getByLabelText(NOTATION_LABEL), { target: { value: '1d20' } });
    fireEvent.click(screen.getByRole('button', { name: ROLL_BUTTON }));
    const first = own({ elapsedMs: 0 });
    const second = own({ id: 's2', expr: '1D20', dice: [{ sides: 20, color: 'ruby', value: 5 }], elapsedMs: 0 });

    // When / Then
    deliver(diceFrame([hiddenRoll({ elapsedMs: 0 }), first]));
    expect(secretBox()).toBeChecked();
    deliver(diceFrame([hiddenRoll({ elapsedMs: 0 }), first, second]));
    expect(secretBox()).not.toBeChecked();
  });

  it('Given 前の失敗が出たまま伏せて振った / When 自分の伏せた振りが届く / Then 外れる', () => {
    // Given
    renderRoom([]);
    deliver(tooFast);
    rollSecret();

    // When
    deliver(diceFrame([own({ elapsedMs: 0 })]));

    // Then
    expect(secretBox()).not.toBeChecked();
  });

  it('Given 前の失敗が出たまま伏せて振った / When 同じ失敗がもう一度届き、後から同じ内容の伏せた振りが届く / Then 付いたまま', () => {
    // Given
    renderRoom([]);
    deliver(tooFast);
    rollSecret();

    // When
    deliver(tooFast);
    deliver(diceFrame([own()]));

    // Then
    expect(secretBox()).toBeChecked();
  });

  it('Given 伏せずに振った / When 別のタブの伏せた振りが届く / Then 何も変わらない', () => {
    // Given
    renderRoom([]);
    fireEvent.change(screen.getByLabelText(NOTATION_LABEL), { target: { value: '1d6' } });
    fireEvent.click(screen.getByRole('button', { name: ROLL_BUTTON }));
    fireEvent.click(secretBox());

    // When
    deliver(diceFrame([own()]));

    // Then
    expect(secretBox()).toBeChecked();
  });
});

type Step = 'ほかの人' | '自分' | '振る' | '手' | '止まる' | '転がり中の失敗' | '振りすぎ' | '公開の失敗' | '文を閉じる' | '切れて入り直す';

/** 順に起こす。届くフレームは、それまでに届いた振りを持ち続ける */
function play(steps: readonly Step[]): void {
  let rolls: RollView[] = [];
  const frame = (roll: RollView): void => {
    rolls = [...rolls, roll];
    deliver(diceFrame(rolls));
  };
  const run: Record<Step, () => void> = {
    ほかの人: () => frame(hiddenRoll({ id: 'other', elapsedMs: 0 })),
    自分: () => frame(own({ elapsedMs: 0 })),
    振る: () => void fireEvent.click(screen.getByRole('button', { name: ROLL_BUTTON })),
    手: () => void fireEvent.click(secretBox()),
    止まる: () => act(() => void vi.advanceTimersByTime(10_000)),
    転がり中の失敗: () => deliver(stillRolling),
    振りすぎ: () => deliver(tooFast),
    公開の失敗: () => deliver({ type: 'error', code: 'ROLL_NOT_FOUND', message: 'その振りは見つかりません' }),
    文を閉じる: () => void fireEvent.click(within(screen.getByRole('alert')).getByRole('button')),
    切れて入り直す: () => {
      act(() => {
        latestSocket().drop();
      });
      deliver(JOINED);
      deliver(diceFrame(rolls));
    },
  };
  for (const step of steps) run[step]();
}

describe('「伏せて振る」の付け外し（起こる順）', () => {
  it.each<[string, readonly Step[], boolean]>([
    ['受け付けられる', ['自分'], false],
    ['ほかの人の振りが先に届いてから、受け付けられる', ['ほかの人', '自分'], false],
    ['続けて 2 回振り、1 回目が通って 2 回目が拒まれる', ['ほかの人', '振る', '自分', '転がり中の失敗'], true],
    ['続けて 2 回振り、1 回目が拒まれて 2 回目が通る', ['ほかの人', '振る', '振りすぎ', '自分'], true],
    ['返事の前に手で外して付け直してから、受け付けられる', ['手', '手', '自分'], true],
    ['返事の前に手で外し、受け付けの後に公開が失敗する', ['手', '自分', '公開の失敗'], false],
    ['外れた後に手で付けて外してから、失敗が届く', ['自分', '手', '手', '振りすぎ'], false],
    ['別のタブの振りで外れた後、自分の分が転がり中で拒まれる', ['自分', '転がり中の失敗'], true],
    ['別のタブの振りで外れた後、自分の分が振りすぎで拒まれる', ['自分', '振りすぎ'], true],
    ['別のタブの振りで外れた後、自分の分が届かないまま切れる', ['自分', '切れて入り直す'], true],
    ['受け付けられて止まった後に、公開が失敗する', ['自分', '止まる', '公開の失敗'], false],
    ['受け付けられて止まった後に、切れる', ['自分', '止まる', '切れて入り直す'], false],
    ['返事の前に切れ、入り直した後に届く', ['切れて入り直す', '自分'], true],
    ['ほかの人の振りが届いた後に切れ、後から届く', ['ほかの人', '切れて入り直す', '自分'], true],
    ['拒まれた後に、同じ中身の伏せた振りが届く', ['振りすぎ', '自分'], true],
    ['拒まれて失敗の文を閉じた後に、別のタブの同じ中身の伏せた振りが届く', ['振りすぎ', '文を閉じる', '自分'], true],
  ])('Given 伏せて振った / When %s （%s）/ Then 期待どおりに付く・外れる', (_, steps, checked) => {
    // Given
    renderRoom([]);
    rollSecret();

    // When
    play(steps);

    // Then
    expect(secretBox().checked).toBe(checked);
  });
});
