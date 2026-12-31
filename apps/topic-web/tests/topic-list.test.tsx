/**
 * お題の一覧（#448）の画面。WebSocket を差し替え、フックと画面を通しで見る。
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveResumeIdentity } from '@tasuki/sync-client';
import { App } from '../src/App';
import * as copy from '../src/copy';
import { parseTopicWebMessage } from '../src/server-message';
import { IDLE_STATE, RESUME, ScriptedWebSocket, latestSocket } from './support/scripted-web-socket';

vi.mock('../src/router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/router')>()),
  redirectTo: vi.fn(),
}));

beforeEach(() => {
  ScriptedWebSocket.instances = [];
  vi.stubGlobal('WebSocket', ScriptedWebSocket);
  localStorage.clear();
  window.history.replaceState(null, '', '/topic/?room=R1');
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const item = (id: string, title: string, raised = false) => ({ id, title, votes: null as number | null, raised });
const stateOf = (...titles: string[]) => ({ ...IDLE_STATE, list: { items: titles.map((t, i) => item(`t-${i + 1}`, t)), nextId: titles.length + 1 } });
const stateItems = (...items: ReturnType<typeof item>[]) => ({ ...IDLE_STATE, list: { items, nextId: 100 } });

/** 入った直後の画面（どちらの面が出るかは、届いた一覧で決まる）。 */
function arrive(state: object = IDLE_STATE): void {
  saveResumeIdentity(RESUME);
  render(<App />);
  act(() => {
    latestSocket().open();
    latestSocket().deliver({ type: 'room.joined', code: 'R1', participantId: 'p1', resumeToken: 't1' });
    latestSocket().deliver({ type: 'topic', state });
  });
}
const listTab = () => screen.getByRole('tab', { name: new RegExp(`^${copy.LIST_HEADING}`) });
const writeTab = () => screen.getByRole('tab', { name: copy.WRITE_HEADING });
const titleField = () => screen.getByLabelText(copy.TITLE_LABEL) as HTMLTextAreaElement;
/** 入って、一覧の面を開く。 */
function enterWith(state: object = IDLE_STATE): void {
  arrive(state);
  fireEvent.click(listTab());
}
const deliver = (frame: object) => act(() => latestSocket().deliver(frame));
const topic = (state: object) => deliver({ type: 'topic', state });
const receipt = (rejected: object[] = []) => deliver({ type: 'topic.list.receipt', op: 'add', rejected });
const edited = (id: string, reason: string | null = null) => deliver({ type: 'topic.list.receipt', op: 'edit', id, reason });
const listSends = () => latestSocket().sentJson().filter((m) => String(m['command']).startsWith('topic.list.'));

const addField = () => screen.getByLabelText(copy.LIST_ADD_LABEL) as HTMLTextAreaElement;
const addButton = () => screen.getByRole('button', { name: copy.LIST_ADD_BUTTON });
const type = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });
const enter = (el: HTMLElement, init: object = {}) => fireEvent.keyDown(el, { key: 'Enter', ...init });
const panel = () => screen.getByRole('region', { name: copy.LIST_HEADING });
const row = (title: string) => within(panel()).getByRole('button', { name: title });
const actions = (title: string) => within(panel()).getByRole('group', { name: `${title}${copy.LIST_ACTIONS_SUFFIX}` });
const openRow = (title: string) => fireEvent.click(row(title));
const act_ = (title: string, name: string) => within(actions(title)).getByRole('button', { name });
const rowTitles = () => within(panel()).queryAllByRole('listitem').map((li) => li.querySelector('.topic-list-title')?.textContent ?? '(編集中)');
/** 下端の帯の知らせ（足せなかった行の理由は、欄の下の別の領域） */
const bar = () => panel().querySelector<HTMLElement>('.topic-list-bar')!;
const status = () => within(bar()).queryByRole('status', { hidden: true })?.textContent ?? '';

describe('受け取りのフレーム', () => {
  it('Given 足せなかった行の受け取り / When 検める / Then 受け取る（捨てると同期できていない告知が出る）', () => {
    const frame = { type: 'topic.list.receipt', op: 'add', rejected: [{ title: 'a', reason: 'full' }] };
    expect(parseTopicWebMessage(JSON.stringify(frame))).toEqual(frame);
  });
});

describe('一覧が空のとき', () => {
  it('Given 空 / When 開く / Then 見出し・説明・入力欄と「足す」だけで、件数・全部消すは無い', () => {
    enterWith();
    expect(within(panel()).getByText(copy.LIST_EMPTY_HINT)).toBeInTheDocument();
    expect(addField()).toHaveAttribute('rows', '1');
    expect(within(panel()).getAllByRole('button')).toEqual([addButton()]);
    expect(within(panel()).queryByRole('list')).toBeNull();
    expect(within(panel()).queryByText(/\/ 30/)).toBeNull();
  });

  it('Given 2 件 / When 開く / Then 件数と行が並ぶ', () => {
    enterWith(stateOf('a', 'b'));
    expect(within(panel()).getByText('2 / 30')).toBeInTheDocument();
    expect(rowTitles()).toEqual(['a', 'b']);
    expect(row('a')).toHaveAttribute('aria-expanded', 'false');
  });
});

describe('足す', () => {
  it('Given 打った / When Enter / Then 送り、欄は空で、フォーカスは残る', () => {
    enterWith();
    addField().focus();
    type(addField(), 'a');
    enter(addField());
    expect(listSends()).toEqual([{ command: 'topic.list.add', titles: ['a'] }]);
    expect(addField().value).toBe('');
    expect(document.activeElement).toBe(addField());
  });

  it('Given 打った / When 「足す」を押す / Then 送り、フォーカスは欄へ戻る', () => {
    enterWith();
    type(addField(), 'a');
    addButton().focus();
    fireEvent.click(addButton());
    expect(listSends()).toHaveLength(1);
    expect(document.activeElement).toBe(addField());
  });

  it.each([
    ['変換の確定', { isComposing: true }],
    ['Safari の確定', { keyCode: 229 }],
  ])('Given %s の Enter / When 押す / Then 足さない', (_label, init) => {
    enterWith();
    type(addField(), 'にほん');
    enter(addField(), init);
    expect(listSends()).toEqual([]);
    expect(addField().value).toBe('にほん');
  });

  it('Given CRLF・タブ・箇条書きの貼り付け / When 足す / Then 1 行 1 件で送り、欄は行の数だけ広がる', () => {
    enterWith();
    type(addField(), '・いち\r\n1.\tに\r\n\r\n- さん');
    expect(Number(addField().getAttribute('rows'))).toBeGreaterThan(1);
    enter(addField());
    expect(listSends()).toEqual([{ command: 'topic.list.add', titles: ['いち', 'に', 'さん'] }]);
  });

  it('Given 重複と 201 字の行 / When 足す / Then 入る行だけを送り、残りは理由つきで欄に残る', () => {
    enterWith(stateOf('a'));
    const long = 'x'.repeat(201);
    type(addField(), `a\nb\n${long}`);
    enter(addField());
    expect(listSends()).toEqual([{ command: 'topic.list.add', titles: ['b'] }]);
    expect(addField().value).toBe(long);
    expect(within(panel()).getByText(`1${copy.LIST_LISTED_SUFFIX}`)).toBeInTheDocument();
    expect(within(panel()).getByText(/40 字までです/)).toBeInTheDocument();
  });

  it('Given 入る行が無い / When 足す / Then 送らず、次も送れる', () => {
    enterWith(stateOf('a'));
    type(addField(), 'a');
    enter(addField());
    expect(listSends()).toEqual([]);
    type(addField(), 'b');
    enter(addField());
    expect(listSends()).toHaveLength(1);
  });

  it('Given 返事を待つ間 / When Enter を 2 回 / Then 2 回目は送らず字が残り、受け取りの後は送れる', () => {
    enterWith();
    type(addField(), 'a');
    enter(addField());
    type(addField(), 'b');
    enter(addField());
    enter(addField());
    expect(listSends()).toHaveLength(1);
    expect(addField().value).toBe('b');
    expect(addButton()).toHaveAttribute('aria-disabled', 'true');
    topic(stateOf('a'));
    receipt();
    expect(status()).toBe(`1${copy.LIST_ADDED_SUFFIX}`);
    expect(addField().value).toBe('b');
    enter(addField());
    expect(listSends()).toHaveLength(2);
  });

  it('Given 受け取りで 1 行が足せなかった / When 届く / Then その行だけが欄の先頭へ戻り、理由が出る', () => {
    enterWith();
    type(addField(), 'a\nb');
    enter(addField());
    type(addField(), 'c');
    topic(stateOf('a'));
    receipt([{ title: 'b', reason: 'full' }]);
    expect(addField().value).toBe('b\nc');
    expect(within(panel()).getByText(/30 件までです/)).toBeInTheDocument();
  });

  it('Given 古いサーバーが拒む / When error が届く / Then 控えた行が全部戻り、失敗の文が出る', () => {
    enterWith();
    type(addField(), 'a\nb');
    enter(addField());
    type(addField(), 'c');
    deliver({ type: 'error', code: 'INVALID_COMMAND', message: 'コマンドの形式が不正です' });
    expect(addField().value).toBe('a\nb\nc');
    expect(screen.getByRole('alert')).toHaveTextContent('コマンドの形式が不正です');
  });

  it('Given 返事の前に切れた / When 入り直して一覧が届く / Then 一覧に無い行だけが戻る', () => {
    vi.useFakeTimers();
    enterWith();
    type(addField(), 'a\nb');
    enter(addField());
    act(() => latestSocket().drop());
    act(() => vi.advanceTimersByTime(30_000));
    act(() => latestSocket().open());
    deliver({ type: 'room.joined', code: 'R1', participantId: 'p1', resumeToken: 't1' });
    topic(stateOf('a'));
    expect(addField().value).toBe('b');
    enter(addField());
    expect(listSends().at(-1)).toEqual({ command: 'topic.list.add', titles: ['b'] });
  });

  it('Given 切れている / When 画面を見る / Then 足すは押せず、欄には書ける', () => {
    enterWith();
    type(addField(), 'a');
    act(() => latestSocket().drop());
    expect(addButton()).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(addButton());
    expect(listSends()).toEqual([]);
  });
});

