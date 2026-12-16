import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { amidaErrorMessageFor, type DraftView } from '@tasuki/amida-core';
import { saveResumeIdentity } from '@tasuki/sync-client';
import { App } from '../src/App';
import {
  ADD_ROW_LABEL,
  BLOCK_TEXT,
  CLEAR_ALL,
  DRAFT_EMPTY_TEXT,
  DRAFT_MOVED_TEXT,
  DRAFT_SYNCING_TEXT,
  MEMBERS_HEADING,
  ROW_LIMIT_FULL_TEXT,
  ROW_LIMIT_OVER_TEXT,
  START_BUTTON,
  START_LAPSED_TEXT,
  START_OTHER_CHANGED_TEXT,
  START_PENDING_TEXT,
  countMoreLabel,
  destinationNameLabel,
  draftEditedByText,
  removeNamedLabel,
} from '../src/copy';
import { TYPING_SEND_MS, makeRowId } from '../src/hooks/use-shared-draft';
import { AYA, JOINED, KEN, RESUME, ROSTER_FRAME, ScriptedWebSocket, YUU, amidaFrame, draftView, latestSocket } from './support/amida-states';

vi.mock('../src/router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/router')>()),
  redirectTo: vi.fn(),
}));

beforeEach(() => {
  vi.useFakeTimers();
  ScriptedWebSocket.instances = [];
  vi.stubGlobal('WebSocket', ScriptedWebSocket);
  localStorage.clear();
  window.history.replaceState(null, '', '/amida/?room=R1');
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const deliver = (msg: unknown): void => {
  act(() => {
    latestSocket().deliver(msg);
  });
};
const draftFrame = (over: Partial<DraftView> = {}): void => deliver(amidaFrame(null, [AYA, YUU], draftView(over)));
const draftsSent = (): { seq: number; rows: { id: string; name: string; count: number }[]; excluded: string[]; hidden: boolean }[] =>
  latestSocket()
    .sentJson()
    .filter((c) => c.command === 'amida.draft') as never;
const commands = (): Record<string, unknown>[] => latestSocket().sentJson().filter((c) => typeof c.command === 'string' && c.command.startsWith('amida.'));
const startsSent = (): Record<string, unknown>[] => commands().filter((c) => c.command === 'amida.start');
const wait = (ms: number): void => {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
};

function renderSetup(draft: Partial<DraftView> = {}): void {
  saveResumeIdentity(RESUME);
  render(<App />);
  act(() => {
    latestSocket().open();
    latestSocket().deliver(JOINED);
    latestSocket().deliver(ROSTER_FRAME);
    latestSocket().deliver(amidaFrame(null, [AYA, YUU], draftView(draft)));
  });
}

const row = (id: string, name: string, count = 1) => ({ id, name, count });

/**
 * @requirements #784 設計 §5（用意の共有・同時に書き換えたとき）・§12 S1〜S6
 */
describe('共有の用意: 描く', () => {
  it('Given サーバーの用意 / When 受ける / Then 行・回数・割り振る人・伏せるがその内容で出る', () => {
    renderSetup({ rows: [row('a', '朝会', 2), row('b', 'レビュー')], excluded: ['p2'], hidden: false, rev: 5, editedBy: YUU });
    expect(screen.getByLabelText(destinationNameLabel(1))).toHaveValue('朝会');
    expect(screen.getByLabelText(destinationNameLabel(2))).toHaveValue('レビュー');
    expect(screen.getByLabelText(ADD_ROW_LABEL)).toHaveValue('');
    expect(screen.getByText('× 2')).toBeInTheDocument();
    const members = screen.getByRole('region', { name: MEMBERS_HEADING });
    expect(within(members).getByRole('button', { name: 'ゆう' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('switch')).not.toBeChecked();
  });

  it('Given 誰も変えていない / When 見る / Then 「まだ空です」。変えた人がいれば「ゆう さんが変えました」・自分なら「あなたが変えました」', () => {
    renderSetup();
    expect(screen.getByText(DRAFT_EMPTY_TEXT)).toBeInTheDocument();
    draftFrame({ rows: [row('a', '朝会')], rev: 1, editedBy: YUU });
    expect(screen.getByText(draftEditedByText('ゆう', false))).toBeInTheDocument();
    draftFrame({ rows: [row('a', '朝会')], rev: 2, editedBy: AYA });
    expect(screen.getByText(draftEditedByText('あや', true))).toBeInTheDocument();
  });
});

describe('共有の用意: 送る', () => {
  it('Given 行の名前を書き換える / When 250ms 手が止まる / Then 前後の空白を落として送る。止まる前は送らない', () => {
    renderSetup({ rows: [row('a', '朝会')], rev: 1, editedBy: AYA });
    fireEvent.change(screen.getByLabelText(destinationNameLabel(1)), { target: { value: ' 朝会の進行 ' } });
    wait(TYPING_SEND_MS - 10);
    expect(draftsSent()).toHaveLength(0);
    wait(20);
    expect(draftsSent()).toHaveLength(1);
    expect(draftsSent()[0]!.rows.map((r) => ({ name: r.name, count: r.count }))).toEqual([{ name: '朝会の進行', count: 1 }]);
  });

  it('Given 足す欄に名前を打つ / When 手が止まる（何秒でも）/ Then 送らず、字も欄に残る。Enter で行にして送る', () => {
    renderSetup();
    const field = screen.getByLabelText(ADD_ROW_LABEL);
    fireEvent.change(field, { target: { value: ' 朝会 ' } });
    wait(60_000);
    expect(draftsSent()).toHaveLength(0);
    expect(field).toHaveValue(' 朝会 ');
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(draftsSent()).toHaveLength(1);
    expect(draftsSent()[0]!.rows.map((r) => ({ name: r.name, count: r.count }))).toEqual([{ name: '朝会', count: 1 }]);
  });

  it('Given 行の名前を書き換えた直後 / When 足す欄を打つ / Then 行の書き換えは 250ms で送られ、足す欄の字は送られない', () => {
    renderSetup({ rows: [row('a', '朝会')], rev: 1, editedBy: AYA });
    fireEvent.change(screen.getByLabelText(destinationNameLabel(1)), { target: { value: '朝会の進行' } });
    fireEvent.change(screen.getByLabelText(ADD_ROW_LABEL), { target: { value: 'レビュー' } });
    wait(TYPING_SEND_MS + 10);
    expect(draftsSent()).toHaveLength(1);
    expect(draftsSent()[0]!.rows.map((r) => r.name)).toEqual(['朝会の進行']);
  });

  it('Given 足す欄で手が止まった後に続きを打つ / When Enter / Then 1 つの名前のまま 1 行で送る（割れない）', () => {
    renderSetup();
    const field = screen.getByLabelText(ADD_ROW_LABEL);
    fireEvent.change(field, { target: { value: '田中' } });
    wait(TYPING_SEND_MS + 10);
    fireEvent.change(field, { target: { value: '田中太郎' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(draftsSent()).toHaveLength(1);
    expect(draftsSent()[0]!.rows.map((r) => r.name)).toEqual(['田中太郎']);
  });

  it('Given 日本語の変換を 2 回に分けて確定する / When 間が空いて Enter / Then 1 行で送る', () => {
    renderSetup();
    const field = screen.getByLabelText(ADD_ROW_LABEL);
    fireEvent.compositionStart(field);
    fireEvent.change(field, { target: { value: '田中' } });
    fireEvent.compositionEnd(field);
    wait(400);
    fireEvent.compositionStart(field);
    fireEvent.change(field, { target: { value: '田中太郎' } });
    fireEvent.compositionEnd(field);
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(draftsSent()).toHaveLength(1);
    expect(draftsSent()[0]!.rows.map((r) => r.name)).toEqual(['田中太郎']);
  });

  it('Given 行の欄で変換中に、その行がほかの人に消された / When 足す欄を打って手が止まる / Then 足す欄は送られず、欄を離れると 1 行で送る', () => {
    renderSetup({ rows: [row('a', '朝会'), row('b', 'レビュー')], rev: 1, editedBy: YUU });
    const second = screen.getByLabelText(destinationNameLabel(2));
    second.focus();
    fireEvent.compositionStart(second);
    fireEvent.change(second, { target: { value: 'れび' } });
    draftFrame({ rows: [row('a', '朝会')], rev: 2, editedBy: YUU });
    const add = screen.getByLabelText(ADD_ROW_LABEL);
    fireEvent.change(add, { target: { value: 'ふりかえり' } });
    wait(60_000);
    expect(draftsSent()).toHaveLength(0);
    fireEvent.blur(add);
    expect(draftsSent()).toHaveLength(1);
  });

  it('Given 打っている途中 / When 欄を離れる / Then すぐ送る', () => {
    renderSetup();
    const field = screen.getByLabelText(ADD_ROW_LABEL);
    fireEvent.change(field, { target: { value: '朝会' } });
    fireEvent.blur(field);
    expect(draftsSent()).toHaveLength(1);
  });

  it('Given 打ち続ける / When 手が止まるたび / Then 打つ間は何度も送らない（250ms ごとに 1 通まで）', () => {
    renderSetup({ rows: [row('a', '朝')], rev: 1, editedBy: AYA });
    const field = screen.getByLabelText(destinationNameLabel(1));
    for (const text of ['朝会', '朝会の', '朝会の進']) {
      fireEvent.change(field, { target: { value: text } });
      wait(100);
    }
    expect(draftsSent()).toHaveLength(0);
    wait(TYPING_SEND_MS);
    expect(draftsSent()).toHaveLength(1);
  });

  it('Given 同じ中身 / When 欄を離れる / Then 送らない（返事の来ない空振りを作らない）', () => {
    renderSetup({ rows: [row('a', '朝会')], rev: 1, editedBy: AYA });
    const field = screen.getByLabelText(destinationNameLabel(1));
    fireEvent.blur(field);
    expect(draftsSent()).toHaveLength(0);
  });

  it('Given ほかの人が行を足した用意が届いた / When 自分が回数を押す / Then 最後に受けた用意（ほかの人の行を含む）に重ねて送る', () => {
    renderSetup({ rows: [row('a', '朝会')], rev: 1, editedBy: AYA });
    draftFrame({ rows: [row('a', '朝会'), row('b', 'レビュー')], rev: 2, editedBy: YUU });
    fireEvent.click(screen.getByRole('button', { name: countMoreLabel('朝会') }));
    expect(draftsSent().at(-1)!.rows).toEqual([row('a', '朝会', 2), row('b', 'レビュー', 1)]);
  });

  it('Given 回数を続けて押す（返事が来る前） / When 2 回押す / Then 2 回目は 1 回目の結果に重ねて送る（押した分が消えない）', () => {
    renderSetup({ rows: [row('a', '朝会')], rev: 1, editedBy: AYA });
    fireEvent.click(screen.getByRole('button', { name: countMoreLabel('朝会') }));
    fireEvent.click(screen.getByRole('button', { name: countMoreLabel('朝会') }));
    expect(draftsSent().map((d) => d.rows[0]!.count)).toEqual([2, 3]);
  });

  it('Given 用意を送った / When 返事を待つ間 / Then 欄もボタンも押せる（送信中にしない）', () => {
    renderSetup({ rows: [row('a', '朝会')], rev: 1, editedBy: AYA });
    fireEvent.click(screen.getByRole('button', { name: countMoreLabel('朝会') }));
    expect(screen.getByLabelText(destinationNameLabel(1))).toBeEnabled();
    expect(screen.getByRole('button', { name: countMoreLabel('朝会') })).toBeEnabled();
  });
});

describe('共有の用意: 打っている欄', () => {
  it('Given 欄に打っている / When ほかの人の用意が届く / Then その欄の字はサーバーの値で上書きしない', () => {
    renderSetup({ rows: [row('a', '朝会')], rev: 1, editedBy: AYA });
    const field = screen.getByLabelText(destinationNameLabel(1));
    field.focus();
    fireEvent.change(field, { target: { value: '朝会の進行' } });
    draftFrame({ rows: [row('a', '朝会'), row('b', 'レビュー')], rev: 2, editedBy: YUU });
    expect(screen.getByLabelText(destinationNameLabel(1))).toHaveValue('朝会の進行');
    expect(screen.getByLabelText(destinationNameLabel(2))).toHaveValue('レビュー');
  });

  it('Given 欄を離れた / When サーバーの値が届く前 / Then 最後に送った値を見せ続け、届いたらサーバーの値になる', () => {
    renderSetup({ rows: [row('a', '朝会')], rev: 1, editedBy: AYA });
    const field = screen.getByLabelText(destinationNameLabel(1));
    field.focus();
    fireEvent.change(field, { target: { value: '朝会の進行' } });
    fireEvent.blur(field);
    expect(screen.getByLabelText(destinationNameLabel(1))).toHaveValue('朝会の進行');
    draftFrame({ rows: [row('a', '朝会の進行')], rev: 2, editedBy: AYA });
    expect(screen.getByLabelText(destinationNameLabel(1))).toHaveValue('朝会の進行');
  });

  it('Given 打っている行 / When ほかの人がその行を消した / Then 字は足す欄へ移り、フォーカスもそこへ移って、知らせが出る', () => {
    renderSetup({ rows: [row('a', '朝会'), row('b', 'レビュー')], rev: 1, editedBy: AYA });
    const field = screen.getByLabelText(destinationNameLabel(2));
    field.focus();
    fireEvent.change(field, { target: { value: 'レビューの時間' } });
    draftFrame({ rows: [row('a', '朝会')], rev: 2, editedBy: YUU });
    const empty = screen.getByLabelText(ADD_ROW_LABEL);
    expect(empty).toHaveValue('レビューの時間');
    expect(empty).toHaveFocus();
    expect(screen.getByText(DRAFT_MOVED_TEXT)).toBeInTheDocument();
  });
});

describe('共有の用意: 始める', () => {
  it('Given 打ったばかり（送っていない） / When 始めるを押す / Then 押下は保留され（始めています・二度押しできない）、自分の返事が届いたら受けた rev を送る', () => {
    renderSetup({ rows: [row('a', '朝会'), row('b', 'レビュー')], rev: 3, editedBy: AYA });
    fireEvent.click(screen.getByRole('button', { name: countMoreLabel('朝会') }));
    expect(screen.getByText(DRAFT_SYNCING_TEXT)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: START_BUTTON })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: START_BUTTON }));
    expect(startsSent()).toHaveLength(0);
    const pending = screen.getByRole('button', { name: START_PENDING_TEXT });
    expect(pending).toBeDisabled();
    fireEvent.click(pending);
    draftFrame({ rows: [row('a', '朝会', 2), row('b', 'レビュー')], rev: 4, editedBy: AYA });
    ack('applied');
    expect(startsSent()).toEqual([{ command: 'amida.start', rev: 4, members: [AYA.id, YUU.id] }]);
  });

  it('Given 足す欄に字を残している / When 欄を離れて（押す前の mousedown）始めるを押す / Then 押下は捨てられず、足した行が届いたら始まる（R1）', () => {
    renderSetup({ rows: [row('a', '朝会')], rev: 1, editedBy: AYA });
    const add = screen.getByLabelText(ADD_ROW_LABEL);
    add.focus();
    fireEvent.change(add, { target: { value: 'レビュー' } });
    fireEvent.blur(add);
    fireEvent.click(screen.getByRole('button', { name: START_BUTTON }));
    expect(startsSent()).toHaveLength(0);
    const rows = draftsSent().at(-1)!.rows;
    expect(rows.map((r) => r.name)).toEqual(['朝会', 'レビュー']);
    draftFrame({ rows, rev: 2, editedBy: AYA });
    ack('applied');
    expect(startsSent()).toEqual([{ command: 'amida.start', rev: 2, members: [AYA.id, YUU.id] }]);
  });

  it('Given 始めるを保留している / When 1 行目へ戻って名前を打つ / Then 保留をやめ（知らせなし）、返事が届いても始めない。「始める」はふつうに押せる', () => {
    renderSetup({ rows: [row('a', '朝会'), row('b', 'レビュー')], rev: 3, editedBy: AYA });
    fireEvent.click(screen.getByRole('button', { name: countMoreLabel('レビュー') }));
    fireEvent.click(screen.getByRole('button', { name: START_BUTTON }));
    const first = screen.getByLabelText(destinationNameLabel(1));
    first.focus();
    fireEvent.change(first, { target: { value: '朝会の打ちかけ' } });
    expect(screen.getByRole('button', { name: START_BUTTON })).toBeEnabled();
    draftFrame({ rows: [row('a', '朝会'), row('b', 'レビュー', 2)], rev: 4, editedBy: AYA });
    wait(60_000);
    expect(startsSent()).toHaveLength(0);
    expect(screen.queryByText(START_OTHER_CHANGED_TEXT)).toBeNull();
    expect(screen.queryByText(START_LAPSED_TEXT)).toBeNull();
  });

  it.each([
    ['回数', () => fireEvent.click(screen.getByRole('button', { name: countMoreLabel('朝会') }))],
    ['消す', () => fireEvent.click(screen.getByRole('button', { name: removeNamedLabel('朝会') }))],
    ['割り振る人', () => fireEvent.click(screen.getByRole('button', { name: YUU.name }))],
    ['伏せる', () => fireEvent.click(screen.getByRole('switch'))],
    ['全部消す', () => fireEvent.click(screen.getByRole('button', { name: CLEAR_ALL }))],
    ['足す欄に打つ', () => fireEvent.change(screen.getByLabelText(ADD_ROW_LABEL), { target: { value: 'ふりかえり' } })],
  ])('Given 始めるを保留している / When 用意を書き換える（%s） / Then 保留をやめ、始めない', (_name, edit) => {
    renderSetup({ rows: [row('a', '朝会'), row('b', 'レビュー')], rev: 3, editedBy: AYA });
    fireEvent.click(screen.getByRole('button', { name: countMoreLabel('レビュー') }));
    fireEvent.click(screen.getByRole('button', { name: START_BUTTON }));
    expect(screen.getByRole('button', { name: START_PENDING_TEXT })).toBeDisabled();
    edit();
    expect(screen.queryByRole('button', { name: START_PENDING_TEXT })).toBeNull();
    const rows = draftsSent().at(-1)!.rows;
    draftFrame({ rows, rev: 4, editedBy: AYA });
    wait(60_000);
    expect(startsSent()).toHaveLength(0);
  });

  it('Given 始めるを保留している / When 返事の時点で始められない理由が出ている（名簿が空） / Then 保留をやめ、始めない。理由は知らせの欄に出ている', () => {
    renderSetup({ rows: [row('a', '朝会'), row('b', 'レビュー')], rev: 3, editedBy: AYA });
    fireEvent.click(screen.getByRole('button', { name: countMoreLabel('朝会') }));
    fireEvent.click(screen.getByRole('button', { name: START_BUTTON }));
    const rows = draftsSent().at(-1)!.rows;
    deliver(amidaFrame(null, [], draftView({ rows, rev: 4, editedBy: AYA })));
    expect(startsSent()).toHaveLength(0);
    expect(screen.queryByRole('button', { name: START_PENDING_TEXT })).toBeNull();
    expect(screen.getByText(BLOCK_TEXT['no-members'])).toBeInTheDocument();
  });

  it('Given 打っていた行をほかの人が消した知らせが出ている / When 用意を書き換える / Then 知らせは消える', () => {
    renderSetup({ rows: [row('a', '朝会'), row('b', 'レビュー')], rev: 1, editedBy: YUU });
    const second = screen.getByLabelText(destinationNameLabel(2));
    second.focus();
    fireEvent.change(second, { target: { value: 'レビューの時間' } });
    draftFrame({ rows: [row('a', '朝会')], rev: 2, editedBy: YUU });
    expect(screen.getByText(DRAFT_MOVED_TEXT)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: countMoreLabel('朝会') }));
    expect(screen.queryByText(DRAFT_MOVED_TEXT)).toBeNull();
  });

  it('Given 打っていた行をほかの人が消した知らせが出ている / When 移った字を打ち続ける / Then 知らせは残り、Enter で確定すると消える', () => {
    renderSetup({ rows: [row('a', '朝会'), row('b', 'レビュー')], rev: 1, editedBy: YUU });
    const second = screen.getByLabelText(destinationNameLabel(2));
    second.focus();
    fireEvent.change(second, { target: { value: 'レビューの時間' } });
    draftFrame({ rows: [row('a', '朝会')], rev: 2, editedBy: YUU });
    const add = screen.getByLabelText(ADD_ROW_LABEL);
    fireEvent.change(add, { target: { value: 'レビューの時間です' } });
    fireEvent.change(add, { target: { value: 'レビューの時間です。' } });
    expect(screen.getByText(DRAFT_MOVED_TEXT)).toBeInTheDocument();
    fireEvent.keyDown(add, { key: 'Enter' });
    expect(screen.queryByText(DRAFT_MOVED_TEXT)).toBeNull();
  });

  it('Given 保留がほかの人の書き換えで落ちた知らせが出ている / When 回数を変える / Then 知らせは消える', () => {
    renderSetup({ rows: [row('a', '朝会'), row('b', 'レビュー')], rev: 3, editedBy: AYA });
    fireEvent.click(screen.getByRole('button', { name: countMoreLabel('レビュー') }));
    fireEvent.click(screen.getByRole('button', { name: START_BUTTON }));
    draftFrame({ rows: [row('a', '朝会'), row('b', 'レビュー'), row('c', '振り返り')], rev: 4, editedBy: YUU });
    expect(screen.getByText(START_OTHER_CHANGED_TEXT)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: countMoreLabel('朝会') }));
    expect(screen.queryByText(START_OTHER_CHANGED_TEXT)).toBeNull();
  });

  it('Given 始めるを保留している / When ほかの人の書き換えのフレームが届く / Then 保留をやめて知らせ、始めない（見ていない中身で始めない）', () => {
    renderSetup({ rows: [row('a', '朝会'), row('b', 'レビュー')], rev: 3, editedBy: AYA });
    fireEvent.click(screen.getByRole('button', { name: countMoreLabel('朝会') }));
    fireEvent.click(screen.getByRole('button', { name: START_BUTTON }));
    draftFrame({ rows: [row('a', '朝会'), row('b', 'レビュー'), row('c', '振り返り')], rev: 4, editedBy: YUU });
    expect(screen.getByText(START_OTHER_CHANGED_TEXT)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: START_BUTTON })).toBeEnabled();
    draftFrame({ rows: [row('a', '朝会', 2), row('b', 'レビュー'), row('c', '振り返り')], rev: 5, editedBy: AYA });
    wait(60_000);
    expect(startsSent()).toHaveLength(0);
  });

  it('Given 始めるを保留している / When 返事の保険（3 秒）が切れる / Then 保留をやめて知らせ、古い版で始めない', () => {
    renderSetup({ rows: [row('a', '朝会'), row('b', 'レビュー')], rev: 3, editedBy: AYA });
    fireEvent.click(screen.getByRole('button', { name: countMoreLabel('朝会') }));
    fireEvent.click(screen.getByRole('button', { name: START_BUTTON }));
    wait(3100);
    expect(screen.getByText(START_LAPSED_TEXT)).toBeInTheDocument();
    expect(startsSent()).toHaveLength(0);
    expect(screen.getByRole('button', { name: START_BUTTON })).toBeEnabled();
  });

  it('Given 版違いで拒まれた / When エラーを受ける / Then 文言を出し、もう一度押せる（用意を見直してから）', () => {
    renderSetup({ rows: [row('a', '朝会'), row('b', 'レビュー')], rev: 3, editedBy: AYA });
    fireEvent.click(screen.getByRole('button', { name: START_BUTTON }));
    deliver({ type: 'error', code: 'AMIDA_DRAFT_CHANGED', message: 'x' });
    expect(screen.getByRole('alert')).toHaveTextContent(amidaErrorMessageFor('AMIDA_DRAFT_CHANGED'));
    draftFrame({ rows: [row('a', '朝会'), row('b', 'レビュー'), row('c', '振り返り')], rev: 4, editedBy: YUU });
    expect(screen.getByRole('button', { name: START_BUTTON })).toBeEnabled();
  });
});

