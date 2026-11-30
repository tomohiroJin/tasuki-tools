/**
 * 「この端末の記録」の画面（#671）。ルームの接続を持たない（コードが無くても開ける）。
 * 一覧 → 開く → Markdown・コピー・消す、すべて消す（確かめてから）、0 件の文言。
 */
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import {
  HISTORY_COPY_BUTTON,
  HISTORY_DELETE_ALL_BUTTON,
  HISTORY_DELETE_ALL_CONFIRM,
  HISTORY_DELETE_ALL_NO,
  HISTORY_DELETE_ALL_YES,
  HISTORY_DELETE_BUTTON,
  HISTORY_EMPTY,
  HISTORY_HEADING,
  HISTORY_MARKDOWN_FIELD,
  HISTORY_UNAVAILABLE,
} from '../src/copy';
import { outsideBase } from '@tasuki/test-css/font-base';
import { localTzOffsetMin } from '../src/platform/timezone';
import { stampText } from '../src/result-markdown';
import { MAX_RECORDS, RECORDS_KEY } from '../src/storage/records';

vi.mock('../src/router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/router')>()),
  redirectTo: vi.fn(),
}));

const A = { id: 'a', savedAtMs: Date.UTC(2026, 10, 29, 1, 0), title: '1 回で決める・1 人', markdown: '## 進行役ルーレットの結果（A）\n\n- 決め方：1 回で決める\n- 選ばれた人：あや' };
const B = { id: 'b', savedAtMs: Date.UTC(2026, 10, 29, 2, 0), title: '順番に回す・2 人', markdown: '## 進行役ルーレットの結果（B）\n\n- 決め方：順番に回す' };

const seed = (items: unknown[]): void => localStorage.setItem(RECORDS_KEY, JSON.stringify({ version: 1, items }));
const stored = (): { id: string }[] => JSON.parse(localStorage.getItem(RECORDS_KEY) ?? '{"items":[]}').items;
const when = (ms: number): string => stampText(ms, localTzOffsetMin());
const open = (): void => {
  render(<App />);
};