describe('行の操作', () => {
  it('Given 2 件 / When 行を押す / Then 操作が出て、同時に開くのは 1 行だけ', () => {
    enterWith(stateOf('a', 'b'));
    openRow('a');
    expect(row('a')).toHaveAttribute('aria-expanded', 'true');
    openRow('b');
    expect(row('a')).toHaveAttribute('aria-expanded', 'false');
    expect(within(panel()).getAllByRole('group')).toHaveLength(1);
    openRow('b');
    expect(within(panel()).queryByRole('group')).toBeNull();
  });

  it('Given 中の行 / When 上へ・下へ・いちばん上へ / Then toIndex を付けて送る', () => {
    enterWith(stateOf('a', 'b', 'c'));
    openRow('b');
    fireEvent.click(act_('b', copy.LIST_UP_BUTTON));
    fireEvent.click(act_('b', copy.LIST_DOWN_BUTTON));
    fireEvent.click(act_('b', copy.LIST_TOP_BUTTON));
    expect(listSends()).toEqual([
      { command: 'topic.list.move', id: 't-2', toIndex: 0 },
      // 返事の前なので、行き先（0）から数える
      { command: 'topic.list.move', id: 't-2', toIndex: 1 },
      { command: 'topic.list.move', id: 't-2', toIndex: 0 },
    ]);
  });

  it('Given 端の行 / When 上へ・下へ / Then aria-disabled で、押しても送らない', () => {
    enterWith(stateOf('a', 'b'));
    openRow('a');
    for (const name of [copy.LIST_TOP_BUTTON, copy.LIST_UP_BUTTON]) {
      expect(act_('a', name)).toHaveAttribute('aria-disabled', 'true');
      expect(act_('a', name)).not.toBeDisabled();
      fireEvent.click(act_('a', name));
    }
    openRow('b');
    expect(act_('b', copy.LIST_DOWN_BUTTON)).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(act_('b', copy.LIST_DOWN_BUTTON));
    expect(listSends()).toEqual([]);
  });

  it.each([
    ['上へ', ['b', 'a', 'c'], copy.LIST_UP_BUTTON],
    ['下へ', ['a', 'c', 'b'], copy.LIST_DOWN_BUTTON],
  ])('Given %s を押した / When 並びが届く / Then 開いたまま動き、フォーカスも付いていく', (_label, order, name) => {
    enterWith(stateOf('a', 'b', 'c'));
    openRow('b');
    const button = act_('b', name);
    button.focus();
    fireEvent.click(button);
    const ids: Record<string, string> = { a: 't-1', b: 't-2', c: 't-3' };
    topic(stateItems(...order.map((t) => item(ids[t]!, t))));
    expect(rowTitles()).toEqual(order);
    expect(row('b')).toHaveAttribute('aria-expanded', 'true');
    expect(document.activeElement).toBe(act_('b', name));
    expect(status()).toBe(copy.LIST_MOVED_STATUS);
  });

  it('Given 途中の行 / When 消す / Then 送り、閉じて次の行へフォーカス', () => {
    enterWith(stateOf('a', 'b', 'c'));
    openRow('b');
    fireEvent.click(act_('b', copy.LIST_REMOVE_BUTTON));
    expect(listSends()).toEqual([{ command: 'topic.list.remove', id: 't-2' }]);
    expect(within(panel()).queryByRole('group')).toBeNull();
    expect(document.activeElement).toBe(row('c'));
    topic(stateItems(item('t-1', 'a'), item('t-3', 'c')));
    expect(document.activeElement).toBe(row('c'));
    expect(status()).toBe(`「b」${copy.LIST_REMOVED_SUFFIX}`);
  });

  it('Given 末尾の行と唯一の行 / When 消す / Then 前の行、無ければ足す欄へ', () => {
    enterWith(stateOf('a', 'b'));
    openRow('b');
    fireEvent.click(act_('b', copy.LIST_REMOVE_BUTTON));
    expect(document.activeElement).toBe(row('a'));
    topic(stateItems(item('t-1', 'a')));
    openRow('a');
    fireEvent.click(act_('a', copy.LIST_REMOVE_BUTTON));
    expect(document.activeElement).toBe(addField());
    topic(stateOf());
    // 最後の 1 件を消した後は「全部消す」を出さない
    expect(within(panel()).queryByRole('button', { name: copy.LIST_CLEAR_BUTTON })).toBeNull();
    expect(document.activeElement).toBe(addField());
  });

  it('Given フォーカスのある行をほかの人が消す / When 届く / Then フォーカスは body に落ちない', () => {
    enterWith(stateOf('a', 'b'));
    row('a').focus();
    topic(stateItems(item('t-2', 'b')));
    expect(document.activeElement).toBe(row('b'));
    topic(stateOf());
    expect(document.activeElement).toBe(addField());
  });

  it('Given 打っている / When ほかの人が並べ替える・足す / Then 欄と字とフォーカスは動かない', () => {
    enterWith(stateOf('a', 'b'));
    addField().focus();
    type(addField(), '書きかけ');
    topic(stateItems(item('t-2', 'b'), item('t-1', 'a')));
    expect(addField().value).toBe('書きかけ');
    expect(document.activeElement).toBe(addField());
  });

  it('Given 開いた行 / When 場に出す / Then raise を送り、場のお題になったら伝える', () => {
    enterWith(stateOf('a'));
    openRow('a');
    fireEvent.click(act_('a', copy.SET_BUTTON));
    expect(listSends()).toEqual([{ command: 'topic.list.raise', id: 't-1' }]);
    expect(status()).toBe('');
    topic({ ...stateOf('a'), topic: { title: 'a', body: '', source: 'manual' } });
    expect(status()).toBe(copy.LIST_RAISED_STATUS);
  });
});

describe('直す', () => {
  const editField = () => within(panel()).getByLabelText(copy.LIST_EDIT_LABEL) as HTMLTextAreaElement;
  function startEditing(title: string): void {
    openRow(title);
    fireEvent.click(act_(title, copy.LIST_EDIT_BUTTON));
  }

  it('Given 直す / When 押す / Then 欄にフォーカスし、今の題が入る', () => {
    enterWith(stateOf('a'));
    startEditing('a');
    expect(editField().value).toBe('a');
    expect(document.activeElement).toBe(editField());
  });

  it('Given 打った / When Enter / Then 送り、返事が来るまで欄は閉じない。届いたら閉じて「直す」へ戻る', () => {
    enterWith(stateOf('a'));
    startEditing('a');
    type(editField(), 'z');
    enter(editField());
    enter(editField());
    expect(listSends()).toEqual([{ command: 'topic.list.edit', id: 't-1', title: 'z', from: 'a' }]);
    expect(editField().value).toBe('z');
    topic(stateOf('z'));
    // 一覧の中身からは推し量らない。受け取りが届くまで閉じない
    expect(editField().value).toBe('z');
    edited('t-1');
    expect(within(panel()).queryByLabelText(copy.LIST_EDIT_LABEL)).toBeNull();
    expect(document.activeElement).toBe(act_('z', copy.LIST_EDIT_BUTTON));
    expect(status()).toBe(copy.LIST_SAVED_STATUS);
  });

  it('Given 変換の確定の Enter / When 押す / Then 保存しない', () => {
    enterWith(stateOf('a'));
    startEditing('a');
    type(editField(), 'z');
    enter(editField(), { isComposing: true });
    expect(listSends()).toEqual([]);
  });

  it('Given 打った / When Esc / Then 送らず閉じて「直す」へ戻る', () => {
    enterWith(stateOf('a'));
    startEditing('a');
    type(editField(), 'z');
    fireEvent.keyDown(editField(), { key: 'Escape' });
    expect(listSends()).toEqual([]);
    expect(row('a')).toBeInTheDocument();
    expect(document.activeElement).toBe(act_('a', copy.LIST_EDIT_BUTTON));
  });

  it('Given 重複する題 / When 保存 / Then 送らず理由を出し、打った字は残る', () => {
    enterWith(stateOf('a', 'b'));
    startEditing('a');
    type(editField(), 'b');
    fireEvent.click(within(panel()).getByRole('button', { name: copy.LIST_SAVE_BUTTON }));
    expect(listSends()).toEqual([]);
    expect(editField().value).toBe('b');
    expect(within(panel()).getByRole('alert')).toHaveTextContent('同じ話題');
  });

  it('Given サーバーが拒む / When 失敗が届く / Then 欄と字を残し、欄のそばに 1 度だけ理由を出す', () => {
    enterWith(stateOf('a'));
    startEditing('a');
    type(editField(), 'z');
    enter(editField());
    edited('t-1', 'duplicate');
    expect(editField().value).toBe('z');
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(within(panel()).getByRole('alert')).toHaveTextContent('同じ話題がもう一覧にあります。');
    enter(editField());
    expect(listSends()).toHaveLength(2);
  });

  it('Given 直している / When ほかの人が並べ替える / Then 同じ入力欄の要素・字・フォーカスが保たれる', () => {
    enterWith(stateOf('a', 'b', 'c'));
    startEditing('b');
    type(editField(), '打った字');
    const before = editField();
    topic(stateItems(item('t-2', 'b'), item('t-3', 'c'), item('t-1', 'a')));
    topic(stateItems(item('t-3', 'c'), item('t-1', 'a'), item('t-2', 'b')));
    expect(editField()).toBe(before);
    expect(editField().value).toBe('打った字');
    expect(document.activeElement).toBe(before);
  });

  it('Given 直している / When ほかの人が消す / Then 打った字は足す欄へ移り、消えたと伝える', () => {
    enterWith(stateOf('a', 'b'));
    type(addField(), '書きかけ');
    startEditing('a');
    type(editField(), '打った字');
    topic(stateItems(item('t-2', 'b')));
    expect(within(panel()).queryByLabelText(copy.LIST_EDIT_LABEL)).toBeNull();
    expect(addField().value).toBe('打った字\n書きかけ');
    expect(document.activeElement).toBe(addField());
    expect(status()).toBe(copy.LIST_GONE_STATUS);
  });
});

describe('全部消す', () => {
  it('Given 3 件 / When 全部消す / Then 件数つきで確かめてから送り、フォーカスは足す欄へ', () => {
    enterWith(stateOf('a', 'b', 'c'));
    fireEvent.click(within(panel()).getByRole('button', { name: copy.LIST_CLEAR_BUTTON }));
    expect(within(panel()).getByText(`3${copy.LIST_CLEAR_TEXT_SUFFIX}`)).toBeInTheDocument();
    expect(listSends()).toEqual([]);
    fireEvent.click(within(panel()).getByRole('button', { name: copy.LIST_CLEAR_BUTTON }));
    expect(listSends()).toEqual([{ command: 'topic.list.clear', ids: ['t-1', 't-2', 't-3'] }]);
    expect(document.activeElement).toBe(addField());
    topic(stateOf());
    expect(status()).toBe(`3${copy.LIST_CLEARED_SUFFIX}`);
  });
});

