/** 持ち帰りに入れるボタン（#741）。文言は手で書く（実装の定数を引かない）。 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { TakeawayPutButton, type TakeawayPort, type TakeawayPutStatus } from '../src/room/index.js';

afterEach(cleanup);

function port(status: TakeawayPutStatus) {
  const put = vi.fn();
  const p: TakeawayPort = { put, statusOf: () => status };
  return { p, put };
}

/** 知らせの要素（読み上げの領域）。役割 `status` ではなく `aria-live` で引く。 */
const liveNote = (container: HTMLElement): HTMLElement => container.querySelector<HTMLElement>('[aria-live="polite"]')!;

describe('TakeawayPutButton', () => {
  it('Given idle / When 押す / Then 枠と Markdown をそのまま渡し、知らせは空', () => {
    const { p, put } = port('idle');
    const { container } = render(<TakeawayPutButton port={p} slot="log" markdown="# 題" />);
    fireEvent.click(screen.getByRole('button', { name: '持ち帰りに入れる' }));
    expect(put).toHaveBeenCalledWith('log', '# 題');
    expect(liveNote(container).textContent).toBe('');
  });

  it('Given どの状態でも / When 描く / Then 役割 status を名乗らず、読み上げの領域は先に在る（既存の画面の「status は 1 つ」を崩さない）', () => {
    for (const status of ['idle', 'sending', 'stored', 'failed'] as const) {
      const { p } = port(status);
      const { container } = render(<TakeawayPutButton port={p} slot="log" markdown="x" />);
      expect(screen.queryAllByRole('status')).toEqual([]);
      expect(container.querySelectorAll('[role="alert"]')).toHaveLength(0);
      expect(liveNote(container).getAttribute('aria-atomic')).toBe('true');
      cleanup();
    }
  });

  it('Given 空の間と文のある間 / When 描く / Then 空の間は目に見えず（行の高さを変えない）、文があれば見える', () => {
    const idle = render(<TakeawayPutButton port={port('idle').p} slot="log" markdown="x" />);
    expect(liveNote(idle.container).classList.contains('ui-visually-hidden')).toBe(true);
    cleanup();
    const stored = render(<TakeawayPutButton port={port('stored').p} slot="log" markdown="x" />);
    expect(liveNote(stored.container).classList.contains('ui-visually-hidden')).toBe(false);
  });

  it('Given sending / When 描く / Then 押せない', () => {
    const { p } = port('sending');
    render(<TakeawayPutButton port={p} slot="log" markdown="x" />);
    expect((screen.getByRole('button') as HTMLButtonElement).disabled).toBe(true);
  });

  it('Given disabled 指定 / When 描く / Then 押せない', () => {
    const { p } = port('idle');
    render(<TakeawayPutButton port={p} slot="log" markdown="x" disabled />);
    expect((screen.getByRole('button') as HTMLButtonElement).disabled).toBe(true);
  });

  it.each([
    ['stored', '持ち帰りに入れました。最初の画面で見られます。'],
    ['too-large', '大きすぎて入れられません。コピーで持ち帰ってください'],
    ['full', '持ち帰りがいっぱいです。最初の画面で外してから入れてください'],
    ['too-soon', '少し待ってから押してください'],
    ['failed', '入れられませんでした。もう一度押してください'],
  ] as const)('Given %s / When 描く / Then 知らせの文', (status, text) => {
    const { p } = port(status);
    const { container } = render(<TakeawayPutButton port={p} slot="log" markdown="x" />);
    expect(liveNote(container).textContent).toBe(text);
  });
});
