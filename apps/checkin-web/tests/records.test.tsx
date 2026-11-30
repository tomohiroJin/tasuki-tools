/**
 * 「この端末の記録」の画面（#671・設計 §1.3）と、札が開いたときに残る振る舞い。
 *
 * @requirements #671（Check-in Cards の記録）
 */
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { saveResumeIdentity } from '@tasuki/sync-client';
import { outsideBase } from '@tasuki/test-css/font-base';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import {
  MD_COPY_BUTTON,
  MD_COPY_DONE,
  RECORDS_BACK_HOME,
  RECORDS_BACK_ROOM,
  RECORDS_CLOSE_BUTTON,
  RECORDS_DELETE_ALL_BUTTON,
  RECORDS_DELETE_ALL_NO,
  RECORDS_DELETE_ALL_YES,
  RECORDS_DELETE_BUTTON,
  RECORDS_DELETE_FAILED,
  RECORDS_DELETED,
  RECORDS_DELETED_ALL,
  RECORDS_EMPTY,
  RECORDS_HEADING,
  RECORDS_LINK,
  RECORDS_OPEN_BUTTON,
  RECORDS_UNAVAILABLE,
  RECORD_MD_FIELD,
} from '../src/copy';
import { revealMarkdown } from '../src/reveal-markdown';
import { CheckinRoom } from '../src/screens/CheckinRoom';
import { Records } from '../src/screens/Records';
import { MAX_RECORDS, RECORDS_KEY, deleteRecord, loadRecords, saveRecord } from '../src/storage/records';
import { RESUME, ROSTER_FRAME, ScriptedWebSocket, latestSocket, openCheckin } from './support/scripted-web-socket';

vi.mock('../src/router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/router')>()),
  redirectTo: vi.fn(),
}));