describe('持ち帰り', () => {
  const PUT = { name: '持ち帰りに入れる' };

  it('Given 一覧だけ / When 押す / Then 一覧の Markdown を topic の枠へ送る', () => {
    enterWith(stateOf('a', 'b'));
    fireEvent.click(within(panel()).getByRole('button', PUT));
    expect(latestSocket().sentJson().at(-1)).toEqual({ command: 'takeaway.put', slot: 'topic', markdown: '## お題\n\n1. a\n2. b' });
  });

  it('Given 場のお題と一覧 / When 画面を見る / Then 帯は札の側だけで、中身に一覧が入る', () => {
    enterWith({ ...stateOf('a'), topic: { title: 't', body: '', source: 'manual' } });
    expect(within(panel()).queryByRole('button', PUT)).toBeNull();
    fireEvent.click(screen.getByRole('button', PUT));
    expect(latestSocket().sentJson().at(-1)).toMatchObject({ markdown: '## お題\n\n### t\n\n### お題の一覧\n\n1. a' });
  });
});

describe('書く面と一覧の面', () => {
  it('Given 一覧が空 / When 開く / Then 「お題を書く」が出て、件数は出ない', () => {
    arrive();
    expect(writeTab()).toHaveAttribute('aria-selected', 'true');
    expect(listTab()).toHaveAccessibleName(copy.LIST_HEADING);
    expect(listTab().textContent).toBe(copy.LIST_HEADING);
    expect(screen.queryByRole('region', { name: copy.LIST_HEADING })).toBeNull();
    expect(screen.getByRole('region', { name: copy.WRITE_HEADING })).toBeInTheDocument();
  });

  it('Given 一覧が 3 件 / When 開く / Then 「お題の一覧」が出て、タブに件数が出る', () => {
    arrive(stateOf('a', 'b', 'c'));
    expect(listTab()).toHaveAttribute('aria-selected', 'true');
    expect(listTab()).toHaveAccessibleName('お題の一覧 3 件');
    expect(listTab()).toHaveTextContent('お題の一覧3');
    expect(screen.getByRole('region', { name: copy.LIST_HEADING })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: copy.WRITE_HEADING })).toBeNull();
  });

  it('Given 書いている / When ほかの人が足す / Then 面は切り替わらず、件数だけが変わり、字とフォーカスは動かない', () => {
    arrive();
    titleField().focus();
    type(titleField(), '書きかけ');
    topic(stateOf('a', 'b'));
    expect(writeTab()).toHaveAttribute('aria-selected', 'true');
    expect(listTab()).toHaveAccessibleName('お題の一覧 2 件');
    expect(titleField().value).toBe('書きかけ');
    expect(document.activeElement).toBe(titleField());
  });

  it('Given 一覧の面 / When ほかの人が全部消す / Then 面は切り替わらない', () => {
    arrive(stateOf('a'));
    topic(stateOf());
    expect(listTab()).toHaveAttribute('aria-selected', 'true');
  });

  it('Given 両方の面に書きかけ / When 行き来する / Then どちらの字も残る', () => {
    arrive();
    type(titleField(), 'お題の字');
    fireEvent.click(listTab());
    type(addField(), '話題の字');
    fireEvent.click(writeTab());
    expect(titleField().value).toBe('お題の字');
    fireEvent.click(listTab());
    expect(addField().value).toBe('話題の字');
  });

  it('Given 選んだタブ / When 矢印を押す / Then 隣の面へ移り、フォーカスも付いていく', () => {
    arrive();
    writeTab().focus();
    expect(writeTab()).toHaveAttribute('tabindex', '0');
    expect(listTab()).toHaveAttribute('tabindex', '-1');
    fireEvent.keyDown(writeTab(), { key: 'ArrowRight' });
    expect(listTab()).toHaveAttribute('aria-selected', 'true');
    expect(document.activeElement).toBe(listTab());
    fireEvent.keyDown(listTab(), { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(writeTab());
  });

  it('Given 一覧の面 / When 「下書きにコピー」 / Then 書く面へ移り、タイトルの欄にフォーカス', () => {
    arrive({ ...stateOf('a'), topic: { title: '場の題', body: '', source: 'manual' } });
    fireEvent.click(screen.getByRole('button', { name: copy.COPY_TO_DRAFT_BUTTON }));
    expect(writeTab()).toHaveAttribute('aria-selected', 'true');
    expect(titleField().value).toBe('場の題');
    expect(document.activeElement).toBe(titleField());
  });
});

describe('知らせの件数と、足せなかった行', () => {
  it('Given 3 行のうち 1 行が長い / When 受け取りが届く / Then 足せた数と、理由が先の行が出る', () => {
    enterWith(stateOf('a'));
    const long = 'x'.repeat(41);
    type(addField(), `${long}\nb\nc`);
    enter(addField());
    topic(stateOf('a', 'b', 'c'));
    receipt();
    // 足せた数は理由と同じ所に出す（下端の帯に出すと、理由の上に重なる）
    const meta = panel().querySelector<HTMLElement>('.topic-list-meta [role="status"]')!;
    expect(within(meta).getByText(`2${copy.LIST_ADDED_SUFFIX}`)).toBeInTheDocument();
    expect(status()).toBe('');
    // 欄を空にすれば、理由と一緒に下りる
    type(addField(), '');
    expect(within(panel()).queryByText(`2${copy.LIST_ADDED_SUFFIX}`)).toBeNull();
    type(addField(), long);
    enter(addField());
    const line = panel().querySelector('.topic-list-rejected')!;
    expect([...line.children].map((e) => e.textContent)).toEqual(['話題は 40 字までです。短くしてください。', long]);
  });

  it('Given もうある行を混ぜて足した / When 受け取りが届く / Then 足せた数は「もう一覧にあります」と同じ所に出し、下端の帯には出さない', () => {
    enterWith(stateOf('a'));
    type(addField(), 'a\nb');
    enter(addField());
    topic(stateOf('a', 'b'));
    receipt();
    const meta = panel().querySelector<HTMLElement>('.topic-list-meta [role="status"]')!;
    expect(within(meta).getByText(`1${copy.LIST_ADDED_SUFFIX}`)).toBeInTheDocument();
    expect(status()).toBe('');
  });

  /** 一部が入り、件数が理由の所に出ている */
  const addSomeOfThem = (): void => {
    enterWith(stateOf('a'));
    type(addField(), `${'x'.repeat(41)}\nb`);
    enter(addField());
    topic(stateOf('a', 'b'));
    receipt();
    expect(within(panel()).getByText(`1${copy.LIST_ADDED_SUFFIX}`)).toBeInTheDocument();
  };

  it.each([
    ['全部長い', ['', 'y'.repeat(41)]],
    ['全部もう一覧にある', ['', 'a']],
    ['理由が出たままもう一度 Enter', []],
  ] as const)('Given 一部が入った後 / When 次の足し方が%s / Then 前の件数は出さない', (_what, inputs) => {
    addSomeOfThem();
    for (const value of inputs) type(addField(), value);
    enter(addField());
    expect(within(panel()).queryByText(`1${copy.LIST_ADDED_SUFFIX}`)).toBeNull();
  });

  const bottomBar = (): HTMLElement => panel().querySelector<HTMLElement>('.topic-list-bar')!;
  const besideTexts = (): string => panel().querySelector('.topic-list-meta')?.textContent ?? '';
  /** a を消して、「元に戻す」の帯を出す */
  const removeA = (): void => {
    openRow('a');
    fireEvent.click(act_('a', copy.LIST_REMOVE_BUTTON));
    topic(stateItems(item('t-2', 'b')));
  };
  const long = 'x'.repeat(41);

  it('Given 下端の帯に「足しました」 / When 入らない行だけを足す / Then 帯は下ろす（理由の上に重ねない）', () => {
    enterWith();
    type(addField(), 'a');
    enter(addField());
    topic(stateOf('a'));
    receipt();
    expect(status()).toBe(`1${copy.LIST_ADDED_SUFFIX}`);
    type(addField(), long);
    enter(addField());
    expect(status()).toBe('');
  });

  it('Given 「元に戻す」の帯が先 / When 後から理由が出る / Then 帯は末尾へ移り、理由が消えたら下端へ戻る', () => {
    enterWith(stateOf('a', 'b'));
    removeA();
    expect(bottomBar()).not.toHaveAttribute('data-inline');
    type(addField(), long);
    enter(addField());
    expect(bottomBar()).toHaveAttribute('data-inline');
    type(addField(), '');
    expect(bottomBar()).not.toHaveAttribute('data-inline');
  });

  it('Given 足した返事の前に消した / When サーバーが断って理由が出る / Then 先に出た帯は末尾へ移る', () => {
    enterWith(stateOf('a', 'b'));
    type(addField(), 'c');
    enter(addField());
    removeA();
    receipt([{ title: 'c', reason: 'full' }]);
    expect(bottomBar()).toHaveAttribute('data-inline');
  });

  it.each([
    ['長い行の理由', long],
    ['もう一覧にある', 'b'],
  ])('Given %sが残っている / When 消す / Then 後から出た帯は下端に留める', (_what, line) => {
    enterWith(stateOf('a', 'b'));
    type(addField(), line);
    enter(addField());
    removeA();
    expect(within(bottomBar()).getByRole('button', { name: copy.LIST_UNDO_BUTTON })).toBeInTheDocument();
    expect(bottomBar()).not.toHaveAttribute('data-inline');
  });

  it.each([
    ['消す', () => { openRow('a'); fireEvent.click(act_('a', copy.LIST_REMOVE_BUTTON)); }],
    ['動かす', () => { openRow('b'); fireEvent.click(act_('b', copy.LIST_UP_BUTTON)); }],
    ['場に出す', () => { openRow('a'); fireEvent.click(act_('a', copy.SET_BUTTON)); }],
    ['保存', () => {
      openRow('a');
      fireEvent.click(act_('a', copy.LIST_EDIT_BUTTON));
      type(within(panel()).getByLabelText(copy.LIST_EDIT_LABEL), 'z');
      fireEvent.click(within(panel()).getByRole('button', { name: copy.LIST_SAVE_BUTTON }));
    }],
    ['全部消す', () => {
      fireEvent.click(within(panel()).getByRole('button', { name: copy.LIST_CLEAR_BUTTON }));
      fireEvent.click(within(panel()).getByRole('button', { name: copy.LIST_CLEAR_BUTTON }));
    }],
  ])('Given 件数と理由が出ている / When %s / Then 件数は下ろし、欄に残した行の理由は残す', (_what, operate) => {
    enterWith(stateOf('a'));
    type(addField(), `${long}\na\nb`);
    enter(addField());
    topic(stateOf('a', 'b'));
    receipt();
    expect(besideTexts()).toContain(`1${copy.LIST_ADDED_SUFFIX}`);
    expect(besideTexts()).toContain(`1${copy.LIST_LISTED_SUFFIX}`);
    operate();
    expect(besideTexts()).not.toContain(`1${copy.LIST_ADDED_SUFFIX}`);
    expect(besideTexts()).not.toContain(`1${copy.LIST_LISTED_SUFFIX}`);
    expect(besideTexts()).toContain(copy.LIST_REJECTED_HEADING);
  });

  it('Given 理由が残っている / When 消して「元に戻す」 / Then 理由は残り、戻ったことは下端の帯で伝える', () => {
    enterWith(stateOf('a', 'b'));
    type(addField(), long);
    enter(addField());
    removeA();
    fireEvent.click(within(bottomBar()).getByRole('button', { name: copy.LIST_UNDO_BUTTON }));
    topic(stateOf('a', 'b'));
    receipt();
    expect(besideTexts()).toContain(copy.LIST_REJECTED_HEADING);
    expect(status()).toBe(copy.LIST_UNDONE_STATUS);
    expect(bottomBar()).not.toHaveAttribute('data-inline');
  });

  it('Given 返事の前に欄を空にした / When 返事が届く / Then 足せた件数は下端の帯に出す', () => {
    enterWith();
    type(addField(), `${long}\nb`);
    enter(addField());
    type(addField(), '');
    topic(stateOf('b'));
    receipt();
    expect(status()).toBe(`1${copy.LIST_ADDED_SUFFIX}`);
  });

  it('Given 件数と理由 / When 件数が後から入る / Then 件数は別の status で伝え、理由の status は読み直させない', () => {
    addSomeOfThem();
    const added = within(panel()).getByText(`1${copy.LIST_ADDED_SUFFIX}`).closest('[role="status"]')!;
    expect(added).not.toHaveTextContent(copy.LIST_REJECTED_HEADING);
    expect(panel().querySelector('.topic-list-status')).toHaveTextContent(copy.LIST_REJECTED_HEADING);
  });

  it('Given 送った行が全部拒まれた / When 受け取りが届く / Then 足した知らせは出ない', () => {
    enterWith();
    type(addField(), 'a');
    enter(addField());
    receipt([{ title: 'a', reason: 'full' }]);
    expect(status()).not.toContain(copy.LIST_ADDED_SUFFIX);
  });
});

