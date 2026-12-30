/**
 * @requirements #899（ログを「自分の振り」に絞る。絞りはこの画面だけで、ログの行と書き出しに効く）
 *
 * 絞りは止まった新しい 200 件（`shownRollsOf`）の結果に掛け、
 * ログの行と書き出しだけに効く（タブ「ログ N」・直前の札・持ち帰りの帯・件数の知らせは全員分）。
 */
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LOG_VIEW_LIMIT } from '@tasuki/dice-core';
import type { RollView } from '@tasuki/dice-core';
import { saveResumeIdentity } from '@tasuki/sync-client';
import { App } from '../src/App';
import { DiceRail } from '../src/components/DiceRail';
import {
  COPY_BUTTON,
  CSV_BUTTON,
  LAST_LABEL,
  LOG_EMPTY,
  LOG_MINE_EMPTY,
  LOG_SCOPE_ALL,
  LOG_SCOPE_LABEL,
  LOG_SCOPE_MINE,
  LOG_TAKEAWAY_HEADING,
  logFullText,
} from '../src/copy-result';
import { downloadTextFile } from '../src/platform/download';
import { JOINED, RESUME, ROSTER_FRAME, ScriptedWebSocket, diceFrame, latestSocket, openLog, rollView } from './support/dice-states';

vi.mock('../src/platform/download', () => ({ downloadTextFile: vi.fn() }));
vi.mock('../src/router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/router')>()),
  redirectTo: vi.fn(),
}));

const NOW = Date.UTC(2026, 11, 5, 5, 5, 59);
const OTHER = { id: 'p2', name: 'ゆう' };

/** 幅の変化を届けられる matchMedia（`(width >= 64rem)` だけ） */
function controllableWidth(initial: boolean) {
  let wide = initial;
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

const settled = (over: Partial<RollView> = {}) => rollView({ elapsedMs: 1000, ...over });
const mine = (id: string) => settled({ id, expr: `mine-${id}` });
const theirs = (id: string) => settled({ id, expr: `theirs-${id}`, by: OTHER });

const rail = (rolls: RollView[]) => (
  <DiceRail
    canOperate
    rolling={false}
    onRoll={vi.fn()}
    rolls={rolls}
    you="p1"
    sinceReceivedMs={0}
    reducedMotion={false}
    canReveal
    onReveal={vi.fn()}
    onClear={vi.fn()}
    cleared={0}
    onQualitySlot={vi.fn()}
  />
);

const scopeGroup = (): HTMLElement => screen.getByRole('group', { name: LOG_SCOPE_LABEL });
const scopeButton = (name: string): HTMLElement => within(scopeGroup()).getByRole('button', { name });
const choose = (name: string): void => {
  fireEvent.click(scopeButton(name));
};
const exprs = (): string[] => [...document.querySelectorAll('.dice-entry-expr')].map((el) => el.textContent ?? '');
const press = async (name: string): Promise<void> => {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name }));
  });
};

/** クリップボードへ書いた文を受ける */
function stubClipboard() {
  const writeText = vi.fn((_text: string) => Promise.resolve());
  vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
  return writeText;
}
/** Markdown の表の本体（見出し 2 行と表の頭 2 行を除く） */
const tableRows = (markdown: string): string[] => markdown.split('\n').slice(4).filter((line) => line !== '');

