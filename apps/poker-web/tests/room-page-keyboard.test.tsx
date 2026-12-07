/**
 * 見積もりの画面のキーボードの近道（#743）。
 *
 * @requirements #743 K-1〜K-8, K-17, K-18
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { clearResumeIdentity, loadResumeIdentity, saveResumeIdentity } from '@tasuki/sync-client';
import type { RoomStateMessage, TableView } from '@tasuki/poker-core';
import { RoomPage } from '../src/pages/RoomPage';
import type { PokerSync } from '../src/hooks/useSync';
import { ESTIMATE_POINTS_LABEL, ESTIMATE_ITEM_LABEL, NEXT_ITEM, REVOTE } from '../src/estimate-copy';
import { KEYBOARD_OPEN, KEYBOARD_TOGGLE, REASON_ALREADY_REVEALED, REASON_OFFLINE } from '../src/keyboard-copy';
import { KEYBOARD_PREF_KEY, saveKeyboardEnabled } from '../src/storage/keyboard-pref';

const ROOM_ID = 'ABCD1234';
const participants = [
  { id: 'p1', name: 'あかり', connected: true, hasVoted: true, spectator: false },
  { id: 'p2', name: 'みなと', connected: true, hasVoted: false, spectator: false },
];
const OPEN_GROUP = { id: 1, item: 'PROJ-1', points: null, open: true, entries: [] };

function snapshot(status: 'voting' | 'revealed', table?: TableView): RoomStateMessage {
  const round =
    status === 'voting'
      ? { status: 'voting' as const }
      : {
          status: 'revealed' as const,
          votes: [{ participantId: 'p1', card: { kind: 'number' as const, value: 5 as const } }],
          stats: { average: 5, modes: [{ kind: 'number' as const, value: 5 as const }] },
        };
  return {
    type: 'room-state',
    roomId: ROOM_ID,
    you: 'p2',
    participants,
    yourVote: null,
    round,
    estimate: { item: 'PROJ-1', recording: true, log: [OPEN_GROUP] },
    ...(table && { table }),
  } as RoomStateMessage;
}

const playing: TableView = {
  status: 'exchanging',
  players: [
    { participantId: 'p1', exchanged: false },
    { participantId: 'p2', exchanged: false },
  ],
  yourHand: ([2, 3, 4, 5, 6] as const).map((rank) => ({ suit: 'S', rank })),
  hands: [],
} as unknown as TableView;

function makeSync(snap: RoomStateMessage, over: Partial<PokerSync> = {}): PokerSync {
  return {
    status: 'open',
    everConnected: true,
    failedAttempts: 0,
    storedIdentity: loadResumeIdentity,
    forgetIdentity: clearResumeIdentity,
    inviteUrl: (id: string) => `https://example.test/?room=${id}`,
    snapshot: snap,
    topic: null,
    joinedThisConnection: true,
    error: null,
    syncStale: false,
    notice: 'none',
    clearError: () => {},
    joinRoom: () => {},
    checkRoom: () => {},
    vote: vi.fn(),
    reveal: vi.fn(),
    setItem: vi.fn(),
    revote: vi.fn(),
    nextItem: vi.fn(),
    setPoints: vi.fn(),
    setSpectator: vi.fn(),
    removeParticipant: vi.fn(),
    exchangeCards: vi.fn(),
    dealAgain: vi.fn(),
    closeGame: vi.fn(),
    departed: null,
    setRecording: vi.fn(),
    renameGroup: vi.fn(),
    ...over,
  };
}

function press(key: string, target: Element = document.body): void {
  fireEvent.keyDown(target, { key });
}

/** 読み上げの要素（見積もりの近道の結果・理由） */
function notice(): string {
  return document.querySelector('.key-notice')?.textContent ?? '';
}

