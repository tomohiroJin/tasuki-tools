/**
 * 玄関の区画「持ち帰り」（#741・TK-19〜TK-25）。同期フックを通さず、画面が受け取った値をどう映し・何を呼ぶかを見る。
 * 同期フックとの配線は `tests/hub/hub-takeaway.test.tsx` が受け持つ。
 *
 * ダウンロードは偽物に差し替える（端末 I/O）。クリップボードはブラウザの口を差し替える。
 *
 * @requirements #741
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { TakeawayPanel, type TakeawayPanelProps } from '../src/screens/TakeawayPanel.js';
import { downloadTextFile } from '../src/platform/download.js';

vi.mock('../src/platform/download.js', () => ({ downloadTextFile: vi.fn() }));

// 2026-12-07 10:02（UTC）。端末の時間帯は 0 に固定する（日付・時刻の期待を手で書く）
const AT = Date.UTC(2026, 11, 7, 10, 2);
const SECTIONS = [
  { tool: 'poker', slot: 'estimates', markdown: '## 見積もりの記録\n- A: 3', putAt: AT },
  { tool: 'timer', slot: 'session', markdown: 'セッションまとめ\n- 5 分', putAt: AT + 60_000 },
];

const clipboard = { writeText: vi.fn<(text: string) => Promise<void>>() };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(AT + 3_600_000);
  vi.spyOn(Date.prototype, 'getTimezoneOffset').mockReturnValue(0);
  clipboard.writeText.mockReset().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { value: clipboard, configurable: true });
  vi.mocked(downloadTextFile).mockClear();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function show(overrides: Partial<TakeawayPanelProps> = {}) {
  const onRemove = vi.fn<(tool: string, slot: string) => boolean>(() => true);
  const view = render(<TakeawayPanel sections={SECTIONS} connection="online" onRemove={onRemove} {...overrides} />);
  return { onRemove, ...view };
}

const FULL = '# 2026-12-07 会のまとめ（Tasuki）\n\n## 見積もりの記録\n- A: 3\n\n## TDD Mob Pro Timer\n\nセッションまとめ\n- 5 分\n';
/** 「まだ持ち帰っていないもの」の件数の知らせ。役割 `status` ではなく `aria-live` で引く（玄関の画面の `status` を増やさない） */
const pendingNote = (): HTMLElement => document.querySelector<HTMLElement>('.hub-takeaway [aria-live="polite"]')!;
const COPY_FAILED = 'コピーできませんでした。下の欄から選んでコピーしてください';
/** コピーの失敗の読み上げの領域（常に在る。1 つ目は件数の知らせ、2 つ目がこれ）。 */
const failedLive = (): HTMLElement => document.querySelectorAll<HTMLElement>('.hub-takeaway [aria-live="polite"]')[1]!;
const area = () => screen.getByLabelText('持ち帰る Markdown') as HTMLTextAreaElement;
const copyButton = () => screen.getByRole('button', { name: 'まとめてコピー' }) as HTMLButtonElement;
const saveButton = () => screen.getByRole('button', { name: /^\.md で保存/ }) as HTMLButtonElement;

