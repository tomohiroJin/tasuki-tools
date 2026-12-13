import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RollView } from '@tasuki/dice-core';
import { DiceRail } from '../src/components/DiceRail';
import {
  BUILD_BUTTON,
  BUILD_BUTTON_WIDE,
  NOTATION_HINT,
  NOTATION_LABEL,
  PANEL_ROLL,
  PANEL_SAVE,
  PANEL_UPDATE,
  PATTERNS_HEADING,
  PATTERN_NAME_LABEL,
  PATTERN_REMOVED_ELSEWHERE,
  PATTERN_SAVED,
  RAIL_TABS_LABEL,
  addLabel,
  editingNote,
  patternDeleteLabel,
  patternEditLabel,
  patternsFullText,
  patternsHiddenText,
} from '../src/copy-input';
import { MAX_PATTERNS } from '../src/input/patterns';
import { LAST_EMPTY, LAST_LABEL, LOG_HEADING } from '../src/copy-result';
import { DICE_PATTERNS_KEY } from '../src/storage/dice-patterns';
import { rollView } from './support/dice-states';

/** @requirements #769（盤の脇の手元: 直前の札・保存したパターン・ログ・式の欄。枠の保存・直す・消す） */

function stubWide(wide: boolean): void {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: wide && query === '(width >= 64rem)',
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

function renderRail(rolls: RollView[] = []) {
  const onRoll = vi.fn();
  render(
    <DiceRail
      canOperate
      rolling={false}
      onRoll={onRoll}
      rolls={rolls}
      you="p1"
      sinceReceivedMs={5000}
      reducedMotion
      canReveal
      onReveal={vi.fn()}
      onQualitySlot={vi.fn()}
    />,
  );
  return { onRoll };
}

beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

describe('直前の結果の札', () => {
  it('Given 振りが無い / When 見る / Then 「まだ振っていません」の札が同じ形で出る（グループ名は「直前の結果」）', () => {
    renderRail();
    const group = screen.getByRole('group', { name: LAST_LABEL });
    expect(group).toHaveTextContent(LAST_EMPTY);
  });

  it('Given 2 回振った / When 見る / Then 最新の 1 件（誰が・式・合計）だけを出す', () => {
    renderRail([rollView({ id: 'a', expr: '1D6', total: 2, dice: [{ sides: 6, color: 'ruby', value: 2 }], modifier: 0 }), rollView({ id: 'b', expr: '2D6+1', total: 8 })]);
    const group = screen.getByRole('group', { name: LAST_LABEL });
    expect(group).toHaveTextContent('2D6+1');
    expect(group).toHaveTextContent('あや');
    expect(within(group).getByRole('img', { name: /8/ })).toBeInTheDocument();
  });

  it('Given 他人の伏せた振りが最新 / When 見る / Then 合計は出さず「？」', () => {
    renderRail([rollView({ id: 'h', by: { id: 'p2', name: 'ゆう' }, secret: true, revealed: false, total: undefined as never, dice: [] })]);
    const group = screen.getByRole('group', { name: LAST_LABEL });
    expect(group).toHaveTextContent('？');
    expect(group).not.toHaveTextContent('8');
  });
});

describe('積む幅（既定）', () => {
  it('Given 開いた直後 / When 見る / Then ログは閉じていて DOM に無く、「ログ N」で開く。Esc ではなく閉じるボタンで閉じるとフォーカスはボタンへ戻る', () => {
    renderRail([rollView()]);
    expect(screen.queryByRole('region', { name: LOG_HEADING })).not.toBeInTheDocument();
    const opener = screen.getByRole('button', { name: /^ログ 1$/ });
    fireEvent.click(opener);
    const dialog = screen.getByRole('dialog', { name: LOG_HEADING });
    expect(within(dialog).getByRole('region', { name: LOG_HEADING })).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: '閉じる' }));
    expect(screen.queryByRole('region', { name: LOG_HEADING })).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });

  it('Given 保存したパターンの選ぶ欄 / When 1D20 を選ぶ / Then 式の欄が書き換わり、欄は選んだパターンを示す', () => {
    renderRail();
    const select = screen.getByRole('combobox', { name: PATTERNS_HEADING });
    fireEvent.change(select, { target: { value: 'initial:1D20' } });
    expect(screen.getByLabelText(NOTATION_LABEL)).toHaveValue('1D20');
    expect(select).toHaveValue('initial:1D20');
  });

  // 閉じた欄の矢印キーは、Chrome（Windows・Linux）と Firefox で change を出す。毎回「選ぶ」へ戻すと 1 つ目にしか届かなかった（12 回目）
  it('Given 保存したパターンが 6 つ / When 閉じた欄で矢印キーのように change が続く / Then 2 つ目以降のパターンへ進み、式も追って替わる', () => {
    renderRail();
    const select = screen.getByRole('combobox', { name: PATTERNS_HEADING });
    const options = [...select.querySelectorAll('option')].filter((option) => option.value !== '');
    expect(options.length).toBeGreaterThanOrEqual(6);
    for (const option of options) {
      fireEvent.change(select, { target: { value: option.value } });
      expect(select).toHaveValue(option.value);
      expect(screen.getByLabelText(NOTATION_LABEL)).toHaveValue(option.value.replace('initial:', ''));
    }
  });

  it('Given 選んだパターン / When 欄を離れても、式を直すまでは / Then 欄は選んだパターンのまま。式を直すと「選ぶ」に戻り、同じパターンをもう一度選べる', () => {
    renderRail();
    const select = screen.getByRole('combobox', { name: PATTERNS_HEADING });
    fireEvent.change(select, { target: { value: 'initial:2D6' } });
    fireEvent.blur(select);
    expect(select).toHaveValue('initial:2D6');
    fireEvent.change(screen.getByLabelText(NOTATION_LABEL), { target: { value: '9D6' } });
    expect(select).toHaveValue('');
    fireEvent.change(select, { target: { value: 'initial:2D6' } });
    expect(screen.getByLabelText(NOTATION_LABEL)).toHaveValue('2D6');
    expect(select).toHaveValue('initial:2D6');
  });
});

