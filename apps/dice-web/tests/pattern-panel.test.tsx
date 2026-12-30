import { act, createEvent, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { foundBody, readFromCwd as read, rulesOf } from '@tasuki/test-css/css-rules';
import { DiceRail } from '../src/components/DiceRail';
import {
  BUILD_BUTTON,
  CLEAR_BUTTON_INPUT,
  HOLD_HINT,
  PANEL_ROLL,
  PANEL_SAVE,
  PANEL_UPDATE,
  PATTERNS_HEADING,
  PATTERN_HOLD_SUFFIX,
  PATTERN_NAME_LABEL,
  PATTERN_NEED_DICE,
  PATTERN_REMOVED_ELSEWHERE,
  PATTERN_ROW_CAPTION,
  PATTERN_SAVED,
  PATTERN_UPDATED,
  PATTERN_TAP_HINT,
  addLabel,
  editingNote,
  patternDeleteLabel,
  patternEditLabel,
  patternRollLabel,
} from '../src/copy-input';
import { DICE_PATTERNS_KEY } from '../src/storage/dice-patterns';

/** @requirements #917（保存したパターンと「式を組む・保存する」の枠: 名前と知らせの置き場・見せる順・保存した札を見せる・長押しの案内） */

function stubWide(wide: boolean): void {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: wide && query === '(width >= 64rem)',
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

function renderRail({ reducedMotion = false, onRoll = vi.fn() }: { reducedMotion?: boolean; onRoll?: () => void } = {}) {
  render(
    <DiceRail
      canOperate
      rolling={false}
      onRoll={onRoll}
      rolls={[]}
      you="p1"
      sinceReceivedMs={0}
      reducedMotion={reducedMotion}
      canReveal
      onReveal={vi.fn()}
      onClear={vi.fn()}
      cleared={0}
      onQualitySlot={vi.fn()}
    />,
  );
}

const spec = (count: number, sides: number) => ({ terms: [{ count, sides, color: 'auto' }], modifier: 0 });
/** 初めの札（手を付けていない）2 枚の後ろに、使う人が保存した札 */
function putMixed(): void {
  localStorage.setItem(
    DICE_PATTERNS_KEY,
    JSON.stringify({
      version: 1,
      items: [
        { id: 'initial:1D6', name: '', spec: spec(1, 6) },
        { id: 'initial:2D6', name: '', spec: spec(2, 6) },
        { id: 'mine', name: '攻撃', spec: spec(1, 8) },
      ],
    }),
  );
}
const openPanel = (): void => void fireEvent.click(screen.getByRole('button', { name: BUILD_BUTTON }));
const closePanel = (): void => void fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '閉じる' }));
/** 「直す」は守りの時間よりずっと前に押したことにする（続けて下端の操作を押しても受ける） */
function editLongAgo(label: string): void {
  const button = screen.getByRole('button', { name: label });
  const event = createEvent.click(button);
  Object.defineProperty(event, 'timeStamp', { value: 1 });
  fireEvent(button, event);
}
const cardNames = (): (string | null)[] =>
  within(screen.getByRole('list', { name: PATTERNS_HEADING, hidden: true }))
    .getAllByRole('button', { hidden: true })
    .map((b) => b.getAttribute('aria-label'));

beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

