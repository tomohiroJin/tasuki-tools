/**
 * 「この端末の記録」の画面（#671）。一覧 → 1 件を開く → コピー・消す。すべて消すは確かめてから。
 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RecordsScreen } from '../src/screens/RecordsScreen';
import { MAX_RECORDS, RECORDS_KEY, addRecord, loadRecords, type AgendaRecord } from '../src/storage/records';

const rec = (n: number): AgendaRecord => ({
  id: `id-${n}`,
  savedAtMs: Date.UTC(2026, 10, n, 3, 0),
  title: `会 ${n}`,
  markdown: `## 進行タイマー（記録 ${n}）\n\n| a |`,
});

beforeEach(() => {
  localStorage.clear();
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('この端末の記録の画面', () => {
  it('Given 記録が 0 件 / When 開く / Then 空の文言が出て、すべて消すは出ない', () => {
    render(<RecordsScreen roomCode={null} />);
    expect(screen.getByRole('heading', { level: 1, name: 'この端末の記録' })).toBeTruthy();
    expect(screen.getByText(/まだ記録はありません/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'すべて消す' })).toBeNull();
  });

  it('Given 3 件 / When 開く / Then 新しい順に並び、件数と上限が出る', () => {
    for (const n of [1, 3, 2]) addRecord(localStorage, rec(n));
    render(<RecordsScreen roomCode={null} />);
    const items = screen.getAllByRole('listitem');
    expect(items.map((li) => li.textContent)).toEqual([expect.stringContaining('会 3'), expect.stringContaining('会 2'), expect.stringContaining('会 1')]);
    expect(screen.getByText(`3 件（最大 ${MAX_RECORDS} 件。あふれると前のものから消えます）`)).toBeTruthy();
  });

  it('Given 一覧 / When 1 件を開く / Then 読むだけの欄に Markdown の中身が出て、閉じられる', () => {
    addRecord(localStorage, rec(1));
    render(<RecordsScreen roomCode={null} />);
    expect(screen.queryByRole('textbox', { name: 'Markdown の中身' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /会 1 を開く/ }));
    const field = screen.getByRole('textbox', { name: 'Markdown の中身' }) as HTMLTextAreaElement;
    expect(field.value).toBe(rec(1).markdown);
    expect(field.readOnly).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: /会 1 を閉じる$/ }));
    expect(screen.queryByRole('textbox', { name: 'Markdown の中身' })).toBeNull();
  });

  it('Given 2 件を開いた / When 操作の名前を見る / Then 開く・閉じる・消すのどれも、日時と見出しを含む（読み上げでどの記録か分かる）', () => {
    addRecord(localStorage, rec(1));
    addRecord(localStorage, rec(2));
    render(<RecordsScreen roomCode={null} />);
    const when = (n: number): string => /\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.exec(screen.getByText(`会 ${n}`).parentElement?.textContent ?? '')?.[0] ?? '';
    for (const n of [1, 2]) expect(screen.getByRole('button', { name: `${when(n)} 会 ${n} を開く` })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: `${when(2)} 会 2 を開く` }));
    expect(screen.getByRole('button', { name: `${when(2)} 会 2 を閉じる` })).toBeTruthy();
    expect(screen.getByRole('button', { name: `${when(2)} 会 2 を消す` })).toBeTruthy();
  });

  it('Given 開いた記録 / When Markdown でコピー / Then 同じ文をクリップボードへ書く', async () => {
    addRecord(localStorage, rec(1));
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    render(<RecordsScreen roomCode={null} />);
    fireEvent.click(screen.getByRole('button', { name: /会 1 を開く/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Markdown でコピー' }));
    expect(await screen.findByText('コピーしました')).toBeTruthy();
    expect(writeText).toHaveBeenCalledWith(rec(1).markdown);
  });

  it('Given 開いた記録 / When 消す / Then その 1 件だけが一覧と保存から消える', () => {
    addRecord(localStorage, rec(1));
    addRecord(localStorage, rec(2));
    render(<RecordsScreen roomCode={null} />);
    fireEvent.click(screen.getByRole('button', { name: /会 1 を開く/ }));
    fireEvent.click(screen.getByRole('button', { name: /会 1 を消す$/ }));
    expect(screen.queryByText(/会 1/)).toBeNull();
    expect(screen.getByText(/会 2/)).toBeTruthy();
    expect(loadRecords(localStorage).map((r) => r.id)).toEqual(['id-2']);
  });

  it('Given 一覧 / When すべて消すを押す / Then 確かめが出て、やめるでは消えず、確かめた後に全部消えて空の文言になる', () => {
    addRecord(localStorage, rec(1));
    addRecord(localStorage, rec(2));
    render(<RecordsScreen roomCode={null} />);
    fireEvent.click(screen.getByRole('button', { name: 'すべて消す' }));
    const group = screen.getByRole('group', { name: 'この端末の記録をすべて消しますか' });
    expect(loadRecords(localStorage)).toHaveLength(2);
    fireEvent.click(within(group).getByRole('button', { name: 'やめる' }));
    expect(screen.queryByRole('group')).toBeNull();
    expect(loadRecords(localStorage)).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'すべて消す' }));
    fireEvent.click(within(screen.getByRole('group')).getByRole('button', { name: 'すべて消す' }));
    expect(loadRecords(localStorage)).toEqual([]);
    expect(screen.getByText(/まだ記録はありません/)).toBeTruthy();
  });

  it('Given 読めない保存 / When 消す / Then 保存は上書きせず、止めた旨を出す', () => {
    localStorage.setItem(RECORDS_KEY, '{oops');
    render(<RecordsScreen roomCode={null} />);
    expect(screen.queryByRole('button', { name: 'すべて消す' })).toBeNull();
    expect(screen.getByRole('alert').textContent).toMatch(/^この端末には記録を残せません（.*読めない/);
    expect(localStorage.getItem(RECORDS_KEY)).toBe('{oops');
    // 「残せません」と 0 件の案内（「…残ります」）を同時に出さない
    expect(screen.queryByText(/まだ記録はありません/)).toBeNull();
  });

  it('Given 端末の保存が使えない / When 開く / Then 「この端末には記録を残せません」の 1 行が出る（投げない）', () => {
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new Error('denied');
    });
    render(<RecordsScreen roomCode={null} />);
    expect(screen.getByRole('alert').textContent).toBe('この端末には記録を残せません');
    expect(screen.queryByRole('button', { name: 'すべて消す' })).toBeNull();
  });

  it('Given ルームのコード / When 開く / Then 戻る道はそのルーム、無ければ玄関', () => {
    const { unmount } = render(<RecordsScreen roomCode="R1" />);
    expect(screen.getByRole('link', { name: 'ルームへ戻る' }).getAttribute('href')).toBe('/?room=R1');
    unmount();
    render(<RecordsScreen roomCode={null} />);
    expect(screen.getByRole('link', { name: '最初の画面へ戻る' }).getAttribute('href')).toBe('/');
  });
});
