/**
 * お題の一覧（#448）の画面。WebSocket を差し替え、フックと画面を通しで見る。
 */
import { act, fireEvent, render, screen, within } from '@testing-library/react';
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

const item = (id: string, title: string) => ({ id, title, votes: null });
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
const receipt = (rejected: object[] = []) => deliver({ type: 'topic.list.receipt', rejected });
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
const status = () => within(panel()).queryByRole('status')?.textContent ?? '';

describe('受け取りのフレーム', () => {
  it('Given 足せなかった行の受け取り / When 検める / Then 受け取る（捨てると同期できていない告知が出る）', () => {
    const frame = { type: 'topic.list.receipt', rejected: [{ title: 'a', reason: 'full' }] };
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
    expect(addField().value).toBe(`a\n${long}`);
    expect(within(panel()).getByText(/同じ話題がもう一覧にあります/)).toBeInTheDocument();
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
      { command: 'topic.list.move', id: 't-2', toIndex: 2 },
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
    expect(status()).toBe(copy.LIST_REMOVED_STATUS);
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
    expect(listSends()).toEqual([{ command: 'topic.list.edit', id: 't-1', title: 'z' }]);
    expect(editField().value).toBe('z');
    topic(stateOf('z'));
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
    deliver({ type: 'error', code: 'TOPIC_LIST_REJECTED', message: '同じ話題がもう一覧にあります。' });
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
    expect(listSends()).toEqual([{ command: 'topic.list.clear' }]);
    expect(document.activeElement).toBe(addField());
    topic(stateOf());
    expect(status()).toBe(copy.LIST_CLEARED_STATUS);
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
  it('Given 3 行のうち 1 行が重複 / When 受け取りが届く / Then 足せた数と、理由が先の行が出る', () => {
    enterWith(stateOf('a'));
    type(addField(), 'a\nb\nc');
    enter(addField());
    topic(stateOf('a', 'b', 'c'));
    receipt();
    expect(status()).toContain(`2${copy.LIST_ADDED_SUFFIX}`);
    const line = panel().querySelector('.topic-list-rejected')!;
    expect([...line.children].map((e) => e.textContent)).toEqual(['同じ話題がもう一覧にあります。別の題にしてください。', 'a']);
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

describe('押したボタンの位置を保つ', () => {
  /** 行の位置を、並びの何番目かから決める（jsdom は配置を持たない）。 */
  function stubRects(): { scrollBy: ReturnType<typeof vi.fn> } {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const li = this.closest('li');
      const at = li === null ? 0 : [...li.parentElement!.children].indexOf(li);
      return { top: 100 + at * 50 } as DOMRect;
    });
    const scrollBy = vi.fn();
    vi.stubGlobal('scrollBy', scrollBy);
    return { scrollBy };
  }
  afterEach(() => vi.restoreAllMocks());
  const moved = () => stateItems(item('t-1', 'a'), item('t-3', 'c'), item('t-2', 'b'));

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

  it('Given ほかの人の並べ替え / When 届く / Then スクロールしない', () => {
    const { scrollBy } = stubRects();
    enterWith(stateOf('a', 'b', 'c'));
    openRow('b');
    topic(moved());
    expect(scrollBy).not.toHaveBeenCalled();
  });
});
