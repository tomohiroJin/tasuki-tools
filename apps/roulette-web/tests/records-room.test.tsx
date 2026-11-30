/**
 * 結果の記録（#671）と前に使ったメンツ（#672）のルームの画面。偽の WebSocket と偽の時計で、
 * 結果が出たとき端末に残る・同じ結果は開き直しても増えない・新しい回転が始まったとき各端末が前に使ったメンツへ残し「戻す」で入れ直せる、を見る。
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pickStopsMs } from '@tasuki/roulette-core';
import { saveResumeIdentity } from '@tasuki/sync-client';
import { App } from '../src/App';
import { HISTORY_LINK, HISTORY_UNAVAILABLE, RECENT_DELETE_ALL_BUTTON, RECENT_DELETE_ALL_CONFIRM, RECENT_DELETE_ALL_NO, RECENT_DELETE_ALL_YES, RECENT_DELETE_FAILED, RECENT_DELETED_ALL_TEXT, RECENT_MODE_KEPT_TEXT, RECENT_HEADING, RESULT_COPY_BUTTON } from '../src/copy';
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
const advance = (ms: number): void => {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
};
const deliver = (state: unknown): void => {
  act(() => latestSocket().deliver({ type: 'roulette', state }));
};
const stored = (key: string): { version: number; items: Record<string, unknown>[] } | null => {
  const text = localStorage.getItem(key);
  return text === null ? null : JSON.parse(text);
};
/** 勝者が あや（0 番）の止まった回転 */
const spinWonByAya = (seq: number, elapsedMs = 4000) => {
  const s = spinState(seq, elapsedMs);
  return { ...s, spin: { ...s.spin, winnerIndex: 0 } };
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
    expect(record.markdown).toBe(`## 進行役ルーレットの結果（${stampText(Date.UTC(2026, 10, 29, 3, 4, 30), localTzOffsetMin())}）\n\n- 決め方：1 回で決める\n- 選ばれた人：ゆう`);
    // コピーされる文字列と同じ
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: RESULT_COPY_BUTTON }));
    });
    expect(writeText.mock.calls[0]![0]).toBe(record.markdown);
    // ルームのコードは残さない（結果の回転の通し番号 seq は重複の判定に残す）
    expect(JSON.stringify(doc)).not.toContain('R1');
    expect(Object.keys(record).sort()).toEqual(['id', 'markdown', 'savedAtMs', 'seq', 'title']);
  });

  it('Given 結果が出ている / When 同じ結果を出し直す（再接続・開き直し） / Then 記録は増えない。別の人が決まった回は残す', () => {
    const first = enterRoom(spinState(1, 0));
    advance(4100);
    expect(stored(RECORDS_KEY)?.items).toHaveLength(1);
    deliver(spinState(1, 4000));
    expect(stored(RECORDS_KEY)?.items).toHaveLength(1);
    // 画面を作り直しても（同じ結果。入った時点でもう終わっているので、残さない）
    first.unmount();
    ScriptedWebSocket.instances = [];
    enterRoom(spinState(1, 4000));
    expect(stored(RECORDS_KEY)?.items).toHaveLength(1);
    // 次の回で同じ人が当たった別の回（通し番号が違う）は、同じ中身でも別の記録（少人数で続けて同じ人が当たることがある）
    deliver(spinState(2, 4000));
    expect(stored(RECORDS_KEY)?.items).toHaveLength(2);
    deliver(spinState(2, 4000));
    expect(stored(RECORDS_KEY)?.items).toHaveLength(2);
    // 別の人が決まった回も別の記録
    deliver(spinWonByAya(3));
    expect(stored(RECORDS_KEY)?.items).toHaveLength(3);
  });

  it('Given 2 人を選ぶ / When 1 人目だけ開いた・2 人目が開いた / Then 全員が開いたときに 1 件だけ残る', () => {
    const E = (id: string, name: string) => ({ id, name });
    const STOPS = pickStopsMs(2);
    const pair = {
      ...IDLE_ROULETTE,
      pickCount: 2,
      spin: {
        seq: 1,
        wheel: [E('p1', 'あや'), E('p2', 'ゆう')],
        winnerIndex: 1,
        settle: 0.5,
        picks: [
          { index: 1, settle: 0.5 },
          { index: 0, settle: 0.3 },
        ],
        spunBy: 'あや',
        durationMs: STOPS.at(-1)!,
        elapsedMs: 0,
      },
    };
    enterRoom(pair);
    act(() => {
      vi.advanceTimersByTime(STOPS[0]! + 100);
    });
    expect(stored(RECORDS_KEY), '2 人目が開くまで残さない').toBeNull();
    act(() => {
      vi.advanceTimersByTime(STOPS.at(-1)!);
    });
    const items = stored(RECORDS_KEY)?.items ?? [];
    expect(items).toHaveLength(1);
    expect(items[0]!.title).toBe('1 回で決める・2 人');
    expect(String(items[0]!.markdown)).toContain('  1. ゆう\n  2. あや');
  });

  it('Given 結果の札が出ている / When 画面を見る / Then 記録の画面への道（コードを運ぶ）がある', () => {
    enterRoom(spinState(1, 4000));
    const link = screen.getByRole('link', { name: HISTORY_LINK });
    expect(link).toHaveAttribute('href', '/roulette/?view=history&room=R1');
    // 同じタブで移るとルームの接続が切れて席を外れるので、新しいタブで開く
    expect(link).toHaveAttribute('target', '_blank');
    expect(link.getAttribute('rel')).toContain('noopener');
  });

  it('Given 保存を読めない（壊れた JSON） / When 結果が出る / Then 上書きせず、画面は動き、残せませんの 1 行が出る', () => {
    localStorage.setItem(RECORDS_KEY, '{broken');
    enterRoom(spinState(1, 0));
    advance(4100);
    expect(localStorage.getItem(RECORDS_KEY)).toBe('{broken');
    expect(screen.getByRole('button', { name: RESULT_COPY_BUTTON })).toBeInTheDocument();
    expect(screen.getAllByText(HISTORY_UNAVAILABLE).length).toBeGreaterThan(0);
  });

  it('Given 保存が書き込み禁止 / When 結果が出る / Then 画面は動き、記録への道の近くに残せませんと出る', () => {
    // 復帰の組など他の保存は通し、記録の鍵だけ書けなくする
    const setItem = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key: string, value: string) {
      if (key === RECORDS_KEY) throw new Error('QuotaExceededError');
      setItem.call(this, key, value);
    });
    enterRoom(spinState(1, 0));
    advance(4100);
    expect(screen.getByRole('link', { name: HISTORY_LINK })).toBeInTheDocument();
    expect(screen.getAllByText(HISTORY_UNAVAILABLE).length).toBeGreaterThan(0);
  });

  it('Given 結果が出揃った回に入っただけ / Then 記録は残さない（札と記録への道は出る）', () => {
    enterRoom(spinState(1, 4000));
    expect(stored(RECORDS_KEY)).toBeNull();
    expect(screen.getByRole('link', { name: HISTORY_LINK })).toBeInTheDocument();
  });

  it('Given 回転の始まりから見て記録が残った / When 記録を消して、同じ回へ入り直す（再読み込み） / Then 記録は戻らない', () => {
    const first = enterRoom(spinState(1, 0));
    advance(4100);
    expect(stored(RECORDS_KEY)?.items).toHaveLength(1);
    localStorage.removeItem(RECORDS_KEY);
    first.unmount();
    ScriptedWebSocket.instances = [];
    enterRoom(spinState(1, 4000));
    expect(stored(RECORDS_KEY)).toBeNull();
  });

  it('Given 回っている途中から入った / When 止まる / Then その端末にも残る（始まりを見ていたのと同じに扱う）', () => {
    enterRoom(spinState(1, 2000));
    advance(2100);
    expect(stored(RECORDS_KEY)?.items).toHaveLength(1);
  });

  it('Given 保存が使える / When 結果が出る / Then 残せませんは出ない', () => {
    enterRoom(spinState(1, 0));
    advance(4100);
    expect(screen.queryByText(HISTORY_UNAVAILABLE)).toBeNull();
  });
});