describe('幅をまたいだ後の「ログ N」', () => {
  /** 幅の変化を届けられる matchMedia（`(width >= 64rem)` だけ）。`set(true)` で広い幅になる */
  function controllableWidth() {
    let wide = false;
    const listeners = new Set<() => void>();
    vi.stubGlobal('matchMedia', (query: string) => ({
      get matches() {
        return wide && query === '(width >= 64rem)';
      },
      media: query,
      addEventListener: (_: string, fn: () => void) => listeners.add(fn),
      removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
    }));
    return (next: boolean) => {
      wide = next;
      act(() => listeners.forEach((fn) => fn()));
    };
  }

  it('Given 積む幅でログのシートを開いたまま / When 広い幅へ → 積む幅へ戻る / Then 「ログ N」を押すと開く', () => {
    const setWide = controllableWidth();
    renderRail([rollView()]);
    fireEvent.click(screen.getByRole('button', { name: /^ログ 1$/ }));
    expect(screen.getByRole('dialog', { name: LOG_HEADING })).toBeInTheDocument();
    setWide(true);
    setWide(false);
    // シートは閉じた状態に戻っている（開いたまま残らない）
    expect(screen.queryByRole('region', { name: LOG_HEADING })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^ログ 1$/ }));
    expect(within(screen.getByRole('dialog', { name: LOG_HEADING })).getByRole('region', { name: LOG_HEADING })).toBeInTheDocument();
  });
});

describe('幅をまたいで作り直されるログの書き出し（#766）', () => {
  it('Given 積む幅のシートで入れた / When 分をまたいで広い幅のタブへ替わり、また入れる / Then 入れる文は同じ（見出しの時刻が替わらない）', () => {
    vi.useFakeTimers();
    vi.setSystemTime(Date.UTC(2026, 11, 5, 5, 5, 59));
    let wide = false;
    const listeners = new Set<() => void>();
    vi.stubGlobal('matchMedia', (query: string) => ({
      get matches() {
        return wide && query === '(width >= 64rem)';
      },
      media: query,
      addEventListener: (_: string, fn: () => void) => listeners.add(fn),
      removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
    }));
    const put = vi.fn();
    render(
      <DiceRail
        canOperate
        rolling={false}
        onRoll={vi.fn()}
        rolls={[rollView({ elapsedMs: 1000 })]}
        you="p1"
        sinceReceivedMs={5000}
        reducedMotion
        canReveal
        onReveal={vi.fn()}
        onQualitySlot={vi.fn()}
        takeaway={{ put, statusOf: () => 'idle' }}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /^ログ 1$/ }));
    fireEvent.click(screen.getByRole('button', { name: '持ち帰りに入れる' }));
    vi.setSystemTime(Date.UTC(2026, 11, 5, 5, 9, 0));
    wide = true;
    act(() => listeners.forEach((fn) => fn()));
    fireEvent.click(screen.getByRole('tab', { name: /^ログ/ }));
    fireEvent.click(screen.getByRole('button', { name: '持ち帰りに入れる' }));
    expect(put).toHaveBeenCalledTimes(2);
    expect(put.mock.calls[1]![1]).toBe(put.mock.calls[0]![1]);
    vi.useRealTimers();
  });
});