beforeEach(() => {
  ScriptedWebSocket.instances = [];
  vi.stubGlobal('WebSocket', ScriptedWebSocket);
  localStorage.clear();
  saveResumeIdentity(RESUME);
  window.history.replaceState(null, '', '/checkin/?room=R1');
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const add = (id: string, savedAtMs: number, markdown = `## 記録\n\n${id}: 晴れ 1 人`) =>
  saveRecord(localStorage, { title: `チェックイン: ${id}`, markdown }, savedAtMs, () => id);

describe('記録の画面', () => {
  it('Given 読める保存 / When 開く / Then 残せない旨は出ない', () => {
    render(<Records roomCode={null} />);
    expect(screen.queryByText(RECORDS_UNAVAILABLE)).toBeNull();
  });

  it('Given 壊れた保存（読めない） / When 開く / Then 「この端末には記録を残せません」が出る', () => {
    localStorage.setItem(RECORDS_KEY, '{broken');
    render(<Records roomCode={null} />);
    expect(screen.getByText(RECORDS_UNAVAILABLE)).toBeInTheDocument();
    // 残せないときに「札が開くとこの端末に残ります」とは言わない（矛盾する）
    expect(screen.queryByText(RECORDS_EMPTY)).toBeNull();
  });

  it('Given 記録が 0 件 / When 開く / Then 空の文言が出て、すべて消すは出ない', () => {
    render(<Records roomCode={null} />);
    expect(screen.getByRole('heading', { level: 1, name: RECORDS_HEADING })).toBeInTheDocument();
    expect(screen.getByText(RECORDS_EMPTY)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: RECORDS_DELETE_ALL_BUTTON })).toBeNull();
  });

  it('Given コードが無い / When 開く / Then 戻る道は最初の画面（/）', () => {
    render(<Records roomCode={null} />);
    expect(screen.getByRole('link', { name: RECORDS_BACK_HOME })).toHaveAttribute('href', '/');
  });

  it('Given コードがある / When 開く / Then 戻る道はそのルームの玄関', () => {
    render(<Records roomCode="R1" />);
    expect(screen.getByRole('link', { name: RECORDS_BACK_ROOM })).toHaveAttribute('href', expect.stringContaining('room=R1'));
  });

  it('Given 3 件 / When 開く / Then 新しい順に並ぶ', () => {
    add('a', 1000);
    add('c', 3000);
    add('b', 2000);
    render(<Records roomCode={null} />);
    const items = screen.getAllByRole('listitem');
    expect(items.map((li) => li.getAttribute('data-record'))).toEqual(['c', 'b', 'a']);
    expect(items[0]).toHaveTextContent('チェックイン: c');
  });

  it('Given 1 件 / When 開く / Then Markdown の中身が読むだけの欄に出て、閉じるで消える', () => {
    add('a', 1000, '## 記録 a\n\n- 晴れ: 1 人');
    render(<Records roomCode={null} />);
    expect(screen.queryByRole('textbox', { name: RECORD_MD_FIELD })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`${RECORDS_OPEN_BUTTON}|記録を開く`) }));
    const field = screen.getByRole('textbox', { name: RECORD_MD_FIELD });
    expect(field).toHaveValue('## 記録 a\n\n- 晴れ: 1 人');
    expect(field).toHaveAttribute('readonly');
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${RECORDS_CLOSE_BUTTON}（.+ チェックイン: a）$`) }));
    expect(screen.queryByRole('textbox', { name: RECORD_MD_FIELD })).toBeNull();
  });

  it('Given 開いた記録 / When Markdown でコピーを押す / Then 記録の文字列がそのままコピーされる', async () => {
    add('a', 1000, '## 記録 a\n\n- 晴れ: 1 人');
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    render(<Records roomCode={null} />);
    fireEvent.click(screen.getByRole('button', { name: /記録を開く/ }));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: MD_COPY_BUTTON }));
    });
    expect(writeText).toHaveBeenCalledWith('## 記録 a\n\n- 晴れ: 1 人');
    expect(screen.getByText(MD_COPY_DONE)).toBeInTheDocument();
  });

  it('Given 開いた記録 / When ボタンの名前を読む / Then 閉じる・消すは、日時と見出しを含み、見える字を先頭に持つ', () => {
    add('a', 1000);
    render(<Records roomCode={null} />);
    fireEvent.click(screen.getByRole('button', { name: /記録を開く/ }));
    const close = screen.getByRole('button', { name: new RegExp(`^${RECORDS_CLOSE_BUTTON}（\\d{4}-\\d{2}-\\d{2} \\d{2}:\\d{2} チェックイン: a）$`) });
    expect(close).toHaveTextContent(RECORDS_CLOSE_BUTTON);
    const del = screen.getByRole('button', { name: new RegExp(`^${RECORDS_DELETE_BUTTON}（.+ チェックイン: a）$`) });
    expect(del).toHaveTextContent(RECORDS_DELETE_BUTTON);
  });

  it('Given 2 件 / When 1 件消す・すべて消す / Then 読み上げの知らせ（role=status）が出る', () => {
    add('a', 1000);
    add('b', 2000);
    render(<Records roomCode={null} />);
    expect(screen.getByRole('status')).toHaveTextContent('');
    fireEvent.click(screen.getAllByRole('button', { name: /記録を開く/ })[0]!);
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${RECORDS_DELETE_BUTTON}`) }));
    expect(screen.getByRole('status')).toHaveTextContent(RECORDS_DELETED);
    fireEvent.click(screen.getByRole('button', { name: RECORDS_DELETE_ALL_BUTTON }));
    fireEvent.click(screen.getByRole('button', { name: RECORDS_DELETE_ALL_YES }));
    expect(screen.getByRole('status')).toHaveTextContent(RECORDS_DELETED_ALL);
  });

  it('Given 消せない保存 / When 消す / Then 一覧は残り、消せなかった旨の警告が出る（空にしてから入れて読み上げ直させる）', async () => {
    add('a', 1000);
    render(<Records roomCode={null} />);
    const real = Storage.prototype.setItem;
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key: string, value: string) {
      if (key === RECORDS_KEY) throw new DOMException('quota', 'QuotaExceededError');
      real.call(this, key, value);
    });
    try {
      fireEvent.click(screen.getByRole('button', { name: /記録を開く/ }));
      const alert = screen.getByRole('alert');
      const texts: string[] = [];
      const observer = new MutationObserver(() => texts.push(alert.textContent ?? ''));
      observer.observe(alert, { childList: true, characterData: true, subtree: true });
      fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${RECORDS_DELETE_BUTTON}`) }));
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 150));
      });
      fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${RECORDS_DELETE_BUTTON}`) }));
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 150));
      });
      await act(async () => {
        observer.disconnect();
      });
      expect(alert).toHaveTextContent(RECORDS_DELETE_FAILED);
      expect(screen.getAllByRole('listitem')).toHaveLength(1);
      // 2 回目の失敗でも、いったん空になってから入る（同じ文のままでは読み上げ直されない）
      expect(texts).toContain('');
    } finally {
      spy.mockRestore();
    }
  });

  it('Given 消すのに失敗した直後（100ms 以内）に成功 / When 150ms 待つ / Then 古い「消せませんでした」が後から入らない', async () => {
    add('a', 1000);
    add('b', 2000);
    render(<Records roomCode={null} />);
    fireEvent.click(screen.getAllByRole('button', { name: /記録を開く/ })[0]!);
    const real = Storage.prototype.setItem;
    let writable = false;
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key: string, value: string) {
      if (key === RECORDS_KEY && !writable) throw new DOMException('quota', 'QuotaExceededError');
      real.call(this, key, value);
    });
    try {
      const del = () => screen.getByRole('button', { name: new RegExp(`^${RECORDS_DELETE_BUTTON}`) });
      fireEvent.click(del()); // 失敗
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 20));
      });
      writable = true;
      fireEvent.click(del()); // 成功
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 150));
      });
      expect(screen.getByRole('alert')).toHaveTextContent('');
      expect(screen.getAllByRole('listitem')).toHaveLength(1);
    } finally {
      spy.mockRestore();
    }
  });

  it('Given 消すのに失敗した直後 / When 画面を離れる / Then 入れ直すタイマーを、その id で止める', () => {
    add('a', 1000);
    const real = Storage.prototype.setItem;
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key: string, value: string) {
      if (key === RECORDS_KEY) throw new DOMException('quota', 'QuotaExceededError');
      real.call(this, key, value);
    });
    const set = vi.spyOn(globalThis, 'setTimeout');
    const clear = vi.spyOn(globalThis, 'clearTimeout');
    try {
      const view = render(<Records roomCode={null} />);
      fireEvent.click(screen.getByRole('button', { name: /記録を開く/ }));
      fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${RECORDS_DELETE_BUTTON}`) }));
      // 入れ直しのタイマー（100ms）の id
      const call = set.mock.calls.findIndex(([, ms]) => ms === 100);
      expect(call).toBeGreaterThanOrEqual(0);
      const id = set.mock.results[call]!.value;
      clear.mockClear();
      view.unmount();
      expect(clear).toHaveBeenCalledWith(id);
    } finally {
      set.mockRestore();
      clear.mockRestore();
      spy.mockRestore();
    }
  });

  it('Given 失敗・100ms 以内にもう一度失敗・成功 / When 150ms 待つ / Then 古い警告が後から入らない（最初のタイマーも止める）', async () => {
    add('a', 1000);
    add('b', 2000);
    render(<Records roomCode={null} />);
    fireEvent.click(screen.getAllByRole('button', { name: /記録を開く/ })[0]!);
    const real = Storage.prototype.setItem;
    let writable = false;
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key: string, value: string) {
      if (key === RECORDS_KEY && !writable) throw new DOMException('quota', 'QuotaExceededError');
      real.call(this, key, value);
    });
    try {
      const del = () => screen.getByRole('button', { name: new RegExp(`^${RECORDS_DELETE_BUTTON}`) });
      const wait = (ms: number) =>
        act(async () => {
          await new Promise((resolve) => setTimeout(resolve, ms));
        });
      fireEvent.click(del()); // 失敗 1
      await wait(60);
      fireEvent.click(del()); // 失敗 2（最初のタイマーはあと 40ms で入れる）
      await wait(20);
      writable = true;
      fireEvent.click(del()); // 成功
      await wait(200);
      expect(screen.getByRole('alert')).toHaveTextContent('');
      expect(screen.getAllByRole('listitem')).toHaveLength(1);
    } finally {
      spy.mockRestore();
    }
  });

  it('Given 2 件で 1 件を開いた / When この記録を消す / Then その 1 件だけが保存からも画面からも無くなる', () => {
    add('a', 1000);
    add('b', 2000);
    render(<Records roomCode={null} />);
    const itemB = screen.getAllByRole('listitem')[0]!;
    fireEvent.click(within(itemB).getByRole('button', { name: /記録を開く/ }));
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${RECORDS_DELETE_BUTTON}（.+ チェックイン: b）$`) }));
    expect(screen.getAllByRole('listitem').map((li) => li.getAttribute('data-record'))).toEqual(['a']);
    expect(loadRecords(localStorage).map((r) => r.id)).toEqual(['a']);
  });

  it('Given 2 件 / When すべて消すを押す / Then 確かめが出て、やめるなら残り、消すなら 0 件になる', () => {
    add('a', 1000);
    add('b', 2000);
    render(<Records roomCode={null} />);
    fireEvent.click(screen.getByRole('button', { name: RECORDS_DELETE_ALL_BUTTON }));
    // 押しただけでは消えない。安全な側（やめる）にフォーカスがある
    expect(loadRecords(localStorage)).toHaveLength(2);
    expect(screen.getByRole('button', { name: RECORDS_DELETE_ALL_NO })).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: RECORDS_DELETE_ALL_NO }));
    expect(loadRecords(localStorage)).toHaveLength(2);
    expect(screen.getByRole('button', { name: RECORDS_DELETE_ALL_BUTTON })).toHaveFocus();

    fireEvent.click(screen.getByRole('button', { name: RECORDS_DELETE_ALL_BUTTON }));
    fireEvent.click(screen.getByRole('button', { name: RECORDS_DELETE_ALL_YES }));
    expect(loadRecords(localStorage)).toEqual([]);
    expect(screen.getByText(RECORDS_EMPTY)).toBeInTheDocument();
  });

  it('Given 壊れた保存 / When 開く・消そうとする / Then 投げずに、残せない旨を出し、保存は上書きしない', () => {
    localStorage.setItem(RECORDS_KEY, '{broken');
    render(<Records roomCode={null} />);
    expect(screen.getByText(RECORDS_UNAVAILABLE)).toBeInTheDocument();
    expect(localStorage.getItem(RECORDS_KEY)).toBe('{broken');
  });

  it('Given 上限を超えて残した / When 開く / Then 上限の件数だけ並ぶ', () => {
    for (let i = 0; i < MAX_RECORDS + 3; i++) add(`r${i}`, 1000 + i);
    render(<Records roomCode={null} />);
    expect(screen.getAllByRole('listitem')).toHaveLength(MAX_RECORDS);
  });

  it('Given 記録の画面 / When 描く / Then 文字は書体の常用の層に収まる（記録の中身と日時は利用者の入力として差し引く）', () => {
    add('a', 1000);
    const { container } = render(<Records roomCode="R1" />);
    fireEvent.click(screen.getByRole('button', { name: /記録を開く/ }));
    fireEvent.click(screen.getByRole('button', { name: RECORDS_DELETE_ALL_BUTTON }));
    const text = (container.textContent ?? '').replaceAll(/\d{4}-\d{2}-\d{2} \d{2}:\d{2}/g, '').replaceAll('チェックイン: a', '');
    expect(outsideBase([text])).toEqual([]);
  });
});

