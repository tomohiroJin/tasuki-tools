/**
 * 玄関の「いまどこ」の一行メモ（#941）の配線。同期フックが `room.note` を受け、書き換えの命令を送るところを App 越しに見る。
 *
 * **サーバーは立てない**（WebSocket を差し替える）。宛先と保管は `apps/tasuki-sync` の実 WS テストと E2E が受け持つ。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { App } from '../../src/App.js';
import { ScriptedWebSocket } from '@tasuki/test-css/scripted-web-socket';

const socket = (): ScriptedWebSocket => ScriptedWebSocket.instances[0]!;
const sentNotes = (): Record<string, unknown>[] => socket().sentJson().filter((c) => c['command'] === 'room.note.set');
const deliver = (frame: Record<string, unknown>): void => act(() => socket().deliver(frame));

function joinedRoom(): void {
  window.history.replaceState(null, '', '/?room=R1');
  localStorage.setItem(
    'tasuki:resume:R1',
    JSON.stringify({ code: 'R1', participantId: 'p1', resumeToken: 't1', displayName: 'あや' }),
  );
  render(<App />);
  act(() => socket().open());
  deliver({ type: 'room.joined', code: 'R1', participantId: 'p1', resumeToken: 't2' });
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

const startButton = () => screen.queryByRole('button', { name: 'いまどこを書く' });

describe('玄関の「いまどこ」', () => {
  it('Given room.note が届かない（古いサーバー） / When 選択画面を見る / Then 何も出さない', () => {
    joinedRoom();
    expect(startButton()).toBeNull();
    expect(screen.queryByText('いまどこ')).toBeNull();
  });

  it('Given メモがある / When 参加直後の 1 通が届く / Then 道具の札より前に本文が出る', () => {
    joinedRoom();
    deliver({ type: 'room.note', note: '失敗時のテストを書いている' });

    const value = screen.getByText('失敗時のテストを書いている');
    const tools = screen.getByRole('heading', { name: '道具を選ぶ' });
    expect(value.compareDocumentPosition(tools) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('Given 空のメモ / When 書いて保存し、stored が返る / Then 命令を 1 通送って閉じる', () => {
    joinedRoom();
    deliver({ type: 'room.note', note: '' });
    fireEvent.click(startButton()!);
    fireEvent.change(screen.getByRole('textbox', { name: 'いまどこ' }), { target: { value: '文言' } });
    fireEvent.click(screen.getByRole('button', { name: '保存' }));
    expect(sentNotes()).toEqual([{ command: 'room.note.set', note: '文言', id: 1 }]);

    deliver({ type: 'room.note.receipt', result: 'stored', id: 1 });
    deliver({ type: 'room.note', note: '文言', mine: true });

    expect(screen.queryByRole('textbox', { name: 'いまどこ' })).toBeNull();
    expect(screen.getByText('文言')).toBeInTheDocument();
  });

  it('Given 保存の返事待ち / When 接続が切れる / Then 保存できなかったと出て、書きかけは残る', () => {
    joinedRoom();
    deliver({ type: 'room.note', note: '' });
    fireEvent.click(startButton()!);
    fireEvent.change(screen.getByRole('textbox', { name: 'いまどこ' }), { target: { value: '下書き' } });
    fireEvent.click(screen.getByRole('button', { name: '保存' }));

    act(() => socket().drop());

    expect(screen.getByText('保存できませんでした。もう一度押してください。')).toBeInTheDocument();
    expect((screen.getByRole('textbox', { name: 'いまどこ' }) as HTMLInputElement).value).toBe('下書き');
  });
});

describe('玄関の「いまどこ」の書きかけ', () => {
  it('Given 直している最中 / When 持ち帰りのページへ行って戻る / Then 書きかけが残る', async () => {
    joinedRoom();
    deliver({ type: 'takeaway', sections: [{ tool: 'timer', slot: 's', markdown: '## t', putAt: 0 }] });
    deliver({ type: 'room.note', note: '' });
    fireEvent.click(startButton()!);
    fireEvent.change(screen.getByRole('textbox', { name: 'いまどこ' }), { target: { value: '下書き' } });

    fireEvent.click(screen.getByRole('link', { name: /持ち帰り/ }));
    expect(screen.queryByRole('textbox', { name: 'いまどこ' })).toBeNull();
    fireEvent.click(screen.getByRole('link', { name: /選択画面/ }));

    const box = (await screen.findByRole('textbox', { name: 'いまどこ' })) as HTMLInputElement;
    expect(box.value).toBe('下書き');
  });
});