describe('広い幅の式の説明（#769 レビュー 1 回目 1）', () => {
  it('Given 広い幅 / When パターンのタブ・ログのタブを見る / Then 見える式の説明はパターンのタブの下だけ（ログのタブには出さない）。式の欄の読み上げの説明は変わらず、式の欄の高さはタブで動かない', () => {
    stubWide(true);
    renderRail([rollView()]);
    const visible = (): HTMLElement[] => screen.getAllByText(NOTATION_HINT).filter((el) => !el.classList.contains('ui-visually-hidden'));
    expect(visible()).toHaveLength(1);
    expect(visible()[0]).toHaveClass('dice-rail-hint');
    expect(visible()[0]).toHaveAttribute('aria-hidden', 'true');
    fireEvent.click(within(screen.getByRole('tablist', { name: RAIL_TABS_LABEL })).getAllByRole('tab')[1]!);
    expect(visible()).toHaveLength(0);
    expect(document.querySelector('.dice-form .ui-visually-hidden')).toHaveTextContent(NOTATION_HINT);
    expect(screen.getByLabelText(NOTATION_LABEL)).toHaveAccessibleDescription(NOTATION_HINT);
  });
});

describe('手元の data-tab（#769 レビュー 2 回目 2）', () => {
  it('Given 広い幅 / When パターンのタブ・ログのタブを選ぶ / Then 手元と中ほどが選んだタブの名前を持つ（CSS が札の下限を当てる）。積む幅の手元は持たない', () => {
    stubWide(true);
    renderRail([rollView()]);
    const rail = document.querySelector('.dice-rail')!;
    const panel = document.querySelector('.dice-rail-panel')!;
    expect(rail).toHaveAttribute('data-tab', 'patterns');
    expect(panel).toHaveAttribute('data-tab', 'patterns');
    fireEvent.click(within(screen.getByRole('tablist', { name: RAIL_TABS_LABEL })).getAllByRole('tab')[1]!);
    expect(rail).toHaveAttribute('data-tab', 'log');
    expect(panel).toHaveAttribute('data-tab', 'log');
  });

  it('Given 積む幅 / When 見る / Then 手元は data-tab を持たない', () => {
    renderRail();
    expect(document.querySelector('.dice-rail')).not.toHaveAttribute('data-tab');
  });
});