describe('URL から記録の画面へ', () => {
  it('Given /checkin/?view=history / When アプリを開く / Then 記録の画面（ルームには接続しない）', () => {
    window.history.replaceState(null, '', '/checkin/?view=history&room=R1');
    render(<App />);
    expect(screen.getByRole('heading', { level: 1, name: RECORDS_HEADING })).toBeInTheDocument();
    expect(ScriptedWebSocket.instances).toHaveLength(0);
  });
});

const seats = [
  { id: 'p1', name: 'あや', played: true },
  { id: 'p2', name: 'ゆう', played: true },
];
const namedPiles = [
  { card: 'sunny', count: 2, names: ['あや', 'ゆう'] },
  { card: 'cloudy', count: 0, names: [] },
  { card: 'rain', count: 0, names: [] },
  { card: 'thunder', count: 0, names: [] },
];

function enter() {
  const view = render(<CheckinRoom roomCode="R1" />);
  act(() => {
    latestSocket().open();
    latestSocket().deliver({ type: 'room.joined', code: 'R1', participantId: 'p1', resumeToken: 't1' });
    latestSocket().deliver(ROSTER_FRAME);
  });
  return view;
}

/** 開く前（open）を見てから開いた（revealed）に変わる。この画面が見届けた開き方 */
function reveal(seq: number) {
  deliver('open', seq);
  deliver('revealed', seq);
}

