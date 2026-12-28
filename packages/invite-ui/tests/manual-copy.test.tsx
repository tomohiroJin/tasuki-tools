import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { ManualCopyField, useManualCopy } from '../src/index.js';

const execCommandBefore = Object.getOwnPropertyDescriptor(document, 'execCommand');

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  if (execCommandBefore) Object.defineProperty(document, 'execCommand', execCommandBefore);
  else Reflect.deleteProperty(document, 'execCommand');
});

/** Clipboard API の成否を、呼ぶ側があとから決める。従来のコピーは使えない。 */
function stubClipboard() {
  const pending: { text: string; ok: () => void; ng: () => void }[] = [];
  vi.stubGlobal('navigator', {
    clipboard: {
      writeText: (text: string) =>
        new Promise<void>((resolve, reject) => {
          pending.push({ text, ok: () => resolve(), ng: () => reject(new Error('denied')) });
        }),
    },
  });
  Object.defineProperty(document, 'execCommand', { configurable: true, value: () => false });
  return pending;
}

function setup(initialText = '元の文') {
  const pending = stubClipboard();
  /** 描画ごとの値（効果を待たずに開くこと・閉じることを確かめる） */
  const rendered: string[] = [];
  const view = renderHook(
    ({ text }) => {
      const manual = useManualCopy(text);
      rendered.push(`${manual.state}:${manual.manualOpen}`);
      return manual;
    },
    { initialProps: { text: initialText } },
  );
  let running!: Promise<void>;
  const start = () => act(() => void (running = view.result.current.copy()));
  const finish = (ok: boolean) =>
    act(async () => {
      pending.at(-1)![ok ? 'ok' : 'ng']();
      await running;
    });
  const attempt = async (ok: boolean) => {
    start();
    await finish(ok);
  };
  return { ...view, pending, rendered, start, finish, attempt };
}

