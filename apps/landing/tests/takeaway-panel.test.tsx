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
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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

    await waitFor(() => expect(screen.getByText('コピーできませんでした。下の欄から選んでコピーしてください')).toBeInTheDocument());
    expect(pendingNote()).toHaveTextContent('まだ持ち帰っていないもの: 2 件');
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

describe('区画「持ち帰り」の CSS', () => {
  it('Given 全文の欄の規則 / When 読む / Then 字の大きさを書かない（部品 .ui-input の 16px の下限を割らない・iOS の拡大）', () => {
    const css = readFileSync(path.resolve(import.meta.dirname, '../src/takeaway.css'), 'utf8');
    const rule = /\.hub-takeaway-area\s*\{([^}]*)\}/.exec(css);
    expect(rule, '全文の欄の規則がある').not.toBeNull();
    expect(rule![1]!.replace(/\/\*[\s\S]*?\*\//g, '')).not.toMatch(/font-size/);
  });
});
