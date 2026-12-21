import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_GUESTS, type DraftView } from '@tasuki/amida-core';
import { saveResumeIdentity } from '@tasuki/sync-client';
import { App } from '../src/App';
import {
  GUEST_ADD_BUTTON,
  GUEST_INPUT_LABEL,
  GUEST_PROBLEM_TEXT,
  MEMBERS_HEADING,
  START_BUTTON,
  estimateText,
  guestRemoveLabel,
  membersSummaryText,
} from '../src/copy';
import { checkGuestName, makeGuestId, withGuest, withoutGuest } from '../src/setup/guests';
import { EMPTY_MODEL } from '../src/setup/draft-editing';
import { AYA, JOINED, RESUME, ROSTER_FRAME, ScriptedWebSocket, YUU, amidaFrame, draftView, latestSocket } from './support/amida-states';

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

const guest = (id: string, name: string) => ({ id, name });
const row = (id: string, name: string, count = 1) => ({ id, name, count });

describe('checkGuestName（足そうとしている名前の先読み）', () => {
  const present = [AYA, YUU];

  it('Given 前後・中の空白 / When 検める / Then 表示名の規約で正規化した名前を返す', () => {
    expect(checkGuestName('  ゲスト　\t太郎  ', present, [])).toEqual({ ok: true, name: 'ゲスト 太郎' });
  });

  it('Given 空白だけ・字面の無い字 / When 検める / Then invalid', () => {
    expect(checkGuestName('   ', present, [])).toEqual({ ok: false, problem: 'invalid' });
    expect(checkGuestName('\u200d', present, [])).toEqual({ ok: false, problem: 'invalid' });
  });

  it('Given 上限を超える長さ（正規化の後） / When 検める / Then invalid', () => {
    expect(checkGuestName('あ'.repeat(41), present, [])).toEqual({ ok: false, problem: 'invalid' });
    expect(checkGuestName('あ'.repeat(40), present, []).ok).toBe(true);
  });

  it('Given いる人・足したゲストと同じ名前（大文字小文字・前後の空白を問わない） / When 検める / Then taken', () => {
    expect(checkGuestName('あや', present, [])).toEqual({ ok: false, problem: 'taken' });
    expect(checkGuestName('  ゆう ', present, [])).toEqual({ ok: false, problem: 'taken' });
    expect(checkGuestName('ALICE', [{ id: 'p9', name: 'alice' }], [])).toEqual({ ok: false, problem: 'taken' });
    expect(checkGuestName('ほか', present, [guest('g-1', 'ほか')])).toEqual({ ok: false, problem: 'taken' });
  });

  it('Given ゲストが上限 / When 検める / Then full（上限未満なら通る）', () => {
    const many = Array.from({ length: MAX_GUESTS }, (_, i) => guest(`g-${i}`, `ゲスト${i}`));
    expect(checkGuestName('新しい人', present, many)).toEqual({ ok: false, problem: 'full' });
    expect(checkGuestName('新しい人', present, many.slice(1)).ok).toBe(true);
  });

  it('Given ゲストの ID / When 作る / Then g- で始まる形（核の ID の形に合う）', () => {
    expect(makeGuestId(() => 'abc123def456')).toBe('g-abc123def456');
    expect(makeGuestId(() => 'x'.repeat(40))).toMatch(/^g-[A-Za-z0-9_-]{1,16}$/);
  });

  it('Given 用意 / When ゲストを足す・消す / Then 末尾へ足し、ID で消す（配列は共有しない）', () => {
    const a = withGuest(EMPTY_MODEL, guest('g-1', '一'));
    const b = withGuest(a, guest('g-2', '二'));
    expect(b.guests).toEqual([guest('g-1', '一'), guest('g-2', '二')]);
    expect(a.guests).toEqual([guest('g-1', '一')]);
    expect(withoutGuest(b, 'g-1').guests).toEqual([guest('g-2', '二')]);
    expect(withoutGuest(b, 'g-9')).toEqual(b);
  });
});

const deliver = (msg: unknown): void => {
  act(() => {
    latestSocket().deliver(msg);
  });
};
const draftFrame = (over: Partial<DraftView> = {}): void => deliver(amidaFrame(null, [AYA, YUU], draftView(over)));
type Sent = { seq: number; rows: { id: string; name: string; count: number }[]; excluded: string[]; guests: { id: string; name: string }[]; hidden: boolean };
const draftsSent = (): Sent[] =>
  latestSocket()
    .sentJson()
    .filter((c) => c.command === 'amida.draft') as never;
const startsSent = (): Record<string, unknown>[] => latestSocket().sentJson().filter((c) => c.command === 'amida.start');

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

const membersBox = () => screen.getByRole('region', { name: MEMBERS_HEADING });
const addGuest = (name: string): void => {
  fireEvent.change(screen.getByLabelText(GUEST_INPUT_LABEL), { target: { value: name } });
  fireEvent.click(screen.getByRole('button', { name: GUEST_ADD_BUTTON }));
};

/**
 * @requirements #786 用意の段で、ルームにいない人（ゲスト）を名前だけで割り振る人に足す
 */