describe('共有の用意: 消された行の字・上限・返事待ち（敵対的レビューの指摘）', () => {
  it('Given 打った字を送り、自分の返事の後に B がその行を消した / When 手が止まる / Then 移した字は足す欄に残り、自動では送らない。欄を離れると行にして送る', () => {
    renderSetup({ rows: [row('a', '朝会'), row('b', 'レビュー')], rev: 1, editedBy: AYA });
    const field = screen.getByLabelText(destinationNameLabel(2));
    field.focus();
    fireEvent.change(field, { target: { value: 'レビューの時間' } });
    wait(TYPING_SEND_MS + 10);
    expect(draftsSent()).toHaveLength(1);
    draftFrame({ rows: [row('a', '朝会'), row('b', 'レビューの時間')], rev: 2, editedBy: AYA });
    draftFrame({ rows: [row('a', '朝会')], rev: 3, editedBy: YUU });
    const add = screen.getByLabelText(ADD_ROW_LABEL);
    expect(add).toHaveValue('レビューの時間');
    wait(60_000);
    expect(draftsSent()).toHaveLength(1);
    fireEvent.blur(add);
    const sent = draftsSent();
    expect(sent).toHaveLength(2);
    expect(sent[1]!.rows.map((r) => r.name)).toEqual(['朝会', 'レビューの時間']);
    expect(screen.getByLabelText(ADD_ROW_LABEL)).toHaveValue('');
  });

  it('Given 行がちょうど上限（30） / When 見る / Then 足す欄は出したまま「これ以上は足せません」を出す（減らす指示は出さず、始められる）。29 行になると知らせが消える', () => {
    const rows = Array.from({ length: 30 }, (_, i) => row(`r${i}`, `n${i}`));
    renderSetup({ rows, rev: 3, editedBy: AYA });
    expect(screen.getByLabelText(ADD_ROW_LABEL)).toBeInTheDocument();
    expect(screen.getByText(ROW_LIMIT_FULL_TEXT, { exact: false })).toBeInTheDocument();
    expect(screen.queryByText(ROW_LIMIT_FULL_TEXT, { exact: false })).not.toHaveTextContent('少なく');
    expect(screen.queryByText(ROW_LIMIT_OVER_TEXT, { exact: false })).toBeNull();
    expect(screen.getByRole('button', { name: START_BUTTON })).toBeEnabled();
    draftFrame({ rows: rows.slice(0, 29), rev: 4, editedBy: YUU });
    expect(screen.getByLabelText(ADD_ROW_LABEL)).toBeInTheDocument();
    expect(screen.queryByText(ROW_LIMIT_FULL_TEXT, { exact: false })).toBeNull();
  });

  it('Given 空の欄に打つ間に、ほかの人が 30 行目を足した / When 手が止まる・欄を離れる / Then 31 行目は送らず字を欄に残し、理由を知らせる。始めるは押せる', () => {
    const rows = Array.from({ length: 29 }, (_, i) => row(`r${i}`, `n${i}`));
    renderSetup({ rows, rev: 3, editedBy: AYA });
    const empty = screen.getByLabelText(ADD_ROW_LABEL);
    empty.focus();
    fireEvent.change(empty, { target: { value: '31本目' } });
    draftFrame({ rows: [...rows, row('x', 'ほかの人の行')], rev: 4, editedBy: YUU });
    wait(TYPING_SEND_MS + 10);
    fireEvent.blur(screen.getByDisplayValue('31本目'));
    wait(60_000);
    expect(draftsSent()).toHaveLength(0);
    expect(screen.getByDisplayValue('31本目')).toBeInTheDocument();
    expect(screen.getByText(ROW_LIMIT_OVER_TEXT, { exact: false })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: START_BUTTON })).toBeEnabled();
  });

  it('Given 上限を超える字が欄に残っている / When 回数を押す / Then 上限までの行だけを送り、字は残す。空きができても自動では送らず、利用者が確定したときに送る', () => {
    const rows = Array.from({ length: 29 }, (_, i) => row(`r${i}`, `n${i}`));
    renderSetup({ rows, rev: 3, editedBy: AYA });
    const empty = screen.getByLabelText(ADD_ROW_LABEL);
    empty.focus();
    fireEvent.change(empty, { target: { value: '31本目' } });
    draftFrame({ rows: [...rows, row('x', 'ほかの人の行')], rev: 4, editedBy: YUU });
    // 欄を離れてから操作する（打っている欄に重ねて残る道とは別に、上限で送れなかった字そのものが残ることを見る）
    fireEvent.blur(screen.getByDisplayValue('31本目'));
    fireEvent.click(screen.getByRole('button', { name: countMoreLabel('n0') }));
    const sent = draftsSent();
    expect(sent).toHaveLength(1);
    expect(sent[0]!.rows).toHaveLength(30);
    expect(sent[0]!.rows[0]).toEqual(row('r0', 'n0', 2));
    expect(sent[0]!.rows.map((r) => r.name)).not.toContain('31本目');
    expect(screen.getByDisplayValue('31本目')).toBeInTheDocument();
    // 返事（自分の書き換え）。続いて、ほかの人が 1 行消して空きができても、残っていた字は自動では送らない
    draftFrame({ rows: [row('r0', 'n0', 2), ...rows.slice(1), row('x', 'ほかの人の行')], rev: 5, editedBy: AYA });
    expect(draftsSent()).toHaveLength(1);
    draftFrame({ rows: [row('r0', 'n0', 2), ...rows.slice(2), row('x', 'ほかの人の行')], rev: 6, editedBy: YUU });
    wait(60_000);
    expect(draftsSent()).toHaveLength(1);
    expect(screen.getByDisplayValue('31本目')).toBeInTheDocument();
    // 利用者が欄を確定する（離れる）と、空きがあるので行にして送る
    const add = screen.getByDisplayValue('31本目');
    add.focus();
    fireEvent.blur(add);
    const after = draftsSent();
    expect(after).toHaveLength(2);
    expect(after[1]!.rows.at(-1)!.name).toBe('31本目');
    expect(after[1]!.rows).toHaveLength(30);
  });

  it('Given 自分の書き換えの返事待ち / When ほかの人の書き換えのフレームが先に届く / Then 届いた用意を正にして返事待ちを下ろす（ほかの人の行が見える）。自分の返事が後から届けば、画面はそうなる', () => {
    renderSetup({ rows: [row('a', '朝会'), row('b', 'レビュー')], rev: 3, editedBy: AYA });
    fireEvent.click(screen.getByRole('button', { name: countMoreLabel('朝会') }));
    expect(draftsSent()).toHaveLength(1);
    draftFrame({ rows: [row('a', '朝会'), row('b', 'レビュー'), row('c', '振り返り')], rev: 4, editedBy: YUU });
    expect(screen.queryByText(DRAFT_SYNCING_TEXT)).toBeNull();
    expect(screen.getByDisplayValue('振り返り')).toBeInTheDocument();
    draftFrame({ rows: [row('a', '朝会', 2), row('b', 'レビュー')], rev: 5, editedBy: AYA });
    expect(screen.queryByDisplayValue('振り返り')).toBeNull();
    expect(screen.getByText('× 2')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: START_BUTTON })).toBeEnabled();
  });
});

