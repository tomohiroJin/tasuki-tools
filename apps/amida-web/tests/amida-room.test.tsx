import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { amidaErrorMessageFor, type RoundView } from '@tasuki/amida-core';
import { saveResumeIdentity } from '@tasuki/sync-client';
import { App } from '../src/App';
import {
  FILL_BUTTON,
  HIDDEN_DESTINATION,
  HIDDEN_LABEL,
  MEMBERS_HEADING,
  RESET_BUTTON,
  START_BUTTON,
  VIEW_ONLY_TEXT,
  destinationCountLabel,
  destinationNameLabel,
  estimateText,
  remainingText,
  selfName,
} from '../src/copy';
import { loadLastRows } from '../src/storage/templates';
import { AYA, JOINED, KEN, RESUME, ROSTER_FRAME, ScriptedWebSocket, YUU, amidaFrame, latestSocket, pickingRound } from './support/amida-states';

vi.mock('../src/router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/router')>()),
  redirectTo: vi.fn(),
}));

beforeEach(() => {
  ScriptedWebSocket.instances = [];
  vi.stubGlobal('WebSocket', ScriptedWebSocket);
  localStorage.clear();
  window.history.replaceState(null, '', '/amida/?room=R1');
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function renderRoom(round: RoundView | null | undefined, present = [AYA, YUU]): void {
  saveResumeIdentity(RESUME);
  render(<App />);
  act(() => {
    latestSocket().open();
    if (round === undefined) return;
    latestSocket().deliver(JOINED);
    latestSocket().deliver(ROSTER_FRAME);
    latestSocket().deliver(amidaFrame(round, present));
  });
}

const deliver = (msg: unknown): void => {
  act(() => {
    latestSocket().deliver(msg);
  });
};

/** 送ったコマンド（参加の命令を除く） */
const commands = (): Record<string, unknown>[] => latestSocket().sentJson().filter((c) => typeof c.command === 'string' && c.command.startsWith('amida.'));

/**
 * @requirements #735 設計 §4.1・§4.2（入口と用意の画面）
 */
describe('あみだくじの入口', () => {
  it('Given ?room= の URL / When 開く / Then ?tool=amida で同期サーバーへつなぐ', () => {
    renderRoom(undefined);
    expect(latestSocket().url).toMatch(/\/ws\?tool=amida$/);
  });
});

describe('用意の画面', () => {
  it('Given 回が無い / When 参加する / Then 行き先の行・割り振る人（既定は全員）・「行き先を伏せる」（既定は入）が出る', () => {
    renderRoom(null);
    expect(screen.getByLabelText(destinationNameLabel(1))).toBeInTheDocument();
    const members = screen.getByRole('group', { name: MEMBERS_HEADING });
    expect(within(members).getByRole('checkbox', { name: selfName('あや') })).toBeChecked();
    expect(within(members).getByRole('checkbox', { name: 'ゆう' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: HIDDEN_LABEL })).toBeChecked();
  });

  it('Given 名前と回数を入れた / When 始める / Then 展開した行き先・全員・伏せるを送り、行き先を次の既定に覚える', () => {
    renderRoom(null);
    fireEvent.change(screen.getByLabelText(destinationNameLabel(1)), { target: { value: '朝会' } });
    fireEvent.change(screen.getByLabelText(destinationCountLabel(1)), { target: { value: '3' } });
    expect(screen.getByText(estimateText(3, 2), { exact: false })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: START_BUTTON }));
    expect(commands()).toEqual([{ command: 'amida.start', destinations: ['朝会 1', '朝会 2', '朝会 3'], memberIds: ['p1', 'p2'], hidden: true }]);
    expect(loadLastRows(localStorage)).toEqual([{ name: '朝会', count: 3 }]);
  });

  it('Given 回数の欄 / When 消してから 5 を打つ / Then 空のまま打てて 5 になる（1 に戻って 15 にならない）・空のまま離れると最後の数に戻る（/code-review の指摘）', () => {
    renderRoom(null);
    const count = () => screen.getByLabelText(destinationCountLabel(1));
    fireEvent.change(screen.getByLabelText(destinationNameLabel(1)), { target: { value: '朝会' } });
    fireEvent.change(count(), { target: { value: '' } });
    expect(count()).toHaveValue(null);
    fireEvent.change(count(), { target: { value: '5' } });
    expect(count()).toHaveValue(5);
    expect(screen.getByText(estimateText(5, 3), { exact: false })).toBeInTheDocument();
    fireEvent.change(count(), { target: { value: '' } });
    fireEvent.blur(count());
    expect(count()).toHaveValue(5);
  });

  it('Given 1 人を外し、伏せるを切った / When 始める / Then 外した人は送らず、hidden は偽', () => {
    renderRoom(null, [AYA, YUU, KEN]);
    fireEvent.change(screen.getByLabelText(destinationNameLabel(1)), { target: { value: 'レビュー' } });
    fireEvent.click(screen.getByRole('checkbox', { name: 'ゆう' }));
    fireEvent.click(screen.getByRole('checkbox', { name: HIDDEN_LABEL }));
    fireEvent.click(screen.getByRole('button', { name: START_BUTTON }));
    expect(commands()).toEqual([{ command: 'amida.start', destinations: ['レビュー'], memberIds: ['p1', 'p3'], hidden: false }]);
  });

  it('Given 名前の無い行 / When 見る / Then 始めるは押せず、理由を字で出す', () => {
    renderRoom(null);
    expect(screen.getByRole('button', { name: START_BUTTON })).toBeDisabled();
    expect(screen.getByText('名前の無い行き先があります')).toBeInTheDocument();
  });

  it('Given 前に始めた行き先を覚えている / When 用意の画面を開く / Then その行き先が既定で入っている', () => {
    localStorage.setItem('tasuki.amida.last-destinations', JSON.stringify({ version: 1, items: [{ rows: [{ name: 'ふりかえり', count: 2 }] }] }));
    renderRoom(null);
    expect(screen.getByLabelText(destinationNameLabel(1))).toHaveValue('ふりかえり');
    expect(screen.getByLabelText(destinationCountLabel(1))).toHaveValue(2);
  });

  it('Given 行を 2 つにした / When 2 行目を上へ・1 行目を消す / Then 並びが変わる', () => {
    renderRoom(null);
    fireEvent.change(screen.getByLabelText(destinationNameLabel(1)), { target: { value: 'A' } });
    fireEvent.click(screen.getByRole('button', { name: '行き先を足す' }));
    fireEvent.change(screen.getByLabelText(destinationNameLabel(2)), { target: { value: 'B' } });
    fireEvent.click(screen.getByRole('button', { name: '行き先 2 を上へ' }));
    expect(screen.getByLabelText(destinationNameLabel(1))).toHaveValue('B');
    fireEvent.click(screen.getByRole('button', { name: '行き先 1 を消す' }));
    expect(screen.getByLabelText(destinationNameLabel(1))).toHaveValue('A');
    expect(screen.queryByLabelText(destinationNameLabel(2))).not.toBeInTheDocument();
  });

  it('Given サーバーがエラーフレームを返した / When 受ける / Then amida-core の文言を出す', () => {
    renderRoom(null);
    deliver({ type: 'error', code: 'AMIDA_MEMBER_NOT_PRESENT', message: 'x' });
    expect(screen.getByRole('alert')).toHaveTextContent(amidaErrorMessageFor('AMIDA_MEMBER_NOT_PRESENT'));
  });
});

