/**
 * 「あとで話す」置き場（#942）。画面はルームを通して描く（送った中身は `ScriptedWebSocket` が覚えている）。
 */
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveResumeIdentity } from '@tasuki/sync-client';
import { App } from '../src/App';
import { summaryMarkdown, parkingMarkdown } from '../src/summary-markdown';
import { Driver, idleView } from './support/agenda-states';
import { RESUME, ScriptedWebSocket, latestSocket } from './support/scripted-web-socket';

vi.mock('../src/router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/router')>()),
  redirectTo: vi.fn(),
}));

vi.mock('../src/platform/sound', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/platform/sound')>()),
  preloadChime: vi.fn(),
  installAudioUnlock: vi.fn(),
  unlockAudio: vi.fn(),
  playChime: vi.fn(),
  isAudioUnlocked: () => false,
  subscribeAudioState: () => () => undefined,
}));

beforeEach(() => {
  ScriptedWebSocket.instances = [];
  vi.stubGlobal('WebSocket', ScriptedWebSocket);
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => undefined);
  localStorage.clear();
  window.history.replaceState(null, '', '/agenda/?room=R1');
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const items = (...texts: string[]) => texts.map((text, i) => ({ id: `p-${i + 1}`, text }));
const running = () => new Driver([1, 2], '朝会').view(30_000);
const finished = () => new Driver([1, 2], '朝会').next(90_000).next(250_000).view(250_000);

const deliver = (frame: unknown): void => act(() => latestSocket().deliver(frame as object));
const state = (view: object, parking: readonly { id: string; text: string }[] = []) => ({ type: 'agenda', state: { ...view, parking } });

function joinedRoom(view: object, parking: readonly { id: string; text: string }[] = []): void {
  saveResumeIdentity(RESUME);
  render(<App />);
  act(() => latestSocket().open());
  deliver({ type: 'room.joined', code: 'R1', participantId: 'p1', resumeToken: 't1' });
  deliver(state(view, parking));
}

const toggle = () => screen.getByRole('button', { name: /^あとで話す（\d+ 件）$/ });
const openPanel = (): void => {
  if (toggle().getAttribute('aria-expanded') !== 'true') fireEvent.click(toggle());
};
const field = () => screen.getByRole('textbox', { name: 'あとで話すことを書く' }) as HTMLInputElement;
const type = (value: string): void => void fireEvent.change(field(), { target: { value } });
const pressEnter = (init: object = {}): void => {
  // jsdom は Enter でフォームを送らないので、keydown が止められなければ送信する（ブラウザの暗黙の送信と同じ順）
  if (fireEvent.keyDown(field(), { key: 'Enter', ...init })) fireEvent.submit(field().form!);
};
const sent = (command: string) => latestSocket().sentJson().filter((m) => m.command === command);
const panel = () => toggle().closest('section')!;
/** 返事を待っているか（「置く」が押せない） */
const waiting = (): boolean => within(panel()).getByRole('button', { name: '置く' }).getAttribute('aria-disabled') === 'true';
const reason = (): string => panel().querySelector('.parking-reason')!.textContent!;
const UNCONFIRMED = '置けたか確かめられません。一覧を見てください';

describe('置き場の開閉と件数', () => {
  it('Given 狭い幅 / When 画面を開く / Then たたんだ形で件数が見え、押すと中身が出る', () => {
    joinedRoom(running(), items('採用の話', '予算'));
    expect(toggle().textContent).toBe('あとで話す（2 件）');
    expect(toggle().getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('textbox', { name: 'あとで話すことを書く' })).toBeNull();
    fireEvent.click(toggle());
    expect(within(panel()).getAllByRole('listitem').map((li) => li.querySelector('.parking-text')!.textContent)).toEqual([
      '採用の話',
      '予算',
    ]);
  });

  it('Given 広い幅 / When 画面を開く / Then 開いた形', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === '(width >= 64rem)',
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    joinedRoom(running());
    expect(toggle().getAttribute('aria-expanded')).toBe('true');
  });

  it.each([
    ['組む前', () => idleView([1])],
    ['進行中', running],
    ['終了', finished],
  ])('Given %s / When 画面を見る / Then 置き場がある', (_name, view) => {
    joinedRoom(view(), items('a'));
    expect(toggle().textContent).toBe('あとで話す（1 件）');
  });

  it('Given 映す表示 / When 切り替える / Then 置き場は出ない', () => {
    joinedRoom(running(), items('a'));
    fireEvent.click(screen.getByRole('button', { name: '映す表示' }));
    expect(screen.queryByRole('button', { name: /^あとで話す（/ })).toBeNull();
  });
});

