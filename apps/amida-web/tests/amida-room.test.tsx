import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { amidaErrorMessageFor, type DraftView, type RoundView } from '@tasuki/amida-core';
import { saveResumeIdentity } from '@tasuki/sync-client';
import { App } from '../src/App';
import {
  ADD_ROW_LABEL,
  CLEARED_TEXT,
  CLEAR_ALL,
  FILL_BUTTON,
  HIDDEN_FOOT_LABEL,
  HIDDEN_LABEL,
  LAST_DESTINATIONS_NAME,
  MEMBERS_HEADING,
  RESET_BUTTON,
  START_BUTTON,
  TEMPLATE_TOGGLE,
  UNDO_CLEAR,
  VIEW_ONLY_TEXT,
  countLessLabel,
  countMoreLabel,
  countValueText,
  destinationNameLabel,
  estimateText,
  footTraceLabel,
  lineButtonLabel,
  POOL_BUTTON,
  POOL_NOTE,
  remainingText,
  removeNamedLabel,
  selfName,
  templateApplyLabel,
} from '../src/copy';
import { loadLastRows } from '../src/storage/templates';
import { redirectTo } from '../src/router';
import { AYA, JOINED, KEN, RESUME, ROSTER_FRAME, ScriptedWebSocket, YUU, amidaFrame, draftView, latestSocket, pickingRound } from './support/amida-states';

vi.mock('../src/router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/router')>()),
  redirectTo: vi.fn(),
}));

/** サーバーの代わりに数える用意の版と、いま開いている人（echoDraft が使う） */
let rev = 0;
let presentNow = [AYA, YUU];

beforeEach(() => {
  rev = 0;
  presentNow = [AYA, YUU];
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
    latestSocket().deliver(amidaFrame(round, present, round === null ? draftView() : undefined));
  });
  presentNow = present;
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

/**
 * サーバーの代わり: 最後に送った用意を、次の版の用意として全員へ配る（中身が同じなら、本物と同じく何も配らない）。
 */
function echoDraft(by = AYA): void {
  const sent = commands()
    .filter((c) => c.command === 'amida.draft')
    .at(-1);
  if (sent === undefined) return;
  rev += 1;
  deliver(
    amidaFrame(
      null,
      presentNow,
      draftView({ rows: sent.rows as DraftView['rows'], excluded: sent.excluded as string[], hidden: sent.hidden as boolean, rev, editedBy: by }),
    ),
  );
  // 本物のサーバーと同じく、配ったあとに番号つきの返事を返す
  deliver({ type: 'amida.ack', seq: sent.seq, outcome: 'applied' });
}

/** 行き先の最後の空の欄（読み上げ名は「行き先を足す」）に入れ、欄を離れて送り、サーバーの返しを受ける */
const addDestination = (name: string): void => {
  const field = screen.getByLabelText(ADD_ROW_LABEL);
  fireEvent.change(field, { target: { value: name } });
  fireEvent.blur(field);
  echoDraft();
};
/** 押して、サーバーの返しを受ける */
const click = (element: HTMLElement): void => {
  fireEvent.click(element);
  echoDraft();
};
const members = () => screen.getByRole('region', { name: MEMBERS_HEADING });

