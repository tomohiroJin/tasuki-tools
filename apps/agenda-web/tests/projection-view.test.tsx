/**
 * 映す表示（#429 spec §7.5 判断 J13）。キーボードで Space ＝ 一時停止／再開・→ ＝ 次へ・Esc ＝ 抜ける。
 * 進行表・延長のボタンは落とし、盤・名前・残り・押し巻き・次・終了見込みを残す。
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { ROOM_HEADER_TEXT } from '@tasuki/invite-ui';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveResumeIdentity } from '@tasuki/sync-client';
import { App } from '../src/App';
import {
  ADVANCED_NOTICE,
  EXTEND_LABEL,
  FINISHED_NOTICE,
  NEXT_BUTTON,
  NEXT_STEP_LABEL,
  PROJECTED_END_LABEL,
  PROJECT_BUTTON,
  PROJECT_EXIT_BUTTON,
  PROJECT_KEYS_HINT,
  PROJECT_UNDO_HINT,
  STEP_LIST_HEADING,
  UNDONE_ANNOUNCE,
  UNDONE_NOTICE,
  UNDO_BUTTON,
  backedNotice,
} from '../src/copy';
import { UNDONE_NOTICE_MS } from '../src/hooks/use-run-signals';
import { Driver, MIN } from './support/agenda-states';
import { IDLE_AGENDA, RESUME, ScriptedWebSocket, latestSocket, runningAgenda } from './support/scripted-web-socket';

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
  vi.spyOn(performance, 'now').mockReturnValue(50_000);
  localStorage.clear();
  window.history.replaceState(null, '', '/agenda/?room=R1');
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function projecting(state: unknown = runningAgenda(1000)): void {
  saveResumeIdentity(RESUME);
  render(<App />);
  act(() => {
    latestSocket().open();
    latestSocket().deliver({ type: 'room.joined', code: 'R1', participantId: 'p1', resumeToken: 't1' });
    latestSocket().deliver({ type: 'agenda', state });
  });
  fireEvent.click(screen.getByRole('button', { name: PROJECT_BUTTON }));
}

const deliverAgenda = (state: unknown): void => act(() => latestSocket().deliver({ type: 'agenda', state }));
const sentCommands = (name: string) => latestSocket().sentJson().filter((m) => m['command'] === name);
const press = (key: string, init: Partial<KeyboardEventInit> = {}): void => {
  fireEvent.keyDown(document.activeElement ?? document.body, { key, ...init });
};

/**
 * @requirements #429 spec §7.5
 */