describe('枠の下端', () => {
  it('Given 枠を開いて札を直している / When 下端を見る / Then 名前の見出しの行に直している印と知らせがあり、名前の欄・ボタンが続き、一覧の見出しの側には無い', () => {
    // Given
    renderRail();
    openPanel();
    fireEvent.click(screen.getByRole('button', { name: patternEditLabel('1D6') }));
    // When
    const foot = screen.getByRole('dialog').querySelector<HTMLElement>('.dice-panel-foot')!;
    const head = foot.querySelector('.dice-panel-name-head')!;
    const input = within(foot).getByLabelText(PATTERN_NAME_LABEL);
    // Then
    expect(head.querySelector('.dice-saved-editing')).toHaveTextContent(editingNote('1D6'));
    expect(head.querySelector('[role="status"]')).not.toBeNull();
    // 欄の名前は変えず、見える字だけを直している印に替える
    expect(head.querySelector('label')).toHaveClass('ui-visually-hidden');
    const parts = [head, input, foot.querySelector('.dice-panel-actions')!];
    parts.slice(1).forEach((part, i) => expect(parts[i]!.compareDocumentPosition(part) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0));
    expect(document.querySelector('.dice-saved input, .dice-saved [role="status"]')).toBeNull();
    expect(input).toHaveFocus();
  });

  it('Given 枠を開いている / When 札を直し始める / Then ボタンは 2 つのままで、「この式で振る」の代わりに「この式で直す」が主になる', () => {
    // Given
    renderRail();
    openPanel();
    const actions = (): [string | null, boolean][] =>
      [...screen.getByRole('dialog').querySelectorAll('.dice-panel-actions > button')].map((b) => [b.textContent, !b.classList.contains('ui-button--secondary')]);
    const before = actions();
    expect(screen.getByLabelText(PATTERN_NAME_LABEL).closest('.dice-panel-foot')!.querySelector('label')).not.toHaveClass('ui-visually-hidden');
    // When
    fireEvent.click(screen.getByRole('button', { name: patternEditLabel('1D6') }));
    // Then
    expect(before).toEqual([[PANEL_ROLL, false], [PANEL_SAVE, true]]);
    expect(actions()).toEqual([[PANEL_SAVE, false], [PANEL_UPDATE, true]]);
  });

  it('Given 枠を開いた直後 / When 知らせの入れ物を見る / Then 空のまま下端にあり、保存すると同じ入れ物に知らせが入る', () => {
    // Given
    renderRail();
    openPanel();
    const status = screen.getByRole('status');
    expect(status).toBeEmptyDOMElement();
    expect(status.closest('.dice-panel-foot')).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: addLabel(6) }));
    // When
    fireEvent.click(screen.getByRole('button', { name: PANEL_SAVE }));
    // Then
    expect(status).toHaveTextContent(PATTERN_SAVED);
  });
});