describe('用意の画面', () => {
  it('Given 回が無い / When 参加する / Then 空の欄が 1 つ・割り振る人の札（既定は全員が入）・「行き先を開くまで伏せる」（既定は入）が出る', () => {
    renderRoom(null);
    expect(screen.getByLabelText(ADD_ROW_LABEL)).toHaveValue('');
    expect(screen.queryByLabelText(destinationNameLabel(1))).not.toBeInTheDocument();
    expect(within(members()).getByRole('button', { name: selfName('あや') })).toHaveAttribute('aria-pressed', 'true');
    expect(within(members()).getByRole('button', { name: 'ゆう' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('switch', { name: HIDDEN_LABEL })).toBeChecked();
  });

  it('Given 空の欄 / When 字を入れる / Then その行になり回数と消すが出て、次の空の欄ができる（空の欄に回数・消すは無い）', () => {
    renderRoom(null);
    expect(screen.queryByRole('group', { name: /の回数/ })).not.toBeInTheDocument();
    addDestination('朝会');
    expect(screen.getByLabelText(destinationNameLabel(1))).toHaveValue('朝会');
    expect(screen.getByRole('button', { name: countMoreLabel('朝会') })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: removeNamedLabel('朝会') })).toBeInTheDocument();
    expect(screen.getByLabelText(ADD_ROW_LABEL)).toHaveValue('');
  });

  it('Given 行き先の欄 / When Enter を押す / Then 次の欄へ移る（変換中の Enter では移らない）', () => {
    renderRoom(null);
    addDestination('朝会');
    const first = screen.getByLabelText(destinationNameLabel(1));
    first.focus();
    fireEvent.keyDown(first, { key: 'Enter', isComposing: true, keyCode: 229 });
    expect(first).toHaveFocus();
    fireEvent.keyDown(first, { key: 'Enter' });
    expect(screen.getByLabelText(ADD_ROW_LABEL)).toHaveFocus();
  });

  it('Given 名前と回数を入れた / When 始める / Then 見ている用意の版（rev）と割り振る人の ID を送り、行き先を次の前回の行き先に覚える', () => {
    renderRoom(null);
    addDestination('朝会');
    click(screen.getByRole('button', { name: countMoreLabel('朝会') }));
    click(screen.getByRole('button', { name: countMoreLabel('朝会') }));
    expect(screen.getByText(countValueText(3))).toBeInTheDocument();
    expect(screen.getByText(estimateText(3, 2), { exact: false })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: START_BUTTON }));
    expect(commands().at(-1)).toEqual({ command: 'amida.start', rev: 3, members: [AYA.id, YUU.id] });
    expect(loadLastRows(localStorage)).toEqual([{ name: '朝会', count: 3 }]);
  });

  it('Given 朝会 ×3 / When 名前を消して打ち直す / Then 回数は 3 のままで、行は増えも減りもしない（名前の編集で回数を失わない）', () => {
    renderRoom(null);
    addDestination('朝会');
    click(screen.getByRole('button', { name: countMoreLabel('朝会') }));
    click(screen.getByRole('button', { name: countMoreLabel('朝会') }));
    expect(screen.getByText(countValueText(3))).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(destinationNameLabel(1)), { target: { value: '' } });
    // 名前を空にしても行のまま（回数を持ったまま）。足す欄とは別で、足す欄はほかに増えない
    expect(screen.queryByLabelText(destinationNameLabel(2))).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(destinationNameLabel(1)), { target: { value: 'レビュー' } });
    expect(screen.getByLabelText(destinationNameLabel(1))).toHaveValue('レビュー');
    expect(screen.getByText(countValueText(3))).toBeInTheDocument();
    expect(screen.getByLabelText(ADD_ROW_LABEL)).toHaveValue('');
  });

  it('Given 回数 1 / When 見る / Then 少なくは押せない。1 つ多く・少なくで回数が動く', () => {
    renderRoom(null);
    addDestination('朝会');
    expect(screen.getByRole('button', { name: countLessLabel('朝会') })).toBeDisabled();
    click(screen.getByRole('button', { name: countMoreLabel('朝会') }));
    expect(screen.getByText(countValueText(2))).toBeInTheDocument();
    click(screen.getByRole('button', { name: countLessLabel('朝会') }));
    expect(screen.getByText(countValueText(1))).toBeInTheDocument();
  });

  it('Given 回数が列の上限 / When 見る / Then 「＋」は押せない', () => {
    renderRoom(null);
    addDestination('朝会');
    for (let i = 1; i < 30; i++) click(screen.getByRole('button', { name: countMoreLabel('朝会') }));
    expect(screen.getByText(countValueText(30))).toBeInTheDocument();
    expect(screen.getByRole('button', { name: countMoreLabel('朝会') })).toBeDisabled();
  });

  it('Given 1 人を外し、伏せるを切った / When 用意を送る / Then 外した人と hidden を、行と一緒に丸ごと送る（始めるは rev と、割り振る人の ID）', () => {
    renderRoom(null, [AYA, YUU, KEN]);
    addDestination('レビュー');
    click(within(members()).getByRole('button', { name: 'ゆう' }));
    expect(within(members()).getByRole('button', { name: 'ゆう' })).toHaveAttribute('aria-pressed', 'false');
    click(screen.getByRole('switch', { name: HIDDEN_LABEL }));
    const sent = commands().at(-1) as { rows: { name: string; count: number }[]; excluded: string[]; hidden: boolean };
    expect(sent).toMatchObject({ command: 'amida.draft', excluded: ['p2'], hidden: false });
    expect(sent.rows.map((row) => ({ name: row.name, count: row.count }))).toEqual([{ name: 'レビュー', count: 1 }]);
    fireEvent.click(screen.getByRole('button', { name: START_BUTTON }));
    expect(commands().at(-1)).toEqual({ command: 'amida.start', rev: 3, members: [AYA.id, KEN.id] });
  });

  it('Given 行き先が無い / When 見る / Then 始めるは押せず、理由を字で出す', () => {
    renderRoom(null);
    expect(screen.getByRole('button', { name: START_BUTTON })).toBeDisabled();
    expect(screen.getByText('行き先を 1 つ以上入れてください')).toBeInTheDocument();
  });

  it('Given 前に始めた行き先を覚えている・誰も用意を変えていない / When 用意の画面を開く / Then 自動では入れず、テンプレートの先頭に「前回の行き先」が出て、押せば用意として送る', () => {
    localStorage.setItem('tasuki.amida.last-destinations', JSON.stringify({ version: 1, items: [{ rows: [{ name: 'ふりかえり', count: 2 }] }] }));
    renderRoom(null);
    expect(screen.queryByLabelText(destinationNameLabel(1))).not.toBeInTheDocument();
    expect(commands()).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: TEMPLATE_TOGGLE }));
    fireEvent.click(screen.getByRole('button', { name: templateApplyLabel(LAST_DESTINATIONS_NAME) }));
    const sent = commands().at(-1) as { rows: { name: string; count: number }[] };
    expect(sent.rows.map((row) => ({ name: row.name, count: row.count }))).toEqual([{ name: 'ふりかえり', count: 2 }]);
    echoDraft();
    expect(screen.getByLabelText(destinationNameLabel(1))).toHaveValue('ふりかえり');
    expect(screen.getByText(countValueText(2))).toBeInTheDocument();
  });

  it('Given 前に始めた行き先を覚えている・だれかが用意を変えた / When テンプレートを開く / Then 「前回の行き先」は出ない', () => {
    localStorage.setItem('tasuki.amida.last-destinations', JSON.stringify({ version: 1, items: [{ rows: [{ name: 'ふりかえり', count: 2 }] }] }));
    renderRoom(null);
    addDestination('朝会');
    fireEvent.click(screen.getByRole('button', { name: TEMPLATE_TOGGLE }));
    expect(screen.queryByRole('button', { name: templateApplyLabel(LAST_DESTINATIONS_NAME) })).not.toBeInTheDocument();
  });

  it('Given 行を 2 つにした / When 1 行目を消す / Then 2 行目が 1 行目になる', () => {
    renderRoom(null);
    addDestination('A');
    addDestination('B');
    click(screen.getByRole('button', { name: removeNamedLabel('A') }));
    expect(screen.getByLabelText(destinationNameLabel(1))).toHaveValue('B');
    expect(screen.queryByLabelText(destinationNameLabel(2))).not.toBeInTheDocument();
  });

  it('Given 行き先を入れた / When 全部消す・元に戻す / Then 空の欄だけになり、知らせに出て、元に戻せる（何か入れたら元に戻す印は下りる）', () => {
    renderRoom(null);
    addDestination('A');
    addDestination('B');
    click(screen.getByRole('button', { name: CLEAR_ALL }));
    expect(screen.queryByLabelText(destinationNameLabel(1))).not.toBeInTheDocument();
    expect(screen.getByText(CLEARED_TEXT)).toBeInTheDocument();
    click(screen.getByRole('button', { name: UNDO_CLEAR }));
    expect(screen.getByLabelText(destinationNameLabel(1))).toHaveValue('A');
    expect(screen.getByLabelText(destinationNameLabel(2))).toHaveValue('B');
    click(screen.getByRole('button', { name: CLEAR_ALL }));
    addDestination('C');
    expect(screen.queryByRole('button', { name: UNDO_CLEAR })).not.toBeInTheDocument();
  });

  it('Given テンプレートの札 / When 押す / Then 保存の欄が開き、もう一度押すと閉じる', () => {
    renderRoom(null);
    const toggle = screen.getByRole('button', { name: TEMPLATE_TOGGLE });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByLabelText('テンプレートの名前')).toBeInTheDocument();
  });

  it('Given サーバーがエラーフレームを返した / When 受ける / Then amida-core の文言を出す', () => {
    renderRoom(null);
    deliver({ type: 'error', code: 'AMIDA_NO_MEMBERS', message: 'x' });
    expect(screen.getByRole('alert')).toHaveTextContent(amidaErrorMessageFor('AMIDA_NO_MEMBERS'));
  });
});