describe('直す欄', () => {
  it('Given 直す欄 / When 改行を含む字を貼る・Shift+Enter / Then 改行は持たず、保存しない', () => {
    enterWith(stateOf('a'));
    openRow('a');
    fireEvent.click(act_('a', copy.LIST_EDIT_BUTTON));
    const field = within(panel()).getByLabelText(copy.LIST_EDIT_LABEL);
    expect(field.tagName).toBe('TEXTAREA');
    type(field, 'x\ny');
    expect((field as HTMLTextAreaElement).value).toBe('x y');
    enter(field, { shiftKey: true });
    expect(listSends()).toEqual([]);
  });
});

describe('触っている所を動かさない', () => {
  /**
   * 位置を DOM から決める（jsdom は配置を持たない）。行は並びの何番目かで 50 ずつ下がり、
   * 場のお題の見出しが出ると、札の分だけ一覧の全部が下がる。
   */
  function stubRects(base = 100): { scrollBy: ReturnType<typeof vi.fn> } {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const li = this.closest('li');
      const at = li === null ? 0 : [...li.parentElement!.children].indexOf(li);
      const top = base + at * 50 + (document.querySelector('.topic-current h3') === null ? 0 : 80);
      return { top, bottom: top + 44, height: 44 } as DOMRect;
    });
    const scrollBy = vi.fn();
    vi.stubGlobal('scrollBy', scrollBy);
    return { scrollBy };
  }
  afterEach(() => vi.restoreAllMocks());
  const moved = () => stateItems(item('t-1', 'a'), item('t-3', 'c'), item('t-2', 'b'));
  const raised = () => ({ ...stateOf('a', 'b', 'c'), topic: { title: 'a', body: '', source: 'manual' } });

  it('Given 自分の「下へ」 / When 並びが届く / Then 動いた分だけスクロールする', () => {
    const { scrollBy } = stubRects();
    enterWith(stateOf('a', 'b', 'c'));
    openRow('b');
    fireEvent.click(act_('b', copy.LIST_DOWN_BUTTON));
    topic(moved());
    expect(scrollBy.mock.calls).toEqual([[0, 50]]);
  });

  it('Given 返事の前にほかの操作が届いた / When その後に自分の移動が届く / Then 自分の分だけスクロールする', () => {
    const { scrollBy } = stubRects();
    enterWith(stateOf('a', 'b', 'c'));
    openRow('b');
    fireEvent.click(act_('b', copy.LIST_DOWN_BUTTON));
    topic(stateOf('a', 'b', 'c', 'd'));
    expect(scrollBy).not.toHaveBeenCalled();
    topic(moved());
    expect(scrollBy.mock.calls).toEqual([[0, 50]]);
  });

  it('Given 足す欄に書いている / When ほかの人が場に出す / Then 欄の画面の位置が変わらないように送る', () => {
    const { scrollBy } = stubRects();
    enterWith(stateOf('a', 'b', 'c'));
    addField().focus();
    topic(raised());
    expect(scrollBy.mock.calls).toEqual([[0, 80]]);
  });

  it('Given 行を開いている / When ほかの人が並べ替える / Then 開いた行の位置を保つ', () => {
    const { scrollBy } = stubRects();
    enterWith(stateOf('a', 'b', 'c'));
    openRow('b');
    topic(moved());
    expect(scrollBy.mock.calls).toEqual([[0, 50]]);
  });

  it('Given 何も触っていない / When ほかの人が場に出す・並べ替える / Then 送らない', () => {
    const { scrollBy } = stubRects();
    enterWith(stateOf('a', 'b', 'c'));
    topic(raised());
    topic(moved());
    expect(scrollBy).not.toHaveBeenCalled();
  });

  it('Given 触っている欄が画面の外 / When ほかの人が場に出す / Then 送らない', () => {
    const { scrollBy } = stubRects(5000);
    enterWith(stateOf('a', 'b', 'c'));
    addField().focus();
    topic(raised());
    expect(scrollBy).not.toHaveBeenCalled();
  });

  /** requestAnimationFrame を手で進める */
  function frames(): () => void {
    const queue:(FrameRequestCallback | null)[] = [];
    vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => queue.push(run));
    vi.stubGlobal('cancelAnimationFrame', (handle: number) => {
      queue[handle - 1] = null;
    });
    let done = 0;
    return () => {
      const now = queue.slice(done);
      done = queue.length;
      now.forEach((run) => run?.(0));
    };
  }
  const anchoring = () => document.documentElement.style.getPropertyValue('overflow-anchor');

  it('Given 基準が画面の中 / When 一覧が変わる / Then その描画だけブラウザのアンカーを切り、2 回描いた後に戻す', () => {
    stubRects();
    const frame = frames();
    enterWith(stateOf('a', 'b', 'c'));
    openRow('b');
    expect(anchoring()).toBe('');
    topic(moved());
    expect(anchoring()).toBe('none');
    frame();
    expect(anchoring()).toBe('none');
    frame();
    expect(anchoring()).toBe('');
  });

  it('Given 基準が画面の外 / When 一覧が変わる / Then アンカーを切らず、ブラウザに任せる', () => {
    stubRects(5000);
    frames();
    enterWith(stateOf('a', 'b', 'c'));
    addField().focus();
    topic(raised());
    expect(anchoring()).toBe('');
  });

  it('Given アンカーを切った直後 / When 画面を外す / Then 戻す', () => {
    stubRects();
    frames();
    enterWith(stateOf('a', 'b', 'c'));
    openRow('b');
    topic(moved());
    cleanup();
    expect(anchoring()).toBe('');
  });
});

describe('返事より速く続けて押す', () => {
  const toIndexes = () => listSends().map((m) => m['toIndex']);

  it('Given 「下へ」を 2 回 / When 返事の前 / Then 押した回数だけ先の位置を送る', () => {
    enterWith(stateOf('a', 'b', 'c'));
    openRow('a');
    fireEvent.click(act_('a', copy.LIST_DOWN_BUTTON));
    fireEvent.click(act_('a', copy.LIST_DOWN_BUTTON));
    expect(toIndexes()).toEqual([1, 2]);
    expect(act_('a', copy.LIST_DOWN_BUTTON)).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(act_('a', copy.LIST_DOWN_BUTTON));
    expect(toIndexes()).toEqual([1, 2]);
  });

  it('Given 「上へ」を押してすぐ「下へ」 / When 返事の前 / Then 元の位置へ戻す', () => {
    enterWith(stateOf('a', 'b', 'c'));
    openRow('c');
    fireEvent.click(act_('c', copy.LIST_UP_BUTTON));
    fireEvent.click(act_('c', copy.LIST_UP_BUTTON));
    fireEvent.click(act_('c', copy.LIST_DOWN_BUTTON));
    expect(toIndexes()).toEqual([1, 0, 1]);
  });

  it('Given 返事が届いた / When もう一度押す / Then 届いた位置から数える', () => {
    enterWith(stateOf('a', 'b', 'c'));
    openRow('a');
    fireEvent.click(act_('a', copy.LIST_DOWN_BUTTON));
    topic(stateItems(item('t-2', 'b'), item('t-1', 'a'), item('t-3', 'c')));
    topic(stateItems(item('t-1', 'a'), item('t-2', 'b'), item('t-3', 'c')));
    fireEvent.click(act_('a', copy.LIST_DOWN_BUTTON));
    expect(toIndexes()).toEqual([1, 1]);
  });

  it('Given 移動が失敗した / When もう一度押す / Then いまの位置から数える', () => {
    enterWith(stateOf('a', 'b', 'c'));
    openRow('a');
    fireEvent.click(act_('a', copy.LIST_DOWN_BUTTON));
    deliver({ type: 'error', code: 'INTERNAL_ERROR', message: 'x' });
    fireEvent.click(act_('a', copy.LIST_DOWN_BUTTON));
    expect(toIndexes()).toEqual([1, 1]);
  });
});

describe('場に出した印', () => {
  const marked = () => within(panel()).getAllByRole('listitem').map((li) => li.querySelector('.topic-list-mark')?.textContent ?? '');

  it('Given 場に出ている話題と、前に出した話題 / When 開く / Then 字で印が出て、読み上げの名前にも入る', () => {
    enterWith({ ...stateItems(item('t-1', 'a', true), item('t-2', 'b', true), item('t-3', 'c')), topic: { title: 'b', body: '', source: 'manual' } });
    expect(marked()).toEqual([copy.LIST_RAISED_MARK, copy.LIST_STAGE_MARK, '']);
    expect(within(panel()).getByRole('button', { name: new RegExp(`^b.*${copy.LIST_STAGE_MARK}`) })).toBeInTheDocument();
    expect(within(panel()).getByRole('button', { name: new RegExp(`^a.*${copy.LIST_RAISED_MARK}`) })).toBeInTheDocument();
  });

  it('Given 場から下げた / When 届く / Then 「場に出ています」は「出した」に変わる', () => {
    enterWith({ ...stateItems(item('t-1', 'a', true)), topic: { title: 'a', body: '', source: 'manual' } });
    topic(stateItems(item('t-1', 'a', true)));
    expect(marked()).toEqual([copy.LIST_RAISED_MARK]);
  });
});