/**
 * @requirements #735 設計 §4.3（選ぶ）
 */
describe('選ぶ画面', () => {
  const lineButton = (index: number) => within(screen.getByRole('list', { name: 'くじの列' })).getAllByRole('button')[index]!;

  it('Given 伏せた回 / When 見る / Then 列の下は「？」・上は持ち主の名前、あと選べる数が出る', () => {
    renderRoom(pickingRound());
    expect(lineButton(0)).toHaveTextContent('あや');
    expect(lineButton(0)).toHaveTextContent(HIDDEN_DESTINATION);
    expect(lineButton(2)).toHaveTextContent('ゆう');
    expect(screen.getByText(remainingText(1))).toBeInTheDocument();
  });

  it('Given 伏せない回 / When 見る / Then 列の下に行き先（無い列は「お休み」）', () => {
    renderRoom(pickingRound({ hidden: false, destinations: ['朝会', 'レビュー', null, null] }));
    expect(lineButton(1)).toHaveTextContent('レビュー');
    expect(lineButton(3)).toHaveTextContent('お休み');
  });

  it('Given 割り振る人 / When 空いている列・自分の列を押す / Then claim・unclaim を送る（他人の列は押せない）', () => {
    renderRoom(pickingRound());
    fireEvent.click(lineButton(1));
    deliver(amidaFrame(pickingRound()));
    fireEvent.click(lineButton(0));
    expect(commands()).toEqual([
      { command: 'amida.claim', line: 1 },
      { command: 'amida.unclaim', line: 0 },
    ]);
    expect(lineButton(2)).toBeDisabled();
  });

  it('Given 持てる数に達した / When 見る / Then 空いている列は押せず、自分の列は押せる', () => {
    renderRoom(pickingRound({ lines: [{ owner: 'p1' }, { owner: 'p1' }, { owner: 'p2' }, { owner: null }] }));
    expect(lineButton(3)).toBeDisabled();
    expect(lineButton(0)).toBeEnabled();
    expect(screen.getByText(remainingText(0))).toBeInTheDocument();
  });

  it('Given 4 列・3 人で自分 1 本・ゆう 2 本 / When 見る / Then 枠（2）に届いていなくても、のこり 1 本はけんの取り分なので押せず「あと 0 列」（/code-review の指摘）', () => {
    renderRoom(
      pickingRound({ members: [AYA, YUU, KEN], lines: [{ owner: 'p1' }, { owner: 'p2' }, { owner: 'p2' }, { owner: null }] }),
    );
    expect(lineButton(3)).toBeDisabled();
    expect(screen.getByText(remainingText(0))).toBeInTheDocument();
  });

  it('Given 割り振る人でない（後から来た） / When 見る / Then 列は押せず「見るだけ」と出る', () => {
    // 空いた列が残り、取り分の上でも 1 本空いている形（割り振る人なら押せる。見るだけの人は押せないことを見る）
    renderRoom(
      pickingRound({
        members: [YUU, KEN],
        lineCount: 5,
        quota: 3,
        lines: [{ owner: 'p2' }, { owner: 'p2' }, { owner: 'p3' }, { owner: 'p3' }, { owner: null }],
      }),
    );
    expect(screen.getByText(VIEW_ONLY_TEXT)).toBeInTheDocument();
    expect(lineButton(4)).toBeDisabled();
  });

  it('Given 選ぶ段 / When 「ランダムに当てはめる」「やり直す」を押す / Then fill・reset を送る', () => {
    renderRoom(pickingRound());
    fireEvent.click(screen.getByRole('button', { name: FILL_BUTTON }));
    deliver(amidaFrame(pickingRound()));
    fireEvent.click(screen.getByRole('button', { name: RESET_BUTTON }));
    expect(commands()).toEqual([{ command: 'amida.fill' }, { command: 'amida.reset' }]);
  });

  it('Given 送ってから返事が無い / When 見る / Then 二重に押せない（返事のフレームで戻る）', () => {
    renderRoom(pickingRound());
    fireEvent.click(lineButton(1));
    expect(lineButton(3)).toBeDisabled();
    expect(screen.getByRole('button', { name: FILL_BUTTON })).toBeDisabled();
    deliver(amidaFrame(pickingRound({ lines: [{ owner: 'p1' }, { owner: 'p1' }, { owner: 'p2' }, { owner: null }] })));
    expect(screen.getByRole('button', { name: FILL_BUTTON })).toBeEnabled();
  });
});