describe('結果の記録（順番に回す）', () => {
  const E = (id: string, name: string) => ({ id, name });
  const PEOPLE = [E('p1', 'あや'), E('p2', 'ゆう')];
  const orderTurn = (turn: number, done: { id: string; name: string }[], finished: boolean, elapsedMs: number) => ({
    ...IDLE_ROULETTE,
    pickCount: 1,
    mode: 'order',
    order: { done, finished },
    spin: {
      seq: turn,
      wheel: PEOPLE,
      winnerIndex: 0,
      settle: 0.5,
      picks: [{ index: 0, settle: 0.5 }],
      turn,
      spunBy: 'ゆう',
      durationMs: 4000,
      elapsedMs,
    },
  });

  it('Given 一巡の途中まで開いた / Then 残さない。一巡が開き終わったとき 1 件だけ、順番を書いた Markdown で残す', () => {
    enterRoom(orderTurn(1, [PEOPLE[0]!], false, 4000));
    expect(screen.getByRole('button', { name: RESULT_COPY_BUTTON })).toBeInTheDocument();
    expect(stored(RECORDS_KEY)).toBeNull();
    deliver(orderTurn(2, [PEOPLE[0]!, PEOPLE[1]!], true, 4000));
    const items = stored(RECORDS_KEY)?.items ?? [];
    expect(items).toHaveLength(1);
    expect(items[0]!.title).toBe('順番に回す・2 人');
    expect(String(items[0]!.markdown)).toContain('  1. あや\n  2. ゆう');
  });
});