beforeEach(() => {
  localStorage.clear();
  window.history.replaceState(null, '', '/roulette/?view=history');
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('この端末の記録の画面', () => {
  it('Given 記録が 0 件 / When 開く / Then 空の文言が出て、すべて消すは出ない', () => {
    open();
    expect(screen.getByRole('heading', { name: HISTORY_HEADING })).toBeInTheDocument();
    expect(screen.getByText(HISTORY_EMPTY)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: HISTORY_DELETE_ALL_BUTTON })).toBeNull();
  });

  it('Given ルームのコードが無い / When 開く / Then 戻る道は最初の画面。コードがあれば玄関のそのルーム', () => {
    open();
    expect(screen.getByRole('link', { name: '最初の画面へ戻る' })).toHaveAttribute('href', '/');
  });

  it('Given room= がある / When 開く / Then ルームへ戻る道だけに使う（接続しない）', () => {
    window.history.replaceState(null, '', '/roulette/?view=history&room=R1');
    const sockets = vi.fn();
    vi.stubGlobal('WebSocket', sockets);
    open();
    expect(screen.getByRole('link', { name: 'ルームへ戻る' })).toHaveAttribute('href', '/?room=R1');
    expect(sockets).not.toHaveBeenCalled();
  });

  it('Given 2 件 / When 開く / Then 新しい順に日時と見出しが並ぶ', () => {
    seed([A, B]);
    open();
    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent(`${when(B.savedAtMs)} 順番に回す・2 人`);
    expect(items[1]).toHaveTextContent(`${when(A.savedAtMs)} 1 回で決める・1 人`);
  });

  it('Given 1 件 / When 開く / Then Markdown の中身が読むだけの欄に出て、閉じると隠れる', () => {
    seed([A]);
    open();
    expect(screen.queryByRole('textbox', { name: HISTORY_MARKDOWN_FIELD })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: `${when(A.savedAtMs)} の記録を開く` }));
    const field = screen.getByRole('textbox', { name: HISTORY_MARKDOWN_FIELD }) as HTMLTextAreaElement;
    expect(field.value).toBe(A.markdown);
    expect(field.readOnly).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: '閉じる' }));
    expect(screen.queryByRole('textbox', { name: HISTORY_MARKDOWN_FIELD })).toBeNull();
  });

  it('Given 開いた記録 / When Markdown でコピー / Then 記録の Markdown がそのまま入り、知らせが出る', async () => {
    seed([A]);
    const writeText = vi.fn((_text: string) => Promise.resolve());
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    open();
    fireEvent.click(screen.getByRole('button', { name: `${when(A.savedAtMs)} の記録を開く` }));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: HISTORY_COPY_BUTTON }));
    });
    expect(writeText).toHaveBeenCalledWith(A.markdown);
    expect(screen.getByRole('status')).toHaveTextContent('コピーしました');
  });

  it('Given 2 件で 1 件を開いている / When この記録を消す / Then その 1 件だけ消え、保存からも消える', () => {
    seed([A, B]);
    open();
    fireEvent.click(screen.getByRole('button', { name: `${when(B.savedAtMs)} の記録を開く` }));
    fireEvent.click(screen.getByRole('button', { name: HISTORY_DELETE_BUTTON }));
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    expect(stored().map((r) => r.id)).toEqual(['a']);
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: HISTORY_HEADING }));
  });

  it('Given 2 件 / When すべて消すを押す / Then 確かめが出て、やめるでは消えず、フォーカスは元へ戻る', () => {
    seed([A, B]);
    open();
    fireEvent.click(screen.getByRole('button', { name: HISTORY_DELETE_ALL_BUTTON }));
    const group = screen.getByRole('group');
    expect(within(group).getByText(HISTORY_DELETE_ALL_CONFIRM)).toBeInTheDocument();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: HISTORY_DELETE_ALL_NO }));
    expect(stored()).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: HISTORY_DELETE_ALL_NO }));
    expect(screen.queryByRole('group')).toBeNull();
    expect(stored()).toHaveLength(2);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: HISTORY_DELETE_ALL_BUTTON }));
  });

  it('Given 確かめの欄 / When すべて消す / Then 全部消えて空の文言になる', () => {
    seed([A, B]);
    open();
    fireEvent.click(screen.getByRole('button', { name: HISTORY_DELETE_ALL_BUTTON }));
    fireEvent.click(screen.getByRole('button', { name: HISTORY_DELETE_ALL_YES }));
    expect(stored()).toEqual([]);
    expect(screen.getByText(HISTORY_EMPTY)).toBeInTheDocument();
  });

  it('Given 保存を読めない / When 消す / Then 消せなかった知らせを出し、保存は壊さない', () => {
    seed([A]);
    open();
    fireEvent.click(screen.getByRole('button', { name: `${when(A.savedAtMs)} の記録を開く` }));
    localStorage.setItem(RECORDS_KEY, '{broken');
    fireEvent.click(screen.getByRole('button', { name: HISTORY_DELETE_BUTTON }));
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(localStorage.getItem(RECORDS_KEY)).toBe('{broken');
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
  });

  it('Given 保存を読めない・保存を取れない / When 開く / Then 残せませんの 1 行が出る。使える保存では出ない', () => {
    open();
    expect(screen.queryByText(HISTORY_UNAVAILABLE)).toBeNull();
    cleanup();
    localStorage.setItem(RECORDS_KEY, '{broken');
    open();
    expect(screen.getByText(HISTORY_UNAVAILABLE)).toBeInTheDocument();
    cleanup();
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    open();
    expect(screen.getByText(HISTORY_UNAVAILABLE)).toBeInTheDocument();
    expect(screen.getByText(HISTORY_EMPTY)).toBeInTheDocument();
  });

  it('Given 上限の件数 / When 開く / Then 件数の知らせに上限が出る', () => {
    seed(Array.from({ length: MAX_RECORDS }, (_, i) => ({ ...A, id: `r${i}`, savedAtMs: i + 1 })));
    open();
    expect(screen.getByText(`${MAX_RECORDS} 件（残せるのは ${MAX_RECORDS} 件まで）`)).toBeInTheDocument();
  });

  it('Given 記録がある画面 / When 描く / Then 書体の常用の層に収まる字だけ（利用者の入力の Markdown は外す）', () => {
    seed([A]);
    open();
    fireEvent.click(screen.getByRole('button', { name: `${when(A.savedAtMs)} の記録を開く` }));
    const text = (document.body.textContent ?? '').replace(A.markdown, '').replace(A.title, '');
    expect(outsideBase([text])).toEqual([]);
  });
});