beforeEach(() => {
  localStorage.clear();
  vi.mocked(downloadTextFile).mockClear();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('切り替え（全員 / 自分）', () => {
  /** @requirements #910（切り替えと、取り出す操作を、形と置き場所の両方で分ける） */
  it('Given ログを開いた / When 見出しの行を見る / Then 切り替えは部品の丸いボタンでなく、見出し → 切り替え → 「リセット」 → 書き出しの順に並ぶ', () => {
    // Given
    render(rail([mine('1')]));

    // When
    openLog();

    // Then
    const head = document.querySelector('.dice-log-head')!;
    const names = [...head.querySelectorAll('h2, button')].map((el) => el.textContent);
    expect(names).toEqual(['ログ', LOG_SCOPE_ALL, LOG_SCOPE_MINE, 'リセット', COPY_BUTTON, CSV_BUTTON]);
    expect([scopeButton(LOG_SCOPE_ALL), scopeButton(LOG_SCOPE_MINE)].map((b) => b.classList.contains('ui-button'))).toEqual([false, false]);
    expect([...head.querySelectorAll('.dice-log-take > button')].map((b) => b.textContent)).toEqual([COPY_BUTTON, CSV_BUTTON]);
  });

  it('Given ログを開いた / When 見る / Then 「全員」「自分」の組があり、はじめは「全員」が選ばれ、全員の行が出る', () => {
    // Given
    render(rail([mine('1'), theirs('2')]));

    // When
    openLog();

    // Then
    expect(scopeButton(LOG_SCOPE_ALL)).toHaveAttribute('aria-pressed', 'true');
    expect(scopeButton(LOG_SCOPE_MINE)).toHaveAttribute('aria-pressed', 'false');
    expect(exprs()).toEqual(['theirs-2', 'mine-1']);
  });

  it('Given 2 人の振り / When 「自分」を選ぶ・「全員」へ戻す / Then 自分の行だけになり、戻すと全員の行になる', () => {
    // Given
    render(rail([mine('1'), theirs('2'), mine('3')]));
    openLog();

    // When
    choose(LOG_SCOPE_MINE);

    // Then
    expect(scopeButton(LOG_SCOPE_MINE)).toHaveAttribute('aria-pressed', 'true');
    expect(scopeButton(LOG_SCOPE_ALL)).toHaveAttribute('aria-pressed', 'false');
    expect(exprs()).toEqual(['mine-3', 'mine-1']);

    // When
    choose(LOG_SCOPE_ALL);

    // Then
    expect(exprs()).toEqual(['mine-3', 'theirs-2', 'mine-1']);
  });

  it('Given 他人の振りだけ / When 「自分」を選ぶ / Then 自分の振りが無いと言い、書き出しは押せない', () => {
    // Given
    render(rail([theirs('1')]));
    openLog();

    // When
    choose(LOG_SCOPE_MINE);

    // Then
    expect(screen.getByText(LOG_MINE_EMPTY)).toBeInTheDocument();
    expect(screen.queryByText(LOG_EMPTY)).toBeNull();
    expect(exprs()).toEqual([]);
    expect(screen.getByRole('button', { name: COPY_BUTTON })).toBeDisabled();
    expect(screen.getByRole('button', { name: CSV_BUTTON })).toBeDisabled();
  });

  it('Given 誰も振っていない / When 「全員」「自分」を見る / Then どちらも「まだ振られていません」', () => {
    // Given
    render(rail([]));

    // When
    openLog();

    // Then
    expect(screen.getByText(LOG_EMPTY)).toBeInTheDocument();

    // When
    choose(LOG_SCOPE_MINE);

    // Then
    expect(screen.getByText(LOG_EMPTY)).toBeInTheDocument();
    expect(screen.queryByText(LOG_MINE_EMPTY)).toBeNull();
  });
});

describe('絞りは、止まった新しい 200 件の結果に掛ける', () => {
  /** 自分の 2 件が古く、その後に他人が 199 件振った（全員分で見える自分の行は 1 件だけ） */
  const rolls = [mine('old'), mine('edge'), ...Array.from({ length: LOG_VIEW_LIMIT - 1 }, (_, i) => theirs(`t${i}`))];

  it('Given 自分の古い振りが全員分の 200 件の外 / When 「自分」を選ぶ / Then その行は出ない', () => {
    // Given
    render(rail(rolls));
    openLog();

    // When
    choose(LOG_SCOPE_MINE);

    // Then
    expect(exprs()).toEqual(['mine-edge']);
  });

  it('Given 上限に届いたログ / When 「自分」を選ぶ / Then 件数の知らせ・「ログ N」・直前の札は全員分のまま', () => {
    // Given
    render(rail(rolls));
    openLog();
    const note = logFullText(LOG_VIEW_LIMIT);
    expect(screen.getByText(note)).toBeInTheDocument();

    // When
    choose(LOG_SCOPE_MINE);

    // Then
    expect(screen.getByText(note)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^ログ \d+$/, hidden: true })).toHaveTextContent(`ログ ${LOG_VIEW_LIMIT}`);
    expect(screen.getByRole('group', { name: LAST_LABEL, hidden: true })).toHaveTextContent(`theirs-t${LOG_VIEW_LIMIT - 2}`);
  });
});