beforeEach(() => {
  localStorage.clear();
  saveResumeIdentity({ code: ROOM_ID, participantId: 'p2', resumeToken: 'tok-2', displayName: 'みなと' });
});
afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('見積もりのキーボード操作', () => {
  it('Given 投票中 / When 5 を押す / Then 5 番目の札（5）を出し、選んだと読み上げる', () => {
    const sync = makeSync(snapshot('voting'));
    render(<RoomPage roomId={ROOM_ID} sync={sync} />);
    press('5');
    expect(sync.vote).toHaveBeenCalledTimes(1);
    expect(sync.vote).toHaveBeenCalledWith({ kind: 'number', value: 5 });
    expect(notice()).toBe('「5」を選びました');
  });

  it('Given 投票中 / When R を押す / Then 票を公開する', () => {
    const sync = makeSync(snapshot('voting'));
    render(<RoomPage roomId={ROOM_ID} sync={sync} />);
    press('r');
    expect(sync.reveal).toHaveBeenCalledTimes(1);
  });

  it('Given 開票後に点数 5 を選んだ / When N を押す / Then 点数 5 を添えて次のアイテムへ進む', () => {
    const sync = makeSync(snapshot('revealed'));
    render(<RoomPage roomId={ROOM_ID} sync={sync} />);
    const select = screen.getByRole('combobox', { name: ESTIMATE_POINTS_LABEL });
    fireEvent.change(select, { target: { value: '5' } });
    press('n');
    expect(sync.nextItem).toHaveBeenCalledTimes(1);
    expect(sync.nextItem).toHaveBeenCalledWith(5);
  });

  it('Given 開票後 / When V を押す / Then 再投票する', () => {
    const sync = makeSync(snapshot('revealed'));
    render(<RoomPage roomId={ROOM_ID} sync={sync} />);
    press('v');
    expect(sync.revote).toHaveBeenCalledTimes(1);
  });

  it('Given 開票後 / When R を押す / Then 何も送らず、もう公開していると読み上げる', () => {
    const sync = makeSync(snapshot('revealed'));
    render(<RoomPage roomId={ROOM_ID} sync={sync} />);
    press('r');
    expect(sync.reveal).not.toHaveBeenCalled();
    expect(notice()).toBe(REASON_ALREADY_REVEALED);
  });

  it('Given 開票後 / When R を 2 回押して同じ理由が続く / Then 知らせの要素が付け直され、読み上げ器が 2 回目も読める', () => {
    const sync = makeSync(snapshot('revealed'));
    render(<RoomPage roomId={ROOM_ID} sync={sync} />);
    const region = document.querySelector('.key-notice')!;
    const seen: Node[] = [];
    // 読み上げ器は、領域へ足された要素や変わった文を読む。2 回目に何も足されなければ読まれない
    const observer = new MutationObserver((records) => {
      for (const record of records) for (const added of record.addedNodes) seen.push(added);
    });
    observer.observe(region, { childList: true, subtree: true, characterData: true });
    press('r');
    const afterFirst = observer.takeRecords();
    for (const record of afterFirst) for (const added of record.addedNodes) seen.push(added);
    expect(notice()).toBe(REASON_ALREADY_REVEALED);
    const firstCount = seen.length;
    press('r');
    for (const record of observer.takeRecords()) for (const added of record.addedNodes) seen.push(added);
    observer.disconnect();
    expect(notice()).toBe(REASON_ALREADY_REVEALED);
    expect(firstCount).toBeGreaterThan(0);
    expect(seen.length).toBeGreaterThan(firstCount);
  });

  it('Given 接続が切れている / When 5 を押す / Then 何も送らず、接続していないと読み上げる', () => {
    const sync = makeSync(snapshot('voting'), { status: 'closed' as PokerSync['status'] });
    render(<RoomPage roomId={ROOM_ID} sync={sync} />);
    press('5');
    expect(sync.vote).not.toHaveBeenCalled();
    expect(notice()).toBe(REASON_OFFLINE);
  });

  it('Given アイテム名の欄に入力中 / When r を押す / Then 公開しない', () => {
    const sync = makeSync(snapshot('voting'));
    render(<RoomPage roomId={ROOM_ID} sync={sync} />);
    fireEvent.click(screen.getByRole('button', { name: 'PROJ-1', description: ESTIMATE_ITEM_LABEL }));
    const input = screen.getByRole('textbox', { name: ESTIMATE_ITEM_LABEL });
    press('r', input);
    expect(sync.reveal).not.toHaveBeenCalled();
  });

  it('Given 一覧で切った / When 5 を押す / Then 札を出さず、番号が消え、次に開いても切のまま', () => {
    const sync = makeSync(snapshot('voting'));
    const first = render(<RoomPage roomId={ROOM_ID} sync={sync} />);
    fireEvent.click(screen.getByRole('button', { name: KEYBOARD_OPEN }));
    fireEvent.click(screen.getByRole('button', { name: KEYBOARD_TOGGLE }));
    expect(document.querySelectorAll('.card-face[data-key]')).toHaveLength(0);
    press('5');
    expect(sync.vote).not.toHaveBeenCalled();
    expect(localStorage.getItem(KEYBOARD_PREF_KEY)).toContain('off');
    first.unmount();
    // 次に開いたとき
    const again = makeSync(snapshot('voting'));
    render(<RoomPage roomId={ROOM_ID} sync={again} />);
    expect(document.querySelectorAll('.card-face[data-key]')).toHaveLength(0);
    press('5');
    expect(again.vote).not.toHaveBeenCalled();
  });

  it('Given 近道が入 / When 帯を見る / Then 公開・再投票・次へのボタンに近道のキーが付く', () => {
    const { unmount } = render(<RoomPage roomId={ROOM_ID} sync={makeSync(snapshot('voting'))} />);
    expect(screen.getByRole('button', { name: '票を公開する' }).getAttribute('aria-keyshortcuts')).toBe('R');
    unmount();
    render(<RoomPage roomId={ROOM_ID} sync={makeSync(snapshot('revealed'))} />);
    expect(screen.getByRole('button', { name: REVOTE }).getAttribute('aria-keyshortcuts')).toBe('V');
    expect(screen.getByRole('button', { name: NEXT_ITEM }).getAttribute('aria-keyshortcuts')).toBe('N');
  });

  it('Given 近道が入 / When 札を見る / Then 札に位置の番号が出る', () => {
    render(<RoomPage roomId={ROOM_ID} sync={makeSync(snapshot('voting'))} />);
    expect(document.querySelectorAll('.card-face[data-key]')).toHaveLength(10);
  });

  it('Given 隠しモード / When 5・R を押す / Then 見積もりの操作を送らず、読み上げは手札の知らせだけ', async () => {
    const sync = makeSync({ ...snapshot('voting', playing) });
    render(<RoomPage roomId={ROOM_ID} sync={sync} />);
    // 隠しモードは遅延の塊。読み込みを待ってから押す（待たないと、塊が先に読まれているかどうか＝試験の順で結果が変わる）
    await screen.findByRole('group', { name: 'あなたの手' }, { timeout: 10_000 });
    press('5');
    press('r');
    expect(sync.vote).not.toHaveBeenCalled();
    expect(sync.reveal).not.toHaveBeenCalled();
    // 5 は手の 5 枚目を選ぶ。見積もりの知らせ（札を出した・公開できない）は出ない
    expect(notice()).toBe('スペードの6を選びました');
  });
});