describe('映す表示', () => {
  it('Given 映す表示の途中で切断された / When 画面を見る / Then 接続の告知の帯は映す表示の中にあり、外には無い', () => {
    projecting();
    act(() => latestSocket().drop());
    const banner = screen.getByRole('status');
    expect(banner).toHaveClass('ui-banner');
    const projection = document.querySelector('.projection');
    expect(projection).not.toBeNull();
    expect(projection!.contains(banner)).toBe(true);
    // 外に二重に出さない
    expect(document.querySelectorAll('.ui-banner')).toHaveLength(1);
    // 映す表示は「上端の枠（帯）」「音の切り替えの隅」「残りの領域（盤・横の情報）」の順。
    // 隅は上端の枠（sticky）の外（中に置くとスクロールしても上に留まり、盤の上に乗った）
    const top = banner.parentElement!;
    expect(top).toHaveClass('projection-top');
    expect(top.firstElementChild).toBe(banner);
    expect(top.querySelector('.projection-corner')).toBeNull();
    expect(projection!.children[0]).toBe(top);
    expect(projection!.children[1]).toHaveClass('projection-corner');
    expect(projection!.children[2]).toHaveClass('projection-body');
    expect(projection!.children[2]!.querySelector('.projection-dial')).not.toBeNull();
    // 上端の枠の中に盤は無い（重ならない構造）
    expect(top.querySelector('.projection-dial')).toBeNull();
  });

  it('Given 映す表示 / When 描く / Then 根の要素が data-hides-site-footer を持つ（全面を覆うので、裏のフッターのリンクへ Tab が届かない・#738）', () => {
    projecting();
    expect(document.querySelector('.projection')).toHaveAttribute('data-hides-site-footer');
  });

  it('Given 映す表示で接続が生きている / When 画面を見る / Then 帯は無く、音の切り替えの隅は映す表示の中にある', () => {
    projecting();
    expect(document.querySelector('.ui-banner')).toBeNull();
    expect(document.querySelector('.projection .projection-corner')).not.toBeNull();
  });

  it('Given 回数 2 以上の進行中 / When 映す表示を見る / Then 盤の中央に「n / N 回」が出る', () => {
    const d = new Driver([1, 1], 'LT', 'wait', 6).next(60_000).next(120_000);
    projecting(d.view(120_000 + 1000));
    expect(document.querySelector('.dial--stage .dial-tag')?.textContent).toBe('2 / 6 回');
  });

  it('Given 回数 1 の進行中 / When 映す表示を見る / Then 回の札は出ない', () => {
    projecting();
    expect(document.querySelector('.dial--stage .dial-tag')).toBeNull();
  });

  it('Given 映す表示に入った / When 画面を見る / Then 進行表と延長を落とし、次と終了見込みを残す', () => {
    projecting();
    expect(screen.queryByRole('region', { name: STEP_LIST_HEADING })).toBeNull();
    expect(screen.queryByRole('group', { name: EXTEND_LABEL })).toBeNull();
    expect(screen.getByText(NEXT_STEP_LABEL)).toBeInTheDocument();
    expect(screen.getByText(PROJECTED_END_LABEL)).toBeInTheDocument();
    // 次のステップの名前（Talk）が右の列に出る
    expect(screen.getByText('Talk')).toBeInTheDocument();
  });

  it('Given 映す表示 / When 右の列の終了見込みを読む / Then 手元の時計の「時:分」で、盤の下の一行と同じ時刻になる', () => {
    // 右の列（ProjectionView）と盤の下の一行（Dial）は、別々に時刻を字にする関数を渡している（#723）。
    // 盤の側の時刻が正しいことは dial.test が見るので、ここは右の列がそれと食い違わないことを見る（渡す関数の取り違えを拾う）
    // Given
    projecting();
    // When
    const end = document.querySelector('.projection-end')?.textContent ?? '';
    // Then
    expect(end).toMatch(/^\d{1,2}:\d{2}$/);
    const footerEnd = document.querySelector('.dial--stage .dial-footer-end')?.textContent ?? '';
    expect(footerEnd).toContain(end);
    // 「4:05」が「14:05」に含まれる、のような部分一致で通さない
    expect(footerEnd.match(/\d{1,2}:\d{2}/)?.[0]).toBe(end);
  });

  it('Given 映す表示・s-2 へ移った / When → を押す / Then いまの s-2 を載せた agenda.next を送る', () => {
    projecting();
    deliverAgenda({ ...runningAgenda(1000), currentId: 's-2', advanceSeq: 3 });
    press('ArrowRight');
    // 押した時点の進みの通番（#833）を載せる
    expect(sentCommands('agenda.next')).toEqual([{ command: 'agenda.next', stepId: 's-2', seq: 3 }]);
  });

  it('Given 映す表示・通番 3 / When 「次へ」のボタンを押す / Then 通番 3 を載せた agenda.next を送る（#833）', () => {
    projecting();
    deliverAgenda({ ...runningAgenda(1000), currentId: 's-2', advanceSeq: 3 });
    fireEvent.click(screen.getByRole('button', { name: NEXT_BUTTON }));
    expect(sentCommands('agenda.next')).toEqual([{ command: 'agenda.next', stepId: 's-2', seq: 3 }]);
  });

  it('Given 映す表示・進行中 / When Space を押す / Then 一時停止を送り、一時停止中なら再開を送る', () => {
    projecting();
    press(' ');
    expect(sentCommands('agenda.pause')).toHaveLength(1);
    expect(sentCommands('agenda.resume')).toHaveLength(0);
    deliverAgenda({ ...runningAgenda(1000), phase: 'paused' });
    press(' ');
    expect(sentCommands('agenda.resume')).toHaveLength(1);
  });

  it('Given 映す表示 / When Esc を押す / Then 手元の表示に戻り、映す表示のボタンにフォーカスを返す', () => {
    projecting();
    press('Escape');
    expect(screen.getByRole('region', { name: STEP_LIST_HEADING })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: PROJECT_BUTTON })).toHaveFocus();
  });

  it('Given 映す表示 / When 「手元の表示に戻る」を押す / Then 手元の表示に戻る', () => {
    projecting();
    fireEvent.click(screen.getByRole('button', { name: PROJECT_EXIT_BUTTON }));
    expect(screen.getByRole('region', { name: STEP_LIST_HEADING })).toBeInTheDocument();
  });

  it('Given 映す表示 / When マウスを動かす / Then 操作帯を 3 秒だけ出す', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    projecting();
    const strip = document.querySelector('.projection-strip');
    expect(strip).not.toHaveClass('is-shown');
    fireEvent.mouseMove(document.querySelector('.projection')!);
    expect(strip).toHaveClass('is-shown');
    act(() => vi.advanceTimersByTime(2999));
    expect(strip).toHaveClass('is-shown');
    act(() => vi.advanceTimersByTime(1));
    expect(strip).not.toHaveClass('is-shown');
  });

  it('Given 手元の表示 / When → や Space を押す / Then 何も送らない（キーは映す表示の間だけ）', () => {
    saveResumeIdentity(RESUME);
    render(<App />);
    act(() => {
      latestSocket().open();
      latestSocket().deliver({ type: 'room.joined', code: 'R1', participantId: 'p1', resumeToken: 't1' });
      latestSocket().deliver({ type: 'agenda', state: runningAgenda(1000) });
    });
    press('ArrowRight');
    press(' ');
    expect(sentCommands('agenda.next')).toHaveLength(0);
    expect(sentCommands('agenda.pause')).toHaveLength(0);
  });

  it('Given 映す表示 / When 操作帯の「次へ」を押してから Space を押す / Then フォーカスは表示の根に戻り、Space は一時停止になる（次へを二度送らない）', () => {
    projecting();
    const nextButton = screen.getByRole('button', { name: NEXT_BUTTON });
    nextButton.focus();
    fireEvent.click(nextButton);
    expect(document.activeElement).toBe(document.querySelector('.projection'));
    // 押せる部品にフォーカスが残っていても、Space は一時停止／再開として扱う
    nextButton.focus();
    press(' ');
    expect(sentCommands('agenda.next')).toHaveLength(1);
    expect(sentCommands('agenda.pause')).toHaveLength(1);
  });

  it.each([['altKey'], ['ctrlKey'], ['metaKey']])('Given 映す表示 / When %s と一緒に → や Space を押す / Then 何も送らない', (mod) => {
    projecting();
    press('ArrowRight', { [mod]: true });
    press(' ', { [mod]: true });
    expect(sentCommands('agenda.next')).toHaveLength(0);
    expect(sentCommands('agenda.pause')).toHaveLength(0);
  });

  it('Given 映す表示 / When 描く / Then 共通の見出し（ルームコード・招待・戻る）を描かない', () => {
    projecting();
    expect(document.querySelector('.ui-room-header')).toBeNull();
    expect(screen.queryByRole('link', { name: ROOM_HEADER_TEXT.back })).toBeNull();
  });

  it('Given 映す表示 / When 裏の画面を見る / Then 見出しと「選択画面へ戻る」を描かず、押せるのは映す表示の中の部品だけ。Esc で戻ると両方が戻り、フォーカスは「映す表示」へ', () => {
    projecting();
    expect(screen.queryByRole('link', { name: ROOM_HEADER_TEXT.back })).toBeNull();
    const projection = document.querySelector('.projection')!;
    const focusable = [...document.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, [tabindex]')];
    expect(focusable.filter((el) => !projection.contains(el))).toEqual([]);
    press('Escape');
    expect(screen.getByRole('link', { name: ROOM_HEADER_TEXT.back })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: PROJECT_BUTTON })).toHaveFocus();
  });

  it('Given 映す表示 / When 誰かが「最初から」で開始前に戻す / Then 映す表示を抜けて組む画面を出す', () => {
    projecting();
    deliverAgenda({ ...IDLE_AGENDA, title: 'Retro', steps: runningAgenda().steps });
    expect(document.querySelector('.projection')).toBeNull();
    expect(screen.getByRole('link', { name: ROOM_HEADER_TEXT.back })).toBeInTheDocument();
  });
});

