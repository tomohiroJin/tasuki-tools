/**
 * 持ち帰りに入れる（#741）。見積もりの記録の Markdown コピーの隣に「持ち帰りに入れる」が出て、
 * 押すとコピーと同じ文字列を `estimates` の枠で送る。送るのは `sendIfOpen` だけで、返事の無いまま閉じたら失敗にする。
 *
 * @requirements #741
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import type { EstimateGroupView } from '@tasuki/poker-core';
import type { TakeawayPort } from '@tasuki/web-kit/room';
import { EstimateLog } from '../src/components/EstimateLog';
import { EstimateLogFoot } from '../src/components/EstimateLogFoot';
import { estimateLogMarkdown } from '../src/estimate-log-text';
import { estimateEntryTime } from '../src/platform/entry-time';
import { usePokerSync } from '../src/hooks/useSync';
import { FakeListenerSocket } from './support/fakes';

const PUT = { name: '持ち帰りに入れる' };

const GROUP: EstimateGroupView = {
  id: 1,
  item: 'ITEM-1',
  points: null,
  open: false,
  entries: [{ attempt: 1, at: Date.UTC(2026, 9, 17, 5, 20), counts: [{ card: { kind: 'number', value: 5 }, count: 4 }] }],
};

function fakePort(): { port: TakeawayPort; put: ReturnType<typeof vi.fn<(slot: string, markdown: string) => void>> } {
  const put = vi.fn<(slot: string, markdown: string) => void>();
  return { port: { put, statusOf: () => 'idle' }, put };
}

beforeEach(() => {
  FakeListenerSocket.instances = [];
  vi.stubGlobal('WebSocket', FakeListenerSocket);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('見積もりの記録の持ち帰り（画面）', () => {
  it('Given 束がある記録 / When 持ち帰りに入れるを押す / Then コピーと同じ文字列を estimates の枠で渡す', () => {
    const { port, put } = fakePort();
    render(<EstimateLog groups={[GROUP]} onSetPoints={vi.fn()} onRenameGroup={vi.fn()} disabled={false} takeaway={port} />);
    fireEvent.click(screen.getByRole('button', PUT));
    expect(put).toHaveBeenCalledExactlyOnceWith('estimates', estimateLogMarkdown([GROUP], estimateEntryTime));
  });

  it('Given 束が 0 の記録 / When 画面を見る / Then 持ち帰りに入れるは出ない', () => {
    const { port } = fakePort();
    render(<EstimateLog groups={[]} onSetPoints={vi.fn()} onRenameGroup={vi.fn()} disabled={false} takeaway={port} />);
    expect(screen.queryByRole('button', PUT)).toBeNull();
  });

  // 足の記録（`.room-log--foot`）は狭く、持ち帰りのボタンで当たりが重なる（E2E の buttons.spec）。足には置かず、シートの中にだけ置く
  it('Given 足の記録に口を渡す / When 画面を見る / Then 足には持ち帰りに入れるが無く、シートの中にだけ 1 つある', () => {
    const { port } = fakePort();
    const groups = [1, 2, 3, 4].map((id) => ({ ...GROUP, id, item: `ITEM-${id}` }));
    render(<EstimateLogFoot groups={groups} onSetPoints={vi.fn()} onRenameGroup={vi.fn()} disabled={false} takeaway={port} />);
    expect(screen.queryByRole('button', PUT)).toBeNull();
    expect(screen.getAllByRole('button', { ...PUT, hidden: true })).toHaveLength(1);
  });

  it('Given 口を渡さない / When 画面を見る / Then 持ち帰りに入れるは描かない', () => {
    render(<EstimateLog groups={[GROUP]} onSetPoints={vi.fn()} onRenameGroup={vi.fn()} disabled={false} />);
    expect(screen.queryByRole('button', PUT)).toBeNull();
  });
});

function enter() {
  const hook = renderHook(() => usePokerSync());
  const socket = FakeListenerSocket.latest();
  act(() => {
    socket.readyState = FakeListenerSocket.OPEN;
    socket.fire('open');
  });
  const send = vi.spyOn(socket, 'send');
  const deliver = (frame: unknown) => act(() => void socket.fire('message', { data: JSON.stringify(frame) }));
  const puts = () => send.mock.calls.map(([raw]) => JSON.parse(String(raw)) as Record<string, unknown>).filter((m) => m.command === 'takeaway.put');
  return { ...hook, socket, deliver, puts };
}

const port = (r: { result: { current: ReturnType<typeof usePokerSync> } }): TakeawayPort => {
  const p = r.result.current.takeaway;
  if (p === undefined) throw new Error('takeaway が無い');
  return p;
};

describe('見積もりの記録の持ち帰り（同期）', () => {
  it('Given 開いた接続 / When put する / Then takeaway.put を送り、送っている間は sending', () => {
    const h = enter();
    act(() => port(h).put('estimates', '## 記録'));
    expect(h.puts()).toEqual([{ command: 'takeaway.put', slot: 'estimates', markdown: '## 記録' }]);
    expect(port(h).statusOf('estimates')).toBe('sending');
  });

  it('Given 送った / When 受け取り stored が届く / Then stored になり、同期の古い印を立てない', () => {
    const h = enter();
    act(() => port(h).put('estimates', '## 記録'));
    h.deliver({ type: 'takeaway.receipt', slot: 'estimates', result: 'stored' });
    expect(port(h).statusOf('estimates')).toBe('stored');
    expect(h.result.current.syncStale).toBe(false);
    expect(console.warn).not.toHaveBeenCalled();
  });

  it('Given 送った / When 返事の前に接続が閉じる / Then failed になる', () => {
    const h = enter();
    act(() => port(h).put('estimates', '## 記録'));
    act(() => void h.socket.fire('close'));
    expect(port(h).statusOf('estimates')).toBe('failed');
  });

  it('Given 接続が開いていない / When put する / Then 送らず（溜めず）failed になる', () => {
    const h = enter();
    act(() => void h.socket.fire('close'));
    h.socket.readyState = 3;
    act(() => port(h).put('estimates', '## 記録'));
    expect(h.puts()).toEqual([]);
    expect(port(h).statusOf('estimates')).toBe('failed');
  });
});