/**
 * 足す欄は、固定の 1 つの欄（要素が入れ替わらない）。字は利用者が確定したとき（Enter・欄を離れる）だけ。手が止まっただけでは送らない
 * 行になって送られ、空きができただけでは行にならない。上限で行にできない字は欄に残して知らせる
 * （#784 敵対的レビュー 4 回目。打ちかけを自動で行にする道が、消された行を生き返らせ・フォーカスを外していたため消した）。
 */
describe('共有の用意: 足す欄（固定の欄・利用者が確定したときだけ行になる）', () => {
  const full29 = Array.from({ length: 29 }, (_, i) => row(`r${i}`, `n${i}`));
  /** 空の欄に打つ間に、ほかの人が 30 行目を足した（字 '31本目' が足す欄に残る）。ほかの人が足した行を含む 30 行を返す */
  function overflowSetup(): ReturnType<typeof row>[] {
    renderSetup({ rows: full29, rev: 3, editedBy: AYA });
    const empty = screen.getByLabelText(ADD_ROW_LABEL);
    empty.focus();
    fireEvent.change(empty, { target: { value: '31本目' } });
    const full = [...full29, row('x', 'ほかの人の行')];
    draftFrame({ rows: full, rev: 4, editedBy: YUU });
    fireEvent.blur(screen.getByDisplayValue('31本目'));
    wait(TYPING_SEND_MS + 10);
    expect(screen.getByText(ROW_LIMIT_OVER_TEXT, { exact: false })).toBeInTheDocument();
    return full;
  }
  const sentNames = (): string[] => draftsSent().flatMap((d) => d.rows.map((r) => r.name));

  it('Given 打ちかけが残っている / When 見る / Then 欄は足す欄（＋）で、回数・消すの操作は出ない（行ではない）', () => {
    overflowSetup();
    const field = screen.getByDisplayValue('31本目');
    expect(field).toHaveAccessibleName(ADD_ROW_LABEL);
    expect(screen.queryByRole('button', { name: removeNamedLabel('31本目') })).toBeNull();
    expect(screen.queryByRole('button', { name: countMoreLabel('31本目') })).toBeNull();
    expect(screen.queryByRole('button', { name: countMoreLabel('') })).toBeNull();
  });

  it('Given 打っている最中 / When ほかの人が 30 行目を足して上限に達した / Then 足す欄は同じ要素のままで、フォーカスも字も残る', () => {
    renderSetup({ rows: full29, rev: 3, editedBy: AYA });
    const empty = screen.getByLabelText(ADD_ROW_LABEL);
    empty.focus();
    fireEvent.change(empty, { target: { value: '31本' } });
    draftFrame({ rows: [...full29, row('x', 'ほかの人の行')], rev: 4, editedBy: YUU });
    const after = screen.getByLabelText(ADD_ROW_LABEL);
    expect(after).toBe(empty);
    expect(after).toHaveFocus();
    expect(after).toHaveValue('31本');
    draftFrame({ rows: full29, rev: 5, editedBy: YUU });
    expect(screen.getByLabelText(ADD_ROW_LABEL)).toBe(empty);
    expect(empty).toHaveFocus();
  });

  it('Given 打ちかけが残っている / When 欄を空にする / Then 足す欄は同じ要素のままで、フォーカスが残る', () => {
    overflowSetup();
    const field = screen.getByDisplayValue('31本目');
    field.focus();
    fireEvent.change(field, { target: { value: '' } });
    const after = screen.getByLabelText(ADD_ROW_LABEL);
    expect(after).toBe(field);
    expect(after).toHaveFocus();
    expect(screen.queryByText(ROW_LIMIT_OVER_TEXT, { exact: false })).toBeNull();
  });

  it('Given 打ちかけが残っている / When 欄を離れても・時間が経っても / Then 字は消えず、送られない。行の回数を押しても巻き込まない', () => {
    overflowSetup();
    wait(60_000);
    expect(screen.getByDisplayValue('31本目')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: countMoreLabel('n0') }));
    expect(sentNames()).not.toContain('31本目');
    expect(screen.getByDisplayValue('31本目')).toBeInTheDocument();
  });

  it('Given 打ちかけが残っている / When 欄を空にして、ほかの人が 1 行消した / Then 空にした字は送られない', () => {
    const full = overflowSetup();
    fireEvent.change(screen.getByDisplayValue('31本目'), { target: { value: '' } });
    expect(screen.queryByText(ROW_LIMIT_OVER_TEXT, { exact: false })).toBeNull();
    draftFrame({ rows: full.slice(1), rev: 5, editedBy: YUU });
    wait(TYPING_SEND_MS + 10);
    expect(sentNames()).not.toContain('31本目');
    expect(draftsSent()).toHaveLength(0);
  });

  it('Given 打ちかけが残っている / When 欄に字を打ち足す / Then 上限のままなので行にならず、送られず、知らせも残る', () => {
    overflowSetup();
    fireEvent.change(screen.getByDisplayValue('31本目'), { target: { value: '31本目の続き' } });
    wait(60_000);
    expect(draftsSent()).toHaveLength(0);
    expect(screen.getByDisplayValue('31本目の続き')).toHaveAccessibleName(ADD_ROW_LABEL);
    expect(screen.getByText(ROW_LIMIT_OVER_TEXT, { exact: false })).toBeInTheDocument();
  });

  it('Given 打ちかけが残っている / When Enter を押しても上限のまま / Then 行にならず、欄に残って知らせる', () => {
    overflowSetup();
    const field = screen.getByDisplayValue('31本目');
    field.focus();
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(draftsSent()).toHaveLength(0);
    expect(screen.getByDisplayValue('31本目')).toBeInTheDocument();
    expect(screen.getByText(ROW_LIMIT_OVER_TEXT, { exact: false })).toBeInTheDocument();
  });

  it('Given 打ちかけが残っている / When 全部消す / Then 行も打ちかけも空になり、後から空きができても字は送られない', () => {
    overflowSetup();
    fireEvent.click(screen.getByRole('button', { name: CLEAR_ALL }));
    expect(screen.queryByDisplayValue('31本目')).toBeNull();
    expect(screen.queryByText(ROW_LIMIT_OVER_TEXT, { exact: false })).toBeNull();
    draftFrame({ rows: [], rev: 5, editedBy: AYA });
    wait(60_000);
    expect(sentNames()).not.toContain('31本目');
    expect(draftsSent().at(-1)!.rows).toEqual([]);
    expect(draftsSent()).toHaveLength(1);
  });

  it('Given 打ちかけが残っている / When ほかの人が行を消して空きができた / Then 自動では行にならず送られない。字は欄に残り、知らせは消える', () => {
    const full = overflowSetup();
    draftFrame({ rows: full.slice(1), rev: 5, editedBy: YUU });
    wait(60_000);
    expect(draftsSent()).toHaveLength(0);
    expect(screen.getByDisplayValue('31本目')).toHaveAccessibleName(ADD_ROW_LABEL);
    expect(screen.queryByText(ROW_LIMIT_OVER_TEXT, { exact: false })).toBeNull();
  });

  it('Given 空きができても残っている字 / When 利用者が欄を離れる / Then 行にして 1 通だけ送り、欄は空になる', () => {
    const full = overflowSetup();
    draftFrame({ rows: full.slice(1), rev: 5, editedBy: YUU });
    const field = screen.getByDisplayValue('31本目');
    field.focus();
    fireEvent.blur(field);
    expect(draftsSent()).toHaveLength(1);
    expect(draftsSent()[0]!.rows).toHaveLength(30);
    expect(draftsSent()[0]!.rows.at(-1)!.name).toBe('31本目');
    expect(screen.getByLabelText(ADD_ROW_LABEL)).toHaveValue('');
  });

  it('Given 空きがある / When 足す欄で Enter を押す / Then 行にして送り、欄は空のまま同じ要素にフォーカスが残る', () => {
    renderSetup({ rows: [row('a', '朝会')], rev: 1, editedBy: AYA });
    const field = screen.getByLabelText(ADD_ROW_LABEL);
    field.focus();
    fireEvent.change(field, { target: { value: 'レビュー' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(draftsSent()).toHaveLength(1);
    expect(draftsSent()[0]!.rows.map((r) => r.name)).toEqual(['朝会', 'レビュー']);
    expect(screen.getByLabelText(ADD_ROW_LABEL)).toBe(field);
    expect(field).toHaveValue('');
    expect(field).toHaveFocus();
  });

  it('Given 日本語の変換の途中 / When 手が止まる / Then 行にしない。変換が確定しても手止まりでは送らず、Enter で行にして送る', () => {
    renderSetup();
    const field = screen.getByLabelText(ADD_ROW_LABEL);
    field.focus();
    fireEvent.compositionStart(field);
    fireEvent.change(field, { target: { value: 'あさ' } });
    wait(TYPING_SEND_MS * 4);
    expect(draftsSent()).toHaveLength(0);
    expect(field).toHaveValue('あさ');
    fireEvent.compositionEnd(field);
    wait(TYPING_SEND_MS + 10);
    expect(draftsSent()).toHaveLength(0);
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(draftsSent()).toHaveLength(1);
    expect(draftsSent()[0]!.rows.map((r) => r.name)).toEqual(['あさ']);
  });

  /** 空きがあって 250ms で行になった字（返事も届いた）の後の食い違いを見る */
  function committed(): ReturnType<typeof row>[] {
    const full = overflowSetup();
    draftFrame({ rows: full.slice(1), rev: 5, editedBy: YUU });
    const field = screen.getByDisplayValue('31本目');
    field.focus();
    fireEvent.change(field, { target: { value: '' } });
    fireEvent.change(field, { target: { value: '31本目' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(draftsSent()).toHaveLength(1);
    const rows = draftsSent()[0]!.rows;
    draftFrame({ rows, rev: 6, editedBy: AYA });
    return rows;
  }

  it('Given 字が行になって送られた / When ほかの人がその行を消した / Then 消えたままで、送り直さない（生き返らない）', () => {
    const rows = committed();
    draftFrame({ rows: rows.filter((r) => r.name !== '31本目'), rev: 7, editedBy: YUU });
    wait(60_000);
    expect(draftsSent()).toHaveLength(1);
    expect(screen.queryByDisplayValue('31本目')).toBeNull();
  });

  it('Given 字が行になって送られた / When ほかの人がその行の名前を変え、自分がほかの行を打つ / Then 改名が見え、送る用意でも戻さない', () => {
    const rows = committed();
    draftFrame({ rows: rows.map((r) => (r.name === '31本目' ? { ...r, name: '改名' } : r)), rev: 7, editedBy: YUU });
    expect(screen.queryByDisplayValue('改名')).not.toBeNull();
    const other = screen.getByLabelText(destinationNameLabel(1));
    other.focus();
    fireEvent.change(other, { target: { value: 'n1x' } });
    wait(TYPING_SEND_MS + 10);
    expect(draftsSent().at(-1)!.rows.map((r) => r.name)).toContain('改名');
    expect(draftsSent().at(-1)!.rows.map((r) => r.name)).not.toContain('31本目');
  });

  it('Given 上限の用意で打っていた行 / When ほかの人がその行を消して上限のまま / Then 字は捨てず足す欄へ移り、移した知らせが出て、送られない', () => {
    const rows = Array.from({ length: 30 }, (_, i) => row(`r${i}`, `n${i}`));
    renderSetup({ rows, rev: 3, editedBy: AYA });
    const field = screen.getByLabelText(destinationNameLabel(2));
    field.focus();
    fireEvent.change(field, { target: { value: 'n1の続き' } });
    draftFrame({ rows: [rows[0]!, ...rows.slice(2), row('x', 'ほかの人の行')], rev: 4, editedBy: YUU });
    wait(60_000);
    expect(screen.getByDisplayValue('n1の続き')).toHaveAccessibleName(ADD_ROW_LABEL);
    expect(screen.getByDisplayValue('n1の続き')).toHaveFocus();
    expect(screen.getByText(DRAFT_MOVED_TEXT)).toBeInTheDocument();
    expect(screen.getByText(ROW_LIMIT_OVER_TEXT, { exact: false })).toBeInTheDocument();
    expect(sentNames()).not.toContain('n1の続き');
  });

  it('Given 足す欄に字がある / When 打っていた行がもう 1 つ消された / Then 先の字の後ろに空白を挟んで足す（どちらも捨てない）', () => {
    const full = overflowSetup();
    const field = screen.getByLabelText(destinationNameLabel(2));
    field.focus();
    fireEvent.change(field, { target: { value: 'n1の続き' } });
    draftFrame({ rows: [full[0]!, ...full.slice(2), row('y', '別の行')], rev: 5, editedBy: YUU });
    expect(screen.getByDisplayValue('31本目 n1の続き')).toHaveAccessibleName(ADD_ROW_LABEL);
    expect(sentNames()).not.toContain('n1の続き');
  });

  it('Given 打っていた行が消され同時に空きが 2 つできた / When 時間が経つ / Then 移した字は足す欄だけに残り、行にならず送られない。確定で 1 行だけ送る', () => {
    const full = overflowSetup();
    const field = screen.getByLabelText(destinationNameLabel(2));
    field.focus();
    fireEvent.change(field, { target: { value: 'n1の続き' } });
    draftFrame({ rows: [full[0]!, ...full.slice(3)], rev: 5, editedBy: YUU });
    wait(60_000);
    expect(draftsSent()).toHaveLength(0);
    const add = screen.getByLabelText(ADD_ROW_LABEL);
    expect(add).toHaveValue('31本目 n1の続き');
    expect(add).toHaveFocus();
    fireEvent.blur(add);
    expect(draftsSent()).toHaveLength(1);
    expect(draftsSent()[0]!.rows.map((r) => r.name).slice(-2)).toEqual(['ほかの人の行', '31本目 n1の続き']);
  });

  it('Given 名前の空の行が途中にある用意 / When 足す欄に打つ / Then 送る中身は、その空の行と打った行だけ（空の行を増やさない）', () => {
    renderSetup({ rows: [row('a', '朝会'), row('m', ''), row('b', 'レビュー')], rev: 3, editedBy: AYA });
    fireEvent.change(screen.getByLabelText(ADD_ROW_LABEL), { target: { value: '振り返り' } });
    fireEvent.keyDown(screen.getByLabelText(ADD_ROW_LABEL), { key: 'Enter' });
    expect(draftsSent()).toHaveLength(1);
    expect(draftsSent()[0]!.rows.map((r) => r.name)).toEqual(['朝会', '', 'レビュー', '振り返り']);
  });
});

describe('共有の用意: 自分の返事の見分け（外した人の並び・去った人。敵対的レビュー 2 回目）', () => {
  const THREE = [AYA, YUU, KEN];
  const threeFrame = (over: Partial<DraftView> = {}): void => deliver(amidaFrame(null, THREE, draftView(over)));
  const renderThree = (draft: Partial<DraftView>): void => {
    saveResumeIdentity(RESUME);
    render(<App />);
    act(() => {
      latestSocket().open();
      latestSocket().deliver(JOINED);
      latestSocket().deliver(ROSTER_FRAME);
      latestSocket().deliver(amidaFrame(null, THREE, draftView(draft)));
    });
  };
  const base = { rows: [row('a', '朝会'), row('b', 'レビュー')], rev: 1, editedBy: AYA };

  it('Given 名簿と逆の順に外した / When 外した人を送る / Then 名簿の順で送り、サーバーの返事（名簿の順）ですぐ返事待ちが下りる', () => {
    renderThree(base);
    fireEvent.click(screen.getByRole('button', { name: KEN.name }));
    threeFrame({ ...base, excluded: [KEN.id], rev: 2 });
    fireEvent.click(screen.getByRole('button', { name: YUU.name }));
    expect(draftsSent().at(-1)!.excluded).toEqual([YUU.id, KEN.id]);
    threeFrame({ ...base, excluded: [YUU.id, KEN.id], rev: 3 });
    expect(screen.getByRole('button', { name: START_BUTTON })).toBeEnabled();
  });

  it('Given 名簿の順と違う返事が来る / When 返事が届く / Then 中身が同じなら自分の返事として返事待ちを下ろし、その後のほかの人の行を次の送信で消さない', () => {
    renderThree(base);
    fireEvent.click(screen.getByRole('button', { name: KEN.name }));
    threeFrame({ ...base, excluded: [KEN.id], rev: 2 });
    fireEvent.click(screen.getByRole('button', { name: YUU.name }));
    threeFrame({ ...base, excluded: [KEN.id, YUU.id], rev: 3 });
    expect(screen.getByRole('button', { name: START_BUTTON })).toBeEnabled();
    threeFrame({ rows: [...base.rows, row('c', 'ゆうの行')], excluded: [YUU.id, KEN.id], rev: 4, editedBy: YUU });
    expect(screen.getByDisplayValue('ゆうの行')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('switch'));
    expect(draftsSent().at(-1)!.rows.map((r) => r.name)).toEqual(['朝会', 'レビュー', 'ゆうの行']);
  });

  it('Given 外した人が、あみだを開いていない（名簿には居る） / When ほかの人を外す / Then その人を落とさず、開いている人の後に並べて送る', () => {
    renderThree({ ...base, excluded: ['p9'] });
    fireEvent.click(screen.getByRole('button', { name: KEN.name }));
    expect(draftsSent().at(-1)!.excluded).toEqual([KEN.id, 'p9']);
  });
});

/** いちばん新しく送った書き換えの番号 */
/** 3 人（あや・ゆう・けん）の名簿で用意のフレームを届ける */
const deliver3 = (over: Partial<DraftView> = {}): void => deliver(amidaFrame(null, [AYA, YUU, KEN], draftView(over)));
const lastSeq = (): number => draftsSent().at(-1)!.seq;
/** サーバーの返事（`amida.ack`）を、番号を指して届ける。番号を省くと、いちばん新しく送った書き換えへの返事 */
const ack = (outcome: 'applied' | 'unchanged' | 'rejected', seq: number = lastSeq()): void => deliver({ type: 'amida.ack', seq, outcome });
/** 送った書き換えがそのまま当たった（サーバーが配るフレームと、その返事）。`rev` は当たった後の版 */
const applied = (rev: number, seq: number = lastSeq()): void => {
  const sent = draftsSent().find((d) => d.seq === seq)!;
  draftFrame({ rows: sent.rows, excluded: sent.excluded, hidden: sent.hidden, rev, editedBy: AYA });
  ack('applied', seq);
};

/**
 * @requirements #784 PR #789 のレビュー（返事は番号で受ける。送った書き換えの返事待ち・拒否・ほかの人の書き換え）
 */
describe('共有の用意: 返事は番号で受ける', () => {
  it('Given 送った書き換えが 2 つ返事待ち / When 1 つ目の返事（applied）が届く / Then 1 つ目までを下ろし、2 つ目は返事待ちのまま（送った値を見せ続ける）', () => {
    renderSetup({ rows: [row('a', '朝会'), row('b', 'レビュー'), row('c', '夕会')], rev: 1, editedBy: YUU });
    fireEvent.click(screen.getByRole('button', { name: removeNamedLabel('朝会') }));
    const first = lastSeq();
    fireEvent.click(screen.getByRole('button', { name: removeNamedLabel('レビュー') }));
    expect(lastSeq()).toBeGreaterThan(first);
    expect(screen.queryByDisplayValue('レビュー')).toBeNull();
    applied(2, first);
    expect(screen.queryByDisplayValue('レビュー')).toBeNull();
    expect(screen.getByText(DRAFT_SYNCING_TEXT)).toBeInTheDocument();
    applied(3);
    expect(screen.queryByText(DRAFT_SYNCING_TEXT)).toBeNull();
  });

  it('Given 書き換えを送った / When 何も変わらなかった返事（unchanged）が届く / Then 返事待ちを下ろす。知らせは出さず、「始める」の保留も落とさない', () => {
    renderSetup({ rows: [row('a', '朝会'), row('b', 'レビュー')], rev: 1, editedBy: YUU });
    fireEvent.click(screen.getByRole('button', { name: removeNamedLabel('レビュー') }));
    fireEvent.click(screen.getByRole('button', { name: START_BUTTON }));
    expect(startsSent()).toHaveLength(0);
    ack('unchanged');
    expect(screen.queryByText(START_LAPSED_TEXT)).toBeNull();
    expect(screen.queryByText(DRAFT_SYNCING_TEXT)).toBeNull();
    expect(startsSent()).toEqual([{ command: 'amida.start', rev: 1, members: [AYA.id, YUU.id] }]);
  });

  it('Given 書き換えを 2 つ送り「始める」を保留 / When 1 つ目が拒まれる（rejected） / Then 2 つ目の返事待ちも下ろす（届いた用意を正にする）', () => {
    renderSetup({ rows: [row('a', '朝会'), row('b', 'レビュー'), row('c', '夕会')], rev: 1, editedBy: YUU });
    fireEvent.click(screen.getByRole('button', { name: removeNamedLabel('朝会') }));
    const first = lastSeq();
    fireEvent.click(screen.getByRole('button', { name: removeNamedLabel('レビュー') }));
    ack('rejected', first);
    expect(screen.getByDisplayValue('朝会')).toBeInTheDocument();
    expect(screen.getByDisplayValue('レビュー')).toBeInTheDocument();
    expect(screen.queryByText(DRAFT_SYNCING_TEXT)).toBeNull();
  });

  it('Given 送った値が見えている / When 拒まれた返事（rejected）が届く / Then 送った値を下ろしてサーバーの値に戻り、3 秒を待たない。失敗の理由は失敗のフレームで出る', () => {
    renderSetup({ rows: [row('a', '朝会')], rev: 1, editedBy: AYA });
    fireEvent.click(screen.getByRole('button', { name: removeNamedLabel('朝会') }));
    expect(screen.queryByDisplayValue('朝会')).toBeNull();
    deliver({ type: 'error', code: 'AMIDA_DRAFT_RATE_LIMITED', message: 'x' });
    ack('rejected');
    expect(screen.getByDisplayValue('朝会')).toBeInTheDocument();
    expect(screen.getByText(amidaErrorMessageFor('AMIDA_DRAFT_RATE_LIMITED'))).toBeInTheDocument();
    expect(screen.getByRole('button', { name: START_BUTTON })).toBeEnabled();
  });

  it('Given 「始める」を保留している / When 書き換えが拒まれる（rejected） / Then 保留をやめて知らせる（始めない）', () => {
    renderSetup({ rows: [row('a', '朝会'), row('b', 'レビュー')], rev: 1, editedBy: AYA });
    fireEvent.click(screen.getByRole('button', { name: removeNamedLabel('レビュー') }));
    fireEvent.click(screen.getByRole('button', { name: START_BUTTON }));
    expect(screen.getByRole('button', { name: START_PENDING_TEXT })).toBeDisabled();
    ack('rejected');
    expect(startsSent()).toHaveLength(0);
    expect(screen.getByText(START_LAPSED_TEXT)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: START_BUTTON })).toBeEnabled();
  });

  it('Given 書き換えの返事待ちで「始める」を保留 / When 始めるが AMIDA_TOO_FEW_LINES で拒まれる（書き換えの返事ではない失敗） / Then 送った値も保留も落とさない', () => {
    renderSetup({ rows: [row('a', '朝会'), row('b', 'レビュー')], rev: 1, editedBy: YUU });
    fireEvent.click(screen.getByRole('button', { name: removeNamedLabel('レビュー') }));
    fireEvent.click(screen.getByRole('button', { name: START_BUTTON }));
    deliver({ type: 'error', code: 'AMIDA_TOO_FEW_LINES', message: 'x' });
    expect(screen.queryByDisplayValue('レビュー')).toBeNull();
    expect(screen.queryByText(START_LAPSED_TEXT)).toBeNull();
    expect(screen.getByRole('button', { name: START_PENDING_TEXT })).toBeDisabled();
  });

  it('Given 同じ番号の返事が 2 度続けて届く / When 2 度目が届く / Then 後から送った分の返事待ちを下ろさない（返事は番号までだけ下ろす）', () => {
    renderSetup({ rows: [row('a', '朝会'), row('b', 'レビュー'), row('c', '夕会')], rev: 1, editedBy: YUU });
    fireEvent.click(screen.getByRole('button', { name: removeNamedLabel('朝会') }));
    const first = lastSeq();
    fireEvent.click(screen.getByRole('button', { name: removeNamedLabel('レビュー') }));
    ack('applied', first);
    ack('applied', first);
    expect(screen.getByText(DRAFT_SYNCING_TEXT)).toBeInTheDocument();
  });

  it('Given 「始める」を保留している / When 送った値と中身が同じフレームが先に届く（番号の返事はまだ） / Then 返事待ちのまま（同期中の表示が残り、始まらない）。番号の返事で始まる', () => {
    renderSetup({ rows: [row('a', '朝会'), row('b', 'レビュー')], rev: 1, editedBy: YUU });
    fireEvent.click(screen.getByRole('button', { name: removeNamedLabel('レビュー') }));
    fireEvent.click(screen.getByRole('button', { name: START_BUTTON }));
    const sent = draftsSent().at(-1)!;
    // 送った値と同じ中身のフレーム（編集者は自分）。中身の一致では返事とみなさない
    draftFrame({ rows: sent.rows, excluded: sent.excluded, hidden: sent.hidden, rev: 2, editedBy: AYA });
    expect(screen.getByText(DRAFT_SYNCING_TEXT)).toBeInTheDocument();
    expect(startsSent()).toHaveLength(0);
    ack('applied', sent.seq);
    expect(screen.queryByText(DRAFT_SYNCING_TEXT)).toBeNull();
    expect(startsSent()).toEqual([{ command: 'amida.start', rev: 2, members: [AYA.id, YUU.id] }]);
  });

  it('Given 伏せるを 2 回切り替えて中身が元に戻り、返事待ちが 2 つ残っている / When すぐ「始める」を押す / Then 保留になり（始まらない）、返事が全部届いてから始まる', () => {
    renderSetup({ rows: [row('a', '朝会'), row('b', 'レビュー')], rev: 1, editedBy: YUU });
    fireEvent.click(screen.getByRole('switch'));
    const first = lastSeq();
    fireEvent.click(screen.getByRole('switch'));
    fireEvent.click(screen.getByRole('button', { name: START_BUTTON }));
    expect(startsSent()).toHaveLength(0);
    expect(screen.getByRole('button', { name: START_PENDING_TEXT })).toBeDisabled();
    applied(2, first);
    expect(startsSent()).toHaveLength(0);
    applied(3);
    expect(startsSent()).toEqual([{ command: 'amida.start', rev: 3, members: [AYA.id, YUU.id] }]);
  });

  it('Given 「始める」を保留している / When 保留の間に人があみだを開いた（名簿だけのフレーム。版は進まない） / Then 見ていない顔ぶれでは始めず、顔ぶれが変わったと知らせる', () => {
    renderSetup({ rows: [row('a', '朝会'), row('b', 'レビュー')], rev: 1, editedBy: YUU });
    fireEvent.click(screen.getByRole('button', { name: removeNamedLabel('レビュー') }));
    fireEvent.click(screen.getByRole('button', { name: START_BUTTON }));
    expect(screen.getByRole('button', { name: START_PENDING_TEXT })).toBeDisabled();
    deliver(amidaFrame(null, [AYA, YUU, KEN], draftView({ rows: [row('a', '朝会'), row('b', 'レビュー')], rev: 1, editedBy: YUU })));
    const sent = draftsSent().at(-1)!;
    deliver3({ rows: sent.rows, excluded: sent.excluded, hidden: sent.hidden, rev: 2, editedBy: AYA });
    ack('applied', sent.seq);
    expect(startsSent()).toHaveLength(0);
    expect(screen.getByText(START_OTHER_CHANGED_TEXT)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: START_BUTTON })).toBeEnabled();
  });
});