describe('終わった直後の続け押し', () => {
  const rows = (): number => screen.getByRole('dialog').querySelectorAll('.dice-saved-row').length;
  const button = (name: string): HTMLElement => screen.getByRole('button', { name });
  /** 押した時刻（`event.timeStamp`）を決めて押す */
  function press(name: string, at: number, element: HTMLElement = button(name)): void {
    const event = createEvent.click(element);
    Object.defineProperty(event, 'timeStamp', { value: at });
    fireEvent(element, event);
  }

  function startEditing(onRoll = vi.fn()): void {
    renderRail({ onRoll });
    openPanel();
    editLongAgo(patternEditLabel('2D6'));
  }

  function saveNew(onRoll = vi.fn()): number {
    renderRail({ onRoll });
    openPanel();
    fireEvent.click(button(addLabel(6)));
    const before = rows();
    press(PANEL_SAVE, 1000);
    return before;
  }

  it.each([
    ['この式で直す', PANEL_UPDATE, 0, PATTERN_UPDATED],
    ['直している間の「この式を保存」', PANEL_SAVE, 1, PATTERN_SAVED],
  ])('Given %sを押した直後 / When 同じ場所へ来た「この式で振る」「この式を保存」が押される / Then どちらも受けず、少し置けば受ける', (_, first, added, status) => {
    // Given
    const onRoll = vi.fn();
    startEditing(onRoll);
    const before = rows();
    press(first, 1000);
    // When
    press(PANEL_ROLL, 1499);
    press(PANEL_SAVE, 1499);
    // Then
    expect([onRoll.mock.calls.length, rows(), screen.getByRole('dialog').hasAttribute('open')]).toEqual([0, before + added, true]);
    expect(screen.getByRole('status')).toHaveTextContent(status);
    press(PANEL_SAVE, 1500);
    expect(rows()).toBe(before + added + 1);
  });

  it('Given ダイスを組んでいる / When 「やり直す」の直後に一覧の「直す」「消す」が押される / Then どちらも受けず、少し置けば受ける', () => {
    // Given
    renderRail();
    openPanel();
    fireEvent.click(button(addLabel(6)));
    const before = rows();
    press(CLEAR_BUTTON_INPUT, 1000);
    // When
    press(patternEditLabel('2D6'), 1499);
    press(patternDeleteLabel('1D6'), 1499);
    // Then
    expect([rows(), screen.getByRole('dialog').querySelector('.dice-saved-editing')]).toEqual([before, null]);
    press(patternDeleteLabel('1D6'), 1500);
    expect(rows()).toBe(before - 1);
  });

  it('Given これから振るダイスが空 / When 「やり直す」の直後に「直す」が押される / Then 行は減っていないので受ける', () => {
    // Given
    renderRail();
    openPanel();
    press(CLEAR_BUTTON_INPUT, 1000);
    // When
    press(patternEditLabel('2D6'), 1001);
    // Then
    expect(screen.getByRole('dialog').querySelector('.dice-saved-editing')).toHaveTextContent(editingNote('2D6'));
  });

  it('Given 札を直し始めた直後 / When 下端の 3 つの操作が押される / Then どれも受けず、少し置けば受ける', () => {
    // Given
    const onRoll = vi.fn();
    renderRail({ onRoll });
    openPanel();
    const before = rows();
    press(patternEditLabel('2D6'), 1000);
    // When（本文が送られて、二度押しの 2 回目が下端に当たる）
    press(PANEL_SAVE, 1499);
    press(PANEL_UPDATE, 1499);
    // Then
    expect([rows(), onRoll.mock.calls.length, screen.getByRole('status').textContent]).toEqual([before, 0, '']);
    expect(document.querySelector('.dice-saved-editing')).not.toBeNull();
    press(PANEL_UPDATE, 1500);
    expect(screen.getByRole('status')).toHaveTextContent(PATTERN_UPDATED);
  });

  it('Given 札を直し始めた直後 / When 一覧の別の札の「直す」「消す」が押される / Then どちらも受けず、少し置けば受ける', () => {
    // Given
    renderRail();
    openPanel();
    const before = rows();
    press(patternEditLabel('2D6'), 1000);
    // When（本文が送られて、二度押しの 2 回目が別の札に当たる）
    press(patternDeleteLabel('1D6'), 1499);
    press(patternEditLabel('1D6'), 1499);
    // Then
    expect(rows()).toBe(before);
    expect(document.querySelector('.dice-saved-editing')).toHaveTextContent(editingNote('2D6'));
    press(patternDeleteLabel('1D6'), 1500);
    expect(rows()).toBe(before - 1);
  });

  it.each([
    ['式を変えた', () => fireEvent.click(button(addLabel(8)))],
    ['名前を打った', () => fireEvent.change(screen.getByLabelText(PATTERN_NAME_LABEL), { target: { value: '火球' } })],
  ])('Given 札を直し始めた直後 / When %s後すぐ「この式で直す」を押す / Then 受ける', (_, change) => {
    // Given
    startEditing();
    change();
    // When
    press(PANEL_UPDATE, 1);
    // Then
    expect(screen.getByRole('status')).toHaveTextContent(PATTERN_UPDATED);
  });

  it('Given 保存した直後 / When 式も名前も変えずに「この式を保存」と「この式で振る」を押す / Then 札は増えず、振るのは受ける', () => {
    // Given
    const onRoll = vi.fn();
    const before = saveNew(onRoll);
    // When
    press(PANEL_SAVE, 1001);
    const saved = rows();
    press(PANEL_ROLL, 1002);
    // Then
    expect([saved, onRoll.mock.calls.length]).toEqual([before + 1, 1]);
  });

  it('Given 札を消した直後 / When 同じ場所へ上がった札の「消す」「直す」が押される / Then どちらも受けず、少し置けば受ける', () => {
    // Given
    renderRail();
    openPanel();
    const before = rows();
    press(patternDeleteLabel('2D6'), 1000);
    // When
    press(patternDeleteLabel('1D6'), 1499);
    press(patternEditLabel('1D6'), 1499);
    // Then
    expect([rows(), document.querySelector('.dice-saved-editing')]).toEqual([before - 1, null]);
    press(patternDeleteLabel('1D6'), 1500);
    expect(rows()).toBe(before - 2);
  });

  it('Given 直している札を消した直後（名前の欄は空に戻る） / When 上がった札の「消す」が押される / Then 受けない', () => {
    // Given
    renderRail();
    openPanel();
    fireEvent.click(button(patternEditLabel('2D6')));
    fireEvent.change(screen.getByLabelText(PATTERN_NAME_LABEL), { target: { value: '火球' } });
    const before = rows();
    press(patternDeleteLabel('2D6'), 1000);
    // When
    press(patternDeleteLabel('1D6'), 1001);
    // Then
    expect(rows()).toBe(before - 1);
  });

  it.each([
    ['式を変えた', () => fireEvent.click(button(addLabel(8)))],
    ['名前を打った', () => fireEvent.change(screen.getByLabelText(PATTERN_NAME_LABEL), { target: { value: '火球' } })],
    ['札を消した', () => press(patternDeleteLabel('2D6'), 1001)],
    [
      '枠を閉じて開き直した',
      () => {
        closePanel();
        openPanel();
      },
    ],
  ])('Given 保存した直後 / When %s後すぐ「この式を保存」を押す / Then 受ける', (_, change) => {
    // Given
    saveNew();
    change();
    const before = rows();
    // When
    press(PANEL_SAVE, 1002);
    // Then
    expect(rows()).toBe(before + 1);
  });

  it('Given 端末に書けず保存した直後 / When その札を直し始めて少し置いて「この式を保存」を押す / Then 受ける（直し始めの時刻から数える）', () => {
    // Given（書けない時の札は、端末から読み直さず、保存した式そのものを持つ）
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    saveNew();
    const before = rows();
    press('', 1001, screen.getAllByRole('button', { name: patternEditLabel('1D6') })[0]!);
    // When
    press(PANEL_SAVE, 1501);
    // Then
    expect(rows()).toBe(before + 1);
    vi.restoreAllMocks();
  });

  it.each([
    ['この式を保存', () => button(PANEL_SAVE)],
    ['一覧の「直す」', () => button(patternEditLabel('2D6'))],
    ['一覧の「消す」', () => button(patternDeleteLabel('2D6'))],
  ])('Given %s / When キーを押しっぱなしにする / Then Enter の繰り返しだけを取り消し、最初の Enter と Tab の繰り返しは通す', (_, target) => {
    // Given
    renderRail();
    openPanel();
    // When
    const passed = [
      fireEvent.keyDown(target(), { key: 'Enter' }),
      fireEvent.keyDown(target(), { key: 'Enter', repeat: true }),
      fireEvent.keyDown(target(), { key: 'Tab', repeat: true }),
      fireEvent.keyDown(target(), { key: 'Tab', shiftKey: true, repeat: true }),
    ];
    // Then
    expect(passed).toEqual([true, false, true, true]);
  });

  it('Given 「この式で直す」にフォーカスがある / When 押す / Then 直した札の「直す」へ、画面を送らずにフォーカスを移す', () => {
    // Given
    startEditing();
    const update = button(PANEL_UPDATE);
    update.focus();
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    // When
    fireEvent.click(update);
    // Then
    expect(button(patternEditLabel('2D6'))).toHaveFocus();
    expect(focus.mock.calls).toEqual([[{ preventScroll: true }]]);
    focus.mockRestore();
  });
});