describe('置く', () => {
  it('Given 欄に書く / When Enter / Then 前後の空白を落として送り、返事が届くまで字は残り、届いたら空になる。フォーカスは残る', () => {
    joinedRoom(running());
    openPanel();
    field().focus();
    type('  採用の話 ');
    pressEnter();
    expect(sent('agenda.parking.add')).toEqual([{ command: 'agenda.parking.add', text: '採用の話' }]);
    expect(field().value).toBe('  採用の話 ');
    deliver(state(running(), items('採用の話')));
    expect(field().value).toBe('');
    expect(document.activeElement).toBe(field());
  });

  it('Given 変換の確定の Enter / When 押す / Then 送らない（isComposing・keyCode 229）', () => {
    joinedRoom(running());
    openPanel();
    type('さいよう');
    pressEnter({ isComposing: true });
    pressEnter({ keyCode: 229 });
    expect(sent('agenda.parking.add')).toEqual([]);
    expect(field().value).toBe('さいよう');
  });

  it('Given 返事を待つ間 / When 打とうとする・Enter を重ねる / Then 字は変わらず 1 度しか送らない。欄は readOnly にしない', () => {
    joinedRoom(running());
    openPanel();
    type('a');
    pressEnter();
    // readOnly はモバイルのキーボードを閉じ、disabled はフォーカスを失う
    expect(field().readOnly).toBe(false);
    expect(field().disabled).toBe(false);
    const button = within(panel()).getByRole('button', { name: '置く' });
    expect(button.getAttribute('aria-disabled')).toBe('true');
    expect((button as HTMLButtonElement).disabled).toBe(false);
    type('b');
    expect(field().value).toBe('a');
    pressEnter();
    expect(sent('agenda.parking.add')).toHaveLength(1);
    deliver(state(running(), items('a')));
    expect(button.getAttribute('aria-disabled')).toBe('false');
    type('b');
    pressEnter();
    expect(sent('agenda.parking.add')).toHaveLength(2);
  });

  it('Given 同じ字が前からある / When その字を送り、前の 1 件だけのフレームが届く / Then 待ち続け、新しい 1 件で空になる', () => {
    joinedRoom(running(), items('a'));
    openPanel();
    type('a');
    pressEnter();
    deliver(state(running(), items('a')));
    expect(field().value).toBe('a');
    expect(waiting()).toBe(true);
    deliver(state(running(), items('a', 'a')));
    expect(field().value).toBe('');
  });

  it('Given 送った / When 足されて消されるまでの 2 通が 1 度に届く / Then 欄は空になり、次を置ける', () => {
    joinedRoom(running());
    openPanel();
    type('a');
    pressEnter();
    act(() => {
      latestSocket().deliver(state(running(), items('a')));
      latestSocket().deliver(state(running()));
    });
    expect(field().value).toBe('');
    type('b');
    pressEnter();
    expect(sent('agenda.parking.add')).toHaveLength(2);
  });

  it.each([
    ['空', '   ', 'あとで話すことを入れてください'],
    ['81 字', 'x'.repeat(81), '1 件は 80 字までです'],
  ])('Given %s / When Enter / Then 理由を出して送らない', (_name, value, message) => {
    joinedRoom(running());
    openPanel();
    type(value);
    pressEnter();
    expect(within(panel()).getByText(message).getAttribute('role')).toBe('status');
    expect(sent('agenda.parking.add')).toEqual([]);
    expect(field().value).toBe(value);
  });

  it('Given 30 件 / When Enter / Then 件数の理由を出して送らない', () => {
    joinedRoom(running(), items(...Array.from({ length: 30 }, (_, i) => `t${i}`)));
    openPanel();
    type('もう 1 件');
    pressEnter();
    expect(within(panel()).getByText('置けるのは 30 件までです。消すと置けます')).toBeTruthy();
    expect(sent('agenda.parking.add')).toEqual([]);
  });

  it.each([
    ['PARKING_FULL', '置けるのは 30 件までです。消すと置けます'],
    ['INVALID_COMMAND', 'コマンドの形式が不正です'],
    ['RATE_LIMITED', 'しばらく待ってから操作してください'],
    ['INTERNAL_ERROR', 'サーバー内部でエラーが発生しました'],
  ])('Given 送った / When %s が返る / Then 字は残り、理由が欄のそばに出て、もう一度送れる', (code, message) => {
    joinedRoom(running());
    openPanel();
    type('a');
    pressEnter();
    deliver({ type: 'error', code, message });
    expect(field().value).toBe('a');
    expect(waiting()).toBe(false);
    expect(panel().querySelector('.parking-reason')!.textContent).toBe(message);
    pressEnter();
    expect(sent('agenda.parking.add')).toHaveLength(2);
    expect(panel().querySelector('.parking-reason')!.textContent).toBe('');
  });

  it.each(['INVALID_COMMAND', 'RATE_LIMITED', 'INTERNAL_ERROR', 'NOT_IN_ROOM'])(
    'Given %s で待ちを解いた / When 自分の 1 件が後から届く / Then 欄を空にして理由を消し、置いたと知らせる',
    (code) => {
      joinedRoom(running());
      openPanel();
      type('a');
      pressEnter();
      deliver({ type: 'error', code, message: 'x' });
      expect(reason()).toBe('x');
      deliver(state(running(), items('a')));
      expect(field().value).toBe('');
      expect(reason()).toBe('');
      expect(document.querySelector('.parking-live')!.textContent).toBe('置きました');
    },
  );

  it('Given PARKING_FULL で断られた / When 後で同じ字の 1 件が届く / Then ほかの人の追加として読み、欄は残す', () => {
    joinedRoom(running());
    openPanel();
    type('a');
    pressEnter();
    deliver({ type: 'error', code: 'PARKING_FULL', message: 'x' });
    deliver(state(running(), items('a')));
    expect(field().value).toBe('a');
    expect(document.querySelector('.parking-live')!.textContent).toBe('あとで話すに足されました。a');
  });

  it('Given 送った / When 関係の無い失敗の後に届く / Then 待ちは解けず、届いた時に空になる', () => {
    joinedRoom(running());
    openPanel();
    type('a');
    pressEnter();
    deliver({ type: 'error', code: 'STEP_BUDGET_EXCEEDED', message: 'x' });
    expect(waiting()).toBe(true);
    expect(panel().querySelector('.parking-reason')!.textContent).toBe('');
    deliver(state(running(), items('a')));
    expect(field().value).toBe('');
  });

  it('Given 打ちかけ / When 別の人が開始する / Then 打った字と開閉は残る', () => {
    joinedRoom(idleView([1, 2]));
    openPanel();
    type('打ちかけ');
    deliver(state(running()));
    expect(field().value).toBe('打ちかけ');
  });
});

