/**
 * 結果の記録（#671）と最近のメンツ（#672）のルームの画面。偽の WebSocket と偽の時計で、
 * 結果が出たとき端末に残る・同じ結果は開き直しても増えない・回したとき最近のメンツに残り「戻す」で入れ直せる、を見る。
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveResumeIdentity } from '@tasuki/sync-client';
import { App } from '../src/App';
import { HISTORY_LINK, RESULT_COPY_BUTTON } from '../src/copy';
import { localTzOffsetMin } from '../src/platform/timezone';
import { stampText } from '../src/result-markdown';
import { RECENT_KEY } from '../src/storage/recent';
import { RECORDS_KEY } from '../src/storage/records';
import { IDLE_ROULETTE, RESUME, ROSTER_FRAME, ScriptedWebSocket, latestSocket, spinState } from './support/scripted-web-socket';

vi.mock('../src/router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/router')>()),
  redirectTo: vi.fn(),
}));

beforeEach(() => {
  ScriptedWebSocket.instances = [];
  vi.useFakeTimers();
  vi.setSystemTime(Date.UTC(2026, 10, 29, 3, 4, 30));
  vi.stubGlobal('WebSocket', ScriptedWebSocket);
  localStorage.clear();
  window.history.replaceState(null, '', '/roulette/?room=R1');
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function enterRoom(state: unknown): { unmount: () => void } {
  saveResumeIdentity(RESUME);
  const view = render(<App />);
  act(() => {
    latestSocket().open();
    latestSocket().deliver({ type: 'room.joined', code: 'R1', participantId: 'p1', resumeToken: 't1' });
    latestSocket().deliver(ROSTER_FRAME);
    latestSocket().deliver({ type: 'roulette', state });
  });
  return view;
}
const stored = (key: string): { version: number; items: Record<string, unknown>[] } | null => {
  const text = localStorage.getItem(key);
  return text === null ? null : JSON.parse(text);
};

describe('結果の記録（#671）', () => {
  it('Given 回している間 / When 止まる / Then 止まったときに 1 件、「結果をコピー」と同じ Markdown で残る', async () => {
    const writeText = vi.fn((_text: string) => Promise.resolve());
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    enterRoom(spinState(1, 0));
    expect(stored(RECORDS_KEY)).toBeNull();
    act(() => {
      vi.advanceTimersByTime(4100);
    });
    const doc = stored(RECORDS_KEY);
    expect(doc?.version).toBe(1);
    expect(doc?.items).toHaveLength(1);
    const record = doc!.items[0]!;
    expect(record.title).toBe('1 回で決める・1 人');
    expect(record.markdown).toBe('## 進行役ルーレットの結果（' + stampText(Date.UTC(2026, 10, 29, 3, 4, 30), localTzOffsetMin()) + '）\n\n- 決め方：1 回で決める\n- 選ばれた人：ゆう');
    // コピーされる文字列と同じ
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: RESULT_COPY_BUTTON }));
    });
    expect(writeText.mock.calls[0]![0]).toBe(record.markdown);
    // ルームのコード・ルーム名は残さない
    expect(JSON.stringify(doc)).not.toContain('R1');
    expect(Object.keys(record).sort()).toEqual(['id', 'markdown', 'savedAtMs', 'title']);
  });

  it('Given 結果が出ている / When 同じ結果を出し直す（再接続・開き直し） / Then 記録は増えない', () => {
    const first = enterRoom(spinState(1, 4000));
    expect(stored(RECORDS_KEY)?.items).toHaveLength(1);
    act(() => {
      latestSocket().deliver({ type: 'roulette', state: spinState(1, 4000) });
    });
    expect(stored(RECORDS_KEY)?.items).toHaveLength(1);
    // 画面を作り直しても（同じ結果）
    first.unmount();
    ScriptedWebSocket.instances = [];
    enterRoom(spinState(1, 4000));
    expect(stored(RECORDS_KEY)?.items).toHaveLength(1);
    // 次の回の結果は別の記録
    act(() => {
      latestSocket().deliver({ type: 'roulette', state: spinState(2, 4000) });
    });
    expect(stored(RECORDS_KEY)?.items).toHaveLength(2);
  });

  it('Given 結果の札が出ている / When 画面を見る / Then 記録の画面への道（コードを運ぶ）がある', () => {
    enterRoom(spinState(1, 4000));
    expect(screen.getByRole('link', { name: HISTORY_LINK })).toHaveAttribute('href', '/roulette/?view=history&room=R1');
  });

  it('Given 保存を読めない（壊れた JSON） / When 結果が出る / Then 上書きせず、画面は動く', () => {
    localStorage.setItem(RECORDS_KEY, '{broken');
    enterRoom(spinState(1, 4000));
    expect(localStorage.getItem(RECORDS_KEY)).toBe('{broken');
    expect(screen.getByRole('button', { name: RESULT_COPY_BUTTON })).toBeInTheDocument();
  });
});

describe('最近のメンツ（#672）', () => {
  const GUESTS = [
    { id: 'g-1', name: 'はな' },
    { id: 'g-2', name: 'さとう' },
  ];
  const withGuests = { ...IDLE_ROULETTE, guests: GUESTS, mode: 'once', pickCount: 2 };
  const spinButton = () => screen.getByRole('button', { name: 'ルーレットを回す' });

  it('Given ゲストがいる / When 回す / Then 名前の列・決め方・選ぶ人数が残り、一覧に出る', () => {
    enterRoom(withGuests);
    fireEvent.click(spinButton());
    expect(latestSocket().sentJson().at(-1)).toEqual({ command: 'roulette.spin' });
    const doc = stored(RECENT_KEY);
    expect(doc?.items).toEqual([expect.objectContaining({ names: ['はな', 'さとう'], mode: 'once', pickCount: 2 })]);
    expect(screen.getByRole('button', { name: 'はな、さとう を戻す' })).toHaveTextContent('1 回で決める・2 人');
  });

  it('Given ゲストがいない / When 回す / Then 何も残さない', () => {
    enterRoom(IDLE_ROULETTE);
    fireEvent.click(spinButton());
    expect(stored(RECENT_KEY)).toBeNull();
  });

  it('Given 同じ中身で 2 回回す / Then 1 件のまま', () => {
    enterRoom(withGuests);
    fireEvent.click(spinButton());
    fireEvent.click(spinButton());
    expect(stored(RECENT_KEY)?.items).toHaveLength(1);
  });

  it('Given 残してある組 / When 戻す / Then いつものメンツと同じ addMany を送り、いまと違う決め方・人数も直す', () => {
    localStorage.setItem(
      RECENT_KEY,
      JSON.stringify({ version: 1, items: [{ id: 'n1', usedAt: 5, names: ['たなか', 'すずき'], mode: 'once', pickCount: 3 }] }),
    );
    enterRoom(IDLE_ROULETTE);
    fireEvent.click(screen.getByRole('button', { name: 'たなか、すずき を戻す' }));
    const sent = latestSocket().sentJson();
    expect(sent).toContainEqual({ command: 'roulette.guest.addMany', names: ['たなか', 'すずき'] });
    expect(sent).toContainEqual({ command: 'roulette.pick.set', count: 3 });
    expect(sent.some((c) => c.command === 'roulette.mode.set')).toBe(false);
    expect(screen.getAllByRole('status').map((el) => el.textContent)).toContain('2 人を入れました');
  });

  it('Given 順番に回すで残した組・いまは 1 回で決める / When 戻す / Then 決め方を直し、人数は触らない', () => {
    localStorage.setItem(
      RECENT_KEY,
      JSON.stringify({ version: 1, items: [{ id: 'n1', usedAt: 5, names: ['たなか'], mode: 'order', pickCount: 1 }] }),
    );
    enterRoom(IDLE_ROULETTE);
    fireEvent.click(screen.getByRole('button', { name: 'たなか を戻す' }));
    const sent = latestSocket().sentJson();
    expect(sent).toContainEqual({ command: 'roulette.mode.set', mode: 'order' });
    expect(sent.some((c) => c.command === 'roulette.pick.set')).toBe(false);
  });

  it('Given 残してある組 / When 消す / Then その 1 件だけ消え、保存からも消える', () => {
    localStorage.setItem(
      RECENT_KEY,
      JSON.stringify({
        version: 1,
        items: [
          { id: 'n1', usedAt: 5, names: ['たなか'], mode: 'once', pickCount: 1 },
          { id: 'n2', usedAt: 4, names: ['すずき'], mode: 'once', pickCount: 1 },
        ],
      }),
    );
    enterRoom(IDLE_ROULETTE);
    fireEvent.click(screen.getByRole('button', { name: 'たなか を前に使ったメンツから消す' }));
    expect(screen.queryByRole('button', { name: 'たなか を戻す' })).toBeNull();
    expect(screen.getByRole('button', { name: 'すずき を戻す' })).toBeInTheDocument();
    expect(stored(RECENT_KEY)?.items.map((i) => i.id)).toEqual(['n2']);
  });

  it('Given 回っている間 / Then 戻すは押せず、消すは押せる', () => {
    localStorage.setItem(
      RECENT_KEY,
      JSON.stringify({ version: 1, items: [{ id: 'n1', usedAt: 5, names: ['たなか'], mode: 'once', pickCount: 1 }] }),
    );
    enterRoom(spinState(1, 0));
    expect(screen.getByRole('button', { name: 'たなか を戻す' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'たなか を前に使ったメンツから消す' })).toBeEnabled();
  });
});