describe('共有の用意: ほかの人の書き換えと名簿だけのフレーム', () => {
  it('Given M1 を送って返事待ち / When ほかの人の行 N が届き、続けて M2 を送る / Then N を消さない', () => {
    renderSetup({ rows: [row('a', '朝会')], rev: 1, editedBy: AYA });
    fireEvent.click(screen.getByRole('switch'));
    expect(draftsSent()).toHaveLength(1);
    draftFrame({ rows: [row('a', '朝会'), row('n', 'ゆうの行')], rev: 2, editedBy: YUU });
    expect(screen.getByDisplayValue('ゆうの行')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: removeNamedLabel('朝会') }));
    expect(draftsSent().at(-1)!.rows.map((r) => r.name)).toEqual(['ゆうの行']);
  });

  it('Given 返事待ちのうちにほかの人の書き換えが届く / When 自分の書き換えが後から当たった（フレームと返事）/ Then 画面は自分の返事になる（後勝ち）', () => {
    renderSetup({ rows: [row('a', '朝会')], rev: 1, editedBy: AYA });
    fireEvent.click(screen.getByRole('switch'));
    const mine = draftsSent()[0]!;
    draftFrame({ rows: [row('a', '朝会'), row('n', 'ゆうの行')], rev: 2, editedBy: YUU });
    draftFrame({ rows: mine.rows, excluded: mine.excluded, hidden: mine.hidden, rev: 3, editedBy: AYA });
    ack('applied', mine.seq);
    expect(screen.queryByDisplayValue('ゆうの行')).toBeNull();
    expect(screen.getByRole('switch')).not.toBeChecked();
  });

  it('Given 行 X を消して返事待ち / When 名簿だけのフレーム（rev が進まない）が届き、続けて行 Y を足す / Then 送る用意に X は戻らない', () => {
    renderSetup({ rows: [row('x', '朝会'), row('z', 'レビュー')], rev: 1, editedBy: YUU });
    fireEvent.click(screen.getByRole('button', { name: removeNamedLabel('朝会') }));
    expect(draftsSent()).toHaveLength(1);
    deliver(amidaFrame(null, [AYA, YUU, KEN], draftView({ rows: [row('x', '朝会'), row('z', 'レビュー')], rev: 1, editedBy: YUU })));
    expect(screen.queryByDisplayValue('朝会')).toBeNull();
    const add = screen.getByLabelText(ADD_ROW_LABEL);
    fireEvent.change(add, { target: { value: '振り返り' } });
    fireEvent.keyDown(add, { key: 'Enter' });
    expect(draftsSent()).toHaveLength(2);
    expect(draftsSent()[1]!.rows.map((r) => r.name)).toEqual(['レビュー', '振り返り']);
  });

  it('Given 返事待ち / When rev が進んでも編集者が自分のフレームが届く / Then 送った値を下ろさない', () => {
    renderSetup({ rows: [row('x', '朝会'), row('z', 'レビュー')], rev: 1, editedBy: YUU });
    fireEvent.click(screen.getByRole('button', { name: removeNamedLabel('朝会') }));
    deliver(amidaFrame(null, [AYA, YUU], draftView({ rows: [row('x', '朝会'), row('z', 'レビュー')], rev: 2, editedBy: AYA })));
    expect(screen.queryByDisplayValue('朝会')).toBeNull();
  });
});

