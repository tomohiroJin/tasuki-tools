/**
 * お題の一覧から時間割を作る（#423 段 2）。組む画面はルームを通して描き、`topic` フレームも実際の経路で受ける。
 */
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveResumeIdentity } from '@tasuki/sync-client';
import { App } from '../src/App';
import {
  ADD_STEP_BUTTON,
  BACK_TO_ROOM_SCENARIO_BUTTON,
  IMPORT_ALL_ADDED,
  IMPORT_MINUTES_LABEL,
  IMPORT_WINDOW_LABEL,
  LIST_ADDED_MARK,
  LIST_RAISED_MARK,
  LOAD_TO_ROOM_BUTTON,
  importAddButton,
  importAddedStatus,
  importBlockText,
  importMinutesRangeText,
  importOpenButton,
  importRemovedStatus,
  importUndoButton,
  stepMinutesLabel,
  stepNameLabel,
  stepRemoveLabel,
} from '../src/copy';
import { IDLE_AGENDA, RESUME, ScriptedWebSocket, latestSocket } from './support/scripted-web-socket';

vi.mock('../src/router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/router')>()),
  redirectTo: vi.fn(),
}));

beforeEach(() => {
  ScriptedWebSocket.instances = [];
  vi.stubGlobal('WebSocket', ScriptedWebSocket);
  localStorage.clear();
  window.history.replaceState(null, '', '/agenda/?room=R1');
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  // jsdom は scrollIntoView を持たないので、試験が足した分は外す
  delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
});

function joinedRoom(): void {
  saveResumeIdentity(RESUME);
  render(<App />);
  act(() => {
    latestSocket().open();
    latestSocket().deliver({ type: 'room.joined', code: 'R1', participantId: 'p1', resumeToken: 't1' });
    latestSocket().deliver({ type: 'agenda', state: IDLE_AGENDA });
  });
}

const item = (title: string, i: number, raised = false) => ({ id: `t-${title}`, title, votes: null, raised: raised && i >= 0 });

function deliverList(titles: readonly string[], raisedIndex = -1): void {
  const list = { items: titles.map((t, i) => item(t, i, i === raisedIndex)), nextId: titles.length + 1 };
  act(() => latestSocket().deliver({ type: 'topic', state: { topic: null, generating: false, degraded: false, aiUnlocked: false, list } }));
}

const openButton = (n: number) => screen.queryByRole('button', { name: importOpenButton(n) });
const open = (n: number): void => {
  fireEvent.click(screen.getByRole('button', { name: importOpenButton(n) }));
};
const allAddedButton = () => screen.getByRole('button', { name: IMPORT_ALL_ADDED });
const addButton = (n: number, m: number) => screen.getByRole('button', { name: importAddButton(n, m) });
/** 開いて、残り全部を 5 分で足す */
const importAll = (n: number): void => {
  open(n);
  fireEvent.click(addButton(n, n * 5));
};
const panelTitles = () => within(screen.getByRole('list', { name: '足すお題' })).getAllByRole('listitem').map((li) => li.textContent);
const nameInput = (n: number): HTMLInputElement => screen.getByRole('textbox', { name: stepNameLabel(n) }) as HTMLInputElement;
const nameValue = (n: number): string => nameInput(n).value;
const rowNames = (): string[] => screen.queryAllByRole('textbox', { name: /の名前$/ }).map((e) => (e as HTMLInputElement).value).slice(1);
const minutesField = () => screen.getByRole('spinbutton', { name: IMPORT_MINUTES_LABEL }) as HTMLInputElement;
const builder = (): Element => document.querySelector('.builder')!;
/** 読み上げの領域（知らせの行とは別） */
const live = (): HTMLElement => document.querySelector<HTMLElement>('.builder-import > p[role="status"]')!;
const expireGuard = (): void => {
  act(() => {
    vi.advanceTimersByTime(600);
  });
};

const THREE = ['甲の話', '乙の話', '丙の話'];

/**
 * @requirements #423 段 2
 */