describe('選んだ切り替えは保つ（端末には覚えない）', () => {
  const rolls = [mine('1'), theirs('2')];

  it('Given 広い幅で「自分」 / When パターンのタブへ移って戻る / Then 「自分」のまま', () => {
    // Given
    controllableWidth(true);
    render(rail(rolls));
    openLog();
    choose(LOG_SCOPE_MINE);

    // When
    fireEvent.click(screen.getByRole('tab', { name: 'パターン' }));
    openLog();

    // Then
    expect(scopeButton(LOG_SCOPE_MINE)).toHaveAttribute('aria-pressed', 'true');
    expect(exprs()).toEqual(['mine-1']);
  });

  it('Given 積む幅で「自分」 / When シートを閉じて開き直す / Then 「自分」のまま', () => {
    // Given
    controllableWidth(false);
    render(rail(rolls));
    openLog();
    choose(LOG_SCOPE_MINE);

    // When
    fireEvent.click(screen.getByRole('button', { name: '閉じる' }));

    // Then
    expect(screen.queryByRole('group', { name: LOG_SCOPE_LABEL })).toBeNull();

    // When
    openLog();

    // Then
    expect(exprs()).toEqual(['mine-1']);
  });

  it('Given 「自分」 / When 幅の段が変わる（積む → 広い） / Then 「自分」のまま', () => {
    // Given
    const setWide = controllableWidth(false);
    render(rail(rolls));
    openLog();
    choose(LOG_SCOPE_MINE);

    // When
    setWide(true);
    openLog();

    // Then
    expect(exprs()).toEqual(['mine-1']);
  });

  it('Given 「自分」を選んだ / When 作り直す（再読み込み） / Then 「全員」で始まり、端末には何も書いていない', () => {
    // Given
    const first = render(rail(rolls));
    openLog();
    choose(LOG_SCOPE_MINE);
    expect(localStorage).toHaveLength(0);

    // When
    first.unmount();
    render(rail(rolls));
    openLog();

    // Then
    expect(scopeButton(LOG_SCOPE_ALL)).toHaveAttribute('aria-pressed', 'true');
  });
});

describe('切り替えたら、一覧は先頭から', () => {
  const ROW = 100;
  const defineLayout = (): void => {
    Object.defineProperty(HTMLElement.prototype, 'offsetTop', {
      configurable: true,
      get(this: HTMLElement) {
        return this.dataset.roll === undefined ? 0 : [...(this.parentElement?.children ?? [])].indexOf(this) * ROW;
      },
    });
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
      configurable: true,
      get(this: HTMLElement) {
        return this.dataset.roll === undefined ? 0 : ROW;
      },
    });
  };
  afterEach(() => {
    Reflect.deleteProperty(HTMLElement.prototype, 'offsetTop');
    Reflect.deleteProperty(HTMLElement.prototype, 'offsetHeight');
  });

  it.each([
    ['読んでいた行が残る', 'mine'],
    ['読んでいた行が消える', 'theirs'],
  ])('Given 途中の行を読んでいる（%s） / When 「自分」を選ぶ / Then 先頭（送り 0）になる', (_label, at) => {
    // Given
    defineLayout();
    // 新しい順の 3 番目（送り 250）が at の振り
    const rolls = [mine('a'), mine('b'), at === 'mine' ? mine('c') : theirs('c'), mine('d'), mine('e')];
    render(rail(rolls));
    openLog();
    const region = screen.getByRole('region', { name: 'ログの一覧' });
    Object.defineProperty(region, 'scrollTop', { configurable: true, writable: true, value: 250 });
    fireEvent.scroll(region);

    // When
    choose(LOG_SCOPE_MINE);

    // Then
    expect(region.scrollTop).toBe(0);
  });
});