describe('共有の用意: 返事で保険のタイマーを消す', () => {
  it('Given 書き換えへの返事が 50ms で届いた / When 2.9 秒で行に打って「始める」を押し、3 秒を過ぎる / Then 古い保険で保留を取り消さない。自分の返事が届けば始まる', () => {
    renderSetup({ rows: [row('a', '朝会'), row('b', 'レビュー')], rev: 1, editedBy: YUU });
    fireEvent.click(screen.getByRole('switch'));
    wait(50);
    applied(2);
    wait(2850);
    fireEvent.change(screen.getByLabelText(destinationNameLabel(1)), { target: { value: '朝会の進行' } });
    fireEvent.click(screen.getByRole('button', { name: START_BUTTON }));
    expect(screen.getByRole('button', { name: START_PENDING_TEXT })).toBeDisabled();
    wait(200);
    expect(screen.queryByText(START_LAPSED_TEXT)).toBeNull();
    expect(screen.getByRole('button', { name: START_PENDING_TEXT })).toBeDisabled();
    wait(TYPING_SEND_MS);
    expect(draftsSent().at(-1)!.rows[0]!.name).toBe('朝会の進行');
    applied(3);
    expect(startsSent()).toHaveLength(1);
  });

  it('Given 返事が来ない書き換え / When 3 秒たつ / Then 保険で返事待ちを下ろし、保留していた「始める」は落として知らせる', () => {
    renderSetup({ rows: [row('a', '朝会'), row('b', 'レビュー')], rev: 1, editedBy: AYA });
    fireEvent.click(screen.getByRole('button', { name: removeNamedLabel('レビュー') }));
    fireEvent.click(screen.getByRole('button', { name: START_BUTTON }));
    wait(3100);
    expect(screen.getByText(START_LAPSED_TEXT)).toBeInTheDocument();
    expect(startsSent()).toHaveLength(0);
  });
});