describe('打ち切りの後', () => {
  const live = () => document.querySelector('.parking-live')!;

  function timedOut(value = 'a'): void {
    vi.useFakeTimers();
    joinedRoom(running());
    openPanel();
    type(value);
    pressEnter();
    act(() => vi.advanceTimersByTime(10_000));
  }

  it('Given 何も返らない / When 10 秒たつ / Then 待ちを解き、字は残り、確かめられないと知らせる', () => {
    vi.useFakeTimers();
    joinedRoom(running());
    openPanel();
    type('a');
    pressEnter();
    act(() => vi.advanceTimersByTime(9_999));
    expect(waiting()).toBe(true);
    expect(reason()).toBe('');
    act(() => vi.advanceTimersByTime(1));
    expect(waiting()).toBe(false);
    expect(field().value).toBe('a');
    expect(reason()).toBe(UNCONFIRMED);
  });

  it('Given 打ち切った / When 自分の 1 件が遅れて届く / Then 送ったままの字を空にし、理由を消し、ほかの人の追加とは読まない', () => {
    timedOut('  a ');
    deliver(state(running(), items('a')));
    expect(field().value).toBe('');
    expect(reason()).toBe('');
    expect(live().textContent).toBe('置きました');
  });

  it('Given 打ち切った後に書き換えた / When 自分の 1 件が遅れて届く / Then 書き換えた字は残り、ほかの人の追加とは読まない', () => {
    timedOut();
    type('a と b');
    deliver(state(running(), items('a')));
    expect(field().value).toBe('a と b');
    expect(reason()).toBe('');
    expect(live().textContent).toBe('置きました');
  });

  it('Given 打ち切った / When 切れて入り直した最初の盤に自分の 1 件がある / Then 欄を空にする', () => {
    timedOut();
    act(() => latestSocket().drop());
    act(() => vi.advanceTimersByTime(60_000));
    act(() => latestSocket().open());
    deliver({ type: 'room.joined', code: 'R1', participantId: 'p1', resumeToken: 't1' });
    deliver(state(running(), items('a')));
    expect(field().value).toBe('');
    expect(reason()).toBe('');
    expect(live().textContent).toBe('置きました');
  });

  it('Given 打ち切った / When もう一度送る / Then 新しい送信を待ち、理由は消える', () => {
    timedOut();
    pressEnter();
    expect(sent('agenda.parking.add')).toHaveLength(2);
    expect(waiting()).toBe(true);
    expect(reason()).toBe('');
  });
});