/**
 * 映す表示の ← キー（#771 の 3 切れ目）。取り消しの窓の中なら取り消し、窓の外ならひとつ前の済んだステップへ（確認なし）。
 * 映す表示にも知らせを出す（ボタンは置かず、文で ← を案内する）。
 *
 * @requirements #771
 */
describe('映す表示の ← キー', () => {
  const live = (): string => document.querySelector<HTMLElement>('[aria-live="polite"].agenda-live')?.textContent ?? '';
  /** S1・S2 を済ませて S3 が進行中（180 秒で進んだ）。取り消しの窓は 10 秒 */
  const atThird = () => new Driver([1, 2, 3, 4]).next(1 * MIN).next(3 * MIN);
  const inWindow = 3 * MIN + 1000;
  const afterWindow = 3 * MIN + 30_000;

  it('Given 取り消しの窓の中 / When ← を押す / Then 進んだ先の ID と通番を載せた agenda.undo を送り、agenda.back は送らない', () => {
    projecting(atThird().view(inWindow));
    press('ArrowLeft');
    expect(sentCommands('agenda.undo')).toEqual([{ command: 'agenda.undo', toId: 's-3', seq: 2 }]);
    expect(sentCommands('agenda.back')).toEqual([]);
  });

  it('Given 終了した直後（窓の中） / When ← を押す / Then 終了を表す null を載せた agenda.undo を送る', () => {
    projecting(new Driver([1]).next(1 * MIN).view(1 * MIN + 1000));
    press('ArrowLeft');
    expect(sentCommands('agenda.undo')).toEqual([{ command: 'agenda.undo', toId: null, seq: 1 }]);
  });

  it('Given 窓の外・S3 が進行中 / When ← を押す / Then 確認なしで、すぐ前の済んだ S2 と通番を載せた agenda.back を送る', () => {
    projecting(atThird().view(afterWindow));
    press('ArrowLeft');
    expect(sentCommands('agenda.back')).toEqual([{ command: 'agenda.back', toId: 's-2', seq: 2 }]);
    expect(sentCommands('agenda.undo')).toEqual([]);
  });

  it('Given 窓の外・すぐ前が飛ばしたステップ / When ← を押す / Then 飛ばしたステップを越えて済んだステップへ戻す', () => {
    const d = new Driver([1, 2, 3]).skip('s-2').next(1 * MIN);
    projecting(d.view(1 * MIN + 30_000));
    press('ArrowLeft');
    expect(sentCommands('agenda.back')).toEqual([{ command: 'agenda.back', toId: 's-1', seq: 1 }]);
  });

  it('Given 窓の外・終了の後 / When ← を押す / Then 最後に済んだステップへ戻す', () => {
    projecting(new Driver([1, 2]).next(1 * MIN).next(3 * MIN).view(5 * MIN));
    press('ArrowLeft');
    expect(sentCommands('agenda.back')).toEqual([{ command: 'agenda.back', toId: 's-2', seq: 2 }]);
  });

  it('Given 最初のステップ（窓の外・戻れる先が無い） / When ← を押す / Then 何も送らない', () => {
    projecting(new Driver([1, 2]).view(30_000));
    press('ArrowLeft');
    expect(sentCommands('agenda.back')).toEqual([]);
    expect(sentCommands('agenda.undo')).toEqual([]);
  });

  it.each([['altKey'], ['ctrlKey'], ['metaKey']])('Given 映す表示 / When %s と一緒に ← を押す / Then 何も送らない', (mod) => {
    projecting(atThird().view(afterWindow));
    press('ArrowLeft', { [mod]: true });
    expect(sentCommands('agenda.back')).toEqual([]);
    expect(sentCommands('agenda.undo')).toEqual([]);
  });

  it('Given 映す表示 / When ← を押しっぱなし（repeat） / Then 何も送らない', () => {
    projecting(atThird().view(afterWindow));
    press('ArrowLeft', { repeat: true });
    expect(sentCommands('agenda.back')).toEqual([]);
  });

  it('Given 参加していない（切断中） / When ← を押す / Then 何も送らない', () => {
    projecting(atThird().view(afterWindow));
    act(() => latestSocket().drop());
    press('ArrowLeft');
    expect(sentCommands('agenda.back')).toEqual([]);
  });

  it('Given 手元の表示 / When ← を押す / Then 何も送らない（キーは映す表示の間だけ）', () => {
    saveResumeIdentity(RESUME);
    render(<App />);
    act(() => {
      latestSocket().open();
      latestSocket().deliver({ type: 'room.joined', code: 'R1', participantId: 'p1', resumeToken: 't1' });
      latestSocket().deliver({ type: 'agenda', state: atThird().view(afterWindow) });
    });
    press('ArrowLeft');
    expect(sentCommands('agenda.back')).toEqual([]);
    expect(sentCommands('agenda.undo')).toEqual([]);
  });

  it('Given 窓の外で戻したあと（一時停止の S2） / When もう一度 ← を押す / Then さらに前の S1 へ戻す', () => {
    const d = atThird();
    projecting(d.view(afterWindow));
    d.back(afterWindow, 's-2');
    deliverAgenda(d.view(afterWindow));
    press('ArrowLeft');
    expect(sentCommands('agenda.back')).toEqual([{ command: 'agenda.back', toId: 's-1', seq: 3 }]);
  });

  it('Given 進んだ直後（窓の中） / When 映す表示を見る / Then 進んだことと ← の案内を文で出し、ボタンは置かない。盤・横の列・操作帯の外にある', () => {
    projecting(atThird().view(inWindow));
    const notice = screen.getByText(ADVANCED_NOTICE);
    expect(screen.getByText(PROJECT_UNDO_HINT)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: UNDO_BUTTON })).toBeNull();
    const projection = document.querySelector('.projection')!;
    expect(projection.contains(notice)).toBe(true);
    // 知らせは音の隅と同じく、sticky な上端の枠の外（盤・横の列・操作帯の外）。外枠の直下の子。案内は文の先頭
    expect(notice.closest('.projection-body')).toBeNull();
    expect(notice.closest('.projection-strip')).toBeNull();
    expect(notice.closest('.projection-top')).toBeNull();
    expect(notice.closest('.projection-notice')?.parentElement).toBe(projection);
    expect(notice.closest('.run-undo')?.firstElementChild?.textContent).toBe(PROJECT_UNDO_HINT);
  });

  it('Given 知らせが出ている / When マウスを動かしていない / Then 操作帯は出ない（帯の表示は知らせに左右されない）。取り消しの知らせも同じ', () => {
    const d = atThird();
    projecting(d.view(inWindow));
    expect(document.querySelector('.projection-strip')).not.toHaveClass('is-shown');
    d.undo(3 * MIN + 2000, 's-3');
    deliverAgenda(d.view(3 * MIN + 2000));
    expect(screen.getByText(UNDONE_NOTICE)).toBeInTheDocument();
    expect(document.querySelector('.projection-strip')).not.toHaveClass('is-shown');
  });

  it('Given 終了した直後（窓の中） / When 映す表示を見る / Then 終了したことを出す', () => {
    projecting(new Driver([1]).next(1 * MIN).view(1 * MIN + 1000));
    expect(screen.getByText(FINISHED_NOTICE)).toBeInTheDocument();
    expect(screen.getByText(PROJECT_UNDO_HINT)).toBeInTheDocument();
  });

  it('Given 窓の外 / When 映す表示を見る / Then 進んだ知らせは出ない', () => {
    projecting(atThird().view(afterWindow));
    expect(screen.queryByText(ADVANCED_NOTICE)).toBeNull();
    expect(screen.queryByText(PROJECT_UNDO_HINT)).toBeNull();
    // 知らせが無いときは、知らせの枠そのものを描かない
    expect(document.querySelector('.projection-notice')).toBeNull();
  });

  it('Given 映す表示で進んだ直後 / When 取り消されたフレームを受ける / Then 「取り消しました」を映す表示にも出し、案内は消え、読み上げる', () => {
    const d = atThird();
    projecting(d.view(inWindow));
    d.undo(3 * MIN + 2000, 's-3');
    deliverAgenda(d.view(3 * MIN + 2000));
    expect(document.querySelector('.projection')!.contains(screen.getByText(UNDONE_NOTICE))).toBe(true);
    expect(screen.queryByText(PROJECT_UNDO_HINT)).toBeNull();
    expect(live()).toContain(UNDONE_ANNOUNCE);
  });

  it('Given 映す表示 / When 済んだステップへ戻ったフレームを受ける / Then 「S2 に戻りました」を映す表示にも出し、数秒で消える', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const d = atThird();
    projecting(d.view(afterWindow));
    d.back(afterWindow + 1000, 's-2');
    deliverAgenda(d.view(afterWindow + 1000));
    const notice = screen.getByText(backedNotice('S2'));
    expect(document.querySelector('.projection')!.contains(notice)).toBe(true);
    expect(screen.queryByText(UNDONE_NOTICE)).toBeNull();
    expect(live()).toContain(backedNotice('S2'));
    act(() => vi.advanceTimersByTime(UNDONE_NOTICE_MS));
    expect(screen.queryByText(backedNotice('S2'))).toBeNull();
  });

  it('Given キーの案内 / When 読む / Then ← を足し、Esc は映す表示を閉じる意味の語にして ← の「戻る」と紛れさせない', () => {
    projecting();
    expect(PROJECT_KEYS_HINT).toContain('←');
    expect(PROJECT_KEYS_HINT).toContain('← 前へ');
    expect(PROJECT_KEYS_HINT).toContain('Esc 閉じる');
    expect(PROJECT_KEYS_HINT).not.toContain('戻る');
    expect(document.querySelector('.projection-hint')?.textContent).toBe(PROJECT_KEYS_HINT);
  });
});