describe('広い幅（脇のタブ）', () => {
  it('Given 広い幅 / When 見る / Then タブ「パターン」が選ばれ、札は式の欄を書き換える。ログのタブはキーボード（→・Home・End）でも移れる', () => {
    stubWide(true);
    renderRail([rollView()]);
    const tablist = screen.getByRole('tablist', { name: RAIL_TABS_LABEL });
    const [patterns, log] = within(tablist).getAllByRole('tab');
    expect(patterns).toHaveAttribute('aria-selected', 'true');
    expect(log).toHaveAttribute('aria-selected', 'false');
    fireEvent.click(screen.getByRole('button', { name: '2D6' }));
    expect(screen.getByLabelText(NOTATION_LABEL)).toHaveValue('2D6');
    fireEvent.keyDown(patterns!, { key: 'ArrowRight' });
    expect(log).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('region', { name: LOG_HEADING })).toBeInTheDocument();
    fireEvent.keyDown(log!, { key: 'Home' });
    expect(patterns).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(patterns!, { key: 'End' });
    expect(log).toHaveAttribute('aria-selected', 'true');
  });

  it('Given 広い幅 / When 「式を組む・保存」を押す / Then 枠が開く', () => {
    stubWide(true);
    renderRail();
    fireEvent.click(screen.getByRole('button', { name: BUILD_BUTTON_WIDE }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});

describe('式を組む・保存する枠', () => {
  function openPanel(): void {
    fireEvent.click(screen.getByRole('button', { name: BUILD_BUTTON }));
  }

  it('Given 2D6 を組んで名前を付けた / When 保存する / Then 一覧に出て、端末に書かれ、知らせが出る', () => {
    renderRail();
    openPanel();
    fireEvent.click(screen.getByRole('button', { name: addLabel(6) }));
    fireEvent.click(screen.getByRole('button', { name: addLabel(6) }));
    fireEvent.change(screen.getByLabelText(PATTERN_NAME_LABEL), { target: { value: '攻撃' } });
    fireEvent.click(screen.getByRole('button', { name: PANEL_SAVE }));
    expect(screen.getByRole('status')).toHaveTextContent(PATTERN_SAVED);
    expect(screen.getByRole('button', { name: patternEditLabel('攻撃 2D6') })).toBeInTheDocument();
    expect(localStorage.getItem(DICE_PATTERNS_KEY)).toContain('攻撃');
    // 保存できたら名前の欄は空に戻る（続けて別の式を保存できる）
    expect(screen.getByLabelText(PATTERN_NAME_LABEL)).toHaveValue('');
  });

  it('Given 式が空 / When 保存する / Then 保存せず、理由を知らせる（aria-disabled のまま押せて理由が出る）', () => {
    renderRail();
    openPanel();
    fireEvent.click(screen.getByRole('button', { name: PANEL_SAVE }));
    expect(screen.getByRole('status')).not.toBeEmptyDOMElement();
    expect(localStorage.getItem(DICE_PATTERNS_KEY)).toBeNull();
  });

  it('Given 式が空 / When 枠の「この式で振る」を押す / Then 振れない理由が枠の中に出て（読み上げの対象）、枠は開いたまま', () => {
    const { onRoll } = renderRail();
    openPanel();
    fireEvent.click(screen.getByRole('button', { name: PANEL_ROLL }));
    const dialog = screen.getByRole('dialog');
    const reason = dialog.querySelector('.dice-panel-error');
    expect(reason).not.toBeNull();
    expect(reason).toHaveAttribute('role', 'status');
    expect(reason).not.toBeEmptyDOMElement();
    expect(onRoll).not.toHaveBeenCalled();
    // 枠を閉じた後は外の欄に出る理由が残るので、枠の中の知らせは枠を開いている間だけ。振れたら出ない
    fireEvent.click(within(dialog).getByRole('button', { name: addLabel(6) }));
    fireEvent.click(within(dialog).getByRole('button', { name: PANEL_ROLL }));
    expect(onRoll).toHaveBeenCalledTimes(1);
    expect(dialog.querySelector('.dice-panel-error')).toBeNull();
  });

  it('Given 保存したパターン / When 直す→式を変えて「この式で直す」 / Then 同じ札が新しい式になる', () => {
    renderRail();
    openPanel();
    fireEvent.click(screen.getByRole('button', { name: patternEditLabel('1D6') }));
    expect(screen.getByLabelText(PATTERN_NAME_LABEL)).toHaveValue('');
    fireEvent.change(screen.getByLabelText(PATTERN_NAME_LABEL), { target: { value: '小さい' } });
    fireEvent.click(screen.getByRole('button', { name: addLabel(6) }));
    fireEvent.click(screen.getByRole('button', { name: PANEL_UPDATE }));
    expect(screen.getByRole('button', { name: patternEditLabel('小さい 2D6') })).toBeInTheDocument();
  });

  it('Given 保存したパターン / When 消す / Then 一覧から無くなり、フォーカスは次の札の「直す」へ移る', () => {
    renderRail();
    openPanel();
    fireEvent.click(screen.getByRole('button', { name: patternDeleteLabel('1D6') }));
    expect(screen.queryByRole('button', { name: patternEditLabel('1D6') })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: patternEditLabel('2D6') })).toHaveFocus();
  });

  describe('他のタブでの変更・上限を超えた保存値（#769 レビュー 2 回目 7・8）', () => {
    const spec = { terms: [{ count: 2, sides: 6, color: 'auto' }], modifier: 0 };
    const put = (items: unknown[]): void => localStorage.setItem(DICE_PATTERNS_KEY, JSON.stringify({ version: 1, items }));
    const valid = (n: number): unknown[] => Array.from({ length: n }, (_, i) => ({ id: `v${i}`, name: `札${i}`, spec }));

    it('Given 直している途中 / When 他のタブがその札を消した（storage イベント） / Then 直している印を片付け、理由を知らせる', () => {
      renderRail();
      openPanel();
      fireEvent.click(screen.getByRole('button', { name: patternEditLabel('1D6') }));
      expect(screen.getByText(editingNote('1D6'))).toBeInTheDocument();
      put([{ id: 'keep', name: '', spec }]);
      act(() => {
        window.dispatchEvent(new StorageEvent('storage', { key: DICE_PATTERNS_KEY }));
      });
      expect(screen.queryByText(editingNote('1D6'))).not.toBeInTheDocument();
      expect(screen.getByRole('status')).toHaveTextContent(PATTERN_REMOVED_ELSEWHERE);
      expect(screen.getByLabelText(PATTERN_NAME_LABEL)).toHaveValue('');
    });

    it('Given 直している途中 / When 自分でその札を消す / Then 「他の画面で消された」とは言わない', () => {
      renderRail();
      openPanel();
      fireEvent.click(screen.getByRole('button', { name: patternEditLabel('1D6') }));
      fireEvent.click(screen.getByRole('button', { name: patternDeleteLabel('1D6') }));
      expect(screen.getByRole('status')).not.toHaveTextContent(PATTERN_REMOVED_ELSEWHERE);
    });

    it('Given 有効 20 件＋合わない 1 件 / When 枠を開く / Then 一覧の下に、読めない・表示しきれない件数の説明が出る', () => {
      put([...valid(20), { broken: true }]);
      renderRail();
      openPanel();
      expect(screen.getByText(patternsHiddenText(1))).toBeInTheDocument();
    });

    it('Given 全部が読めない項目 / When 保存する / Then 「消してから保存」とは言わず、読めない件数を言う', () => {
      put(Array.from({ length: 20 }, () => ({ broken: true })));
      renderRail();
      openPanel();
      fireEvent.click(screen.getByRole('button', { name: addLabel(6) }));
      fireEvent.click(screen.getByRole('button', { name: PANEL_SAVE }));
      const status = screen.getByRole('status');
      expect(status).toHaveTextContent(patternsFullText(MAX_PATTERNS, 0, 20));
      expect(status).not.toHaveTextContent('消して');
    });

    it('Given 有効 20 件＋合わない 1 件 / When 保存する / Then 断る文は、消せる札があることと、読めない件数の両方を言う', () => {
      put([...valid(20), { broken: true }]);
      renderRail();
      openPanel();
      fireEvent.click(screen.getByRole('button', { name: addLabel(6) }));
      fireEvent.click(screen.getByRole('button', { name: PANEL_SAVE }));
      expect(screen.getByRole('status')).toHaveTextContent(patternsFullText(MAX_PATTERNS, 20, 1));
      expect(patternsFullText(MAX_PATTERNS, 20, 1)).toContain('消して');
    });
  });

  it('Given 別のタブが先に消した札 / When 消す / Then 一覧は端末の最新になり、フォーカスの移し先を残さない（次の変更で勝手に動かない）', () => {
    renderRail();
    openPanel();
    const spec = { terms: [{ count: 2, sides: 6, color: 'auto' }], modifier: 0 };
    localStorage.setItem(DICE_PATTERNS_KEY, JSON.stringify({ version: 1, items: [{ id: 'keep', name: '', spec }] }));
    fireEvent.click(screen.getByRole('button', { name: patternDeleteLabel('1D6') }));
    expect(screen.queryByRole('button', { name: patternEditLabel('1D6') })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: patternEditLabel('2D6') })).not.toHaveFocus();
    // 後で別の札を足しても、前の消す操作の移し先でフォーカスが奪われない
    fireEvent.change(screen.getByLabelText(PATTERN_NAME_LABEL), { target: { value: 'x' } });
    fireEvent.click(screen.getByRole('button', { name: PANEL_SAVE }));
    expect(screen.getByRole('button', { name: patternEditLabel('2D6') })).not.toHaveFocus();
  });
});