// 隠しモードは遅延読み込みの塊。RoomPage から CardTable への配線（入・切と読み上げ）を、塊を実際に読み込んで確かめる
const LAZY_WAIT = { timeout: 10_000 };

beforeAll(async () => {
  await import('../src/components/CardTable');
});

describe('隠しモードのキーボード操作の配線（RoomPage → CardTable）', () => {
  const handButtons = async (): Promise<HTMLElement[]> => {
    const group = await screen.findByRole('group', { name: 'あなたの手' }, LAZY_WAIT);
    return [...group.querySelectorAll<HTMLElement>('button')];
  };

  it('Given 近道が入 / When 隠しモードで 1 を押す / Then 手の 1 枚目が選ばれ、選んだと読み上げる', async () => {
    render(<RoomPage roomId={ROOM_ID} sync={makeSync(snapshot('voting', playing))} />);
    const buttons = await handButtons();
    press('1');
    expect(buttons[0]!.getAttribute('aria-pressed')).toBe('true');
    expect(notice()).toMatch(/を選びました$/);
  });

  it('Given 近道が切 / When 隠しモードで 1 を押す / Then 手のカードは選ばれず、何も読み上げない', async () => {
    saveKeyboardEnabled(false);
    render(<RoomPage roomId={ROOM_ID} sync={makeSync(snapshot('voting', playing))} />);
    const buttons = await handButtons();
    press('1');
    expect(buttons[0]!.getAttribute('aria-pressed')).toBe('false');
    expect(notice()).toBe('');
    // 切のときの対照: ボタンでは選べる（手が操作できる状態だったこと）
    fireEvent.click(buttons[1]!);
    expect(buttons[1]!.getAttribute('aria-pressed')).toBe('true');
  });
});