/** 投票の順を戻すと、行に票数が付く（#423） */
describe('行の票数', () => {
  const voted = (id: string, title: string, votes: number | null, raised = false) => ({ ...item(id, title, raised), votes });
  const shown = () => within(panel()).getAllByRole('listitem').map((li) => li.querySelector('.topic-list-votes')?.textContent ?? '');

  it('Given 票数のある話題と無い話題 / When 開く / Then 0 票も出し、無いものは何も出さない', () => {
    enterWith(stateItems(voted('t-1', 'a', 5), voted('t-2', 'b', 0), voted('t-3', 'c', null)));
    expect(shown()).toEqual([`、${copy.listVotes(5)}`, `、${copy.listVotes(0)}`, '']);
  });

  it('Given 5 票の話題 / When 読み上げの名前を見る / Then 「題、5 票」と読まれる（区切りは目に見せない）', () => {
    enterWith(stateItems(voted('t-1', 'a', 5)));
    expect(within(panel()).getByRole('button', { name: 'a、5 票' })).toBeInTheDocument();
    expect(panel().querySelector('.topic-list-votes .ui-visually-hidden')).toHaveTextContent('、');
  });

  it('Given 票数と「出した」が並ぶ / When 開く / Then 票数は行の中の開く印の手前、印は縁の置き場。名前は「題、5 票出した」の順', () => {
    enterWith(stateItems(voted('t-1', 'a', 5, true)));
    const row = panel().querySelector('.topic-list-row')!;
    expect([...row.children].map((c) => c.className)).toEqual([
      'topic-list-number',
      'topic-list-title',
      'topic-list-votes',
      'topic-list-badges',
      'topic-list-chevron',
    ]);
    expect(row.querySelector('.topic-list-badges')!.querySelector('.topic-list-votes')).toBeNull();
    expect(within(panel()).getByRole('button', { name: new RegExp(`^a、5 票\\s*${copy.LIST_RAISED_MARK}`) })).toBeInTheDocument();
  });

  it('Given どれか 1 件に票数がある / When 開く / Then 無い行も同じ置き場を持ち、題の幅と数字の位置がそろう', () => {
    enterWith(stateItems(voted('t-1', 'a', 5), voted('t-2', 'b', null)));
    expect(panel().querySelectorAll('.topic-list-votes')).toHaveLength(2);
  });

  it('Given どの話題にも票数が無い / When 開く / Then 置き場を作らない（題の幅を削らない）', () => {
    enterWith(stateOf('a', 'b'));
    expect(panel().querySelector('.topic-list-votes')).toBeNull();
  });

  it('Given 票数も印も無い話題 / When 開く / Then 置き場を作らない', () => {
    enterWith(stateOf('a'));
    expect(panel().querySelector('.topic-list-badges')).toBeNull();
  });
});

describe('直しは話題ごと', () => {
  const fields = () => within(panel()).queryAllByLabelText(copy.LIST_EDIT_LABEL) as HTMLTextAreaElement[];
  const saves = () => within(panel()).getAllByRole('button', { name: copy.LIST_SAVE_BUTTON });
  const cancels = () => within(panel()).getAllByRole('button', { name: copy.LIST_CANCEL_BUTTON });
  function editing(title: string, draft: string): void {
    openRow(title);
    fireEvent.click(act_(title, copy.LIST_EDIT_BUTTON));
    type(fields().find((f) => f.value === title)!, draft);
  }

  it('Given 直しかけ / When 別の行を開き、別の話題も直し始める / Then どちらの欄も字も残る', () => {
    enterWith(stateOf('a', 'b', 'c'));
    editing('a', '打った字');
    openRow('c');
    editing('b', 'もう 1 つ');
    expect(fields().map((f) => f.value)).toEqual(['打った字', 'もう 1 つ']);
  });

  it('Given 2 つ直している / When 片方を保存して返事を待つ / Then 閉じる操作と、ほかの行の保存は効かない', () => {
    enterWith(stateOf('a', 'b'));
    editing('a', 'z');
    editing('b', 'y');
    enter(fields()[0]!);
    expect(cancels()[0]).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(cancels()[0]!);
    fireEvent.keyDown(fields()[0]!, { key: 'Escape' });
    expect(saves()[1]).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(saves()[1]!);
    enter(fields()[1]!);
    expect(fields().map((f) => f.value)).toEqual(['z', 'y']);
    expect(listSends()).toHaveLength(1);
    topic(stateOf('z', 'b'));
    edited('t-1');
    expect(saves()[0]).toHaveAttribute('aria-disabled', 'false');
  });

  it('Given 返事の前に別の行を開いた / When 拒まれる / Then 理由は直していた欄に出る', () => {
    enterWith(stateOf('a', 'b'));
    editing('a', 'z');
    enter(fields()[0]!);
    openRow('b');
    edited('t-1', 'duplicate');
    expect(within(panel()).getByRole('alert')).toHaveTextContent('同じ話題');
    expect(fields()[0]!.value).toBe('z');
  });

  it('Given ほかの人が先に直した / When 保存 / Then 今の題を見せ、打った字を残し、もう一度の保存で上書きする', () => {
    enterWith(stateOf('a'));
    editing('a', '後');
    enter(fields()[0]!);
    topic(stateOf('先'));
    edited('t-1', 'changed');
    expect(fields()[0]!.value).toBe('後');
    expect(within(panel()).getByRole('alert')).toHaveTextContent('ほかの人が直しました');
    expect(within(panel()).getByRole('alert')).toHaveTextContent('先');
    enter(fields()[0]!);
    expect(listSends().at(-1)).toEqual({ command: 'topic.list.edit', id: 't-1', title: '後', from: '先' });
  });

  it('Given 打たずに保存 / When ほかの人が先に直していた / Then 送らず閉じる', () => {
    enterWith(stateOf('a'));
    editing('a', 'a');
    topic(stateOf('先'));
    enter(fields()[0]!);
    expect(listSends()).toEqual([]);
    expect(fields()).toEqual([]);
  });

  it('Given 返事を待つ間に打ち足した / When 直せた / Then 欄を閉じず字を残し、次は送った題から直す', () => {
    enterWith(stateOf('a'));
    editing('a', 'z');
    enter(fields()[0]!);
    type(fields()[0]!, 'z と続き');
    topic(stateOf('z'));
    edited('t-1');
    expect(fields()[0]!.value).toBe('z と続き');
    enter(fields()[0]!);
    expect(listSends().at(-1)).toEqual({ command: 'topic.list.edit', id: 't-1', title: 'z と続き', from: 'z' });
  });

  it('Given 自分の直しと、ほかの人の直しが同じ描画に入る / When 受け取りも届く / Then 保存は固まらない', () => {
    enterWith(stateOf('a'));
    editing('a', 'z');
    enter(fields()[0]!);
    act(() => {
      latestSocket().deliver({ type: 'topic', state: stateOf('z') });
      latestSocket().deliver({ type: 'topic.list.receipt', op: 'edit', id: 't-1', reason: null });
      latestSocket().deliver({ type: 'topic', state: stateOf('y') });
    });
    expect(fields()).toEqual([]);
  });

  it.each([
    ['失敗が届く', () => deliver({ type: 'error', code: 'INTERNAL_ERROR', message: 'x' })],
    ['入り直す', () => {
      act(() => latestSocket().drop());
      act(() => vi.advanceTimersByTime(30_000));
      act(() => latestSocket().open());
      deliver({ type: 'room.joined', code: 'R1', participantId: 'p1', resumeToken: 't1' });
      topic(stateOf('a'));
    }],
  ])('Given 返事を待つ / When %s / Then 待ちが解けて、もう一度送れる', (_label, happen) => {
    vi.useFakeTimers();
    enterWith(stateOf('a'));
    editing('a', 'z');
    enter(fields()[0]!);
    happen();
    expect(cancels()[0]).toHaveAttribute('aria-disabled', 'false');
    enter(fields()[0]!);
    expect(listSends().at(-1)).toMatchObject({ command: 'topic.list.edit', title: 'z' });
  });

  it('Given 返事を待つ間に切れた / When 画面を見る / Then やめられる', () => {
    enterWith(stateOf('a'));
    editing('a', 'z');
    enter(fields()[0]!);
    act(() => latestSocket().drop());
    fireEvent.click(cancels()[0]!);
    expect(fields()).toEqual([]);
  });

  it('Given 2 つ直している / When ほかの人が両方消す / Then 打った字は両方とも足す欄へ移る', () => {
    enterWith(stateOf('a', 'b'));
    editing('a', '字 1');
    editing('b', '字 2');
    topic(stateOf());
    expect(fields()).toEqual([]);
    expect(addField().value).toBe('字 1\n字 2');
  });
});