describe('用意の段のゲスト', () => {
  it('Given 用意の段 / When 名前を入れて足す / Then 正規化した名前で amida.draft を送り（ゲストの ID は g- で始まる）、欄は空になる', () => {
    renderSetup({ rows: [row('a', '朝会'), row('b', '夕会')], rev: 1, editedBy: AYA });
    addGuest('  ゲスト　太郎 ');
    const sent = draftsSent();
    expect(sent).toHaveLength(1);
    expect(sent[0]!.guests).toHaveLength(1);
    expect(sent[0]!.guests[0]!.name).toBe('ゲスト 太郎');
    expect(sent[0]!.guests[0]!.id).toMatch(/^g-[A-Za-z0-9_-]{1,16}$/);
    expect(screen.getByLabelText(GUEST_INPUT_LABEL)).toHaveValue('');
  });

  it('Given ほかの人が足したゲストの用意が届く / When 描く / Then 札に出て、割り振る人の人数・くじの列に数える。消すと外れる', () => {
    renderSetup({ rows: [row('a', '朝会')], guests: [guest('g-1', 'ゲストA')], rev: 2, editedBy: YUU });
    expect(within(membersBox()).getByText('ゲストA')).toBeInTheDocument();
    // 割り振る人 = いる 2 人 + ゲスト 1 人 = 3 人 → 行き先 1 つでも 3 列・1 人 1 列
    expect(screen.getByText(estimateText(3, 1), { exact: false })).toBeInTheDocument();
    expect(screen.getByText(membersSummaryText(2, 2, 1))).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: guestRemoveLabel('ゲストA') }));
    const sent = draftsSent();
    expect(sent).toHaveLength(1);
    expect(sent[0]!.guests).toEqual([]);
  });

  it('Given いる人と同じ名前 / When 足す / Then 送らず理由を出し、字は残る。名前を直すと理由は消える', () => {
    renderSetup({ rows: [row('a', '朝会')], rev: 1, editedBy: AYA });
    addGuest('ゆう');
    expect(draftsSent()).toHaveLength(0);
    expect(screen.getByRole('alert')).toHaveTextContent(GUEST_PROBLEM_TEXT.taken);
    expect(screen.getByLabelText(GUEST_INPUT_LABEL)).toHaveValue('ゆう');
    fireEvent.change(screen.getByLabelText(GUEST_INPUT_LABEL), { target: { value: 'ゆうき' } });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('Given 空白だけ / When 足す / Then 足すボタンは押せず、何も送らない', () => {
    renderSetup({ rows: [row('a', '朝会')], rev: 1, editedBy: AYA });
    fireEvent.change(screen.getByLabelText(GUEST_INPUT_LABEL), { target: { value: '   ' } });
    expect(screen.getByRole('button', { name: GUEST_ADD_BUTTON })).toBeDisabled();
    expect(draftsSent()).toHaveLength(0);
  });

  it('Given ゲストが上限 / When 足す / Then 理由を出して送らない', () => {
    const many = Array.from({ length: MAX_GUESTS }, (_, i) => guest(`g-${i}`, `ゲスト${i}`));
    renderSetup({ rows: [row('a', '朝会')], guests: many, rev: 1, editedBy: AYA });
    addGuest('もう 1 人');
    expect(screen.getByRole('alert')).toHaveTextContent(GUEST_PROBLEM_TEXT.full);
    expect(draftsSent()).toHaveLength(0);
  });

  it('Given ゲストが居る用意 / When 始める / Then 始めるに運ぶ割り振る人の ID は、いる人だけ（ゲストは版が守る）', () => {
    renderSetup({ rows: [row('a', '朝会'), row('b', '夕会')], guests: [guest('g-1', 'ゲストA')], rev: 4, editedBy: AYA });
    fireEvent.click(screen.getByRole('button', { name: START_BUTTON }));
    expect(startsSent()).toEqual([{ command: 'amida.start', rev: 4, members: [AYA.id, YUU.id] }]);
  });

  it('Given いる人を全員外し、ゲストだけが居る / When 見る / Then 始められる（割り振る人にゲストが数えられる）', () => {
    renderSetup({ rows: [row('a', '朝会'), row('b', '夕会')], excluded: [AYA.id, YUU.id], guests: [guest('g-1', 'ゲストA')], rev: 4, editedBy: AYA });
    expect(screen.getByRole('button', { name: START_BUTTON })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: START_BUTTON }));
    expect(startsSent()).toEqual([{ command: 'amida.start', rev: 4, members: [] }]);
  });

  it('Given 行き先が足りない / When ゲストを数えると多い方が列になる / Then 見積もりに出る', () => {
    renderSetup({ rows: [row('a', '朝会'), row('b', '夕会')], guests: [guest('g-1', 'ゲストA'), guest('g-2', 'ゲストB')], rev: 1, editedBy: AYA });
    // 行き先 2・割り振る人 4（いる 2 + ゲスト 2）→ 4 列・1 人 1 列
    expect(screen.getByText(estimateText(4, 1), { exact: false })).toBeInTheDocument();
  });

  it('Given サーバーが同名を拒んだ（名簿には居るが開いていない人） / When エラーが届く / Then 理由を出し、画面はサーバーの用意に戻る', () => {
    renderSetup({ rows: [row('a', '朝会')], rev: 1, editedBy: AYA });
    addGuest('ほかの人');
    const seq = draftsSent()[0]!.seq;
    deliver({ type: 'error', code: 'AMIDA_GUEST_NAME_TAKEN', message: 'x' });
    deliver({ type: 'amida.ack', seq, outcome: 'rejected' });
    expect(screen.getByRole('alert')).toHaveTextContent('同じ名前の人がいます');
    expect(within(membersBox()).queryByText('ほかの人')).toBeNull();
  });
});