describe('手で選ぶ欄を出すかの判定（useManualCopy）', () => {
  it('試みる前は出さない', () => {
    // Given / When: コピーを試みていない
    const { result } = setup();

    // Then: 欄は閉じている
    expect(result.current.manualOpen).toBe(false);
    expect(result.current.state).toBe('idle');
  });

  it('失敗した試みで、失敗した描画から開く', async () => {
    // Given: まだ閉じている
    const { result, rendered, attempt } = setup();

    // When: コピーに失敗する
    await attempt(false);

    // Then: state が failed になった最初の描画で、もう開いている
    expect(result.current.manualOpen).toBe(true);
    expect(rendered).not.toContain('failed:false');
  });

  it('成功した試みでは開かない', async () => {
    // Given: まだ閉じている
    const { result, rendered, attempt } = setup();

    // When: コピーに成功する
    await attempt(true);

    // Then: 一度も開かない
    expect(result.current.state).toBe('done');
    expect(rendered.every((r) => r.endsWith(':false'))).toBe(true);
  });

  it('失敗の後の成功した試みで、成功した描画から閉じる', async () => {
    // Given: 失敗して開いている
    const { result, rendered, attempt } = setup();
    await attempt(false);

    // When: 次の試みが成功する
    await attempt(true);

    // Then: state が done になった最初の描画で、もう閉じている
    expect(result.current.manualOpen).toBe(false);
    expect(rendered).not.toContain('done:true');
  });

  it('開いた後に文が変わって state が idle に戻っても、開いたまま残す', async () => {
    // Given: 失敗して開いている
    const { result, rerender, attempt } = setup();
    await attempt(false);

    // When: 文が変わる
    rerender({ text: '次の文' });

    // Then: state は idle だが、欄は開いたまま
    expect(result.current.state).toBe('idle');
    expect(result.current.manualOpen).toBe(true);
  });

  it('成功して閉じた後に文が変わっても、開き直さない', async () => {
    // Given: 失敗の後に成功して閉じている
    const { result, rerender, attempt } = setup();
    await attempt(false);
    await attempt(true);

    // When: 文が変わる
    rerender({ text: '次の文' });

    // Then: 閉じたまま
    expect(result.current.manualOpen).toBe(false);
  });

  it('開いたまま次の試みを始めても、終わるまで開いている', async () => {
    // Given: 失敗して開き、文が変わって idle に戻っている
    const { result, rerender, attempt, start, finish, pending } = setup();
    await attempt(false);
    rerender({ text: '次の文' });

    // When: 次の試みを始める（まだ終わらない）
    start();

    // Then: 開いたまま。書き込むのは、そのときの文
    expect(result.current.manualOpen).toBe(true);
    expect(pending.at(-1)!.text).toBe('次の文');
    await finish(true);
    expect(result.current.manualOpen).toBe(false);
  });

  it('失敗の表示は、時間が過ぎても消さない', async () => {
    // Given: 失敗して開いている
    vi.useFakeTimers();
    try {
      const { result, attempt } = setup();
      await attempt(false);

      // When: 時間が過ぎる
      act(() => vi.advanceTimersByTime(60_000));

      // Then: 失敗のまま開いている
      expect(result.current.state).toBe('failed');
      expect(result.current.manualOpen).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('手で選ぶ欄（ManualCopyField）', () => {
  it('名前・クラス・行数・全文を持つ、読むだけの欄を描く', () => {
    // Given / When: 欄を描く
    const { container } = render(<ManualCopyField label="手でコピー" className="ui-input some-manual" rows={6} value={'# 見出し\n本文'} />);

    // Then: DOM はこの形だけ
    expect(container.innerHTML).toBe(
      '<textarea aria-label="手でコピー" class="ui-input some-manual" readonly="" rows="6"># 見出し\n本文</textarea>',
    );
  });

  it('文が変われば、欄の中身が差し替わる', () => {
    // Given: 欄を描く
    const { rerender } = render(<ManualCopyField label="手でコピー" className="ui-input" rows={6} value="元の文" />);

    // When: 文が変わる
    rerender(<ManualCopyField label="手でコピー" className="ui-input" rows={6} value="次の文" />);

    // Then: 中身は次の文
    expect((screen.getByRole('textbox', { name: '手でコピー' }) as HTMLTextAreaElement).value).toBe('次の文');
  });

  it('フォーカスで、全文を選び、範囲も指す', () => {
    // Given: 欄を描き、範囲の指定を見張る（iOS Safari は select() だけでは選ばれないことがある）
    render(<ManualCopyField label="手でコピー" className="ui-input" rows={6} value={'1 行目\n2 行目'} />);
    const field = screen.getByRole('textbox', { name: '手でコピー' }) as HTMLTextAreaElement;
    const select = vi.spyOn(field, 'select');
    const range = vi.spyOn(field, 'setSelectionRange');

    // When: フォーカスする
    fireEvent.focus(field);

    // Then: 全文が選ばれる
    expect(select).toHaveBeenCalledTimes(1);
    expect(range).toHaveBeenCalledWith(0, '1 行目\n2 行目'.length);
    expect([field.selectionStart, field.selectionEnd]).toEqual([0, '1 行目\n2 行目'.length]);
  });
});

describe('手で選ぶ欄は作り直さない（ManualCopyField）', () => {
  it('欄にフォーカスがある間に文が変わっても、同じ要素のままフォーカスが残る', () => {
    // Given: 欄にフォーカスがある
    const { rerender } = render(<ManualCopyField label="手でコピー" className="ui-input" rows={6} value="元の文" />);
    const field = screen.getByRole('textbox', { name: '手でコピー' });
    act(() => field.focus());

    // When: 文が変わる
    rerender(<ManualCopyField label="手でコピー" className="ui-input" rows={6} value="次の文" />);

    // Then: 欄は作り直されず、フォーカスが残る
    expect(screen.getByRole('textbox', { name: '手でコピー' })).toBe(field);
    expect(document.activeElement).toBe(field);
  });
});