describe('共有の用意: 返事待ちの外した人と足す欄', () => {
  it('Given 3 人のうち 1 人を外して返事待ち / When その人が去った名簿が届き、続けて別の書き換えを送る / Then 返事待ちの外した人を落とさない', () => {
    saveResumeIdentity(RESUME);
    render(<App />);
    const rows = [row('a', '朝会'), row('b', 'レビュー')];
    act(() => {
      latestSocket().open();
      latestSocket().deliver(JOINED);
      latestSocket().deliver(ROSTER_FRAME);
      latestSocket().deliver(amidaFrame(null, [AYA, YUU, KEN], draftView({ rows, rev: 1, editedBy: AYA })));
    });
    fireEvent.click(screen.getByRole('button', { name: KEN.name }));
    expect(draftsSent().at(-1)!.excluded).toEqual([KEN.id]);
    deliver(amidaFrame(null, [AYA, YUU], draftView({ rows, rev: 1, editedBy: AYA })));
    fireEvent.click(screen.getByRole('switch'));
    expect(draftsSent().at(-1)!.excluded).toEqual([KEN.id]);
  });

  it('Given 行が 0 で足す欄に「朝会」を打った / When 「始める」を押す / Then 押せて、欄が行になって送られ、返事のあと始まる', () => {
    renderSetup();
    fireEvent.change(screen.getByLabelText(ADD_ROW_LABEL), { target: { value: '朝会' } });
    expect(screen.getByRole('button', { name: START_BUTTON })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: START_BUTTON }));
    expect(startsSent()).toHaveLength(0);
    expect(draftsSent()).toHaveLength(1);
    expect(draftsSent()[0]!.rows.map((r) => r.name)).toEqual(['朝会']);
    expect(screen.getByRole('button', { name: START_PENDING_TEXT })).toBeDisabled();
    applied(1);
    expect(startsSent()).toHaveLength(1);
  });
});

