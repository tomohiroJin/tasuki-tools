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

describe('TakeawayPutButton', () => {
  it('Given idle / When 押す / Then 枠と Markdown をそのまま渡し、知らせは空', () => {
    const { p, put } = port('idle');
    render(<TakeawayPutButton port={p} slot="log" markdown="# 題" />);
    fireEvent.click(screen.getByRole('button', { name: '持ち帰りに入れる' }));
    expect(put).toHaveBeenCalledWith('log', '# 題');
    expect(screen.getByRole('status').textContent).toBe('');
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
    render(<TakeawayPutButton port={p} slot="log" markdown="x" />);
    expect(screen.getByRole('status').textContent).toBe(text);
  });
});
