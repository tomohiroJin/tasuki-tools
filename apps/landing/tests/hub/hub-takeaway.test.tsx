/**
 * 玄関の持ち帰りの区画の配線（#741）。同期フックが `takeaway` フレームを受け、外す命令を送るところを App 越しに見る。
 *
 * **サーバーは立てない**（WebSocket を差し替える）。実サーバーでの宛先・受け取りは `apps/tasuki-sync` の実 WS テストと E2E が受け持つ。
 *
 * @requirements #741
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { App } from '../../src/App.js';
import { ScriptedWebSocket } from '@tasuki/test-css/scripted-web-socket';

const socket = (): ScriptedWebSocket => ScriptedWebSocket.instances[0]!;
const sentRemoves = (): Record<string, unknown>[] => socket().sentJson().filter((c) => c['command'] === 'takeaway.remove');

const BOX = {
  type: 'takeaway',
  sections: [
    { tool: 'poker', slot: 'estimates', markdown: '## 見積もりの記録\n- A: 3', putAt: Date.UTC(2026, 11, 7, 1, 2) },
    { tool: 'checkin', slot: 'checkin', markdown: '## チェックイン\n- B', putAt: Date.UTC(2026, 11, 7, 1, 5) },
  ],
};

function joinedRoom(): void {
  window.history.replaceState(null, '', '/?room=R1');
  localStorage.setItem(
    'tasuki:resume:R1',
    JSON.stringify({ code: 'R1', participantId: 'p1', resumeToken: 't1', displayName: 'あや' }),
  );
  render(<App />);
  act(() => socket().open());
  act(() => socket().deliver({ type: 'room.joined', code: 'R1', participantId: 'p1', resumeToken: 't2' }));
}

beforeEach(() => {
  ScriptedWebSocket.instances = [];
  vi.stubGlobal('WebSocket', ScriptedWebSocket);
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('玄関の持ち帰りの区画（配線）', () => {
  it('Given 参加したが箱を受け取っていない（古いサーバー） / When 見る / Then 区画を描かない', () => {
    joinedRoom();
    expect(screen.queryByRole('heading', { name: '持ち帰り' })).toBeNull();
  });

  it('Given 空の箱が届く / When 見る / Then 区画と空の文が出る', () => {
    joinedRoom();
    act(() => socket().deliver({ type: 'takeaway', sections: [] }));

    expect(screen.getByRole('heading', { name: '持ち帰り' })).toBeInTheDocument();
    expect(screen.getByText(/まだ入っていません/)).toBeInTheDocument();
  });

  it('Given 2 節の箱が届く / When 見る / Then 並び、全文の欄に出る。箱が変わると置き換わる', () => {
    joinedRoom();
    act(() => socket().deliver(BOX));

    expect(screen.getAllByRole('listitem').filter((li) => li.className.includes('hub-takeaway-item'))).toHaveLength(2);
    expect((screen.getByLabelText('持ち帰る Markdown') as HTMLTextAreaElement).value).toContain('## チェックイン');

    act(() => socket().deliver({ type: 'takeaway', sections: [BOX.sections[0]] }));

    expect((screen.getByLabelText('持ち帰る Markdown') as HTMLTextAreaElement).value).not.toContain('## チェックイン');
  });

  it('Given 箱が届いた / When 外すを押す / Then コードを持たない takeaway.remove を 1 通送る', () => {
    joinedRoom();
    act(() => socket().deliver(BOX));
    const item = screen.getAllByRole('listitem').find((li) => li.className.includes('hub-takeaway-item'))!;

    fireEvent.click(within(item).getByRole('button', { name: 'Planning Pokerの見積もりの記録を外す' }));

    expect(sentRemoves()).toEqual([{ command: 'takeaway.remove', tool: 'poker', slot: 'estimates' }]);
  });

  it('Given 接続が切れている / When 外すを押す / Then 送らずに失敗の文を出す（溜めない）', () => {
    joinedRoom();
    act(() => socket().deliver(BOX));
    act(() => socket().drop());
    const item = screen.getAllByRole('listitem').find((li) => li.className.includes('hub-takeaway-item'))!;

    fireEvent.click(within(item).getByRole('button', { name: 'Planning Pokerの見積もりの記録を外す' }));

    expect(sentRemoves()).toEqual([]);
    expect(screen.getByText('接続し直しています。もう一度押してください。')).toBeInTheDocument();
  });

  it('Given 契約に合わない箱 / When 届く / Then 捨てて区画は出ない', () => {
    joinedRoom();
    act(() => socket().deliver({ type: 'takeaway', sections: 'x' }));
    expect(screen.queryByRole('heading', { name: '持ち帰り' })).toBeNull();
  });
});