describe('消しても戻せる', () => {
  const undo = () => within(bar()).queryByRole('button', { name: copy.LIST_UNDO_BUTTON });
  function removed(): void {
    enterWith(stateOf('a', 'b', 'c'));
    openRow('b');
    fireEvent.click(act_('b', copy.LIST_REMOVE_BUTTON));
    topic(stateItems(item('t-1', 'a'), item('t-3', 'c')));
  }
  function clearAll(): void {
    enterWith(stateOf('a', 'b', 'c'));
    fireEvent.click(within(panel()).getByRole('button', { name: copy.LIST_CLEAR_BUTTON }));
    fireEvent.click(within(panel()).getByRole('button', { name: copy.LIST_CLEAR_BUTTON }));
    topic(stateOf());
  }

  it('Given 消した / When 「元に戻す」 / Then 同じ位置へ足し直し、戻ったと伝える', () => {
    removed();
    fireEvent.click(undo()!);
    expect(listSends().at(-1)).toEqual({ command: 'topic.list.add', titles: ['b'], atIndex: 1 });
    expect(undo()).toBeNull();
    expect(document.activeElement).toBe(row('c'));
    topic(stateItems(item('t-1', 'a'), item('t-9', 'b'), item('t-3', 'c')));
    receipt();
    expect(status()).toBe(copy.LIST_UNDONE_STATUS);
  });

  it('Given 全部消した / When 「元に戻す」 / Then 全部を順のまま足し直す', () => {
    clearAll();
    expect(status()).toBe(`3${copy.LIST_CLEARED_SUFFIX}`);
    fireEvent.click(undo()!);
    expect(listSends().at(-1)).toEqual({ command: 'topic.list.add', titles: ['a', 'b', 'c'], atIndex: 0 });
  });

  it('Given 戻すのを断られた / When 受け取りが届く / Then 欄へ戻して理由を出す', () => {
    removed();
    fireEvent.click(undo()!);
    receipt([{ title: 'b', reason: 'full' }]);
    expect(addField().value).toBe('b');
    expect(within(panel()).getByText(/30 件までです/)).toBeInTheDocument();
    expect(status()).not.toBe(copy.LIST_UNDONE_STATUS);
  });

  it('Given ほかの人が消した / When 届く / Then 「元に戻す」は出ない', () => {
    enterWith(stateOf('a', 'b'));
    topic(stateOf('a'));
    expect(undo()).toBeNull();
    expect(status()).toBe('');
  });

  it('Given 「元に戻す」が出ている / When 自分の次の操作 / Then 下ろす', () => {
    removed();
    openRow('c');
    expect(undo()).not.toBeNull();
    fireEvent.click(act_('c', copy.LIST_UP_BUTTON));
    expect(undo()).toBeNull();
  });

  it('Given 足した返事を待つ / When 「元に戻す」 / Then 送らない', () => {
    removed();
    type(addField(), 'x');
    enter(addField());
    removedAgain();
    function removedAgain(): void {
      openRow('a');
      fireEvent.click(act_('a', copy.LIST_REMOVE_BUTTON));
      topic(stateItems(item('t-3', 'c')));
    }
    expect(undo()).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(undo()!);
    expect(listSends().filter((m) => 'atIndex' in m)).toEqual([]);
  });

  it('Given 直している最中に自分が全部消した / When 届く / Then 「元に戻す」を残し、打った字は足す欄へ', () => {
    enterWith(stateOf('a', 'b'));
    openRow('a');
    fireEvent.click(act_('a', copy.LIST_EDIT_BUTTON));
    type(within(panel()).getByLabelText(copy.LIST_EDIT_LABEL), '打った字');
    fireEvent.click(within(panel()).getByRole('button', { name: copy.LIST_CLEAR_BUTTON }));
    fireEvent.click(within(panel()).getByRole('button', { name: copy.LIST_CLEAR_BUTTON }));
    topic(stateOf());
    expect(undo()).not.toBeNull();
    expect(addField().value).toBe('打った字');
  });
});

describe('下端の帯', () => {
  it('Given 場に出した / When 数秒たつ / Then 知らせは消える。「元に戻す」のある帯は消えない', () => {
    vi.useFakeTimers();
    enterWith(stateOf('a', 'b'));
    openRow('a');
    fireEvent.click(act_('a', copy.SET_BUTTON));
    topic({ ...stateOf('a', 'b'), topic: { title: 'a', body: '', source: 'manual' } });
    expect(status()).toBe(copy.LIST_RAISED_STATUS);
    act(() => vi.advanceTimersByTime(8_000));
    expect(status()).toBe('');
    openRow('b');
    fireEvent.click(act_('b', copy.LIST_REMOVE_BUTTON));
    topic(stateOf('a'));
    act(() => vi.advanceTimersByTime(60_000));
    expect(status()).toContain(copy.LIST_REMOVED_SUFFIX);
  });

  it('Given 「元に戻す」のある帯 / When 閉じる / Then 帯が消え、フォーカスは行へ', () => {
    enterWith(stateOf('a', 'b'));
    openRow('a');
    fireEvent.click(act_('a', copy.LIST_REMOVE_BUTTON));
    topic(stateItems(item('t-2', 'b')));
    const close = within(bar()).getByRole('button', { name: copy.CLOSE });
    close.focus();
    fireEvent.click(close);
    expect(status()).toBe('');
    expect(document.activeElement).toBe(row('b'));
  });

  it('Given 切れて届かなかった「消す」 / When 入り直した後にほかの人が消す / Then 「消しました」と言わない', () => {
    vi.useFakeTimers();
    enterWith(stateOf('a', 'b'));
    openRow('a');
    fireEvent.click(act_('a', copy.LIST_REMOVE_BUTTON));
    act(() => latestSocket().drop());
    act(() => vi.advanceTimersByTime(30_000));
    act(() => latestSocket().open());
    deliver({ type: 'room.joined', code: 'R1', participantId: 'p1', resumeToken: 't1' });
    topic(stateOf('a', 'b'));
    topic(stateItems(item('t-2', 'b')));
    expect(status()).toBe('');
  });
});

describe('直している話題を消された時の知らせ', () => {
  const editing = (title: string, draft?: string): void => {
    openRow(title);
    fireEvent.click(act_(title, copy.LIST_EDIT_BUTTON));
    if (draft !== undefined) type(within(panel()).getByLabelText(copy.LIST_EDIT_LABEL), draft);
  };
  const clearAll = (): void => {
    fireEvent.click(within(panel()).getByRole('button', { name: copy.LIST_CLEAR_BUTTON }));
    fireEvent.click(within(panel()).getByRole('button', { name: copy.LIST_CLEAR_BUTTON }));
  };

  it('Given 前の「元に戻す」が残る / When 直している話題をほかの人が消す / Then 消えたと伝える', () => {
    enterWith(stateOf('a', 'b', 'c'));
    openRow('c');
    fireEvent.click(act_('c', copy.LIST_REMOVE_BUTTON));
    topic(stateOf('a', 'b'));
    editing('a', '打った字');
    topic(stateItems(item('t-2', 'b')));
    expect(addField().value).toBe('打った字');
    expect(status()).toBe(copy.LIST_GONE_STATUS);
  });

  it('Given 前の「全部消す」の帯が残る / When 後で足された話題を直していて消される / Then 消えたと伝える', () => {
    enterWith(stateOf('a'));
    clearAll();
    topic(stateOf());
    topic(stateItems(item('t-7', 'z')));
    editing('z', '打った字');
    topic(stateOf());
    expect(status()).toBe(copy.LIST_GONE_STATUS);
  });

  it('Given 打っていない直す欄 / When ほかの人が消す / Then 足す欄へ入れず、消えたことだけを伝える', () => {
    enterWith(stateOf('a', 'b'));
    editing('a');
    topic(stateItems(item('t-2', 'b')));
    expect(addField().value).toBe('');
    expect(status()).toBe(copy.LIST_GONE_ONLY_STATUS);
  });

  it('Given 打っていない直す欄 / When 自分で全部消す / Then 足す欄は空で、「元に戻す」が残る', () => {
    enterWith(stateOf('a', 'b'));
    editing('a');
    clearAll();
    topic(stateOf());
    expect(addField().value).toBe('');
    expect(status()).toBe(`2${copy.LIST_CLEARED_SUFFIX}`);
  });
});

describe('場に出ている行の「場に出す」', () => {
  it('Given 場に出ている話題の行 / When 押す / Then 送らず、フォーカスは残る', () => {
    enterWith({ ...stateOf('a', 'b'), topic: { title: 'a', body: '本文', source: 'manual' } });
    // 行の名前には印の字も入る
    fireEvent.click(within(panel()).getByRole('button', { name: new RegExp(`^a.*${copy.LIST_STAGE_MARK}`) }));
    const set = act_('a', copy.SET_BUTTON);
    set.focus();
    expect(set).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(set);
    expect(listSends()).toEqual([]);
    expect(document.activeElement).toBe(set);
  });
});

describe('消した後のフォーカス', () => {
  afterEach(() => vi.restoreAllMocks());

  it.each([
    ['次の行がある', ['a', 'b'], 'a'],
    ['唯一の行', ['a'], 'a'],
  ])('Given %s / When 消す / Then 開いていた操作を畳んで描いた後に移す', (_label, titles, target) => {
    enterWith(stateOf(...titles));
    openRow(target);
    const button = act_(target, copy.LIST_REMOVE_BUTTON);
    const openAtFocus: boolean[] = [];
    const focus = HTMLElement.prototype.focus;
    vi.spyOn(HTMLElement.prototype, 'focus').mockImplementation(function (this: HTMLElement) {
      openAtFocus.push(panel().querySelector('.topic-list-actions') !== null);
      focus.call(this);
    });
    fireEvent.click(button);
    expect(openAtFocus).toEqual([false]);
    expect(document.activeElement).not.toBe(document.body);
  });
});

describe('消した後に移した先', () => {
  afterEach(() => vi.restoreAllMocks());

  it.each([
    ['画面の上へ外れた', -100, ['t-2 {"block":"start"}']],
    ['画面の中にある', 100, []],
  ])('Given 移った先の行が%s / When 消す / Then はみ出していれば画面の中へ入れる', (_label, top, expected) => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ top, bottom: top + 44, height: 44 } as DOMRect);
    vi.stubGlobal('scrollBy', vi.fn());
    // jsdom は scrollIntoView を持たない
    const shown: (string | null)[] = [];
    HTMLElement.prototype.scrollIntoView = function (this: HTMLElement, options?: boolean | ScrollIntoViewOptions) {
      shown.push(`${this.dataset['row']} ${JSON.stringify(options)}`);
    };
    try {
      enterWith(stateOf('a', 'b'));
      openRow('a');
      fireEvent.click(act_('a', copy.LIST_REMOVE_BUTTON));
      expect(shown).toEqual(expected);
    } finally {
      delete (HTMLElement.prototype as Partial<HTMLElement>).scrollIntoView;
    }
  });
});

describe('帯を避けて送る分', () => {
  afterEach(() => vi.restoreAllMocks());

  it.each([
    ['下の方にある', 300, 98],
    ['帯が高くて画面の上の方まで来る', 20, 20],
  ])('Given 触っている行が%s / When 知らせが出る / Then 行の上端より先へは送らない', (_label, top, moved) => {
    // 帯の上端は行の上端の 10 下（行の下端は上端の 100 下なので、90 重なる）
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const bar = this.classList.contains('topic-list-bar');
      const from = bar ? top + 10 : top;
      return { top: from, bottom: from + (bar ? 300 : 100), height: bar ? 300 : 100 } as DOMRect;
    });
    const scrollBy = vi.fn();
    vi.stubGlobal('scrollBy', scrollBy);
    enterWith(stateOf('a', 'b'));
    openRow('a');
    const set = act_('a', copy.SET_BUTTON);
    set.focus();
    fireEvent.click(set);
    scrollBy.mockClear();
    topic({ ...stateOf('a', 'b'), topic: { title: 'a', body: '', source: 'manual' } });
    expect(scrollBy.mock.calls.at(-1)).toEqual([0, moved]);
  });
});