describe('切断をまたぐ', () => {
  const rejoined = { type: 'room.joined', code: 'R1', participantId: 'p1', resumeToken: 't1' };

  /** 切って、繋ぎ直す（入り直しの返事はまだ） */
  function reconnect(): void {
    act(() => latestSocket().drop());
    act(() => vi.advanceTimersByTime(60_000));
    act(() => latestSocket().open());
  }

  function sentThenReconnected(): void {
    vi.useFakeTimers();
    joinedRoom(running());
    openPanel();
    type('a');
    pressEnter();
    reconnect();
  }

  it('Given 届いていた / When 入り直して最初の盤が届く / Then 欄を空にする（待つ間に上限の時間は進めない）', () => {
    sentThenReconnected();
    expect(field().value).toBe('a');
    expect(waiting()).toBe(true);
    deliver(rejoined);
    deliver(state(running(), items('a')));
    expect(field().value).toBe('');
    expect(waiting()).toBe(false);
  });

  it('Given 届いていなかった / When 入り直して最初の盤が届く / Then 字を残して待ちを解く', () => {
    sentThenReconnected();
    deliver(rejoined);
    deliver(state(running()));
    expect(field().value).toBe('a');
    expect(waiting()).toBe(false);
    expect(reason()).toBe('置けませんでした。もう一度置いてください');
    pressEnter();
    expect(latestSocket().sentJson().filter((m) => m.command === 'agenda.parking.add')).toHaveLength(1);
  });

  it('Given 入り直しが混雑で 1 度断られる / When その後の盤に自分の 1 件がある / Then 欄を空にする', () => {
    sentThenReconnected();
    deliver({ type: 'error', code: 'RATE_LIMITED', message: 'x' });
    // 切れている間は「置く」がどちらでも押せないので、待ちを解いていないことは理由の文が出ないことで見る
    expect(reason()).toBe('');
    deliver(rejoined);
    deliver(state(running(), items('a')));
    expect(field().value).toBe('');
  });

  it('Given 入り直した直後 / When 最初の盤の前に Enter / Then 二重に送らない', () => {
    sentThenReconnected();
    deliver(rejoined);
    pressEnter();
    expect(ScriptedWebSocket.instances.flatMap((ws) => ws.sentJson()).filter((m) => m.command === 'agenda.parking.add')).toHaveLength(1);
  });

  it('Given 残った字を消した / When もう一度切れて繋がる / Then 消した字は戻らない', () => {
    sentThenReconnected();
    deliver(rejoined);
    deliver(state(running()));
    type('');
    reconnect();
    expect(field().value).toBe('');
  });
});