describe('前に使ったメンツ（#672）', () => {
  const GUESTS = [
    { id: 'g-1', name: 'はな' },
    { id: 'g-2', name: 'さとう' },
  ];
  /** ゲストがいて、いま回り始めた回転（elapsed 0） */
  const spinningWith = (seq: number, extra: Record<string, unknown> = {}) => ({ ...spinState(seq, 0), guests: GUESTS, mode: 'once', pickCount: 2, ...extra });
  const idleWithGuests = { ...IDLE_ROULETTE, guests: GUESTS, mode: 'once', pickCount: 2 };

  it('Given ゲストがいる / When 新しい回転が始まる / Then 名前の列・決め方・選ぶ人数が残り、一覧に出る（操作した端末に限らない）', () => {
    enterRoom(idleWithGuests);
    expect(stored(RECENT_KEY)).toBeNull();
    deliver(spinningWith(1));
    const doc = stored(RECENT_KEY);
    expect(doc?.items).toEqual([expect.objectContaining({ names: ['はな', 'さとう'], method: 'once', pickCount: 2 })]);
    expect(doc?.items[0]).toHaveProperty('usedAtMs');
    expect(screen.getByRole('button', { name: 'はな、さとう を戻す' })).toHaveTextContent('1 回で決める・2 人');
  });

  it('Given 入った直後にもう終わっている回転 / Then 残さない（再読み込みで時刻が動かない）', () => {
    enterRoom({ ...spinState(1, 4000), guests: GUESTS });
    expect(stored(RECENT_KEY)).toBeNull();
  });

  it('Given 入った直後にいま回っている回転 / Then 残す', () => {
    enterRoom(spinningWith(1));
    expect(stored(RECENT_KEY)?.items).toHaveLength(1);
  });

  it('Given 同じ回転のフレームが続く / Then 1 件のまま', () => {
    enterRoom(idleWithGuests);
    deliver(spinningWith(1));
    deliver({ ...spinningWith(1), spin: { ...spinningWith(1).spin, elapsedMs: 1000 } });
    expect(stored(RECENT_KEY)?.items).toHaveLength(1);
  });

  it('Given ゲストがいない / When 回転が始まる / Then 何も残さない', () => {
    enterRoom(IDLE_ROULETTE);
    deliver(spinState(1, 0));
    expect(stored(RECENT_KEY)).toBeNull();
  });

  it('Given 同じ中身で 2 回回る / Then 1 件のまま', () => {
    enterRoom(idleWithGuests);
    deliver(spinningWith(1));
    deliver(spinningWith(2));
    expect(stored(RECENT_KEY)?.items).toHaveLength(1);
  });

  it('Given 残してある組 / When 戻す / Then いつものメンツと同じ addMany を送り、いまと違う人数も直す', () => {
    localStorage.setItem(
      RECENT_KEY,
      JSON.stringify({ version: 1, items: [{ id: 'n1', usedAtMs: 5, names: ['たなか', 'すずき'], pickCount: 3, method: 'once' }] }),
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
      JSON.stringify({ version: 1, items: [{ id: 'n1', usedAtMs: 5, names: ['たなか'], pickCount: 1, method: 'order' }] }),
    );
    enterRoom(IDLE_ROULETTE);
    fireEvent.click(screen.getByRole('button', { name: 'たなか を戻す' }));
    const sent = latestSocket().sentJson();
    expect(sent).toContainEqual({ command: 'roulette.mode.set', mode: 'order' });
    expect(sent.some((c) => c.command === 'roulette.pick.set')).toBe(false);
  });

  it('Given 順番に回す回の途中（1 人目が決まった）で、1 回で決めるで残した組 / When 戻す / Then 決め方は戻さず、その旨の知らせが画面に出る', () => {
    const PEOPLE = [{ id: 'p1', name: 'あや' }, { id: 'p2', name: 'ゆう' }];
    localStorage.setItem(
      RECENT_KEY,
      JSON.stringify({ version: 1, items: [{ id: 'n1', usedAtMs: 5, names: ['たなか'], pickCount: 1, method: 'once' }] }),
    );
    enterRoom({
      ...IDLE_ROULETTE,
      pickCount: 1,
      mode: 'order',
      order: { done: [PEOPLE[0]], finished: false },
      spin: { seq: 1, wheel: PEOPLE, winnerIndex: 0, settle: 0.5, picks: [{ index: 0, settle: 0.5 }], turn: 1, spunBy: 'ゆう', durationMs: 4000, elapsedMs: 4000 },
    });
    fireEvent.click(screen.getByRole('button', { name: 'たなか を戻す' }));
    expect(latestSocket().sentJson().some((c) => c.command === 'roulette.mode.set')).toBe(false);
    expect(screen.getAllByRole('status').map((el) => el.textContent).join('|')).toContain(RECENT_MODE_KEPT_TEXT);
  });

  it('Given 3 件 / When 真ん中を消す / Then フォーカスは次の行の戻すへ。最後の 1 件を消すと見出しへ', () => {
    localStorage.setItem(
      RECENT_KEY,
      JSON.stringify({
        version: 1,
        items: ['a', 'b', 'c'].map((n, i) => ({ id: n, usedAtMs: 9 - i, names: [`${n}さん`], pickCount: 1, method: 'once' })),
      }),
    );
    enterRoom(IDLE_ROULETTE);
    fireEvent.click(screen.getByRole('button', { name: 'bさん を前に使ったメンツから消す' }));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'cさん を戻す' }));
    fireEvent.click(screen.getByRole('button', { name: 'cさん を前に使ったメンツから消す' }));
    // 次の行が無ければ前の行
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'aさん を戻す' }));
    fireEvent.click(screen.getByRole('button', { name: 'aさん を前に使ったメンツから消す' }));
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: RECENT_HEADING }));
  });

  it('Given 保存を読めなくなった / When すべて消すが失敗する / Then 失敗の知らせを出し、フォーカスは見出しへ移る', () => {
    seedTwo();
    enterRoom(IDLE_ROULETTE);
    localStorage.setItem(RECENT_KEY, '{broken');
    fireEvent.click(screen.getByRole('button', { name: RECENT_DELETE_ALL_BUTTON }));
    fireEvent.click(screen.getByRole('button', { name: RECENT_DELETE_ALL_YES }));
    expect(screen.getAllByRole('status').map((el) => el.textContent)).toContain(RECENT_DELETE_FAILED);
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: RECENT_HEADING }));
  });

  it('Given 同じ知らせが続く / When 戻すを続けて押す / Then いったん空になってから入る（読み上げ直される）', async () => {
    localStorage.setItem(
      RECENT_KEY,
      JSON.stringify({ version: 1, items: [{ id: 'n1', usedAtMs: 5, names: ['たなか'], pickCount: 1, method: 'once' }] }),
    );
    enterRoom(IDLE_ROULETTE);
    const live = (): HTMLElement => document.querySelector('.roulette-recent .roulette-regulars-notice') as HTMLElement;
    fireEvent.click(screen.getByRole('button', { name: 'たなか を戻す' }));
    expect(live().textContent).toBe('1 人を入れました');
    // 同じ文字列が続いても、いったん空（文字の節が取り除かれる）を挟む
    let removed = 0;
    const observer = new MutationObserver((records) => {
      for (const r of records) removed += r.removedNodes.length;
    });
    observer.observe(live(), { childList: true, characterData: true, subtree: true });
    fireEvent.click(screen.getByRole('button', { name: 'たなか を戻す' }));
    await act(async () => {
      await Promise.resolve();
    });
    observer.disconnect();
    expect(removed).toBeGreaterThan(0);
    expect(live().textContent).toBe('1 人を入れました');
  });

  const seedTwo = (): void =>
    localStorage.setItem(
      RECENT_KEY,
      JSON.stringify({
        version: 1,
        items: [
          { id: 'n1', usedAtMs: 5, names: ['たなか'], pickCount: 1, method: 'once' },
          { id: 'n2', usedAtMs: 4, names: ['すずき'], pickCount: 1, method: 'once' },
        ],
      }),
    );

  it('Given 残してある組 / When 消す / Then その 1 件だけ消え、保存からも消える', () => {
    seedTwo();
    enterRoom(IDLE_ROULETTE);
    fireEvent.click(screen.getByRole('button', { name: 'たなか を前に使ったメンツから消す' }));
    expect(screen.queryByRole('button', { name: 'たなか を戻す' })).toBeNull();
    expect(screen.getByRole('button', { name: 'すずき を戻す' })).toBeInTheDocument();
    expect(stored(RECENT_KEY)?.items.map((i) => i.id)).toEqual(['n2']);
  });

  it('Given 2 件 / When すべて消す / Then 確かめが出て、やめるでは消えず、確かめてから全部消える', () => {
    seedTwo();
    enterRoom(IDLE_ROULETTE);
    fireEvent.click(screen.getByRole('button', { name: RECENT_DELETE_ALL_BUTTON }));
    expect(screen.getByText(RECENT_DELETE_ALL_CONFIRM)).toBeInTheDocument();
    expect(stored(RECENT_KEY)?.items).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: RECENT_DELETE_ALL_NO }));
    expect(screen.queryByText(RECENT_DELETE_ALL_CONFIRM)).toBeNull();
    expect(stored(RECENT_KEY)?.items).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: RECENT_DELETE_ALL_BUTTON }));
    fireEvent.click(screen.getByRole('button', { name: RECENT_DELETE_ALL_YES }));
    expect(stored(RECENT_KEY)?.items).toEqual([]);
    expect(screen.queryByRole('button', { name: 'たなか を戻す' })).toBeNull();
    // 消した後は知らせを出し、フォーカスは消えずに残る見出しへ移す
    expect(screen.getAllByRole('status').map((el) => el.textContent)).toContain(RECENT_DELETED_ALL_TEXT);
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: RECENT_HEADING }));
  });

  it('Given 回っている間 / Then 戻すは押せず、消すは押せる', () => {
    localStorage.setItem(
      RECENT_KEY,
      JSON.stringify({ version: 1, items: [{ id: 'n1', usedAtMs: 5, names: ['たなか'], pickCount: 1, method: 'once' }] }),
    );
    enterRoom(spinState(1, 0));
    expect(screen.getByRole('button', { name: 'たなか を戻す' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'たなか を前に使ったメンツから消す' })).toBeEnabled();
  });

  it('Given 保存が読めない / Then 前に使ったメンツの区画に残せませんが出て、上書きしない', () => {
    localStorage.setItem(RECENT_KEY, '{broken');
    enterRoom(idleWithGuests);
    deliver(spinningWith(1));
    expect(localStorage.getItem(RECENT_KEY)).toBe('{broken');
    expect(screen.getAllByText(HISTORY_UNAVAILABLE).length).toBeGreaterThan(0);
  });
});