describe('返事が重なった時', () => {
  const goTo = (title: string, name: string) => fireEvent.click(act_(title, name));
  const onStage = (title: string) => ({ ...stateOf('a', 'b'), topic: { title, body: '', source: 'manual' } });

  it('Given 「下へ」と同時にほかの人が末尾を消した / When 「上へ」 / Then いまの位置から数える', () => {
    enterWith(stateOf('a', 'b', 'c'));
    openRow('b');
    goTo('b', copy.LIST_DOWN_BUTTON);
    topic(stateOf('a', 'b'));
    topic(stateOf('a', 'b'));
    expect(act_('b', copy.LIST_DOWN_BUTTON)).toHaveAttribute('aria-disabled', 'true');
    goTo('b', copy.LIST_UP_BUTTON);
    expect(listSends().at(-1)).toMatchObject({ toIndex: 0 });
  });

  it('Given 足した直後に消した / When 2 つの返事が同じ描画に入る / Then 「元に戻す」が残る', () => {
    enterWith(stateOf('a', 'b'));
    type(addField(), 'x');
    enter(addField());
    openRow('a');
    goTo('a', copy.LIST_REMOVE_BUTTON);
    act(() => {
      latestSocket().deliver({ type: 'topic', state: stateOf('a', 'b', 'x') });
      latestSocket().deliver({ type: 'topic.list.receipt', op: 'add', rejected: [] });
      latestSocket().deliver({ type: 'topic', state: stateItems(item('t-2', 'b'), item('t-3', 'x')) });
    });
    expect(within(bar()).getByRole('button', { name: copy.LIST_UNDO_BUTTON })).toBeInTheDocument();
  });

  it('Given 消した / When ほかの人の変更が先に届き、次に自分の結果が届く / Then 「元に戻す」が出る', () => {
    enterWith(stateOf('a', 'b'));
    openRow('a');
    goTo('a', copy.LIST_REMOVE_BUTTON);
    topic(stateOf('a', 'b', 'c'));
    topic(stateItems(item('t-2', 'b'), item('t-3', 'c')));
    expect(within(bar()).getByRole('button', { name: copy.LIST_UNDO_BUTTON })).toBeInTheDocument();
  });

  it('Given 全部消した / When 空の一覧と、ほかの人の足した一覧が同じ描画に入る / Then 「元に戻す」が出る', () => {
    enterWith(stateOf('a'));
    fireEvent.click(within(panel()).getByRole('button', { name: copy.LIST_CLEAR_BUTTON }));
    fireEvent.click(within(panel()).getByRole('button', { name: copy.LIST_CLEAR_BUTTON }));
    act(() => {
      latestSocket().deliver({ type: 'topic', state: stateOf() });
      latestSocket().deliver({ type: 'topic', state: stateItems(item('t-9', 'z')) });
    });
    expect(status()).toBe(`1${copy.LIST_CLEARED_SUFFIX}`);
  });

  it('Given 場に出したのと同時にほかの人が別の話題を出した / When 後でほかの人が同じ話題を出す / Then 自分の知らせは出ない', () => {
    enterWith(stateOf('a', 'b'));
    openRow('a');
    goTo('a', copy.SET_BUTTON);
    act(() => {
      latestSocket().deliver({ type: 'topic', state: onStage('a') });
      latestSocket().deliver({ type: 'topic', state: onStage('b') });
    });
    topic(onStage('a'));
    expect(status()).toBe('');
  });
});

describe('帯を下ろした直後の押下', () => {
  function removed(): void {
    vi.useFakeTimers();
    enterWith(stateOf('a', 'b'));
    openRow('a');
    fireEvent.click(act_('a', copy.LIST_REMOVE_BUTTON));
    topic(stateItems(item('t-2', 'b')));
  }

  it.each([copy.CLOSE, copy.LIST_UNDO_BUTTON])('Given 帯の「%s」を押した / When 0.5 秒の間 / Then 帯の場所が押下を受け止める', (name) => {
    removed();
    expect(bar()).not.toHaveAttribute('data-guard');
    fireEvent.click(within(bar()).getByRole('button', { name }));
    expect(bar()).toHaveAttribute('data-guard');
    act(() => vi.advanceTimersByTime(499));
    expect(bar()).toHaveAttribute('data-guard');
    act(() => vi.advanceTimersByTime(1));
    expect(bar()).not.toHaveAttribute('data-guard');
  });
});

describe('足せなかった行のまとめ', () => {
  const lines = () => panel().querySelectorAll('.topic-list-rejected');
  const longs = (n: number) => Array.from({ length: n }, (_, i) => `${i}`.padEnd(41, 'x'));

  it('Given 長い行が 5 つと、もうある題 2 つ / When 足す / Then 理由は 3 行と「ほか 2 件」、もうある題は件数だけで、欄には長い行が全部残る', () => {
    enterWith(stateOf('a', 'b'));
    type(addField(), ['a', ...longs(5), 'b'].join('\n'));
    enter(addField());
    expect(lines()).toHaveLength(3);
    expect(within(panel()).getByText(`${copy.LIST_MORE_PREFIX}2${copy.LIST_MORE_SUFFIX}`)).toBeInTheDocument();
    expect(within(panel()).getByText(`2${copy.LIST_LISTED_SUFFIX}`)).toBeInTheDocument();
    expect(addField().value).toBe(longs(5).join('\n'));
  });

  it('Given 全部もうある題 / When 足す / Then 欄は空で、件数だけを伝える（「足せなかった行」は出さない）', () => {
    enterWith(stateOf('a'));
    type(addField(), 'a');
    enter(addField());
    expect(addField().value).toBe('');
    expect(within(panel()).getByText(`1${copy.LIST_LISTED_SUFFIX}`)).toBeInTheDocument();
    expect(within(panel()).queryByText(copy.LIST_REJECTED_HEADING)).toBeNull();
  });

  it('Given 理由が出ている / When 欄を空にする / Then 理由も消える', () => {
    enterWith(stateOf('a'));
    type(addField(), `a\n${longs(1)[0]}`);
    enter(addField());
    type(addField(), 'x');
    expect(lines()).toHaveLength(1);
    type(addField(), ' ');
    expect(lines()).toHaveLength(0);
    expect(within(panel()).queryByText(copy.LIST_REJECTED_HEADING)).toBeNull();
    expect(within(panel()).queryByText(`1${copy.LIST_LISTED_SUFFIX}`)).toBeNull();
  });
});

describe('続けて押した操作の知らせ', () => {
  const [a, b, c, d] = [item('t-1', 'a'), item('t-2', 'b'), item('t-3', 'c'), item('t-4', 'd')];

  it('Given 返事より速く「下へ」を 2 回 / When 2 つの返事が順に届く / Then 最後に「動かしました」と伝える', () => {
    enterWith(stateItems(a, b, c, d));
    openRow('a');
    fireEvent.click(act_('a', copy.LIST_DOWN_BUTTON));
    fireEvent.click(act_('a', copy.LIST_DOWN_BUTTON));
    topic(stateItems(b, a, c, d));
    expect(status()).toBe('');
    topic(stateItems(b, c, a, d));
    expect(status()).toBe(copy.LIST_MOVED_STATUS);
  });

  it('Given 動かした返事が、行き先に映らずに届いた / When 後でほかの人が同じ所へ動かす / Then 自分の知らせにしない', () => {
    enterWith(stateItems(a, b, c, d));
    openRow('a');
    fireEvent.click(act_('a', copy.LIST_DOWN_BUTTON));
    fireEvent.click(act_('a', copy.LIST_DOWN_BUTTON));
    topic(stateItems(a, b, c));
    topic(stateItems(b, a));
    topic(stateItems(b, c, a));
    expect(status()).toBe('');
  });

  it('Given 直しを保存した直後に別の行を消した / When 2 つの返事が同じ描画に入る / Then 「元に戻す」を「直しました」で上書きしない', () => {
    enterWith(stateItems(a, b, c));
    openRow('a');
    fireEvent.click(act_('a', copy.LIST_EDIT_BUTTON));
    type(screen.getByLabelText(copy.LIST_EDIT_LABEL), 'a2');
    fireEvent.click(screen.getByRole('button', { name: copy.LIST_SAVE_BUTTON }));
    openRow('b');
    fireEvent.click(act_('b', copy.LIST_REMOVE_BUTTON));
    act(() => {
      latestSocket().deliver({ type: 'topic', state: stateItems(item('t-1', 'a2'), b, c) });
      latestSocket().deliver({ type: 'topic.list.receipt', op: 'edit', id: 't-1', reason: null });
      latestSocket().deliver({ type: 'topic', state: stateItems(item('t-1', 'a2'), c) });
    });
    expect(within(bar()).getByRole('button', { name: copy.LIST_UNDO_BUTTON })).toBeInTheDocument();
  });

  it('Given 消した知らせ / When 「閉じる」を二度押しする / Then 2 回目の押下で、移ったフォーカスを落とさない', () => {
    enterWith(stateItems(a, b, c));
    openRow('b');
    fireEvent.click(act_('b', copy.LIST_REMOVE_BUTTON));
    topic(stateItems(a, c));
    // 帯が出ている普通の間は、押下を止めない（止めた押下は false を返す）
    expect(fireEvent.mouseDown(bar())).toBe(true);
    fireEvent.click(bar().querySelector('.topic-list-bar-close')!);
    expect(fireEvent.mouseDown(bar())).toBe(false);
  });
});