describe('読み上げ', () => {
  const live = () => document.querySelector('.parking-live')!;

  it('Given ほかの人の追加 / When 届く / Then polite の領域で読み上げる', () => {
    joinedRoom(running(), items('a'));
    expect(live().getAttribute('aria-live')).toBe('polite');
    expect(live().textContent).toBe('');
    deliver(state(running(), items('a', '予算')));
    expect(live().textContent).toBe('あとで話すに足されました。予算');
  });

  it('Given 続けて 2 件置く / When 2 件目が届く / Then 同じ文でも読み上げの領域が変わる', async () => {
    joinedRoom(running());
    openPanel();
    type('a');
    pressEnter();
    deliver(state(running(), items('a')));
    expect(live().textContent).toBe('置きました');
    const seen: MutationRecord[] = [];
    const observer = new MutationObserver((records) => seen.push(...records));
    observer.observe(live(), { childList: true, characterData: true, subtree: true });
    type('b');
    pressEnter();
    deliver(state(running(), items('a', 'b')));
    await Promise.resolve();
    seen.push(...observer.takeRecords());
    observer.disconnect();
    expect(seen.length).toBeGreaterThan(0);
    expect(live().textContent).toBe('置きました');
  });

  it('Given 自分の追加 / When 届く / Then 置いたことだけを知らせる', () => {
    joinedRoom(running());
    openPanel();
    type('a');
    pressEnter();
    deliver(state(running(), items('a')));
    expect(live().textContent).toBe('置きました');
  });
});

describe('消す', () => {
  it('Given 1 件 / When 消すを押して確かめる / Then 送り、フォーカスは欄へ', () => {
    joinedRoom(running(), items('採用の話'));
    openPanel();
    fireEvent.click(screen.getByRole('button', { name: '採用の話 を消す' }));
    expect(sent('agenda.parking.remove')).toEqual([]);
    fireEvent.click(within(panel()).getByRole('button', { name: '消す' }));
    expect(sent('agenda.parking.remove')).toEqual([{ command: 'agenda.parking.remove', id: 'p-1' }]);
    expect(document.activeElement).toBe(field());
  });
});

describe('持ち帰り', () => {
  it('Given 進行中に 1 件以上 / When 持ち帰りに入れる / Then 一覧の Markdown を parking の枠で送る', () => {
    joinedRoom(running(), items('採用の話'));
    openPanel();
    expect(within(panel()).getByRole('button', { name: '一覧をコピー' })).toBeTruthy();
    fireEvent.click(within(panel()).getByRole('button', { name: '持ち帰りに入れる' }));
    expect(sent('takeaway.put')).toEqual([{ command: 'takeaway.put', slot: 'parking', markdown: '## あとで話す\n\n- 採用の話' }]);
  });

  it('Given 0 件 / When 開く / Then コピーも持ち帰りも出ない', () => {
    joinedRoom(running());
    openPanel();
    expect(within(panel()).queryByRole('button', { name: '一覧をコピー' })).toBeNull();
    expect(within(panel()).queryByRole('button', { name: '持ち帰りに入れる' })).toBeNull();
  });

  it('Given 終了 / When 開く / Then 一覧だけのコピーは出さない（終了の一覧の Markdown に載る）', () => {
    joinedRoom(finished(), items('採用の話'));
    openPanel();
    expect(within(panel()).queryByRole('button', { name: '一覧をコピー' })).toBeNull();
    expect(screen.getAllByRole('button', { name: '持ち帰りに入れる' })).toHaveLength(1);
  });
});

describe('Markdown', () => {
  const at = { wallMs: 0, tzOffsetMin: 0 };

  it('Given 0 件 / When 終了の一覧を書き出す / Then 節を足さない', () => {
    expect(summaryMarkdown(finished(), at)).not.toContain('あとで話す');
  });

  it('Given 2 件 / When 書き出す / Then 末尾に節を足し、記号は逃がす', () => {
    const view = { ...finished(), parking: items('**太字** の話', '- 箇条書き風') };
    expect(summaryMarkdown(view, at).split('\n').slice(-5)).toEqual([
      '',
      '### あとで話す',
      '',
      '- \\*\\*太字\\*\\* の話',
      '- \\- 箇条書き風',
    ]);
  });

  it('Given 印で始まる字 / When 一覧だけを書き出す / Then 入れ子の箇条書きにしない', () => {
    expect(parkingMarkdown(items('+ a', '1) b'))).toBe('## あとで話す\n\n- \\+ a\n- 1\\) b');
  });
});