describe('共有の用意: 始めるの二度押し', () => {
  it('Given 「始める」を送った直後 / When ほかの人の用意のフレームが届き、もう一度押す / Then amida.start は 1 通だけ（回が始まる前に押せる状態へ戻らない）', () => {
    renderSetup({ rows: [row('a', '朝会'), row('b', 'レビュー')], rev: 1, editedBy: YUU });
    fireEvent.click(screen.getByRole('button', { name: START_BUTTON }));
    expect(startsSent()).toHaveLength(1);
    // ほかの人の用意だけが変わったフレーム（回は始まっていない）
    draftFrame({ rows: [row('a', '朝会'), row('b', 'レビュー'), row('c', '夕会')], rev: 2, editedBy: KEN });
    fireEvent.click(screen.getByRole('button', { name: START_BUTTON }));
    expect(startsSent()).toHaveLength(1);
  });

  it('Given 「始める」を送った / When 失敗のフレームが届く / Then 押せる状態に戻り、もう一度始められる', () => {
    renderSetup({ rows: [row('a', '朝会'), row('b', 'レビュー')], rev: 1, editedBy: YUU });
    fireEvent.click(screen.getByRole('button', { name: START_BUTTON }));
    deliver({ type: 'error', code: 'AMIDA_DRAFT_CHANGED', message: 'x' });
    fireEvent.click(screen.getByRole('button', { name: START_BUTTON }));
    expect(startsSent()).toHaveLength(2);
  });
});

describe('共有の用意: 行の識別子の作り方', () => {
  it('Given crypto.randomUUID が無い文脈（http の LAN など） / When 足す欄から行を足す / Then 行が足せて、識別子は境界の形（英数字・- ・_ の 1〜16 字）に合う', () => {
    vi.stubGlobal('crypto', {});
    renderSetup();
    const add = screen.getByLabelText(ADD_ROW_LABEL);
    fireEvent.change(add, { target: { value: '朝会' } });
    fireEvent.keyDown(add, { key: 'Enter' });
    expect(draftsSent()).toHaveLength(1);
    expect(draftsSent()[0]!.rows[0]!.id).toMatch(/^[A-Za-z0-9_-]{1,16}$/);
  });

  it('Given randomUUID が無い / When 続けて 100 回作る / Then 識別子は境界の形に合い、重ならない', () => {
    vi.stubGlobal('crypto', {});
    const ids = Array.from({ length: 100 }, () => makeRowId());
    expect(ids.every((id) => /^[A-Za-z0-9_-]{1,16}$/.test(id))).toBe(true);
    expect(new Set(ids).size).toBe(100);
  });
});