describe('同時の操作と入り直し', () => {
  it('Given 全部消すと同時にほかの人が足した / When 届く / Then 足された話題は残り、見えていた分の「元に戻す」が出る', () => {
    enterWith(stateOf('a', 'b'));
    fireEvent.click(within(panel()).getByRole('button', { name: copy.LIST_CLEAR_BUTTON }));
    fireEvent.click(within(panel()).getByRole('button', { name: copy.LIST_CLEAR_BUTTON }));
    topic(stateItems(item('t-1', 'a'), item('t-2', 'b'), item('t-3', 'c')));
    topic(stateItems(item('t-3', 'c')));
    expect(rowTitles()).toEqual(['c']);
    expect(status()).toBe(`2${copy.LIST_CLEARED_SUFFIX}`);
  });

  it('Given 足した返事の前に切れた / When 入り直しが混雑で断られてから入れた / Then 足せていた行を欄へ戻さない', () => {
    enterWith();
    type(addField(), 'a');
    enter(addField());
    deliver({ type: 'error', code: 'JOIN_RATE_LIMITED', message: 'x' });
    expect(addField().value).toBe('');
    deliver({ type: 'room.joined', code: 'R1', participantId: 'p1', resumeToken: 't1' });
    topic(stateOf('a'));
    expect(addField().value).toBe('');
    expect(rowTitles()).toEqual(['a']);
  });

  it.each([
    ['その次の行', ['a', 'b', 'c'], () => row('c')],
    ['ほかに行が無ければ足す欄', ['a', 'b'], () => addField()],
  ])('Given 次の行を直している / When 手前の行を消す / Then 直している欄には入らず、%sへ移る', (_label, titles, wanted) => {
    // 欄に入ると、Enter の二度押しの 2 回目が、打ちかけの題を保存する
    enterWith(stateOf(...titles));
    openRow('b');
    fireEvent.click(act_('b', copy.LIST_EDIT_BUTTON));
    openRow('a');
    act_('a', copy.LIST_REMOVE_BUTTON).focus();
    fireEvent.click(act_('a', copy.LIST_REMOVE_BUTTON));
    expect(document.activeElement).toBe(wanted());
  });

  it('Given 手前の行を直している / When 消した知らせを閉じる / Then 直している行も数えて、消した位置の行へ移る', () => {
    enterWith(stateOf('a', 'b', 'c', 'd'));
    openRow('a');
    fireEvent.click(act_('a', copy.LIST_EDIT_BUTTON));
    openRow('b');
    fireEvent.click(act_('b', copy.LIST_REMOVE_BUTTON));
    topic(stateItems(item('t-1', 'a'), item('t-3', 'c'), item('t-4', 'd')));
    fireEvent.click(bar().querySelector('.topic-list-bar-close')!);
    expect(document.activeElement).toBe(row('c'));
  });

  it('Given 消した位置に来た行を直している / When 知らせを閉じる / Then 直している欄には入らない', () => {
    enterWith(stateOf('a', 'b', 'c'));
    openRow('b');
    fireEvent.click(act_('b', copy.LIST_EDIT_BUTTON));
    openRow('a');
    fireEvent.click(act_('a', copy.LIST_REMOVE_BUTTON));
    topic(stateItems(item('t-2', 'b'), item('t-3', 'c')));
    fireEvent.click(bar().querySelector('.topic-list-bar-close')!);
    expect(document.activeElement).toBe(row('c'));
  });

  it('Given 返事の前に別の行も動かした / When 返事が順に届く / Then 行き先を数え違えず、最後に「動かしました」と伝える', () => {
    const [a, b, c, d] = [item('t-1', 'a'), item('t-2', 'b'), item('t-3', 'c'), item('t-4', 'd')];
    enterWith(stateItems(a, b, c, d));
    openRow('a');
    fireEvent.click(act_('a', copy.LIST_DOWN_BUTTON));
    openRow('c');
    fireEvent.click(act_('c', copy.LIST_DOWN_BUTTON));
    topic(stateItems(b, a, c, d));
    fireEvent.click(act_('c', copy.LIST_UP_BUTTON));
    expect(listSends().at(-1)).toEqual({ command: 'topic.list.move', id: 't-3', toIndex: 2 });
    topic(stateItems(b, a, d, c));
    topic(stateItems(b, a, c, d));
    expect(status()).toBe(copy.LIST_MOVED_STATUS);
  });

  it('Given 手前の行を直している / When ほかの人が触っている行を消す / Then 直している行も数えて、同じ位置の行へ移る', () => {
    enterWith(stateOf('a', 'b', 'c', 'd'));
    openRow('a');
    fireEvent.click(act_('a', copy.LIST_EDIT_BUTTON));
    row('b').focus();
    topic(stateItems(item('t-1', 'a'), item('t-3', 'c'), item('t-4', 'd')));
    expect(document.activeElement).toBe(row('c'));
  });
});

describe('票数の列の CSS', () => {
  const css = readFileSync(resolve(import.meta.dirname, '../src/index.css'), 'utf8');

  it('Given 票数の列 / When 規則を読む / Then 行の中で縮まず、数字の幅がそろい、右に寄せる', () => {
    const rule = css.match(/\n\.topic-list-votes\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(rule).toMatch(/flex:\s*none;/);
    expect(rule).toMatch(/min-inline-size:\s*5ch;/);
    expect(rule).toMatch(/font-variant-numeric:\s*tabular-nums;/);
    expect(rule).toMatch(/text-align:\s*end;/);
    expect(rule).not.toMatch(/position:\s*absolute;/);
  });

  it('Given 字の大きさに比べて狭い一覧 / When 規則を読む / Then 票数は題の下の段へ回し、題の幅を潰さない', () => {
    const narrow = css.match(/@container topics \(width < 18rem\)\s*\{\s*\.topic-list \.topic-list-row:has\(\.topic-list-votes\)([\s\S]*?)\n\}/)?.[0] ?? '';
    expect(narrow).toMatch(/display:\s*grid;/);
    expect(narrow).toMatch(/grid-template-columns:\s*auto minmax\(0, 1fr\) auto;/);
    expect(narrow).toMatch(/\.topic-list-votes\s*\{\s*grid-area:\s*2 \/ 2;/);
  });
});

describe('元に戻すと票数も戻る（#423）', () => {
  const voted1 = (id: string, title: string, votes: number) => ({ ...item(id, title), votes });
  // 票数のある行の名前には票数が続く
  const openVoted = (title: string) => fireEvent.click(within(panel()).getByRole('button', { name: new RegExp(`^${title}、`) }));
  const undoButton = () => within(bar()).getByRole('button', { name: copy.LIST_UNDO_BUTTON });
  const voted = () => stateItems(voted1('t-1', 'a', 4), voted1('t-2', 'b', 0), item('t-3', 'c'));
  function clearAll(): void {
    fireEvent.click(within(panel()).getByRole('button', { name: copy.LIST_CLEAR_BUTTON }));
    fireEvent.click(within(panel()).getByRole('button', { name: copy.LIST_CLEAR_BUTTON }));
    topic(stateOf());
  }

  it('Given 票数のある 1 件を消した / When 「元に戻す」 / Then 票数を添えて送る', () => {
    enterWith(voted());
    openVoted('b');
    fireEvent.click(act_('b', copy.LIST_REMOVE_BUTTON));
    topic(stateItems(voted1('t-1', 'a', 4), item('t-3', 'c')));
    fireEvent.click(undoButton());
    expect(listSends().at(-1)).toEqual({ command: 'topic.list.add', titles: ['b'], atIndex: 1, votes: [0] });
  });

  it('Given 票数のある一覧を全部消した / When 「元に戻す」 / Then 並びと同じ順で票数を送る', () => {
    enterWith(voted());
    clearAll();
    fireEvent.click(undoButton());
    expect(listSends().at(-1)).toEqual({ command: 'topic.list.add', titles: ['a', 'b', 'c'], atIndex: 0, votes: [4, 0, null] });
  });

  it('Given 戻すのを断られて行が欄へ戻った / When 足し直す / Then 票数は送らない', () => {
    enterWith(voted());
    openVoted('a');
    fireEvent.click(act_('a', copy.LIST_REMOVE_BUTTON));
    topic(stateItems(voted1('t-2', 'b', 0), item('t-3', 'c')));
    fireEvent.click(undoButton());
    receipt([{ title: 'a', reason: 'full' }]);
    fireEvent.keyDown(addField(), { key: 'Enter' });
    expect(listSends().at(-1)).toEqual({ command: 'topic.list.add', titles: ['a'] });
  });
});

describe('一覧の面を指定して開く（投票からの行き先・#423）', () => {
  const open = (search: string, state: object = IDLE_STATE) => {
    window.history.replaceState(null, '', `/topic/${search}`);
    arrive(state);
  };

  it('Given 指定つき・一覧が空 / When 開く / Then 一覧の面が選ばれ、足す欄へは移さない', () => {
    open('?room=R1&view=list');
    expect(listTab()).toHaveAttribute('aria-selected', 'true');
    expect(document.activeElement).toBe(document.body);
  });

  it('Given 指定が知らない値 / When 開く / Then 今までどおり「お題を書く」', () => {
    open('?room=R1&view=zzz');
    expect(writeTab()).toHaveAttribute('aria-selected', 'true');
  });

  it('Given 指定つきで開いた / When 「お題を書く」を選んで一覧が届き直す / Then 選んだ面のまま', () => {
    open('?room=R1&view=list');
    fireEvent.click(writeTab());
    topic(stateOf('a'));
    expect(writeTab()).toHaveAttribute('aria-selected', 'true');
  });
});

describe('ほかの票数が変わった後の「元に戻す」は、順だけ戻す（#423）', () => {
  const voted = (id: string, title: string, votes: number | null) => ({ ...item(id, title), votes });
  const undoButton = () => within(bar()).getByRole('button', { name: copy.LIST_UNDO_BUTTON });
  const openVoted = (title: string) => fireEvent.click(within(panel()).getByRole('button', { name: new RegExp(`^${title}、`) }));
  const before = () => stateItems(voted('t-1', 'a', 3), voted('t-2', 'b', 1), voted('t-3', 'c', 0));
  function removeA(): void {
    enterWith(before());
    openVoted('a');
    fireEvent.click(act_('a', copy.LIST_REMOVE_BUTTON));
    topic(stateItems(voted('t-2', 'b', 1), voted('t-3', 'c', 0)));
  }
  const sent = () => listSends().at(-1);
  const orderOnly = { command: 'topic.list.add', titles: ['a'], atIndex: 0 };

  it('Given 1 件を消した / When 残りで次の投票の順が戻されてから「元に戻す」 / Then 票数を添えない', () => {
    removeA();
    topic(stateItems(voted('t-3', 'c', 2), voted('t-2', 'b', 1)));
    fireEvent.click(undoButton());
    expect(sent()).toEqual(orderOnly);
  });

  it('Given 1 件を消した / When 残りの票数が外れてから「元に戻す」 / Then 票数を添えない', () => {
    removeA();
    topic(stateItems(voted('t-2', 'b', 1), voted('t-3', 'c', null)));
    fireEvent.click(undoButton());
    expect(sent()).toEqual(orderOnly);
  });

  it('Given 全部消した / When ほかの人が足して投票の順を戻してから「元に戻す」 / Then 票数を添えない', () => {
    enterWith(before());
    fireEvent.click(within(panel()).getByRole('button', { name: copy.LIST_CLEAR_BUTTON }));
    fireEvent.click(within(panel()).getByRole('button', { name: copy.LIST_CLEAR_BUTTON }));
    topic(stateOf());
    topic(stateItems(voted('t-9', 'z', 2)));
    fireEvent.click(undoButton());
    expect(sent()).toEqual({ command: 'topic.list.add', titles: ['a', 'b', 'c'], atIndex: 0 });
  });

  it.each([
    ['並べ替えただけ', () => stateItems(voted('t-3', 'c', 0), voted('t-2', 'b', 1))],
    ['足しただけ', () => stateItems(voted('t-2', 'b', 1), voted('t-3', 'c', 0), voted('t-9', 'z', null))],
    ['消しただけ', () => stateItems(voted('t-2', 'b', 1))],
  ])('Given 1 件を消した / When %s の後で「元に戻す」 / Then 票数を添える', (_name, next) => {
    removeA();
    topic(next());
    fireEvent.click(undoButton());
    expect(sent()).toEqual({ ...orderOnly, votes: [3] });
  });
});