describe('知らせの見え方', () => {
  it('Given 保存・直す・消すが終わった / When 知らせを見る / Then 成功の印が付き、断った知らせには付かない', () => {
    // Given
    renderRail();
    openPanel();
    const status = screen.getByRole('status');
    fireEvent.click(screen.getByRole('button', { name: PANEL_SAVE }));
    expect(status).toHaveTextContent(PATTERN_NEED_DICE);
    expect(status).not.toHaveAttribute('data-done');
    const done: (string | null)[] = [];
    // When
    fireEvent.click(screen.getByRole('button', { name: addLabel(6) }));
    fireEvent.click(screen.getByRole('button', { name: PANEL_SAVE }));
    done.push(status.getAttribute('data-done'));
    editLongAgo(patternEditLabel('3D6'));
    fireEvent.click(screen.getByRole('button', { name: PANEL_UPDATE }));
    done.push(status.getAttribute('data-done'));
    fireEvent.click(screen.getByRole('button', { name: patternDeleteLabel('1D20') }));
    done.push(status.getAttribute('data-done'));
    // Then
    expect(done).toEqual(['true', 'true', 'true']);
  });
});

describe('見せる順（使う人のものが前）', () => {
  it.each([
    ['積む幅', false],
    ['広い幅', true],
  ] as const)('Given 初めの札の後ろに保存した札がある（%s） / When 札と枠の一覧を見る / Then どちらも保存した札が先頭で、端末の並びは変わらない', (_, wide) => {
    // Given
    stubWide(wide);
    putMixed();
    renderRail();
    const stored = localStorage.getItem(DICE_PATTERNS_KEY);
    // When
    openPanel();
    // Then
    expect(cardNames()).toEqual(['攻撃 1D8', '1D6', '2D6'].map(patternRollLabel));
    const rows = [...screen.getByRole('dialog').querySelectorAll('.dice-saved-label code')].map((el) => el.textContent);
    expect(rows).toEqual(['1D8', '1D6', '2D6']);
    expect(localStorage.getItem(DICE_PATTERNS_KEY)).toBe(stored);
  });

  it('Given 見せる順が端末の並びと違う / When 先頭の札を消す / Then フォーカスは見えている次の札の「直す」へ移る', () => {
    // Given
    putMixed();
    renderRail();
    openPanel();
    // When
    fireEvent.click(screen.getByRole('button', { name: patternDeleteLabel('攻撃 1D8') }));
    // Then
    expect(screen.getByRole('button', { name: patternEditLabel('1D6') })).toHaveFocus();
  });

  it('Given 見せる順が端末の並びと違う / When 末尾の札を消す / Then フォーカスは見えている最後の札の「直す」へ移る', () => {
    // Given
    putMixed();
    renderRail();
    openPanel();
    // When
    fireEvent.click(screen.getByRole('button', { name: patternDeleteLabel('2D6') }));
    // Then
    expect(screen.getByRole('button', { name: patternEditLabel('1D6') })).toHaveFocus();
  });
});

