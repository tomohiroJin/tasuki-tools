// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
import { useCopyText } from '../src/index.js';

/**
 * `Object.defineProperty` で入れた値は `vi.unstubAllGlobals()` では戻らない。
 * 戻さないと、後から足したテストが「使えない `execCommand`」を引き継いで偽の緑になる。
 */
const execCommandBefore = Object.getOwnPropertyDescriptor(document, 'execCommand');
function restoreExecCommand(): void {
  if (execCommandBefore) Object.defineProperty(document, 'execCommand', execCommandBefore);
  else Reflect.deleteProperty(document, 'execCommand');
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  restoreExecCommand();
});

describe('共有コピー操作', () => {
  it('Given clipboard が使える / When コピーする / Then 渡された文字列を書き、成功を一時表示する', async () => {
    // Given: Clipboard API の書き込みが成功する。
    vi.useFakeTimers();
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    const { result } = renderHook(() => useCopyText('https://example.test/?room=朝会'));

    // When: 渡された URL をコピーする。
    await act(() => result.current.copy());

    expect(writeText).toHaveBeenCalledWith('https://example.test/?room=朝会');
    expect(result.current.state).toBe('done');
    act(() => vi.advanceTimersByTime(2000));
    expect(result.current.state).toBe('idle');
  });

  it.each(['missing', 'rejected'])('Given clipboard が %s / When コピーする / Then 従来のコピーへ縮退して後片付けする', async (mode) => {
    // Given: Clipboard API が使えず、従来のコピーだけが成功する。
    vi.stubGlobal('navigator', mode === 'missing' ? {} : {
      clipboard: { writeText: vi.fn().mockRejectedValue(new Error('denied')) },
    });
    const execCommand = vi.fn(() => {
      expect(document.querySelector('textarea')?.value).toBe('招待 URL');
      return true;
    });
    Object.defineProperty(document, 'execCommand', { configurable: true, value: execCommand });
    const { result } = renderHook(() => useCopyText('招待 URL'));

    // When: コピーを要求する。
    await act(() => result.current.copy());

    expect(execCommand).toHaveBeenCalledWith('copy');
    expect(document.querySelector('textarea')).toBeNull();
    expect(result.current.state).toBe('done');
  });

  it.each(['false', 'throw'])('Given どちらのコピーも使えない（%s） / When コピーする / Then 失敗を返し一時欄を残さない', async (mode) => {
    // Given: 従来のコピーも拒否または例外になる。
    vi.stubGlobal('navigator', {});
    Object.defineProperty(document, 'execCommand', { configurable: true, value: () => {
      if (mode === 'throw') throw new Error('unsupported');
      return false;
    } });
    const { result } = renderHook(() => useCopyText('URL'));

    // When: コピーを要求する。
    await act(() => result.current.copy());

    expect(result.current.state).toBe('failed');
    expect(document.querySelector('textarea')).toBeNull();
  });

  it.each([
    { keepFailure: true, afterTimeout: 'failed' },
    { keepFailure: false, afterTimeout: 'idle' },
  ])('コピー失敗の通知を 2 秒後に $afterTimeout にする', async ({ keepFailure, afterTimeout }) => {
    vi.useFakeTimers();
    vi.stubGlobal('navigator', {});
    Object.defineProperty(document, 'execCommand', { configurable: true, value: () => false });
    const { result, rerender } = renderHook(({ text }) => useCopyText(text, { keepFailure }), {
      initialProps: { text: '元の記録' },
    });

    await act(() => result.current.copy());
    expect(result.current.state).toBe('failed');
    act(() => vi.advanceTimersByTime(3000));
    expect(result.current.state).toBe(afterTimeout);
    rerender({ text: '次の記録' });
    expect(result.current.state).toBe('idle');
  });

  /** @requirements #899（ログの絞りを切り替えて戻すと、同じ文がもう一度来る） */
  it.each([
    { outcome: 'done', copies: true },
    { outcome: 'failed', copies: false },
  ])('Given $outcome の知らせが出ている / When 文が変わり、元の文に戻る / Then 前の知らせは出ない', async ({ outcome, copies }) => {
    // Given
    vi.useFakeTimers();
    vi.stubGlobal('navigator', {});
    Object.defineProperty(document, 'execCommand', { configurable: true, value: () => copies });
    const { result, rerender } = renderHook(({ text }) => useCopyText(text, { keepFailure: true }), {
      initialProps: { text: '全員' },
    });
    await act(() => result.current.copy());
    expect(result.current.state).toBe(outcome);

    // When
    rerender({ text: '自分' });
    rerender({ text: '全員' });

    // Then
    expect(result.current.state).toBe('idle');
  });

  it('Given 開いたダイアログの中 / When 従来のコピーを使う / Then 一時欄をダイアログに置き、フォーカスを戻す', async () => {
    vi.stubGlobal('navigator', {});
    const dialog = document.createElement('dialog');
    dialog.open = true;
    const button = document.createElement('button');
    dialog.append(button);
    document.body.append(dialog);
    button.focus();
    const execCommand = vi.fn(() => dialog.querySelector('textarea')?.value === '見積もり 1');
    Object.defineProperty(document, 'execCommand', { configurable: true, value: execCommand });
    try {
      const { result } = renderHook(() => useCopyText('見積もり 1'));
      await act(() => result.current.copy());
      expect(execCommand).toHaveBeenCalledWith('copy');
      expect(result.current.state).toBe('done');
      expect(dialog.querySelector('textarea')).toBeNull();
      expect(document.activeElement).toBe(button);
    } finally {
      dialog.remove();
    }
  });

  it('Given コピーが未完了 / When 対象 URL が変わる / Then 古い成功を新しい URL の成功として見せない', async () => {
    // Given: 以前の URL のコピーが保留されている。
    let finish!: () => void;
    vi.stubGlobal('navigator', { clipboard: { writeText: () => new Promise<void>((resolve) => { finish = resolve; }) } });
    const { result, rerender } = renderHook(({ text }) => useCopyText(text), { initialProps: { text: 'old' } });
    let pending!: Promise<void>;
    act(() => { pending = result.current.copy(); });

    // When: URL を変えた後に以前のコピーが完了する。
    rerender({ text: 'new' });
    await act(async () => { finish(); await pending; });

    expect(result.current.state).toBe('idle');
  });

  it('Given 成功表示中 / When アンマウントする / Then 表示を戻すタイマーを片付ける', async () => {
    // Given: コピー成功から 2 秒経っていない。
    vi.useFakeTimers();
    vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } });
    const { result, unmount } = renderHook(() => useCopyText('URL'));
    await act(() => result.current.copy());

    // When: 招待画面を閉じる。
    unmount();

    expect(vi.getTimerCount()).toBe(0);
  });
});
