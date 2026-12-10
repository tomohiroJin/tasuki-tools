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
import { foundBody, readFromCwd as readCss, rulesOf } from '@tasuki/test-css/css-rules';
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

describe('見積もりの記録の持ち帰りの帯の字（CSS・#766 の 1 回目のレビュー）', () => {
  it('Given 札（象牙）の中の帯 / When 添え書きの色の規則を読む / Then 札の字の色（--coal-soft）に揃える（暗い地用の象牙の字だと象牙の札の上で 1.1:1 になる）', () => {
    const sel = '.estimate-log .estimate-log-takeaway .ui-note';
    expect(foundBody(rulesOf(readCss('src/index.css'), sel), sel)).toMatch(/color:\s*var\(--coal-soft\);/);
  });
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

  // 64rem 未満の入口は足の記録。シートは 4 件以上のときだけ出るので、1〜3 件のときも足から入れられなければならない（#741 の 3 回目の直し）
  const footGroups = (n: number) => Array.from({ length: n }, (_, i) => ({ ...GROUP, id: i + 1, item: `ITEM-${i + 1}` }));
  const renderFoot = (n: number, port: TakeawayPort) =>
    render(<EstimateLogFoot groups={footGroups(n)} onSetPoints={vi.fn()} onRenameGroup={vi.fn()} disabled={false} takeaway={port} />);

  it.each([1, 2, 3])('Given 足の記録が %i 件（シートは出ない） / When 画面を見る / Then 足の見えるところに持ち帰りに入れるが 1 つある', (n) => {
    const { port, put } = fakePort();
    renderFoot(n, port);
    const buttons = screen.getAllByRole('button', PUT);
    expect(buttons).toHaveLength(1);
    fireEvent.click(buttons[0]!);
    expect(put).toHaveBeenCalledExactlyOnceWith('estimates', estimateLogMarkdown(footGroups(n), estimateEntryTime));
  });

  it('Given 足の記録が 4 件（シートが出る） / When 画面を見る / Then 見えるのは足の 1 つで、シートの中（閉じている）にもう 1 つある', () => {
    const { port } = fakePort();
    renderFoot(4, port);
    expect(screen.getAllByRole('button', PUT)).toHaveLength(1);
    expect(screen.getAllByRole('button', { ...PUT, hidden: true })).toHaveLength(2);
  });

  it('Given 足の記録 / When 持ち帰りに入れるの場所を見る / Then 札（記録をコピーの行）の外の別の行にある（その行と詰めない）', () => {
    const { port } = fakePort();
    const { container } = renderFoot(2, port);
    const button = screen.getByRole('button', PUT);
    expect(button.closest('.estimate-log')).toBeNull();
    expect(button.closest('.estimate-log-copy')).toBeNull();
    expect(button.closest('.room-log--foot')).toBe(container.querySelector('.room-log--foot'));
    // ボタンは破線の帯（`TakeawayPutButton` の根）の子。帯は `.estimate-log-takeaway` の行に入り、その行が足の直下で札（`.estimate-log`）の次に来る
    const band = button.parentElement;
    expect(band?.parentElement?.className).toBe('estimate-log-takeaway');
    expect(band?.parentElement?.parentElement).toBe(container.querySelector('.room-log--foot'));
    expect(band?.parentElement?.previousElementSibling?.classList.contains('estimate-log')).toBe(true);
  });

  it('Given 足の記録が 0 件 / When 画面を見る / Then 持ち帰りに入れるは出ない', () => {
    const { port } = fakePort();
    renderFoot(0, port);
    expect(screen.queryByRole('button', { ...PUT, hidden: true })).toBeNull();
  });

  // 脇（スクロールする本体）の札の外に約 160px の帯を固定すると、お題の札で低くなった脇で本体が 0〜18px に潰れた（#766 の 6 回目）
  it('Given スクロールする脇の記録 / When 持ち帰りに入れるの場所を見る / Then 本体（スクロールする箱）の末尾の中にある', () => {
    const { port } = fakePort();
    const { container } = render(<EstimateLog groups={[GROUP]} onSetPoints={vi.fn()} onRenameGroup={vi.fn()} disabled={false} scrollable takeaway={port} />);
    const body = container.querySelector('.estimate-log-body');
    const row = screen.getByRole('button', PUT).parentElement?.parentElement;
    expect(row?.className).toBe('estimate-log-takeaway');
    expect(row?.parentElement).toBe(body);
    expect(body?.lastElementChild).toBe(row);
  });

  it('Given スクロールしない記録（シート） / When 持ち帰りに入れるの場所を見る / Then 札の直下の別の行で、本体の中ではない', () => {
    const { port } = fakePort();
    const { container } = render(<EstimateLog groups={[GROUP]} onSetPoints={vi.fn()} onRenameGroup={vi.fn()} disabled={false} takeaway={port} />);
    const row = screen.getByRole('button', PUT).parentElement?.parentElement;
    expect(row?.className).toBe('estimate-log-takeaway');
    expect(row?.parentElement).toBe(container.querySelector('.estimate-log'));
    expect(row?.closest('.estimate-log-body')).toBeNull();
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