describe('長押しの案内', () => {
  it.each([
    ['積む幅', false, PATTERN_ROW_CAPTION, '.dice-pick-caption'],
    ['広い幅', true, PATTERN_TAP_HINT, '.dice-tap-hint'],
  ] as const)('Given 動きを減らす設定でない（%s） / When 一覧の見出しを見る / Then 長押しで強さを選べることを字で示し、その部分は読み上げない', (_, wide, caption, selector) => {
    // Given
    stubWide(wide);
    // When
    renderRail();
    // Then
    const hint = document.querySelector(selector)!;
    expect(hint.textContent).toBe(wide ? `${PATTERN_TAP_HINT}${PATTERN_HOLD_SUFFIX}` : `${caption.slice(0, -1)}${PATTERN_HOLD_SUFFIX}）`);
    expect(hint.querySelector('[aria-hidden="true"]')).toHaveTextContent(PATTERN_HOLD_SUFFIX);
    expect(screen.getByRole('list', { name: PATTERNS_HEADING })).toHaveAccessibleDescription(HOLD_HINT);
  });

  it.each([
    ['積む幅', false, PATTERN_ROW_CAPTION, '.dice-pick-caption'],
    ['広い幅', true, PATTERN_TAP_HINT, '.dice-tap-hint'],
  ] as const)('Given 動きを減らす設定（%s） / When 一覧の見出しを見る / Then 長押しの案内は出ない', (_, wide, caption, selector) => {
    // Given
    stubWide(wide);
    // When
    renderRail({ reducedMotion: true });
    // Then
    expect(document.querySelector(selector)!.textContent).toBe(caption);
  });
});

/** 一覧の見える範囲（0〜100）の外に、保存した札（`data-pattern-id` が `mine` 以外で新しいもの）がある箱を作る */
describe('保存して枠を閉じた後、保存した札が一覧の見える所にある', () => {
  const scrolled = vi.fn<(options: ScrollToOptions) => void>();
  const scrollers: Element[] = [];
  const pageScrolled = vi.fn();
  const rect = (left: number, top: number, width: number, height: number): DOMRect =>
    ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => undefined }) as DOMRect;

  beforeEach(() => {
    scrolled.mockReset();
    pageScrolled.mockReset();
    scrollers.length = 0;
    Element.prototype.scrollBy = function (this: Element, options?: ScrollToOptions | number) {
      scrollers.push(this);
      scrolled(options as ScrollToOptions);
    };
    Element.prototype.scrollIntoView = pageScrolled;
    // 一覧は (0,0)〜(100,100)。札は先頭から縦に 60 ずつ・横に 80 ずつ
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      if (this.classList.contains('dice-pattern-cards')) return rect(0, 0, 100, 100);
      const li = this.closest('.dice-pattern-cards > li');
      if (li === null) return rect(0, 0, 0, 0);
      const index = [...li.parentElement!.children].indexOf(li);
      return rect(index * 80, index * 60, 70, 50);
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    delete (Element.prototype as { scrollBy?: unknown }).scrollBy;
    delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
  });

  function saveOne(): void {
    openPanel();
    fireEvent.click(screen.getByRole('button', { name: addLabel(6) }));
    fireEvent.click(screen.getByRole('button', { name: PANEL_SAVE }));
  }

  it.each([
    [false, 'smooth'],
    [true, 'instant'],
  ] as const)('Given 見える範囲の後ろに並ぶ札（動きを減らす=%s） / When 保存して枠を閉じる / Then 一覧だけを札の所まで送り、開いたボタンへフォーカスを戻す', (reducedMotion, behavior) => {
    // Given
    localStorage.setItem(DICE_PATTERNS_KEY, JSON.stringify({ version: 1, items: [{ id: 'a', name: 'A', spec: spec(1, 4) }, { id: 'b', name: 'B', spec: spec(1, 8) }] }));
    renderRail({ reducedMotion });
    saveOne();
    expect(scrolled).not.toHaveBeenCalled();
    // When
    closePanel();
    // Then
    expect(scrolled.mock.calls).toEqual([[{ left: 130, top: 70, behavior }]]);
    expect(scrollers).toEqual([screen.getByRole('list', { name: PATTERNS_HEADING })]);
    expect(pageScrolled).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: BUILD_BUTTON })).toHaveFocus();
  });

  it('Given 見える範囲の後ろに並ぶ札 / When 直して枠を閉じる / Then 直した札の所まで送る', () => {
    // Given
    localStorage.setItem(DICE_PATTERNS_KEY, JSON.stringify({ version: 1, items: [{ id: 'a', name: 'A', spec: spec(1, 4) }, { id: 'b', name: 'B', spec: spec(1, 8) }, { id: 'c', name: 'C', spec: spec(1, 10) }] }));
    renderRail();
    openPanel();
    editLongAgo(patternEditLabel('C 1D10'));
    fireEvent.click(screen.getByRole('button', { name: PANEL_UPDATE }));
    // When
    closePanel();
    // Then
    expect(scrolled.mock.calls).toEqual([[{ left: 130, top: 70, behavior: 'smooth' }]]);
  });

  it('Given 見える範囲の前に隠れた札 / When 直して枠を閉じる / Then 手前へ送る', () => {
    // Given
    localStorage.setItem(DICE_PATTERNS_KEY, JSON.stringify({ version: 1, items: [{ id: 'a', name: 'A', spec: spec(1, 4) }] }));
    renderRail();
    vi.mocked(Element.prototype.getBoundingClientRect).mockImplementation(function (this: Element) {
      return this.classList.contains('dice-pattern-cards') ? rect(100, 100, 100, 100) : rect(40, 30, 70, 50);
    });
    openPanel();
    editLongAgo(patternEditLabel('A 1D4'));
    fireEvent.click(screen.getByRole('button', { name: PANEL_UPDATE }));
    // When
    closePanel();
    // Then
    expect(scrolled.mock.calls).toEqual([[{ left: -60, top: -70, behavior: 'smooth' }]]);
  });

  it('Given 保存せずに開け閉めする・前に保存して閉じた後 / When 枠をもう一度開いて閉じる / Then もう一度は送らない', () => {
    // Given
    renderRail();
    openPanel();
    closePanel();
    expect(scrolled).not.toHaveBeenCalled();
    saveOne();
    closePanel();
    scrolled.mockReset();
    // When
    openPanel();
    act(() => undefined);
    closePanel();
    // Then
    expect(scrolled).not.toHaveBeenCalled();
  });
});

