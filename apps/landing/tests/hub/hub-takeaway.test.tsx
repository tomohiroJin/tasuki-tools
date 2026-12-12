/**
 * 玄関の持ち帰りの入口（受け皿）と、持ち帰りのページの配線（#741・#766）。同期フックが `takeaway` フレームを受け、外す命令を送るところを App 越しに見る。
 *
 * **サーバーは立てない**（WebSocket を差し替える）。実サーバーでの宛先・受け取りは `apps/tasuki-sync` の実 WS テストと E2E が受け持つ。
 *
 * @requirements #741
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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

/** 参加済みのルームを開く。`view` を渡すと `?view=` つきの URL（持ち帰りのページ）で開く。 */
function joinedRoom(view?: 'takeaway'): void {
  window.history.replaceState(null, '', view === undefined ? '/?room=R1' : `/?room=R1&view=${view}`);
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

describe('玄関の持ち帰りの入口とページ（配線）', () => {
  const tray = (): HTMLElement | null => screen.queryByRole('link', { name: /^持ち帰り/ });

  it('Given 参加したが箱を受け取っていない（古いサーバー） / When 選択画面を見る / Then 入口を描かない', () => {
    joinedRoom();
    expect(tray()).toBeNull();
  });

  it('Given 空の箱が届く / When 選択画面を見る / Then 入口（0 件）が出て、ページの中身は出ない', () => {
    joinedRoom();
    act(() => socket().deliver({ type: 'takeaway', sections: [] }));

    expect(tray()).not.toBeNull();
    expect(tray()!.textContent).toContain('0 件入っています。');
    expect(screen.queryByRole('heading', { name: '持ち帰り' })).toBeNull();
  });

  it('Given 2 節の箱が届く / When 選択画面を見る / Then 入口が件数 2 を出し、href はページの経路', () => {
    joinedRoom();
    act(() => socket().deliver(BOX));

    expect(tray()!.textContent).toContain('2 件入っています。');
    expect(tray()!.getAttribute('href')).toBe('/?room=R1&view=takeaway');
  });

  it('Given 入口 / When 押す / Then 持ち帰りのページに替わり、履歴へ積まれ、WebSocket は張り直さず join も送り直さない', () => {
    joinedRoom();
    act(() => socket().deliver(BOX));
    const joinsBefore = socket().sentJson().filter((c) => c['command'] === 'room.join' || c['command'] === 'room.resume').length;

    fireEvent.click(tray()!);

    expect(window.location.search).toBe('?room=R1&view=takeaway');
    expect(screen.getByRole('heading', { level: 1, name: '持ち帰り' })).toBeInTheDocument();
    expect(ScriptedWebSocket.instances).toHaveLength(1);
    expect(socket().sentJson().filter((c) => c['command'] === 'room.join' || c['command'] === 'room.resume')).toHaveLength(joinsBefore);
  });

  it('Given 持ち帰りのページ / When 選択画面へ戻るを押す・ブラウザの戻る / Then 選択画面へ戻り、ここでも接続は張り直さない', async () => {
    joinedRoom();
    act(() => socket().deliver(BOX));
    fireEvent.click(tray()!);

    // 戻るリンクは積んだ 1 つを戻る（`history.back()`。非同期）。画面は `popstate` で替わる
    fireEvent.click(screen.getByRole('link', { name: '選択画面へ戻る' }));
    await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: 'Tasuki' })).toBeInTheDocument());
    expect(window.location.search).toBe('?room=R1');
    expect(ScriptedWebSocket.instances).toHaveLength(1);

    fireEvent.click(tray()!);
    expect(screen.getByRole('heading', { level: 1, name: '持ち帰り' })).toBeInTheDocument();
    act(() => {
      window.history.replaceState(null, '', '/?room=R1');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(screen.getByRole('heading', { level: 1, name: 'Tasuki' })).toBeInTheDocument();
  });

  // 題は `App` が持つ（#766 の 12 回目）。持ち帰りのページは選択画面へ戻ると外れるので、ページの中の状態だと題が消え、コピー・保存の Markdown が「会のまとめ」に戻った
  it('Given 持ち帰りのページで題を入れた / When 戻るリンク・ブラウザの戻るで選択画面へ戻り、また開く / Then 題が残り、全文の 1 行目も題のまま', async () => {
    joinedRoom();
    act(() => socket().deliver(BOX));
    fireEvent.click(tray()!);
    fireEvent.change(screen.getByLabelText('題（なくてもよい）'), { target: { value: '朝会のまとめ' } });
    expect((document.querySelector('textarea') as HTMLTextAreaElement).value.split('\n')[0]).toContain('朝会のまとめ');
    // 道 1: 戻るリンク
    fireEvent.click(screen.getByRole('link', { name: '選択画面へ戻る' }));
    await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: 'Tasuki' })).toBeInTheDocument());
    fireEvent.click(tray()!);
    expect((screen.getByLabelText('題（なくてもよい）') as HTMLInputElement).value, '戻るリンクのあと').toBe('朝会のまとめ');
    expect((document.querySelector('textarea') as HTMLTextAreaElement).value.split('\n')[0]).toContain('朝会のまとめ');
    // 道 2: ブラウザの戻る（popstate）
    act(() => {
      window.history.replaceState(null, '', '/?room=R1');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(screen.getByRole('heading', { level: 1, name: 'Tasuki' })).toBeInTheDocument();
    fireEvent.click(tray()!);
    expect((screen.getByLabelText('題（なくてもよい）') as HTMLInputElement).value, 'ブラウザの戻るのあと').toBe('朝会のまとめ');
  });

  it('Given 入口で開いた持ち帰りのページ / When 戻るリンクで戻り、また開く、を 3 回くり返す / Then 履歴は増えない（積んだ 1 つを戻る・`history.back()`）', async () => {
    joinedRoom();
    act(() => socket().deliver(BOX));
    const base = window.history.length;
    for (let i = 0; i < 3; i += 1) {
      fireEvent.click(tray()!);
      expect(window.history.length).toBe(base + 1);
      fireEvent.click(screen.getByRole('link', { name: '選択画面へ戻る' }));
      await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: 'Tasuki' })).toBeInTheDocument());
      expect(window.location.search).toBe('?room=R1');
    }
    expect(window.history.length).toBe(base + 1);
    expect(ScriptedWebSocket.instances).toHaveLength(1);
  });

  // 読み込み直しても `history.state` は残るが、前の項目は読み込み直す前の文書のもの。戻ると別の文書への遷移になり、ハブの接続が張り直される（#766 の 8 回目）
  it('Given 持ち帰りのページを読み込み直した（履歴の印だけが残り、この文書では積んでいない） / When 戻るリンクを押す / Then back は呼ばず、置き換えで選択画面へ替わる', () => {
    window.history.replaceState({ tasukiTakeawayPushed: true }, '', '/?room=R1&view=takeaway');
    localStorage.setItem('tasuki:resume:R1', JSON.stringify({ code: 'R1', participantId: 'p1', resumeToken: 't1', displayName: 'あや' }));
    render(<App />);
    act(() => socket().open());
    act(() => socket().deliver({ type: 'room.joined', code: 'R1', participantId: 'p1', resumeToken: 't2' }));
    act(() => socket().deliver(BOX));
    const back = vi.spyOn(window.history, 'back');
    fireEvent.click(screen.getByRole('link', { name: '選択画面へ戻る' }));
    expect(back).not.toHaveBeenCalled();
    expect(window.location.search).toBe('?room=R1');
    expect(screen.getByRole('heading', { level: 1, name: 'Tasuki' })).toBeInTheDocument();
    back.mockRestore();
  });

  it('Given 持ち帰りのページを直接開いた（積んだ履歴が無い） / When 戻るリンクを押す / Then 選択画面へ替わり、履歴は増えず、戻る操作（back）は呼ばない（`replaceState`）', () => {
    joinedRoom('takeaway');
    act(() => socket().deliver(BOX));
    const base = window.history.length;
    const back = vi.spyOn(window.history, 'back');
    fireEvent.click(screen.getByRole('link', { name: '選択画面へ戻る' }));
    expect(back).not.toHaveBeenCalled();
    expect(window.history.length).toBe(base);
    expect(window.location.search).toBe('?room=R1');
    expect(screen.getByRole('heading', { level: 1, name: 'Tasuki' })).toBeInTheDocument();
    back.mockRestore();
  });

  it('Given URL が持ち帰りのページ（直接開く・読み込み直す） / When 復帰して参加済みになる / Then 同じページに着く', () => {
    joinedRoom('takeaway');
    act(() => socket().deliver(BOX));
    expect(screen.getByRole('heading', { level: 1, name: '持ち帰り' })).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });

  it('Given 持ち帰りのページの URL を名乗っていない端末で開く / When 見る / Then 参加画面が先（ページの中身は出ない）', () => {
    window.history.replaceState(null, '', '/?room=R1&view=takeaway');
    render(<App />);
    act(() => socket().open());
    expect(screen.queryByRole('heading', { level: 1, name: '持ち帰り' })).toBeNull();
  });

  it('Given 持ち帰りのページ・箱を受け取っていない / When 見る / Then 読み込み中の知らせだけを出す', () => {
    joinedRoom('takeaway');
    expect(screen.getByRole('heading', { level: 1, name: '持ち帰り' })).toBeInTheDocument();
    expect(screen.getByText('読み込んでいます…')).toBeInTheDocument();
  });

  it('Given 持ち帰りのページ・空の箱 / When 見る / Then 空の文が出る', () => {
    joinedRoom('takeaway');
    act(() => socket().deliver({ type: 'takeaway', sections: [] }));
    expect(screen.getByText(/まだ入っていません/)).toBeInTheDocument();
  });

  it('Given 2 節の箱が届く / When 持ち帰りのページを見る / Then 並び、全文の欄に出る。箱が変わると置き換わる', () => {
    joinedRoom('takeaway');
    act(() => socket().deliver(BOX));
    const area = (): HTMLTextAreaElement => document.querySelector('textarea')!;

    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(area().value).toContain('## チェックイン');

    act(() => socket().deliver({ type: 'takeaway', sections: [BOX.sections[0]] }));

    expect(area().value).not.toContain('## チェックイン');
  });

  it('Given 箱が届いた / When 外すを押す / Then コードを持たない takeaway.remove を 1 通送る', () => {
    joinedRoom('takeaway');
    act(() => socket().deliver(BOX));
    const item = screen.getAllByRole('listitem')[0]!;

    fireEvent.click(within(item).getByRole('button', { name: 'Planning Pokerの見積もりの記録を外す' }));

    expect(sentRemoves()).toEqual([{ command: 'takeaway.remove', tool: 'poker', slot: 'estimates' }]);
  });

  it('Given 接続が切れている / When 外すを押す / Then 送らずに失敗の文を出す（溜めない）', () => {
    joinedRoom('takeaway');
    act(() => socket().deliver(BOX));
    act(() => socket().drop());
    const item = screen.getAllByRole('listitem')[0]!;

    fireEvent.click(within(item).getByRole('button', { name: 'Planning Pokerの見積もりの記録を外す' }));

    expect(sentRemoves()).toEqual([]);
    expect(screen.getByText('接続し直しています。もう一度押してください。')).toBeInTheDocument();
  });

  describe('外すへのサーバーのエラーは持ち帰りのページの中で知らせる（#741 の 4 回目・V4）', () => {
    const pressRemove = (): void => {
      const item = screen.getAllByRole('listitem')[0]!;
      fireEvent.click(within(item).getByRole('button', { name: 'Planning Pokerの見積もりの記録を外す' }));
    };
    const region = (): HTMLElement => document.querySelector('main')!;

    it.each([
      ['TAKEAWAY_TOO_SOON', '少し待ってから操作してください。'],
      ['NOT_IN_ROOM', 'ルームに入っていません。'],
      ['INVALID_COMMAND', '命令の形が正しくありません。'],
    ])('Given 外すを押した直後に %s / When 届く / Then 文はページの中だけに出て（見える文と読み上げの領域）、合言葉の欄などほかへは出ない', (code, message) => {
      joinedRoom('takeaway');
      act(() => socket().deliver(BOX));
      pressRemove();
      act(() => socket().deliver({ type: 'error', code, message }));

      const found = screen.getAllByText(message);
      expect(found.length).toBeGreaterThanOrEqual(1);
      for (const el of found) expect(region().contains(el), `${code}: ページの外に出ている`).toBe(true);
      // 読み上げの領域（役割は名乗らない）に入る
      expect(found.some((el) => el.closest('[aria-live="polite"]') !== null)).toBe(true);
      expect(region().querySelectorAll('[role="status"], [role="alert"]')).toHaveLength(0);
    });

    it('Given 箱に何も無いのに NOT_IN_ROOM だけ届いた（外していない） / When 見る / Then 持ち帰りの文にしない', () => {
      joinedRoom('takeaway');
      act(() => socket().deliver(BOX));
      act(() => socket().deliver({ type: 'error', code: 'NOT_IN_ROOM', message: 'ルームに入っていません。' }));
      expect(within(region()).queryByText('ルームに入っていません。')).toBeNull();
    });

    it('Given エラーの文が出ている / When 次に外すを押す・箱が変わる / Then 消える', () => {
      joinedRoom('takeaway');
      act(() => socket().deliver(BOX));
      pressRemove();
      act(() => socket().deliver({ type: 'error', code: 'TAKEAWAY_TOO_SOON', message: '少し待ってから操作してください。' }));
      expect(screen.getAllByText('少し待ってから操作してください。').length).toBeGreaterThan(0);
      pressRemove();
      expect(screen.queryAllByText('少し待ってから操作してください。')).toHaveLength(0);

      act(() => socket().deliver({ type: 'error', code: 'TAKEAWAY_TOO_SOON', message: '少し待ってから操作してください。' }));
      act(() => socket().deliver({ type: 'takeaway', sections: [BOX.sections[1]] }));
      expect(screen.queryAllByText('少し待ってから操作してください。')).toHaveLength(0);
    });
  });

  it('Given 契約に合わない箱 / When 届く / Then 捨てて入口は出ない', () => {
    joinedRoom();
    act(() => socket().deliver({ type: 'takeaway', sections: 'x' }));
    expect(tray()).toBeNull();
  });
});