describe('書き出しは見えている行だけ', () => {
  const rolls = [theirs('1'), mine('2'), theirs('3'), mine('4')];

  it.each([COPY_BUTTON, CSV_BUTTON])('Given 「全員」で「%s」を押した / When 「自分」にし、しばらくして「全員」へ戻す / Then 前の結果の知らせは出ない', async (button) => {
    // Given
    vi.useFakeTimers();
    // 見出しの時刻は分まで。分をまたぐと文が変わり、同じ文に戻る場面にならない
    vi.setSystemTime(new Date(2026, 11, 5, 14, 5, 0));
    stubClipboard();
    render(rail(rolls));
    openLog();
    const status = document.querySelector('.dice-log-export-status');
    await press(button);
    expect(status).not.toBeEmptyDOMElement();

    // When
    choose(LOG_SCOPE_MINE);
    act(() => vi.advanceTimersByTime(10_000));
    choose(LOG_SCOPE_ALL);

    // Then
    expect(status).toBeEmptyDOMElement();
  });

  it('Given 「自分」 / When Markdown でコピー / Then 自分の行だけが、通し番号 1 から入る', async () => {
    // Given
    const writeText = stubClipboard();
    render(rail(rolls));
    openLog();
    choose(LOG_SCOPE_MINE);

    // When
    await press(COPY_BUTTON);

    // Then
    const rows = tableRows(writeText.mock.calls[0]![0]);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatch(/^\| 1 \| あや \| {2}\| mine-2 \|/);
    expect(rows[1]).toMatch(/^\| 2 \| あや \| {2}\| mine-4 \|/);
  });

  it('Given 「自分」 / When CSV で保存 / Then 自分の行だけが、通し番号 1 から入る', async () => {
    // Given
    render(rail(rolls));
    openLog();
    choose(LOG_SCOPE_MINE);

    // When
    await press(CSV_BUTTON);

    // Then
    const lines = vi.mocked(downloadTextFile).mock.calls[0]![1].split('\r\n').filter((line) => line !== '').slice(1);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatch(/^"1","あや","","mine-2",/);
    expect(lines[1]).toMatch(/^"2","あや","","mine-4",/);
  });
});

describe('持ち帰りの帯は、絞っていても全員分', () => {
  beforeEach(() => {
    ScriptedWebSocket.instances = [];
    vi.stubGlobal('WebSocket', ScriptedWebSocket);
    window.history.replaceState(null, '', '/dice/?room=R1');
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    controllableWidth(true);
  });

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
  const putTexts = (): string[] =>
    latestSocket()
      .sentJson()
      .filter((m) => m.command === 'takeaway.put')
      .map((m) => String(m.markdown));
  const put = (): void => {
    fireEvent.click(screen.getByRole('button', { name: '持ち帰りに入れる' }));
  };

  it('Given 「自分」 / When 持ち帰りに入れる / Then 全員の行が入り、帯の見出しは全員のログと言う', () => {
    // Given
    renderRoom([mine('1'), theirs('2')]);
    openLog();
    choose(LOG_SCOPE_MINE);

    // When
    put();

    // Then
    expect(tableRows(putTexts()[0]!)).toHaveLength(2);
    expect(LOG_TAKEAWAY_HEADING).toContain('全員');
    expect(screen.getByRole('region', { name: LOG_TAKEAWAY_HEADING })).toBeInTheDocument();
  });

  // 見出しの時刻の置き場は「同じ行」の文を揃えるためのもの。絞った行で上書きすると、帯の時刻が押すたびに変わる
  it('Given 「自分」で絞ったまま分をまたぐ / When 「全員」へ戻してコピーする / Then 帯が入れる文と同じ', async () => {
    // Given
    const writeText = stubClipboard();
    renderRoom([mine('1'), theirs('2')]);
    openLog();
    put();

    // When
    vi.setSystemTime(NOW + 3 * 60_000);
    choose(LOG_SCOPE_MINE);
    vi.setSystemTime(NOW + 6 * 60_000);
    choose(LOG_SCOPE_ALL);
    await press(COPY_BUTTON);

    // Then
    expect(writeText.mock.calls[0]![0]).toBe(putTexts()[0]);
  });
});