/** 本文の見える範囲（0〜100）の外に、名前の欄（下）と知らせ（上）がある箱を作る */
describe('下端を留めない大きさでも、操作の後に名前の欄と知らせが見える所にある', () => {
  const scrolled = vi.fn<(options: ScrollToOptions) => void>();
  const rect = (top: number, height: number): DOMRect =>
    ({ left: 0, top, width: 100, height, right: 100, bottom: top + height, x: 0, y: top, toJSON: () => undefined }) as DOMRect;
  let nameTop = 300;
  let statusTop = -50;

  beforeEach(() => {
    scrolled.mockReset();
    nameTop = 300;
    statusTop = -50;
    Element.prototype.scrollBy = function (this: Element, options?: ScrollToOptions | number) {
      if (this.classList.contains('dice-panel-body')) scrolled(options as ScrollToOptions);
    };
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      if (this.classList.contains('dice-panel-body')) return rect(0, 100);
      if (this.matches('.dice-saved-name input')) return rect(nameTop, 40);
      if (this.classList.contains('dice-saved-status')) return rect(statusTop, 20);
      return rect(0, 0);
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    delete (Element.prototype as { scrollBy?: unknown }).scrollBy;
  });

  const click = (name: string): void => void fireEvent.click(screen.getByRole('button', { name }));

  it('Given 名前の欄が本文の外 / When 「直す」を押す / Then 欄が全部見える所まで本文を送る', () => {
    // Given
    renderRail();
    openPanel();
    // When
    click(patternEditLabel('1D6'));
    // Then
    expect(scrolled.mock.calls).toEqual([[{ top: 240, behavior: 'instant' }]]);
  });

  it.each([
    ['保存する', [addLabel(6), PANEL_SAVE]],
    ['直す', [patternEditLabel('1D6'), PANEL_UPDATE]],
    ['消す', [patternDeleteLabel('1D6')]],
    ['式が空のまま保存する', [PANEL_SAVE]],
  ] as const)('Given 知らせが本文の外 / When %s / Then 知らせが全部見える所まで本文を送る', (_, buttons) => {
    // Given
    renderRail();
    openPanel();
    // 先に押すのは「直す」か、ダイスを足すボタン
    buttons.slice(0, -1).forEach(editLongAgo);
    scrolled.mockReset();
    // When
    click(buttons.at(-1)!);
    // Then
    expect(scrolled.mock.calls).toEqual([[{ top: -50, behavior: 'instant' }]]);
  });

  it('Given 直している札 / When ほかのタブがその札を消す / Then 知らせは出るが、本文は送らない', () => {
    // Given
    localStorage.setItem(DICE_PATTERNS_KEY, JSON.stringify({ version: 1, items: [{ id: 'a', name: 'A', spec: spec(1, 4) }] }));
    renderRail();
    openPanel();
    click(patternEditLabel('A 1D4'));
    scrolled.mockReset();
    // When
    localStorage.setItem(DICE_PATTERNS_KEY, JSON.stringify({ version: 1, items: [] }));
    act(() => void window.dispatchEvent(new StorageEvent('storage', { key: DICE_PATTERNS_KEY })));
    // Then
    expect(screen.getByRole('status')).toHaveTextContent(PATTERN_REMOVED_ELSEWHERE);
    expect(scrolled).not.toHaveBeenCalled();
  });

  it('Given 名前の欄も知らせも本文の中 / When 直す・消す / Then 本文は送らない', () => {
    // Given
    nameTop = 40;
    statusTop = 0;
    renderRail();
    openPanel();
    // When
    editLongAgo(patternEditLabel('1D6'));
    click(patternDeleteLabel('2D6'));
    // Then
    expect(scrolled).not.toHaveBeenCalled();
  });
});