describe('お題の一覧から時間割を作る', () => {
  it('Given 一覧が空・まだ届いていない / When 組む画面 / Then 何も出ない', () => {
    joinedRoom();
    expect(screen.queryByRole('button', { name: /お題の一覧/ })).toBeNull();
    deliverList([]);
    expect(screen.queryByRole('button', { name: /お題の一覧/ })).toBeNull();
  });

  it('Given 一覧 3 件 / When 開く / Then 件数つきのボタンの下に並び・分・まとめて足すが出る', () => {
    joinedRoom();
    deliverList(THREE, 1);
    const toggle = openButton(3)!;
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(panelTitles()).toEqual(['甲の話', `乙の話${LIST_RAISED_MARK}`, '丙の話']);
    expect(minutesField().value).toBe('5');
    expect(addButton(3, 15)).not.toHaveAttribute('aria-disabled');
    // キーボードで送る並びには、役割と名前がある
    const scroll = screen.getByRole('group', { name: IMPORT_WINDOW_LABEL });
    expect(scroll).toHaveAttribute('tabindex', '0');
  });

  it('Given 開いた画面 / When 分を足し引きする / Then ボタンの合計の分が追う', () => {
    joinedRoom();
    deliverList(THREE);
    open(3);
    fireEvent.click(screen.getByRole('button', { name: '1 件を 1 分ふやす' }));
    expect(addButton(3, 18)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '1 件を 1 分へらす' }));
    fireEvent.click(screen.getByRole('button', { name: '1 件を 1 分へらす' }));
    expect(addButton(3, 12)).toBeInTheDocument();
    fireEvent.change(minutesField(), { target: { value: '' } });
    expect(screen.getByRole('button', { name: importAddButton(3, null) })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByText(importMinutesRangeText())).toBeInTheDocument();
  });

  it('Given 押せない「足す」・端の −＋ / When 押す / Then disabled にせず、押しても何も起きない（フォーカスは残る）', () => {
    joinedRoom();
    deliverList(THREE);
    open(3);
    fireEvent.change(minutesField(), { target: { value: '1' } });
    const minus = screen.getByRole('button', { name: '1 件を 1 分へらす' });
    expect(minus).toHaveAttribute('aria-disabled', 'true');
    expect(minus).not.toBeDisabled();
    fireEvent.click(minus);
    expect(minutesField().value).toBe('1');
    fireEvent.change(minutesField(), { target: { value: '120' } });
    const plus = screen.getByRole('button', { name: '1 件を 1 分ふやす' });
    expect(plus).toHaveAttribute('aria-disabled', 'true');
    expect(plus).not.toBeDisabled();
    fireEvent.click(plus);
    expect(minutesField().value).toBe('120');
    fireEvent.change(minutesField(), { target: { value: '999' } });
    const add = screen.getByRole('button', { name: importAddButton(3, null) });
    expect(add).not.toBeDisabled();
    fireEvent.click(add);
    expect(screen.getByRole('list', { name: '足すお題' })).toBeInTheDocument();
    expect(rowNames()).toEqual([]);
  });

  it('Given 開いた画面 / When 足す / Then 末尾に足して閉じ、伝えて、最初に足した行へフォーカス', () => {
    const reveal = vi.fn();
    Element.prototype.scrollIntoView = reveal;
    joinedRoom();
    fireEvent.click(screen.getByRole('button', { name: ADD_STEP_BUTTON }));
    deliverList(THREE);
    open(3);
    reveal.mockClear();
    fireEvent.click(addButton(3, 15));
    expect(nameValue(2)).toBe('甲の話');
    expect(nameValue(4)).toBe('丙の話');
    expect((screen.getByRole('spinbutton', { name: stepMinutesLabel(4) }) as HTMLInputElement).value).toBe('5');
    expect(screen.queryByRole('list', { name: '足すお題' })).toBeNull();
    expect(live().textContent).toBe(importAddedStatus(3));
    const first = nameInput(2);
    expect(document.activeElement).toBe(first);
    // 狭い幅で題の先頭が隠れないように、カーソルは先頭へ
    expect([first.selectionStart, first.selectionEnd]).toEqual([0, 0]);
    expect(screen.getByRole('button', { name: importUndoButton(3) })).toBeInTheDocument();
    // 知らせの行を画面に入れる
    expect(reveal.mock.contexts).toContain(document.querySelector('.builder-added'));
  });

  it('Given 開く / When パネルが出る / Then パネルを画面に収まる分だけ送る', () => {
    const reveal = vi.fn();
    Element.prototype.scrollIntoView = reveal;
    joinedRoom();
    deliverList(THREE);
    open(3);
    expect(reveal.mock.contexts).toContain(document.querySelector('.builder-import-panel'));
    expect(reveal).toHaveBeenCalledWith({ block: 'nearest' });
  });

  it('Given 足した後 / When 開くボタンを見る / Then すべて足したと伝え、場所を残して押しても開かない', () => {
    joinedRoom();
    deliverList(THREE);
    importAll(3);
    const toggle = allAddedButton();
    expect(toggle).toHaveAttribute('aria-disabled', 'true');
    expect(toggle).not.toBeDisabled();
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('list', { name: '足すお題' })).toBeNull();
  });

  it('Given 足した後に 1 件増える / When もう一度開いて足す / Then 足してある話題に印が付き、新しい 1 件だけが足る', () => {
    joinedRoom();
    deliverList(THREE, 0);
    importAll(3);
    deliverList([...THREE, '丁の話'], 0);
    open(1);
    expect(panelTitles()).toEqual([`甲の話${LIST_RAISED_MARK}${LIST_ADDED_MARK}`, `乙の話${LIST_ADDED_MARK}`, `丙の話${LIST_ADDED_MARK}`, '丁の話']);
    fireEvent.click(addButton(1, 5));
    expect(rowNames()).toEqual([...THREE, '丁の話']);
    expect(screen.getByRole('button', { name: importUndoButton(1) })).toBeInTheDocument();
  });

  it('Given 開いている / When 残りが 0 になる / Then 閉じ、中にあったフォーカスは開くボタンへ', () => {
    joinedRoom();
    deliverList(THREE);
    importAll(3);
    deliverList([...THREE, '丁の話']);
    open(1);
    addButton(1, 5).focus();
    deliverList(THREE);
    expect(screen.queryByRole('list', { name: '足すお題' })).toBeNull();
    expect(allAddedButton()).toHaveFocus();
    // また増えても、開いた状態には戻らない
    deliverList([...THREE, '丁の話']);
    expect(openButton(1)).toHaveAttribute('aria-expanded', 'false');
  });

  it('Given 足した直後 / When 二度押しの 2 回目を受ける間 / Then 組む画面は押下を受け付けず、少しで戻る', () => {
    vi.useFakeTimers();
    joinedRoom();
    deliverList(THREE);
    importAll(3);
    expect(builder()).toHaveAttribute('data-guard');
    // 2 回目の押し下げが何も無い所に当たっても、移したフォーカスは外さない（既定の動きを止める）
    expect(fireEvent.mouseDown(builder())).toBe(false);
    expireGuard();
    expect(builder()).not.toHaveAttribute('data-guard');
    expect(fireEvent.mouseDown(builder())).toBe(true);
  });

  it('Given 足した後に直した / When 足した N 件を消す / Then 残っている足した行だけが消え、ほかの直しは残る', () => {
    vi.useFakeTimers();
    joinedRoom();
    fireEvent.click(screen.getByRole('button', { name: ADD_STEP_BUTTON }));
    deliverList(THREE);
    importAll(3);
    expireGuard();
    fireEvent.change(nameInput(1), { target: { value: '元の行' } });
    fireEvent.change(nameInput(2), { target: { value: '甲を直した' } });
    fireEvent.click(screen.getByRole('button', { name: stepRemoveLabel(3) }));
    fireEvent.click(screen.getByRole('button', { name: importUndoButton(2) }));
    expect(rowNames()).toEqual(['元の行']);
    expect(nameValue(1)).toBe('元の行');
    expect(screen.queryByRole('textbox', { name: stepNameLabel(2) })).toBeNull();
    expect(live().textContent).toBe(importRemovedStatus(2));
    expect(live()).not.toHaveClass('ui-visually-hidden');
    expect(document.querySelector('.builder-added')).toBeNull();
    expect(document.activeElement).toBe(openButton(3));
    // 行が減って中身がずれるので、押下を少し受け付けない
    expect(builder()).toHaveAttribute('data-guard');
  });

  it('Given 消した知らせ / When 次に下書きを変える / Then 知らせは消える', () => {
    vi.useFakeTimers();
    joinedRoom();
    deliverList(THREE);
    importAll(3);
    fireEvent.click(screen.getByRole('button', { name: importUndoButton(3) }));
    expect(screen.getByText(importRemovedStatus(3))).toBeInTheDocument();
    expireGuard();
    fireEvent.click(screen.getByRole('button', { name: ADD_STEP_BUTTON }));
    expect(screen.queryByText(importRemovedStatus(3))).toBeNull();
    expect(live().textContent).toBe('');
  });

  it('Given 足した行 / When 全部消す / Then 知らせの行も消える', () => {
    joinedRoom();
    deliverList(['甲の話']);
    importAll(1);
    fireEvent.click(screen.getByRole('button', { name: stepRemoveLabel(1) }));
    expect(document.querySelector('.builder-added')).toBeNull();
    expect(live().textContent).toBe('');
  });

  it('Given 足した後 / When ルームに読み込む / Then 知らせの行を下ろす', () => {
    joinedRoom();
    deliverList(THREE);
    importAll(3);
    fireEvent.click(screen.getByRole('button', { name: LOAD_TO_ROOM_BUTTON }));
    expect(document.querySelector('.builder-added')).toBeNull();
    expect(rowNames()).toEqual(THREE);
  });

  it('Given 足した後にほかの人がルームを置き換える / When ルームのシナリオに戻す / Then 知らせの行は下りる', () => {
    joinedRoom();
    deliverList(THREE);
    importAll(3);
    const step = { id: 's-1', round: 1, name: '別の会', durationSec: 300, onTimeout: 'wait', skipped: false, extensionSec: 0, spentMs: null };
    act(() => latestSocket().deliver({ type: 'agenda', state: { ...IDLE_AGENDA, steps: [step] } }));
    fireEvent.click(screen.getByRole('button', { name: BACK_TO_ROOM_SCENARIO_BUTTON }));
    expect(rowNames()).toEqual(['別の会']);
    expect(document.querySelector('.builder-added')).toBeNull();
  });

  it('Given 同じ件数を続けて足す / When 2 度目 / Then 読み上げの領域の中身は作り直す', () => {
    vi.useFakeTimers();
    joinedRoom();
    deliverList(['甲の話']);
    importAll(1);
    expireGuard();
    deliverList(['甲の話', '乙の話']);
    open(1);
    const first = live().firstChild;
    const observer = new MutationObserver(() => {});
    observer.observe(live(), { childList: true, characterData: true, subtree: true });
    fireEvent.click(addButton(1, 5));
    expect(observer.takeRecords().length).toBeGreaterThan(0);
    expect(live().firstChild).not.toBe(first);
  });

  it('Given 上限を超える / When 開く / Then 押せず、理由と次の一手が出る', () => {
    joinedRoom();
    fireEvent.click(screen.getByRole('button', { name: ADD_STEP_BUTTON }));
    fireEvent.change(screen.getByRole('spinbutton', { name: stepMinutesLabel(1) }), { target: { value: '120' } });
    deliverList(Array.from({ length: 29 }, (_, i) => `話 ${i + 1}`));
    open(29);
    fireEvent.change(minutesField(), { target: { value: '30' } });
    const button = addButton(29, 870);
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveAccessibleDescription(importBlockText('total', 1));
    // くりかえしが 2 回以上なら、くりかえしをへらす手も示す
    fireEvent.change(screen.getByRole('spinbutton', { name: 'くりかえし' }), { target: { value: '2' } });
    expect(button).toHaveAccessibleDescription(importBlockText('total', 2));
    expect(importBlockText('total', 2)).toContain('くりかえし');
    expect(importBlockText('total', 1)).not.toContain('くりかえし');
  });

  /** 1 行 30px の並びを、高さ 60px の窓で見る形にする（jsdom は寸法を持たない）。戻り値は窓の送り位置 */
  const stubWindow = (): { top: number } => {
    const at = { top: 0 };
    const isWindow = (el: Element): boolean => el.classList.contains('builder-import-scroll');
    vi.spyOn(Element.prototype, 'scrollTop', 'get').mockImplementation(() => at.top);
    vi.spyOn(Element.prototype, 'scrollTop', 'set').mockImplementation(function (this: Element, v: number) {
      if (isWindow(this)) at.top = v;
    });
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const row = this.classList.contains('builder-import-item') ? [...this.parentElement!.children].indexOf(this) : -1;
      return row < 0 ? new DOMRect(0, 0, 100, isWindow(this) ? 60 : 0) : new DOMRect(0, row * 30 - at.top, 100, 30);
    });
    return at;
  };

  it('Given 開いている / When 話題が増える・減る・並べ替わる / Then 増えた時だけ、増えた行を窓に入れる', () => {
    const at = stubWindow();
    joinedRoom();
    deliverList(THREE);
    open(3);
    deliverList(['乙の話', '甲の話', '丙の話']);
    deliverList(['乙の話', '甲の話']);
    expect(at.top).toBe(0);
    deliverList(['乙の話', '甲の話', '丁の話']);
    expect(at.top).toBe(60);
    // 途中に入った話題（お題の「元に戻す」）は、末尾でなくその行を見せる
    at.top = 90;
    deliverList(['乙の話', '戻した話', '甲の話', '丁の話']);
    expect(at.top).toBe(30);
  });

  it('Given 足した話題の後ろに 1 件増えた / When 開く / Then まだ足していない行を窓に入れる', () => {
    const at = stubWindow();
    joinedRoom();
    deliverList(THREE);
    importAll(3);
    deliverList([...THREE, '丁の話']);
    open(1);
    expect(at.top).toBe(90);
  });

  it('Given 20 件足した後に 1 件増えた / When 開く / Then まだ足していない分だけで数え、押せる', () => {
    const many = Array.from({ length: 21 }, (_, i) => `話 ${i + 1}`);
    joinedRoom();
    deliverList(many.slice(0, 20));
    importAll(20);
    deliverList(many);
    open(1);
    fireEvent.click(addButton(1, 5));
    expect(rowNames()).toEqual(many);
  });

  it('Given 残り 1 件で開いている / When 行の名前を打つ途中で題と一致する / Then 打ち足せばまた開いている', () => {
    joinedRoom();
    fireEvent.click(screen.getByRole('button', { name: ADD_STEP_BUTTON }));
    deliverList(['甲の話']);
    open(1);
    fireEvent.change(nameInput(1), { target: { value: '甲の話' } });
    expect(allAddedButton()).toHaveAttribute('aria-expanded', 'false');
    fireEvent.change(nameInput(1), { target: { value: '甲の話と、その続き' } });
    expect(openButton(1)).toHaveAttribute('aria-expanded', 'true');
  });

  it('Given 残り 1 件で開いている / When 行の名前を打つ途中で閉じてまた開く / Then ページは送らない（打っている欄が画面の外へ出る）', () => {
    const reveal = vi.fn();
    Element.prototype.scrollIntoView = reveal;
    joinedRoom();
    fireEvent.click(screen.getByRole('button', { name: ADD_STEP_BUTTON }));
    deliverList(['甲の話']);
    open(1);
    reveal.mockClear();
    fireEvent.change(nameInput(1), { target: { value: '甲の話' } });
    fireEvent.change(nameInput(1), { target: { value: '甲の話と、その続き' } });
    expect(openButton(1)).toHaveAttribute('aria-expanded', 'true');
    expect(reveal).not.toHaveBeenCalled();
  });

  it('Given 前からある行の後ろに足した / When 知らせの行を見る / Then 最初に足した行の直前にある', () => {
    joinedRoom();
    fireEvent.click(screen.getByRole('button', { name: ADD_STEP_BUTTON }));
    deliverList(THREE);
    importAll(3);
    const rows = [...document.querySelector('.builder-rows')!.children];
    expect(rows.findIndex((row) => row.classList.contains('builder-added'))).toBe(1);
  });

  it('Given 開いている / When ほかの人が一覧を変える / Then 件数と並びが追い、空になったら閉じてフォーカスはステップを追加', () => {
    joinedRoom();
    deliverList(THREE);
    open(3);
    addButton(3, 15).focus();
    deliverList([...THREE, '丁の話']);
    expect(panelTitles()).toHaveLength(4);
    expect(addButton(4, 20)).toHaveFocus();
    deliverList([]);
    expect(screen.queryByRole('list', { name: '足すお題' })).toBeNull();
    expect(screen.getByRole('button', { name: ADD_STEP_BUTTON })).toHaveFocus();
    deliverList(THREE);
    expect(openButton(3)).toHaveAttribute('aria-expanded', 'false');
  });

  it('Given 開いていて外にフォーカス / When 一覧が空になる / Then フォーカスは奪わない', () => {
    joinedRoom();
    deliverList(THREE);
    open(3);
    const title = document.querySelector<HTMLInputElement>('.builder-title-input')!;
    title.focus();
    deliverList([]);
    expect(title).toHaveFocus();
  });

  it('Given 足した後に足した行の名前を直している / When 一覧が空になる / Then フォーカスは名前の欄のまま', () => {
    joinedRoom();
    deliverList(THREE);
    open(3);
    addButton(3, 15).focus();
    fireEvent.click(addButton(3, 15));
    expect(nameInput(1)).toHaveFocus();
    fireEvent.change(nameInput(1), { target: { value: '甲を直す' } });
    deliverList([]);
    expect(nameInput(1)).toHaveFocus();
  });

  it('Given 足した後に別の行へ移った / When 一覧が空になる / Then 別の行のまま', () => {
    joinedRoom();
    deliverList(THREE);
    open(3);
    addButton(3, 15).focus();
    fireEvent.click(addButton(3, 15));
    act(() => nameInput(2).focus());
    deliverList([]);
    expect(nameInput(2)).toHaveFocus();
  });

  /** 脇が下に積まれる狭い幅（64rem 未満）にする */
  const narrow = (): void => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === '(width < 64rem)',
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
  };
  const notice = (): HTMLElement => document.querySelector<HTMLElement>('.builder-added')!;

  it('Given 狭い幅 / When まとめて足し、知らせの行の「ルームに読み込む」を押す / Then 読み込みを送り、開始のある所へ送って、フォーカスは合計へ（開始には置かない）', () => {
    vi.useFakeTimers();
    narrow();
    const scrolled: string[] = [];
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolled.push(this.classList[0] ?? '');
    };
    joinedRoom();
    deliverList(THREE);
    importAll(3);
    expireGuard();
    scrolled.length = 0;
    fireEvent.click(within(notice()).getByRole('button', { name: LOAD_TO_ROOM_BUTTON }));
    expect(latestSocket().sentJson().filter((m) => m.command === 'agenda.scenario.set')).toHaveLength(1);
    expect(document.querySelector('.builder-added')).toBeNull();
    expect(scrolled).toEqual(['builder-actions']);
    expect(document.activeElement).toBe(document.querySelector('.builder-total'));
    // 二度押しの 2 回目が、送った先の操作に当たらない
    expect(builder()).toHaveAttribute('data-guard');
  });

  it('Given 狭い幅で足した後 / When 行が正しくない / Then 知らせの行には、読み込めない理由を出す（ボタンは出さない）', () => {
    vi.useFakeTimers();
    narrow();
    joinedRoom();
    deliverList(THREE);
    importAll(3);
    expireGuard();
    fireEvent.change(nameInput(1), { target: { value: '' } });
    expect(within(notice()).queryByRole('button', { name: LOAD_TO_ROOM_BUTTON })).toBeNull();
    const reason = document.querySelector('.builder-reason')!.textContent!;
    expect(reason).not.toBe('');
    expect(notice()).toHaveTextContent(reason);
  });

  it('Given 広い幅（主の操作が並んで見える） / When まとめて足す / Then 知らせの行に「ルームに読み込む」は足さない', () => {
    joinedRoom();
    deliverList(THREE);
    importAll(3);
    expect(within(notice()).queryByRole('button', { name: LOAD_TO_ROOM_BUTTON })).toBeNull();
  });

  it('Given 名前の欄に入りきらない題 / When まとめて足す / Then その行だけ欄の下に全文を出し（読み上げには重ねない）、短くすれば消える', () => {
    // jsdom は寸法を持たない。欄は 10 字ぶんとして返す
    Object.defineProperty(HTMLInputElement.prototype, 'clientWidth', { configurable: true, get: () => 10 });
    Object.defineProperty(HTMLInputElement.prototype, 'scrollWidth', {
      configurable: true,
      get(this: HTMLInputElement) {
        return this.value.length;
      },
    });
    try {
      const long = 'あ'.repeat(30);
      joinedRoom();
      deliverList([long, '短い話']);
      importAll(2);
      const full = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>('.builder-row-full')];
      expect(full().map((e) => e.textContent)).toEqual([long]);
      expect(full()[0]).toHaveAttribute('aria-hidden', 'true');
      fireEvent.change(nameInput(1), { target: { value: '短くした' } });
      expect(full()).toEqual([]);
    } finally {
      delete (HTMLInputElement.prototype as { clientWidth?: unknown }).clientWidth;
      delete (HTMLInputElement.prototype as { scrollWidth?: unknown }).scrollWidth;
    }
  });

  it('Given 開いた画面 / When Esc / Then 閉じて開くボタンへ戻る', () => {
    joinedRoom();
    deliverList(THREE);
    open(3);
    addButton(3, 15).focus();
    fireEvent.keyDown(addButton(3, 15), { key: 'Escape' });
    expect(screen.queryByRole('list', { name: '足すお題' })).toBeNull();
    expect(openButton(3)).toHaveFocus();
  });
});