describe('区画「持ち帰り」', () => {
  it('Given 箱を受け取っていない（null） / When 描く / Then 区画を描かない（TK-19）', () => {
    const { container } = show({ sections: null });
    expect(container).toBeEmptyDOMElement();
  });

  it('Given 空の箱 / When 描く / Then 空の文を出し、コピーと保存を押せない（TK-20）', () => {
    show({ sections: [] });

    expect(screen.getByRole('heading', { name: '持ち帰り' })).toBeInTheDocument();
    expect(screen.getByText(/まだ入っていません/)).toBeInTheDocument();
    expect(copyButton().disabled).toBe(true);
    expect(saveButton().disabled).toBe(true);
  });

  it('Given 2 節 / When 描く / Then 道具の名前・見出し・時刻と外すを並べ、全文を読むだけの欄に出す（TK-21）', () => {
    show();

    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(within(items[0]!).getByText('Planning Poker')).toBeInTheDocument();
    expect(within(items[0]!).getByText('見積もりの記録')).toBeInTheDocument();
    expect(within(items[0]!).getByText('10:02')).toBeInTheDocument();
    expect(within(items[0]!).getByRole('button', { name: /外す/ })).toBeInTheDocument();
    // 見出しの無い節（timer）は、1 行目の字が見出しになる（道具の名前を 2 回並べない）
    expect(within(items[1]!).getAllByText('TDD Mob Pro Timer')).toHaveLength(1);
    expect(within(items[1]!).getByText('セッションまとめ')).toBeInTheDocument();
    expect(within(items[1]!).getByText('10:03')).toBeInTheDocument();
    expect(area().readOnly).toBe(true);
    expect(area().value).toBe(FULL);
  });

  it('Given 節の中に HTML・リンクの文字列 / When 描く / Then 欄の文字として出るだけで要素にならない', () => {
    const evil = { tool: 'poker', slot: 'x', markdown: '## <img src=x onerror=alert(1)>\n<script>1</script> [a](javascript:1)', putAt: AT };
    const { container } = show({ sections: [evil] });

    expect(container.querySelector('img, script, a')).toBeNull();
    expect(area().value).toContain('<img src=x onerror=alert(1)>');
    // 一覧の見出しも文字（React の文字）
    expect(screen.getByText('<img src=x onerror=alert(1)>')).toBeInTheDocument();
  });

  it('Given 知らない道具の綴り / When 描く / Then 綴りをそのまま出す', () => {
    show({ sections: [{ tool: 'futuretool', slot: 'x', markdown: '本文', putAt: AT }] });
    expect(screen.getAllByText('futuretool').length).toBeGreaterThan(0);
  });

  it('Given まだ持ち帰っていない 2 件 / When 描く / Then 数を出す', () => {
    show();
    expect(pendingNote()).toHaveTextContent('まだ持ち帰っていないもの: 2 件');
  });

  it('Given コピーに成功 / When まとめてコピーを押す / Then 全文を書き、持ち帰っていない数が 0 になる（TK-22）', async () => {
    show();

    fireEvent.click(copyButton());

    await waitFor(() => expect(pendingNote()).toHaveTextContent('まだ持ち帰っていないもの: 0 件'));
    expect(clipboard.writeText).toHaveBeenCalledExactlyOnceWith(FULL);
  });

  it('Given コピーに失敗 / When まとめてコピーを押す / Then 失敗の文を出し、数は変わらない（TK-24）', async () => {
    clipboard.writeText.mockRejectedValue(new Error('denied'));
    document.execCommand = vi.fn(() => false);
    show();

    fireEvent.click(copyButton());

    await waitFor(() => expect(failedLive()).toHaveTextContent(COPY_FAILED));
    // 見える文もある（読み上げからは隠れている）
    const visible = screen.getAllByText(COPY_FAILED).filter((el) => el.getAttribute('aria-hidden') === 'true');
    expect(visible).toHaveLength(1);
    // 失敗の文が出た描画の後の処理（effect と、それが起こす描き直し）まで流し切ってから数を見る。
    // 流さずに見ると、「失敗でも持ち帰ったと数える」壊し方（変異 4284）が、数え直しの前に通ってしまう（CI で取り逃がした）
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(pendingNote()).toHaveTextContent('まだ持ち帰っていないもの: 2 件');
  });

  it('Given コピーの失敗 / When 読み上げの経路を見る / Then 常に在る aria-live の領域へ流し、役割 status・alert は増やさない（U6）', async () => {
    clipboard.writeText.mockRejectedValue(new Error('denied'));
    document.execCommand = vi.fn(() => false);
    const { container } = show();
    const live = failedLive();
    expect(live).toHaveTextContent('');
    expect(live.classList.contains('ui-visually-hidden')).toBe(true);
    expect(live.getAttribute('role')).toBeNull();

    fireEvent.click(copyButton());
    await waitFor(() => expect(failedLive()).toHaveTextContent(COPY_FAILED));
    // 領域は押す前から在った同じ要素（後から挿入された要素は読まれない）
    expect(failedLive()).toBe(live);
    expect(container.querySelectorAll('[role="status"], [role="alert"]')).toHaveLength(0);
  });

  it('Given コピーの失敗が続く / When もう一度押す / Then 2 回目も読み上げの中身が付け直される', async () => {
    clipboard.writeText.mockRejectedValue(new Error('denied'));
    document.execCommand = vi.fn(() => false);
    show();

    fireEvent.click(copyButton());
    await waitFor(() => expect(failedLive()).toHaveTextContent(COPY_FAILED));
    const first = failedLive().firstElementChild;

    fireEvent.click(copyButton());
    await waitFor(() => expect(failedLive().firstElementChild).not.toBe(first));
    expect(failedLive()).toHaveTextContent(COPY_FAILED);
  });

  it('Given 保存を押す / When 押す / Then ダウンロードを名前と全文で 1 回呼び、数が 0 になる（TK-23）', () => {
    show();

    fireEvent.click(saveButton());

    expect(downloadTextFile).toHaveBeenCalledExactlyOnceWith('tasuki-takeaway-2026-12-07-1102.md', FULL, 'text/markdown;charset=utf-8');
    expect(pendingNote()).toHaveTextContent('まだ持ち帰っていないもの: 0 件');
  });

  it('Given コピーした後に 1 節が入れ直された / When 描く / Then その 1 節だけ「まだ」に戻る', async () => {
    const { rerender, onRemove } = show();
    fireEvent.click(copyButton());
    await waitFor(() => expect(pendingNote()).toHaveTextContent('まだ持ち帰っていないもの: 0 件'));

    rerender(<TakeawayPanel sections={[SECTIONS[0]!, { ...SECTIONS[1]!, putAt: AT + 120_000 }]} connection="online" onRemove={onRemove} />);

    expect(pendingNote()).toHaveTextContent('まだ持ち帰っていないもの: 1 件');
  });

  it('Given 2 節 / When 外すの読み上げ名を見る / Then 節ごとに分かれ、見えている字「外す」を含む（U4）', () => {
    show();
    const names = screen.getAllByRole('listitem').map((li) => within(li).getByRole('button', { name: /外す/ }).getAttribute('aria-label'));
    expect(names).toEqual(['Planning Pokerの見積もりの記録を外す', 'TDD Mob Pro Timerのセッションまとめを外す']);
    expect(new Set(names).size).toBe(names.length);
    for (const li of screen.getAllByRole('listitem')) expect(within(li).getByRole('button', { name: /外す/ }).textContent).toBe('外す');
  });

  it('Given 外すを押す / When 押す / Then その節の道具と枠で外す口を呼ぶ（TK-25）', () => {
    const { onRemove } = show();

    fireEvent.click(within(screen.getAllByRole('listitem')[1]!).getByRole('button', { name: /外す/ }));

    expect(onRemove).toHaveBeenCalledExactlyOnceWith('timer', 'session');
  });

  it('Given 接続が閉じていて送れない / When 外すを押す / Then 失敗の文を出す（TK-25）', () => {
    show({ onRemove: () => false, connection: 'reconnecting' });

    fireEvent.click(within(screen.getAllByRole('listitem')[0]!).getByRole('button', { name: /外す/ }));

    expect(screen.getByText('接続し直しています。もう一度押してください。')).toBeInTheDocument();
  });

  it('Given 題を入れる / When 全文を見る / Then 1 行目に出る', () => {
    show();

    fireEvent.change(screen.getByLabelText('題（なくてもよい）'), { target: { value: 'リファインメント' } });

    expect(area().value.split('\n')[0]).toBe('# 2026-12-07 リファインメント（Tasuki）');
  });

  it('Given 題の欄 / When 見る / Then 60 字までに絞る', () => {
    show();
    expect((screen.getByLabelText('題（なくてもよい）') as HTMLInputElement).maxLength).toBe(60);
  });

  it('Given 全文に参加者の名前 / When 見る / Then 玄関は名前もコードも足さない', () => {
    show();
    expect(area().value).not.toMatch(/朝会|ab12/);
  });
});