describe('枠の中の行は、本文の幅に収まる', () => {
  it('Given 項と修正値のある保存した札 / When 枠の一覧を見る / Then 2 つのボタンは 1 組で、式は項の切れ目でだけ折れる', () => {
    // Given
    localStorage.setItem(
      DICE_PATTERNS_KEY,
      JSON.stringify({ version: 1, items: [{ id: 'a', name: 'A', spec: { terms: [...spec(2, 6).terms, { count: 1, sides: 20, color: 'ruby' }], modifier: -3 } }] }),
    );
    renderRail();
    // When
    openPanel();
    // Then
    const row = screen.getByRole('dialog').querySelector('.dice-saved-row')!;
    expect(row.querySelectorAll(':scope > .dice-saved-actions > button')).toHaveLength(2);
    const code = row.querySelector('code')!;
    const pieces = [...code.childNodes].map((node) => (node.nodeName === 'WBR' ? '|' : node.textContent)).join('');
    expect(pieces).toBe(code.textContent!.replace(/(?!^)(?=[+-])/g, '|'));
    expect(pieces.split('|')).toHaveLength(3);
  });

  it('Given 枠を開いている / When 面の行を見る / Then 「へらす」「足す」は 1 組で、狭いときは組ごと次の段へ送れる', () => {
    // Given
    renderRail();
    // When
    openPanel();
    // Then
    const rows = [...screen.getByRole('dialog').querySelectorAll('.dice-face-row')];
    expect(rows.map((row) => row.querySelectorAll(':scope > .dice-face-actions > button').length)).toEqual(rows.map(() => 2));
    expect(rows.length).toBeGreaterThan(0);
  });

  const css = read('src/input.css').replace(/\/\*[\s\S]*?\*\//g, '');
  const body = (selector: string): string => foundBody(rulesOf(css, selector), selector);

  it('Given 保存した札の行 / When 規則を読む / Then 名前と式の幅を先に取り、入らないボタンは次の段へ送る', () => {
    // Given（前提の段は無い）
    // When
    const row = body('.dice-saved-row');
    // Then
    expect(row).toMatch(/flex-wrap:\s*wrap;/);
    expect(body('.dice-saved-label')).toMatch(/flex:\s*1 1 auto;/);
    expect(body('.dice-saved-label code')).toMatch(/overflow-wrap:\s*normal;/);
    expect(body('.dice-saved-actions')).toMatch(/flex-wrap:\s*wrap;/);
  });

  it('Given 面の行・修正値の行 / When 規則を読む / Then 入らないときは折り返す', () => {
    // Given（前提の段は無い）
    // When
    const row = body('.dice-face-row');
    // Then
    expect(row).toMatch(/flex-wrap:\s*wrap;/);
    expect(body('.dice-face-actions')).toMatch(/flex-wrap:\s*wrap;/);
    expect(body('.dice-modifier')).toMatch(/flex-wrap:\s*wrap;/);
  });

  it('Given 名前の欄の入れ物 / When 規則を読む / Then 列は入れ物の幅を超えない（欄の既定の幅や折り返さない見出しに押し広げられない）', () => {
    // Given（前提の段は無い）
    // When
    const name = body('.dice-saved-name');
    // Then
    expect(name).toMatch(/grid-template-columns:\s*minmax\(0, 1fr\);/);
  });

  it('Given 名前の見出しの行と欄 / When 規則を読む / Then 間はブロックの間（--space-2）', () => {
    // Given（前提の段は無い）
    // When
    const name = body('.dice-saved-name');
    // Then
    expect(name).toMatch(/gap:\s*var\(--space-2\);/);
  });
});

describe('枠の下端の CSS', () => {
  const css = read('src/input.css').replace(/\/\*[\s\S]*?\*\//g, '');
  const body = (selector: string): string => foundBody(rulesOf(css, selector), selector);

  it('Given 下端 / When 規則を読む / Then 本文の下端に留め、留める条件は 1 つで、値は 0 か十分に大きな負の 2 通り', () => {
    // Given（前提の段は無い。describe の外で読んだ input.css を見る）
    // When
    const foot = body('.dice-panel-foot');
    const panel = body('.dice-panel-body');
    // Then
    expect(foot).toMatch(/position:\s*sticky;/);
    expect(foot).toMatch(/inset-block-end:\s*min\(0px, var\(--dice-foot-pin\)\);/);
    expect(foot).toMatch(/background:\s*var\(--card-shade\);/);
    expect(panel).toMatch(/padding-block-end:\s*0;/);
    // 傾きが大きいので、境目の前後に中途半端に沈んだ下端ができない
    expect(panel).toMatch(/--dice-foot-pin:\s*calc\(\(85dvh - 26rem\) \* 1000000\);/);
    // 直している間・知らせがある間で、境目を変えない
    expect(css.match(/--dice-foot-pin:/g)).toHaveLength(1);
    expect(css.match(/inset-block-end:[^;]*dvh/g)).toBeNull();
  });

  it('Given 本文 / When 下端より上の操作へフォーカスを移す・下端の中へ移す / Then 留めているときの上の操作だけ、下端の下に隠れない余白で送る', () => {
    // Given（前提の段は無い）
    // When
    const outside = body('.dice-panel-body:not(:has(.dice-panel-foot:focus-within))');
    // Then: 留めない高さでは、同じ条件で余白が 0 になる
    expect(outside).toMatch(/scroll-padding-block-end:\s*clamp\(0px, var\(--dice-foot-pin\), 14rem\);/);
    expect(body('.dice-panel-body')).not.toMatch(/scroll-padding/);
  });

  it('Given 断りの知らせ / When 規則を読む / Then 見出しの行の下の段に全部の幅で出し、成功の知らせと空の入れ物は見出しの行に収める', () => {
    // Given（前提の段は無い）
    // When
    const head = body('.dice-panel-name-head');
    const long = body('.dice-saved-status:not(:empty):not([data-done])');
    // Then
    expect(head).toMatch(/flex-wrap:\s*wrap;/);
    expect(long).toMatch(/flex-basis:\s*100%;/);
    expect(body('.dice-saved-status')).toMatch(/flex:\s*none;/);
  });

  it('Given 知らせと並ぶ見出し・直している印 / When 規則を読む / Then 折り返さず末尾を省き、行の高さを変えない', () => {
    // Given（前提の段は無い）
    // When
    const head = body('.dice-panel-name-head');
    const label = body('.dice-panel-name-head > label');
    // Then
    expect(head).toMatch(/align-items:\s*flex-end;/);
    expect(label).toMatch(/white-space:\s*nowrap;/);
    expect(label).toMatch(/text-overflow:\s*ellipsis;/);
  });

  it('Given 知らせ / When 規則を読む / Then 本文の濃さの太い字で、成功には印を描く', () => {
    // Given（前提の段は無い）
    // When
    const status = body('.dice-panel .dice-saved-status');
    const mark = body(".dice-saved-status[data-done='true']::before");
    // Then
    expect(status).toMatch(/color:\s*var\(--coal\);/);
    expect(status).toMatch(/font-weight:\s*700;/);
    expect(mark).toMatch(/border-width:\s*0 2px 2px 0;/);
  });

  it('Given 文言の無い知らせの入れ物 / When 見出しと同じ升を読む / Then 見えなくして、見出しに重ならない', () => {
    // Given（前提の段は無い）
    // When
    const empty = body('.dice-pick-head > .dice-notice:empty');
    // Then
    expect(empty).toMatch(/visibility:\s*hidden;/);
  });

  it('Given 脇の見出しの行 / When 規則を読む / Then 案内とボタンが並ばない幅では折り返す', () => {
    // Given（前提の段は無い）
    // When
    const head = body('.dice-rail-panel-head');
    // Then
    expect(head).toMatch(/flex-wrap:\s*wrap;/);
  });
});