/**
 * @requirements #735 設計 §4.3（選ぶ）・#764（選ぶ時点で縦と横の線を全員に見せ、下の行き先だけを伏せる）
 */
describe('選ぶ画面', () => {
  const lineButton = (index: number) => within(screen.getByRole('list', { name: 'くじの列' })).getAllByRole('button')[index]!;

  it('Given 伏せた回 / When 見る / Then 上は持ち主の名前の札・下は伏せた札（「？」）、あと選べる数が出る。横線は描かれている', () => {
    renderRoom(pickingRound());
    expect(lineButton(0)).toHaveAccessibleName(lineButtonLabel(1, 'あや'));
    expect(lineButton(2)).toHaveAccessibleName(lineButtonLabel(3, 'ゆう'));
    expect(screen.getAllByRole('img', { name: HIDDEN_FOOT_LABEL })).toHaveLength(4);
    expect(screen.getByText(remainingText(1))).toBeInTheDocument();
    expect(document.querySelectorAll('.bd-rung')).toHaveLength(2);
    expect(document.querySelectorAll('.bd-rail')).toHaveLength(4);
  });

  it('Given 伏せる回 / When 見る / Then 下の札は「？」のまま、行き先の名前の並び（お休みの列を含む）を知らせに出す（どの列かは分からない）', () => {
    renderRoom(pickingRound());
    expect(screen.getAllByRole('img', { name: HIDDEN_FOOT_LABEL })).toHaveLength(4);
    // 名前の一覧は脇（見出しの行の札から開く）。知らせには出さない
    expect(screen.getByText(POOL_BUTTON)).toBeInTheDocument();
    expect(screen.getByText(POOL_NOTE)).toBeInTheDocument();
    const pool = within(document.querySelector<HTMLElement>('.amida-pool-list')!).getAllByRole('listitem');
    expect(pool.map((li) => li.textContent)).toEqual(['朝会', 'レビュー', 'お休み', 'お休み']);
    expect(document.querySelector('.amida-readout')).not.toHaveTextContent('朝会');
  });

  it('Given 伏せない回 / When 見る / Then 各列の下に行き先が並び（slots の順）、名前の並びは知らせに出さない。札を押すとその道を示す', () => {
    // slots[下の位置] = 行き先の番号: 位置 0 → レビュー・1 → お休み(2)・2 → 朝会・3 → お休み(3)
    renderRoom(pickingRound({ hidden: false, slots: [1, 2, 0, 3] }));
    expect(screen.queryAllByRole('img', { name: HIDDEN_FOOT_LABEL })).toHaveLength(0);
    expect(screen.queryByText(POOL_BUTTON)).not.toBeInTheDocument();
    const feet = within(screen.getByRole('list', { name: '行き先' })).getAllByRole('button');
    expect(feet.map((foot) => foot.textContent?.replace('◇', ''))).toEqual(['レビュー', 'お休み', '朝会', 'お休み']);
    expect(document.querySelector('.bd-trace--picked')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: footTraceLabel('朝会') }));
    expect(document.querySelector('.bd-trace--picked')).not.toBeNull();
    expect(screen.getByRole('button', { name: footTraceLabel('朝会') })).toHaveAttribute('aria-pressed', 'true');
    // 横線は 0-1 と 2-3 の入れ替え: 位置 2（朝会）に着くのは 4 列目（あき）。字でも分かる
    expect(screen.getByText('あき（4 列目）→ 朝会')).toBeInTheDocument();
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
        ladder: { rungs: [{ row: 0, left: 0 }], rows: 1 },
      }),
    );
    expect(screen.getByText(VIEW_ONLY_TEXT)).toBeInTheDocument();
    expect(lineButton(4)).toBeDisabled();
  });

  it('Given 選ぶ段 / When 「のこりをランダムに決める」「やり直す」を押す / Then fill・reset を送る', () => {
    renderRoom(pickingRound());
    fireEvent.click(screen.getByRole('button', { name: FILL_BUTTON }));
    deliver(amidaFrame(pickingRound()));
    fireEvent.click(screen.getByRole('button', { name: RESET_BUTTON }));
    expect(commands()).toEqual([{ command: 'amida.fill' }, { command: 'amida.reset' }]);
  });

  it('Given 名前の札 / When 矢印キーを押す / Then 押せる札の間でフォーカスが動き、タブ止まりは 1 つだけ', () => {
    renderRoom(pickingRound({ lines: [{ owner: 'p1' }, { owner: null }, { owner: null }, { owner: null }] }));
    const stops = within(screen.getByRole('list', { name: 'くじの列' }))
      .getAllByRole('button')
      .filter((button) => button.getAttribute('tabindex') === '0');
    expect(stops).toHaveLength(1);
    lineButton(0).focus();
    fireEvent.keyDown(lineButton(0), { key: 'ArrowRight' });
    expect(lineButton(1)).toHaveFocus();
    fireEvent.keyDown(lineButton(1), { key: 'ArrowLeft' });
    expect(lineButton(0)).toHaveFocus();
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

// #638: 名乗り・合言葉は玄関に 1 つだけある。通ったあとに玄関が元の道具へ戻すので、どの道具から来たかを運ぶ
describe('玄関へ送るとき', () => {
  it('Given 復帰の組が無い / When 開く / Then 繋がずに、元の道具を運んで玄関のそのルームへ送る', () => {
    render(<App />);
    expect(ScriptedWebSocket.instances).toHaveLength(0);
    expect(redirectTo).toHaveBeenCalledWith('/?room=R1&from=amida');
  });
});