describe('区画「持ち帰り」の一覧の CSS（U4）', () => {
  const css = readFileSync(path.resolve(import.meta.dirname, '../src/takeaway.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const rule = (selector: string): string => {
    const escaped = selector.replace(/[.+>*]/g, '\\$&');
    const m = new RegExp(`(?:^|\\})\\s*${escaped}\\s*\\{([^}]*)\\}`, 'm').exec(css);
    expect(m, `${selector} の規則がある`).not.toBeNull();
    return m![1]!;
  };

  it('Given 項目の規則 / When 読む / Then 格子で、見出しの列は縮めてよく、「外す」の列は右端に固定する', () => {
    const item = rule('.hub-takeaway-item');
    expect(item).toMatch(/display:\s*grid/);
    expect(item).toMatch(/grid-template-columns:\s*minmax\(0,\s*1fr\)\s+auto/);
    expect(item).toMatch(/'tool remove'[\s\S]*'label remove'[\s\S]*'time remove'/);
    expect(item).not.toMatch(/flex-wrap/);
    expect(rule('.hub-takeaway-item > .ui-button')).toMatch(/grid-area:\s*remove/);
  });

  it('Given CSS 全体 / When 読む / Then 区画の中の列を画面の幅のメディアクエリで変えない（区画の幅は段組みで決まり、4 列にすると見出しの列が潰れる・#741 の 4 回目）', () => {
    expect(css).not.toMatch(/@media/);
    expect(css).not.toMatch(/'tool label time remove'/);
    // 見出しの列は 0 まで縮められるが、「外す」の列だけが固定の幅（auto）
    expect(rule('.hub-takeaway-item')).toMatch(/grid-template-columns:\s*minmax\(0,\s*1fr\)\s+auto/);
  });

  it('Given 項目どうし / When 読む / Then 区切りの線で分ける（間の差だけにしない）', () => {
    expect(rule('.hub-takeaway-item + .hub-takeaway-item')).toMatch(/border-top:\s*1px solid var\(--line\)/);
  });
});

describe('区画「持ち帰り」の CSS', () => {
  it('Given 全文の欄の規則 / When 読む / Then 字の大きさを書かない（部品 .ui-input の 16px の下限を割らない・iOS の拡大）', () => {
    const css = readFileSync(path.resolve(import.meta.dirname, '../src/takeaway.css'), 'utf8');
    const rule = /\.hub-takeaway-area\s*\{([^}]*)\}/.exec(css);
    expect(rule, '全文の欄の規則がある').not.toBeNull();
    expect(rule![1]!.replace(/\/\*[\s\S]*?\*\//g, '')).not.toMatch(/font-size/);
  });
});