function deliver(status: 'open' | 'revealed', seq: number) {
  const s = openCheckin();
  const round = status === 'open' ? { ...s.round, seq } : { ...s.round, seq, status, seats, piles: namedPiles };
  act(() => latestSocket().deliver({ type: 'checkin', state: { ...s, round } }));
}

describe('札が開いたときに残る', () => {
  it('Given 開く前の回 / When まだ開いていない / Then 何も残らない', () => {
    enter();
    deliver('open', 1);
    expect(loadRecords(localStorage)).toEqual([]);
  });

  it('Given 開いた回 / When 札が開く / Then 1 件残り、中身は「Markdown でコピー」と同じ文字列で、ルームのコードを含まない', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-29T01:02:03Z'));
    enter();
    deliver('open', 1);
    reveal(1);
    const records = loadRecords(localStorage);
    expect(records).toHaveLength(1);
    const at = Date.now();
    const expected = revealMarkdown({
      method: 'weather',
      visibility: 'named',
      piles: namedPiles,
      nowMs: at,
      tzOffsetMin: -new Date(at).getTimezoneOffset(),
    });
    expect(records[0]).toMatchObject({ savedAtMs: at, markdown: expected });
    expect(records[0]!.title).toContain('今日の天気');
    expect(localStorage.getItem(RECORDS_KEY)).not.toContain('R1');
    expect(JSON.stringify(records[0])).not.toContain('R1');
  });

  it('Given 残った回 / When 画面を開き直す・山が届き直す / Then 増えない', () => {
    const first = enter();
    reveal(1);
    deliver('revealed', 1);
    expect(loadRecords(localStorage)).toHaveLength(1);
    first.unmount();
    ScriptedWebSocket.instances = [];
    enter();
    deliver('revealed', 1);
    expect(loadRecords(localStorage)).toHaveLength(1);
  });

  it('Given 次の回も開く / When 回の番号か結果が違う / Then 増える（同じ回は 1 件のまま。匿名の同じ分かれ方の別の回を落とさない）', () => {
    enter();
    reveal(1);
    deliver('revealed', 1);
    expect(loadRecords(localStorage)).toHaveLength(1);
    reveal(2);
    expect(loadRecords(localStorage)).toHaveLength(2);
    expect(loadRecords(localStorage).map((r) => r.seq).sort()).toEqual([1, 2]);
    const s = openCheckin();
    const other = namedPiles.map((p, i) => (i === 1 ? { card: 'cloudy', count: 1, names: ['ゆう'] } : { ...p, count: i === 0 ? 1 : 0, names: i === 0 ? ['あや'] : [] }));
    deliver('open', 3);
    act(() => latestSocket().deliver({ type: 'checkin', state: { ...s, round: { ...s.round, seq: 3, status: 'revealed', seats, piles: other } } }));
    expect(loadRecords(localStorage)).toHaveLength(3);
  });

  it('Given 端末の保存が読めない / When 札が開く・記録の画面を開く / Then 残せない旨が札の近くと記録の画面に出る', () => {
    localStorage.setItem(RECORDS_KEY, '{broken');
    enter();
    reveal(1);
    expect(screen.getByText(RECORDS_UNAVAILABLE)).toBeInTheDocument();
  });

  it('Given 保存が読めるが書けない（容量超過・保存禁止） / When 札が開く / Then 画面は止まらず、残せない旨が札の近くに出る', () => {
    const real = Storage.prototype.setItem;
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key: string, value: string) {
      if (key === RECORDS_KEY) throw new DOMException('quota', 'QuotaExceededError');
      real.call(this, key, value);
    });
    try {
      enter();
      expect(screen.queryByText(RECORDS_UNAVAILABLE)).toBeNull();
      reveal(1);
      expect(screen.getByText(RECORDS_UNAVAILABLE)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: MD_COPY_BUTTON })).toBeInTheDocument();
      expect(loadRecords(localStorage)).toEqual([]);
    } finally {
      spy.mockRestore();
    }
  });

  it('Given 開いた回に入っただけ（開く前を見ていない） / When 最初の写しが開いた回 / Then 残らない（終わった後に入っただけの端末に残さない）', () => {
    enter();
    deliver('revealed', 1);
    expect(loadRecords(localStorage)).toEqual([]);
  });

  it('Given 開く前から見ていた / When 開く / Then 残る。消してから同じ回へ入り直しても戻らない', () => {
    const first = enter();
    reveal(1);
    const [only] = loadRecords(localStorage);
    expect(only).toBeDefined();
    deleteRecord(localStorage, only!.id);
    expect(loadRecords(localStorage)).toEqual([]);
    first.unmount();
    ScriptedWebSocket.instances = [];
    enter();
    deliver('revealed', 1);
    expect(loadRecords(localStorage)).toEqual([]);
  });

  it('Given 投票中に回線が切れ、切れている間に札が開いた / When 入り直して開いた写しが届く / Then 残る（同じマウントで開く前を見ていた）', () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    enter();
    deliver('open', 1);
    act(() => latestSocket().drop());
    act(() => void vi.advanceTimersByTime(30_000));
    act(() => latestSocket().open());
    act(() => latestSocket().deliver({ type: 'room.joined', code: 'R1', participantId: 'p1', resumeToken: 't1' }));
    deliver('revealed', 1);
    expect(loadRecords(localStorage)).toHaveLength(1);
  });

  it('Given 書けない・書けない・書ける・書けない回が続く / When 回ごとに開く / Then 出る・出る・消える・出る（次の回の最初の描画に前の回の旨を残さない）', () => {
    const real = Storage.prototype.setItem;
    let writable = false;
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key: string, value: string) {
      if (key === RECORDS_KEY && !writable) throw new DOMException('quota', 'QuotaExceededError');
      real.call(this, key, value);
    });
    try {
      enter();
      const states: boolean[] = [];
      for (const [seq, canWrite] of [[1, false], [2, false], [3, true], [4, false]] as const) {
        writable = canWrite;
        deliver('open', seq);
        // 次の回が開く前の描画（open）には前の回の旨を持ち越さない
        expect(screen.queryByText(RECORDS_UNAVAILABLE)).toBeNull();
        deliver('revealed', seq);
        states.push(screen.queryByText(RECORDS_UNAVAILABLE) !== null);
      }
      expect(states).toEqual([true, true, false, true]);
    } finally {
      spy.mockRestore();
    }
  });

  it('Given 端末の保存が読める / When 札が開く / Then 残せない旨は出ない', () => {
    enter();
    reveal(1);
    expect(screen.queryByText(RECORDS_UNAVAILABLE)).toBeNull();
  });

  it('Given 読めない保存 / When 札が開く / Then 画面は止まらず、保存は上書きしない', () => {
    localStorage.setItem(RECORDS_KEY, '{broken');
    enter();
    reveal(1);
    expect(screen.getByRole('button', { name: MD_COPY_BUTTON })).toBeInTheDocument();
    expect(localStorage.getItem(RECORDS_KEY)).toBe('{broken');
  });

  it('Given 開いた札 / When 結果の近くを見る / Then 記録の画面への道があり、戻る道のコードを運ぶ', () => {
    enter();
    reveal(1);
    // コピーのボタンと同じ欄の中にある（開いた札の画面で、保存が使えるときにも出る）
    const copyButton = screen.getByRole('button', { name: MD_COPY_BUTTON });
    expect(copyButton.closest('section')).toContainElement(screen.getByRole('link', { name: RECORDS_LINK }));
    const link = screen.getByRole('link', { name: RECORDS_LINK });
    expect(link).toHaveAttribute('href', '/checkin/?view=history&room=R1');
    // 新しいタブで開く（同じタブで離れると、ルームの接続が切れて席を外れる）
    expect(link).toHaveAttribute('target', '_blank');
    expect(link.getAttribute('rel')).toContain('noopener');
  });
});
