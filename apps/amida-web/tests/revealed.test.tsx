import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ADJUSTED_TEXT, markdownHeading, type RoundView } from '@tasuki/amida-core';
import { saveResumeIdentity } from '@tasuki/sync-client';
import { App } from '../src/App';
import {
  COPY_BUTTON,
  COPY_DONE,
  COPY_FAILED,
  CSV_BUTTON,
  CSV_DONE,
  RESULT_TABLE_LABEL,
  SWAP_CLEARED,
  TRACING_TEXT,
  VIEW_LIST,
  VIEW_LADDER,
  TRACE_PROMPT,
  headTraceLabel,
  footTraceLabel,
  HIDDEN_FOOT_LABEL,
  drawnDifferenceText,
  traceReadoutText,
  ladderLabel,
  SWAP_HINT,
  SWAP_HINT_MORE,
  swapButtonLabel,
  swapDoneText,
  swapPickedText,
} from '../src/copy';
import { downloadTextFile } from '../src/platform/download';
import { AYA, JOINED, RESUME, ROSTER_FRAME, ScriptedWebSocket, YUU, amidaFrame, latestSocket, pickingRound, revealedRound } from './support/amida-states';
import { COPY_MANUAL_FIELD } from '../src/copy';

vi.mock('../src/router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/router')>()),
  redirectTo: vi.fn(),
}));
vi.mock('../src/platform/download', () => ({ downloadTextFile: vi.fn() }));

beforeEach(() => {
  ScriptedWebSocket.instances = [];
  vi.stubGlobal('WebSocket', ScriptedWebSocket);
  localStorage.clear();
  window.history.replaceState(null, '', '/amida/?room=R1');
  // 偽の時計。演出の時計（performance.now とタイマー）だけを進める
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** 待っている約束（コピーの結果）を流して、描き直しまで進める */
async function settle(): Promise<void> {
  await act(async () => {
    for (let i = 0; i < 6; i += 1) await Promise.resolve();
  });
}

function stubReducedMotion(reduced: boolean): void {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: reduced && query === '(prefers-reduced-motion: reduce)',
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

function renderRoom(round: RoundView): void {
  saveResumeIdentity(RESUME);
  render(<App />);
  act(() => {
    latestSocket().open();
    latestSocket().deliver(JOINED);
    latestSocket().deliver(ROSTER_FRAME);
    latestSocket().deliver(amidaFrame(round));
  });
}

const advance = (ms: number): void => {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
};

const deliver = (msg: unknown): void => {
  act(() => {
    latestSocket().deliver(msg);
  });
};

/** 結果の「誰がどれか」へ切り替えてから表を探す（結果の既定は「あみだ」）。切り替えが無い（演出の途中）なら表は無い */
const showList = (): void => {
  const tab = screen.queryByRole('tab', { name: VIEW_LIST });
  if (tab !== null && tab.getAttribute('aria-selected') !== 'true') fireEvent.click(tab);
};
const table = () => {
  showList();
  return screen.queryByRole('table', { name: RESULT_TABLE_LABEL });
};
const swaps = (): Record<string, unknown>[] => latestSocket().sentJson().filter((c) => c.command === 'amida.swap');

/**
 * @requirements #735 設計 §4.4（開く: 演出が終わるまで結果を出さない・途中で入った人は経過から・動きを減らす設定では省く）
 */
describe('開いた画面の演出', () => {
  it('Given 開いた直後 / When 演出の途中 / Then 図は出るが結果の表は出ず、持ち出しは押せない', () => {
    renderRoom(revealedRound());
    expect(screen.getByRole('group', { name: ladderLabel(2) })).toBeInTheDocument();
    advance(2599);
    expect(table()).not.toBeInTheDocument();
    expect(screen.getByText(TRACING_TEXT)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: COPY_BUTTON })).toBeDisabled();
    expect(screen.getByRole('button', { name: CSV_BUTTON })).toBeDisabled();
    expect(screen.getByRole('button', { name: '持ち帰りに入れる' })).toBeDisabled();
  });

  it('Given 開いた画面 / When 帯の操作を探す / Then 持ち出しの見えない写しが同じ帯に 1 つあり、読み上げの名前と操作には 1 つずつしか出ない（帯の高さを段で揃えるため）', () => {
    renderRoom(revealedRound());
    const ghosts = document.querySelectorAll('.amida-actions.amida-ghost');
    expect(ghosts).toHaveLength(1);
    expect(ghosts[0]?.getAttribute('aria-hidden')).toBe('true');
    // 写しの字は擬似要素（data-t）なので、字としては DOM に無い
    expect(ghosts[0]?.querySelectorAll('[data-t]')).toHaveLength(2);
    for (const name of [COPY_BUTTON, CSV_BUTTON, '持ち帰りに入れる']) {
      expect(screen.getAllByRole('button', { name })).toHaveLength(1);
    }
    expect(within(ghosts[0] as HTMLElement).queryByRole('button')).toBeNull();
  });

  it('Given 開いた直後 / When durationMs に達する / Then 結果の表が出て、持ち出しを押せる', () => {
    renderRoom(revealedRound());
    advance(2600);
    const rows = within(table()!).getAllByRole('row');
    // 見出し ＋ 行き先の順に 3 行（朝会 → ゆう・レビュー → けん・お休み → あや）
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringContaining('行き先メンバー手直し'),
      expect.stringContaining('朝会ゆう'),
      expect.stringContaining('レビューけん'),
      expect.stringContaining('お休みあや'),
    ]);
    expect(screen.getByRole('button', { name: COPY_BUTTON })).toBeEnabled();
  });

  it('Given 途中で入った（経過 2000ms） / When 残りの 600ms を進める / Then そこで結果が出る（経過の位置から数える）', () => {
    renderRoom(revealedRound({}, { elapsedMs: 2000 }));
    advance(599);
    expect(table()).not.toBeInTheDocument();
    advance(1);
    expect(table()).toBeInTheDocument();
  });

  it('Given 同じ回の後のフレーム（経過が進んだ） / When 受ける / Then 基準を取り直さず、線の遅れも最初のまま（取り直すと描いている線が先へ飛ぶ）', () => {
    renderRoom(revealedRound());
    advance(1000);
    deliver(amidaFrame(revealedRound({}, { elapsedMs: 1000 })));
    expect(document.querySelectorAll('.bd-trace--moving')).toHaveLength(3);
    expect(document.querySelector<SVGSVGElement>('.bd-svg')!.style.getPropertyValue('--amida-trace-delay')).toBe('0ms');
    advance(1599);
    expect(table()).not.toBeInTheDocument();
    advance(1);
    expect(table()).toBeInTheDocument();
  });

  it('Given 回が始まる前から開いていた画面 / When しばらく後に開いた回を受ける / Then durationMs で結果が出る（遅れない）', () => {
    renderRoom(revealedRound({ phase: 'picking', result: undefined } as never));
    advance(60_000);
    deliver(amidaFrame(revealedRound()));
    advance(2599);
    expect(table()).not.toBeInTheDocument();
    advance(1);
    expect(table()).toBeInTheDocument();
  });

  it('Given 終わる時刻のタイマーが、端末の時計が終わりに届く前に鳴る / When 鳴る / Then 待ち直して、届いたところで結果の表を出す（止まったままにしない）', () => {
    // 実ブラウザの setTimeout は端数の遅れを切り捨てるので、performance.now() が終わりの時刻の手前で鳴ることがある（#735 の E2E で再現）
    const fakeNow = performance.now.bind(performance);
    let lag = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => fakeNow() - lag);
    renderRoom(revealedRound());
    lag = 0.5;
    advance(2600);
    expect(table()).not.toBeInTheDocument();
    advance(1);
    expect(table()).toBeInTheDocument();
  });

  it.each([
    [16.67, 0],
    [16.67, 37],
    [100, 37],
    [100, 1260],
  ])(
    'Given 刻みの粗い時計（%s ms 刻み・経過 %s ms） / When 待ち直したタイマーが同じ刻みの値を読む / Then それでも待ち直し続け、結果の表を出す（#735 の差分レビューの指摘 1）',
    (bucket, elapsedMs) => {
      // 粗い時計（指紋対策のブラウザ）では、待ち直しても performance.now() が前と同じ値を返し、同じ値の setState は描き直されない
      const fakeNow = performance.now.bind(performance);
      const base = fakeNow();
      vi.spyOn(performance, 'now').mockImplementation(() => base + Math.floor((fakeNow() - base) / bucket) * bucket);
      renderRoom(revealedRound({}, { elapsedMs }));
      // 実ブラウザと同じく、鳴るたびに描き直しと効果の掛け直しが済んでから次を進める（1 回の act で進めると掛け直しを見ない）
      for (let waited = 0; waited < 2600 - elapsedMs + bucket; waited += 10) advance(10);
      expect(table()).toBeInTheDocument();
    },
  );

  it('Given 動きを減らす設定 / When 開いた直後 / Then 演出を省いて直ちに結果の表を出す（線は動かさない）', () => {
    stubReducedMotion(true);
    renderRoom(revealedRound());
    expect(document.querySelector('.bd-svg')).toHaveAttribute('data-animate', 'false');
    expect(document.querySelectorAll('.bd-trace--moving')).toHaveLength(0);
    expect(table()).toBeInTheDocument();
    expect(screen.getByRole('button', { name: COPY_BUTTON })).toBeEnabled();
  });

  it('Given 動きを減らさない / When 演出の途中 / Then たどる線を全部の列で動かす（経過は負の遅れで渡す）', () => {
    renderRoom(revealedRound({}, { elapsedMs: 500 }));
    expect(document.querySelectorAll('.bd-trace--moving')).toHaveLength(3);
    const svg = document.querySelector<SVGSVGElement>('.bd-svg')!;
    expect(svg.style.getPropertyValue('--amida-trace-delay')).toBe('-500ms');
    expect(svg.style.getPropertyValue('--amida-trace-ms')).toBe('2600ms');
  });
});

/**
 * @requirements #764（結果: 名前か行き先を押すと、その人の道を太さ・縁・記号と字で示す）
 */
describe('結果の道をたどる', () => {
  const settledResult = (round: RoundView = revealedRound()) => {
    stubReducedMotion(true);
    renderRoom(round);
  };
  const readout = () => screen.getByRole('status');

  it('Given 結果 / When 開く / Then 自分の列（あや: 1 列目）を選んでいて、知らせに「あや（1 列目）→ お休み」と字で出る・道と始まり ● と終わり ◆ が描かれる', () => {
    settledResult();
    expect(screen.getByRole('button', { name: headTraceLabel('あや') })).toHaveAttribute('aria-pressed', 'true');
    expect(readout()).toHaveTextContent(traceReadoutText('あや', 1, 'お休み'));
    expect(document.querySelectorAll('.bd-trace--picked')).toHaveLength(1);
    expect(document.querySelectorAll('.bd-mark--start')).toHaveLength(1);
    expect(document.querySelectorAll('.bd-mark--end')).toHaveLength(1);
    // 着いた行き先の札にも、選んだ印（aria-pressed と ◆）
    expect(screen.getByRole('button', { name: footTraceLabel('お休み') })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: footTraceLabel('お休み') })).toHaveTextContent('◆');
  });

  it('Given 結果 / When ゆうの名前の札を押す / Then その道に切り替わり、行き先の札を押しても切り替わる。もう一度押すと外れる', () => {
    settledResult();
    fireEvent.click(screen.getByRole('button', { name: headTraceLabel('ゆう') }));
    expect(readout()).toHaveTextContent(traceReadoutText('ゆう', 2, '朝会'));
    expect(screen.getByRole('button', { name: headTraceLabel('あや') })).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(screen.getByRole('button', { name: footTraceLabel('レビュー') }));
    expect(readout()).toHaveTextContent(traceReadoutText('けん', 3, 'レビュー'));
    fireEvent.click(screen.getByRole('button', { name: footTraceLabel('レビュー') }));
    expect(readout()).toHaveTextContent(TRACE_PROMPT);
    expect(document.querySelectorAll('.bd-trace--picked')).toHaveLength(0);
  });

  it('Given 道を選んでいる / When Esc を押す / Then 外れる', () => {
    settledResult();
    fireEvent.keyDown(screen.getByRole('button', { name: headTraceLabel('あや') }), { key: 'Escape' });
    expect(readout()).toHaveTextContent(TRACE_PROMPT);
  });

  it('Given 手直しした結果 / When 手直しされた行き先に着く道を選ぶ / Then 知らせに「くじ: … → …（手直しで …）」の差が出る', () => {
    // くじではあや → お休み。手直しでお休みの担当が けん になった
    settledResult(revealedRound({}, { owners: ['p2', 'p1', 'p3'] }));
    expect(readout()).toHaveTextContent(drawnDifferenceText('あや', 'お休み', 'けん'));
  });

  it('Given 結果 / When あみだと誰がどれかを切り替える / Then タブの選択が変わり、矢印キーでも切り替わる', () => {
    settledResult();
    expect(screen.getByRole('tab', { name: VIEW_LADDER })).toHaveAttribute('aria-selected', 'true');
    fireEvent.click(screen.getByRole('tab', { name: VIEW_LIST }));
    expect(screen.getByRole('tab', { name: VIEW_LIST })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tabpanel')).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole('tab', { name: VIEW_LIST }), { key: 'ArrowLeft' });
    expect(screen.getByRole('tab', { name: VIEW_LADDER })).toHaveAttribute('aria-selected', 'true');
  });

  it('Given 演出の途中 / When 見る / Then 下の行き先は伏せた札のまま・切り替えは無い（演出の後に出る）', () => {
    renderRoom(revealedRound());
    expect(screen.getAllByRole('img', { name: HIDDEN_FOOT_LABEL })).toHaveLength(3);
    expect(screen.queryByRole('tab')).not.toBeInTheDocument();
  });

});

/**
 * @requirements #764 3 回目の直し（たどる局面で、追う 1 本を最も明るく・ほかを抑える。所有は小さな札・注目は二重枠と始まりの印）
 */
describe('たどる局面の濃淡と所有の示し方', () => {
  it('Given 自分の道がある演出の途中 / When 見る / Then 追う 1 本（自分の最初の列）だけが太い道で暗い縁と玉を持ち、ほかの全部の道は抑える', () => {
    renderRoom(revealedRound());
    expect(document.querySelectorAll('.bd-trace--mine')).toHaveLength(1);
    expect(document.querySelectorAll('.bd-trace--halo')).toHaveLength(1);
    expect(document.querySelectorAll('.bd-bead')).toHaveLength(1);
    expect(document.querySelectorAll('.bd-trace--dim')).toHaveLength(2);
    // 暗い縁も本体と同じく動く（描く割合が揃う）。本体の動く線の数は列の数のまま
    expect(document.querySelectorAll('.bd-trace--halo-moving')).toHaveLength(1);
    expect(document.querySelectorAll('.bd-trace--moving')).toHaveLength(3);
  });

  it('Given 自分の列が無い演出の途中 / When 見る / Then 追う道が無いので全部の道が同じ濃さ（抑える・暗い縁・玉は無い）', () => {
    renderRoom(revealedRound({ lines: [{ owner: 'p2' }, { owner: 'p3' }, { owner: null }] } as never));
    expect(document.querySelectorAll('.bd-trace--mine')).toHaveLength(0);
    expect(document.querySelectorAll('.bd-trace--dim')).toHaveLength(0);
    expect(document.querySelectorAll('.bd-bead')).toHaveLength(0);
  });

  it('Given 動きを減らす設定 / When 開く / Then 演出は無いが、結果の道は選んだ 1 本だけが太く（ほかは描かない）、暗い縁と動きの指定は付かない', () => {
    stubReducedMotion(true);
    renderRoom(revealedRound());
    expect(document.querySelectorAll('.bd-trace--halo-moving')).toHaveLength(0);
    expect(document.querySelectorAll('.bd-trace--picked')).toHaveLength(1);
  });

  it('Given 結果 / When 自分の列を見る / Then 「自分」の札が所有を示し（選んだ札にも付く）、他人の列には付かない', () => {
    stubReducedMotion(true);
    renderRoom(revealedRound());
    const own = screen.getByRole('button', { name: headTraceLabel('あや') });
    expect(own).toHaveClass('is-own');
    expect(within(own).getByText('自分')).toBeInTheDocument();
    expect(within(screen.getByRole('button', { name: headTraceLabel('ゆう') })).queryByText('自分')).not.toBeInTheDocument();
  });

  it('Given 結果の一覧 / When 見る / Then 一覧の中には説明の段落を置かず、説明は 1 行の知らせに出し、ドラッグと Esc の補足は表の見えない説明（aria-describedby）が持つ', () => {
    stubReducedMotion(true);
    renderRoom(revealedRound());
    fireEvent.click(screen.getByRole('tab', { name: VIEW_LIST }));
    expect(document.querySelector('.amida-table-hint')).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent(SWAP_HINT);
    const tableEl = screen.getByRole('table', { name: RESULT_TABLE_LABEL });
    const describedBy = tableEl.getAttribute('aria-describedby');
    expect(describedBy).not.toBeNull();
    expect(document.getElementById(describedBy!)).toHaveTextContent(SWAP_HINT_MORE);
  });
});

/**
 * @requirements #735 設計 §4.5（手直し: 印・入れ替えの 3 つの操作・読み上げ）
 */
describe('結果の表の手直し', () => {
  const settled = (owners?: string[]) => {
    stubReducedMotion(true);
    renderRoom(revealedRound({}, owners === undefined ? {} : { owners }));
    advance(2600);
    showList();
  };
  const swapButton = (destination: string) => screen.getByRole('button', { name: swapButtonLabel(destination) });

  it('Given 動きを減らす設定で開いた直後 / When durationMs の前と後 / Then 表は直ちに出るが、入れ替えはサーバーが受ける durationMs まで押せない', () => {
    stubReducedMotion(true);
    renderRoom(revealedRound());
    expect(table()).toBeInTheDocument();
    advance(2599);
    expect(swapButton('朝会')).toBeDisabled();
    advance(1);
    expect(swapButton('朝会')).toBeEnabled();
  });

  it('Given 手直しした行 / When 見る / Then その行にだけ字の印（「あり」）が出る', () => {
    settled(['p3', 'p2', 'p1']);
    const rows = within(table()!).getAllByRole('row').slice(1);
    expect(rows[0]).toHaveTextContent(ADJUSTED_TEXT);
    expect(rows[1]).toHaveTextContent(ADJUSTED_TEXT);
    expect(rows[2]).not.toHaveTextContent(ADJUSTED_TEXT);
    expect(rows[0]).toHaveAttribute('data-adjusted', 'true');
  });

  it('Given 手直しの無い結果 / When 見る / Then 印は無い', () => {
    settled();
    expect(within(table()!).queryByText(ADJUSTED_TEXT)).not.toBeInTheDocument();
  });

  it('Given 結果の表 / When 「入れ替える」の欄を見る / Then 折り返さない欄の印（amida-table-swap）が付く（規則は spacing-css.test.ts が見る）', () => {
    settled();
    expect(swapButton('朝会').closest('td')).toHaveClass('amida-table-swap');
  });

  it('Given 「入れ替える」を 2 つ押す / When 押す / Then amida.swap { a, b } を送り、読み上げる', () => {
    settled();
    fireEvent.click(swapButton('朝会'));
    expect(swapButton('朝会')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('status')).toHaveTextContent(swapPickedText('朝会'));
    fireEvent.click(swapButton('お休み'));
    expect(swaps()).toEqual([{ command: 'amida.swap', a: 0, b: 2 }]);
    expect(screen.getByRole('status')).toHaveTextContent(swapDoneText('朝会', 'お休み'));
  });

  it('Given 1 つ選んだ / When Esc を押す / Then 選択が外れ、次に押した行が 1 つ目になる', () => {
    settled();
    fireEvent.click(swapButton('朝会'));
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    expect(swapButton('朝会')).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('status')).toHaveTextContent(SWAP_CLEARED);
    fireEvent.click(swapButton('レビュー'));
    expect(swaps()).toEqual([]);
  });

  it('Given 1 つ選んだ / When 同じボタンをもう一度押す / Then 選択が外れ、送らない', () => {
    settled();
    fireEvent.click(swapButton('朝会'));
    fireEvent.click(swapButton('朝会'));
    expect(swapButton('朝会')).toHaveAttribute('aria-pressed', 'false');
    expect(swaps()).toEqual([]);
  });

  it('Given マウス / When 行をドラッグして別の行に落とす / Then amida.swap を送る（同じ行に落としても送らない）', () => {
    settled();
    const rows = within(table()!).getAllByRole('row').slice(1);
    expect(rows[0]).toHaveAttribute('draggable', 'true');
    fireEvent.dragStart(rows[2]!);
    // 実ブラウザは、dragover の既定を取り消した要素にだけ drop を起こす。jsdom の drop はそれに依らず発火するので、
    // 取り消したこと（fireEvent が false を返す）をここで見る（#735 の敵対的レビュー B の指摘 4）
    expect(fireEvent.dragOver(rows[0]!)).toBe(false);
    fireEvent.drop(rows[0]!);
    fireEvent.dragStart(rows[1]!);
    fireEvent.drop(rows[1]!);
    expect(swaps()).toEqual([{ command: 'amida.swap', a: 2, b: 0 }]);
  });
});

describe('結果の持ち出し', () => {
  it('Given 演出の後 / When CSV で保存 / Then BOM 付きの CSV を amida-…csv の名前で保存する', () => {
    stubReducedMotion(true);
    renderRoom(revealedRound());
    fireEvent.click(screen.getByRole('button', { name: CSV_BUTTON }));
    const [name, text] = vi.mocked(downloadTextFile).mock.calls[0]!;
    expect(name).toMatch(/^amida-\d{8}-\d{4}\.csv$/);
    expect(text.charCodeAt(0)).toBe(0xfeff);
    expect(text).toContain('"朝会","ゆう",""');
  });

  it('Given CSV で保存して、一覧へ切り替えて知らせが空になった / When もう一度 CSV で保存 / Then 同じ文の知らせがもう一度出る', () => {
    stubReducedMotion(true);
    renderRoom(revealedRound());
    fireEvent.click(screen.getByRole('button', { name: CSV_BUTTON }));
    expect(screen.getByRole('status')).toHaveTextContent(CSV_DONE);
    fireEvent.click(screen.getByRole('tab', { name: VIEW_LIST }));
    expect(screen.getByRole('status')).not.toHaveTextContent(CSV_DONE);
    fireEvent.click(screen.getByRole('button', { name: CSV_BUTTON }));
    expect(screen.getByRole('status')).toHaveTextContent(CSV_DONE);
  });

  it('Given コピーして、一覧へ切り替えて知らせが空になった / When もう一度コピー / Then 同じ文の知らせがもう一度出る', async () => {
    stubReducedMotion(true);
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText: vi.fn(async () => undefined) } });
    renderRoom(revealedRound());
    fireEvent.click(screen.getByRole('button', { name: COPY_BUTTON }));
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.getByRole('status')).toHaveTextContent(COPY_DONE);
    fireEvent.click(screen.getByRole('tab', { name: VIEW_LIST }));
    expect(screen.getByRole('status')).not.toHaveTextContent(COPY_DONE);
    fireEvent.click(screen.getByRole('button', { name: COPY_BUTTON }));
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.getByRole('status')).toHaveTextContent(COPY_DONE);
  });

  it('Given コピーに失敗して一覧へ切り替えた / When もう一度コピーして結果を待つ / Then 待つ間に前の「失敗」の知らせが出ず、成功したら「コピーしました」が出る', async () => {
    stubReducedMotion(true);
    let release: (() => void) | undefined;
    const writeText = vi
      .fn()
      .mockImplementationOnce(async () => {
        throw new Error('denied');
      })
      .mockImplementationOnce(() => new Promise<void>((resolve) => (release = resolve)));
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    renderRoom(revealedRound());
    fireEvent.click(screen.getByRole('button', { name: COPY_BUTTON }));
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(screen.getByRole('status')).toHaveTextContent(COPY_FAILED);
    fireEvent.click(screen.getByRole('tab', { name: VIEW_LIST }));
    fireEvent.click(screen.getByRole('button', { name: COPY_BUTTON }));
    expect(screen.getByRole('status')).not.toHaveTextContent(COPY_FAILED);
    expect(screen.getByRole('status')).not.toHaveTextContent(COPY_DONE);
    release?.();
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(screen.getByRole('status')).toHaveTextContent(COPY_DONE);
  });

  it('Given コピーに成功して一覧へ切り替えた / When もう一度コピーして失敗する / Then 待つ間に誤った「コピーしました」が出ない', async () => {
    stubReducedMotion(true);
    let fail: (() => void) | undefined;
    const writeText = vi
      .fn()
      .mockImplementationOnce(async () => undefined)
      .mockImplementationOnce(() => new Promise<void>((_, reject) => (fail = () => reject(new Error('denied')))));
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    renderRoom(revealedRound());
    fireEvent.click(screen.getByRole('button', { name: COPY_BUTTON }));
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(screen.getByRole('status')).toHaveTextContent(COPY_DONE);
    fireEvent.click(screen.getByRole('tab', { name: VIEW_LIST }));
    fireEvent.click(screen.getByRole('button', { name: COPY_BUTTON }));
    expect(screen.getByRole('status')).not.toHaveTextContent(COPY_DONE);
    fail?.();
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(screen.getByRole('status')).toHaveTextContent(COPY_FAILED);
  });

  it('Given コピーに失敗して一覧へ切り替えた / When 2 回続けて押し、1 回目だけ先に終わる / Then 待つ間に前の「失敗」の知らせが出直さず、最後の回が終わると「コピーしました」が出る', async () => {
    stubReducedMotion(true);
    let releaseFirst: (() => void) | undefined;
    let releaseSecond: (() => void) | undefined;
    const writeText = vi
      .fn()
      .mockImplementationOnce(async () => {
        throw new Error('denied');
      })
      .mockImplementationOnce(() => new Promise<void>((resolve) => (releaseFirst = resolve)))
      .mockImplementationOnce(() => new Promise<void>((resolve) => (releaseSecond = resolve)));
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    renderRoom(revealedRound());
    fireEvent.click(screen.getByRole('button', { name: COPY_BUTTON }));
    await settle();
    expect(screen.getByRole('status')).toHaveTextContent(COPY_FAILED);
    fireEvent.click(screen.getByRole('tab', { name: VIEW_LIST }));
    fireEvent.click(screen.getByRole('button', { name: COPY_BUTTON }));
    fireEvent.click(screen.getByRole('button', { name: COPY_BUTTON }));
    releaseFirst?.();
    await settle();
    // 後から押した回が終わっていない間は、追い越された回の結果でも前の回の文でも知らせない
    expect(screen.getByRole('status')).not.toHaveTextContent(COPY_FAILED);
    expect(screen.getByRole('status')).not.toHaveTextContent(COPY_DONE);
    releaseSecond?.();
    await settle();
    expect(screen.getByRole('status')).toHaveTextContent(COPY_DONE);
  });

  it('Given コピーに成功して一覧へ切り替えた / When 2 回続けて押し、1 回目だけ先に終わり、最後の回は失敗する / Then 待つ間に誤った「コピーしました」が出ず、最後は失敗の知らせが出る', async () => {
    stubReducedMotion(true);
    let releaseFirst: (() => void) | undefined;
    let failSecond: (() => void) | undefined;
    const writeText = vi
      .fn()
      .mockImplementationOnce(async () => undefined)
      .mockImplementationOnce(() => new Promise<void>((resolve) => (releaseFirst = resolve)))
      .mockImplementationOnce(() => new Promise<void>((_, reject) => (failSecond = () => reject(new Error('denied')))));
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    renderRoom(revealedRound());
    fireEvent.click(screen.getByRole('button', { name: COPY_BUTTON }));
    await settle();
    expect(screen.getByRole('status')).toHaveTextContent(COPY_DONE);
    fireEvent.click(screen.getByRole('tab', { name: VIEW_LIST }));
    fireEvent.click(screen.getByRole('button', { name: COPY_BUTTON }));
    fireEvent.click(screen.getByRole('button', { name: COPY_BUTTON }));
    releaseFirst?.();
    await settle();
    expect(screen.getByRole('status')).not.toHaveTextContent(COPY_DONE);
    expect(screen.getByRole('status')).not.toHaveTextContent(COPY_FAILED);
    failSecond?.();
    await settle();
    expect(screen.getByRole('status')).toHaveTextContent(COPY_FAILED);
  });

  it('Given コピーの結果を待っている / When CSV を押してからコピーが終わる / Then 知らせは最後に押した CSV のまま（コピーが奪わない）', async () => {
    stubReducedMotion(true);
    let release: (() => void) | undefined;
    const writeText = vi.fn().mockImplementationOnce(() => new Promise<void>((resolve) => (release = resolve)));
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    renderRoom(revealedRound());
    fireEvent.click(screen.getByRole('button', { name: COPY_BUTTON }));
    fireEvent.click(screen.getByRole('button', { name: CSV_BUTTON }));
    expect(screen.getByRole('status')).toHaveTextContent(CSV_DONE);
    release?.();
    await settle();
    expect(screen.getByRole('status')).toHaveTextContent(CSV_DONE);
    expect(screen.getByRole('status')).not.toHaveTextContent(COPY_DONE);
  });

  it('Given 演出の後 / When 持ち帰りに入れる / Then result の枠に、見出しが第 N 回の Markdown を送る', () => {
    stubReducedMotion(true);
    renderRoom(revealedRound());
    fireEvent.click(screen.getByRole('button', { name: '持ち帰りに入れる' }));
    const put = latestSocket().sentJson().find((c) => c.command === 'takeaway.put');
    expect(put).toMatchObject({ slot: 'result' });
    expect(String(put?.markdown).split('\n')[0]).toBe(markdownHeading(2));
  });

  // 帯は添え書きつきで約 190px。枠の帯（`.amida-strip`）に入れると、枠が画面を超え、盤が試作より低くなり縦の盤の幅が狭まった（#766 の 11 回目）。
  // 枠（`.amida-frame`）の下の `.amida-takeaway` に置く。コピー・保存は帯の中に残る
  it('Given 結果 / When 構造を見る / Then 持ち帰りの帯は枠の外・下にあり、コピーと CSV は枠の帯の中にある', () => {
    stubReducedMotion(true);
    renderRoom(revealedRound());
    const put = screen.getByRole('button', { name: '持ち帰りに入れる' });
    const frame = document.querySelector('.amida-frame')!;
    expect(frame.contains(put), '帯は枠の外').toBe(false);
    const holder = put.closest('.amida-takeaway')!;
    expect(holder.previousElementSibling, '枠のすぐ下').toBe(frame);
    const strip = frame.querySelector('.amida-strip')!;
    expect(within(strip as HTMLElement).queryByRole('button', { name: '持ち帰りに入れる' })).toBeNull();
    for (const name of [COPY_BUTTON, CSV_BUTTON]) expect(within(strip as HTMLElement).getAllByRole('button', { name }).length).toBeGreaterThan(0);
  });
});

/**
 * @requirements #764 4 回目の直し（自分で押した列を追う・一覧の補足は押した時の知らせと表の説明に回す）
 */
describe('自分で押した列と一覧の補足', () => {
  it('Given 選ぶ段で自分が 4 列目を押した（くじの割り振りでは 1 列目も自分） / When 開く / Then 結果で最初に選ぶのは、割り振られた 1 列目でなく自分で押した 4 列目（たどる間の追う 1 本も同じ）', () => {
    stubReducedMotion(false);
    saveResumeIdentity(RESUME);
    render(<App />);
    const four = (over: Partial<RoundView>): RoundView =>
      revealedRound(
        {
          lineCount: 4,
          quota: 2,
          members: [AYA, YUU],
          lines: [{ owner: 'p1' }, { owner: 'p2' }, { owner: 'p2' }, { owner: 'p1' }],
          destinations: ['朝会', 'レビュー', '記録', '司会'],
          ladder: { rungs: [], rows: 1 },
          ...over,
        },
        { permutation: [0, 1, 2, 3], slots: [0, 1, 2, 3], owners: ['p1', 'p2', 'p2', 'p1'], drawnOwners: ['p1', 'p2', 'p2', 'p1'] },
      );
    act(() => {
      latestSocket().open();
      latestSocket().deliver(JOINED);
      latestSocket().deliver(ROSTER_FRAME);
      latestSocket().deliver(
        amidaFrame(
          pickingRound({
            lines: [{ owner: null }, { owner: null }, { owner: null }, { owner: null }],
            ladder: { rungs: [], rows: 1 },
          }),
        ),
      );
    });
    fireEvent.click(within(screen.getByRole('list', { name: 'くじの列' })).getAllByRole('button')[3]!);
    deliver(amidaFrame(four({ seq: 1 })));
    // たどる間（演出の途中）に追う 1 本は、押した 4 列目の道
    const mine = document.querySelector('.bd-trace--mine');
    expect(mine).not.toBeNull();
    expect(mine?.getAttribute('d')?.startsWith('M')).toBe(true);
    const starts = [...document.querySelectorAll('.bd-trace--run:not(.bd-trace--halo)')].map((el) => el.getAttribute('d') ?? '');
    expect(starts.indexOf(mine!.getAttribute('d') ?? '')).toBe(3);
    advance(2600);
    const heads = within(screen.getByRole('list', { name: '名前（押すと道をたどる）' })).getAllByRole('button');
    expect(heads.map((head) => head.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'false', 'true']);
    // 道を選んでいる結果の宣言は説明の見せ方にしない
    expect(screen.getByRole('status')).not.toHaveAttribute('data-tone');
  });

  it('Given 一覧で「入れ替える」を押す / When 知らせを読む / Then Esc で外せることを伝え、ボタンは表の説明（aria-describedby）を持つ', () => {
    stubReducedMotion(true);
    renderRoom(revealedRound());
    advance(2600);
    showList();
    // 一覧の説明の文は、結果の宣言（太く大きい）と別の「説明」の見せ方
    expect(screen.getByRole('status')).toHaveAttribute('data-tone', 'hint');
    const button = screen.getByRole('button', { name: swapButtonLabel('朝会') });
    const describedBy = button.getAttribute('aria-describedby');
    expect(describedBy).not.toBeNull();
    expect(document.getElementById(describedBy!)).toHaveTextContent(SWAP_HINT_MORE);
    fireEvent.click(button);
    expect(screen.getByRole('status')).toHaveTextContent('Esc で外せます');
  });
});

describe('コピーに失敗したときの手で選ぶ欄（#856）', () => {
  it('Given コピーが拒まれる / When 結果で Markdown でコピー / Then コピーしようとした文が、欄の名前つきの欄に入る', async () => {
    // Given: 書き込みが失敗する
    stubReducedMotion(true);
    const writeText = vi.fn(async (_text: string) => {
      throw new Error('denied');
    });
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    renderRoom(revealedRound());

    // When: コピーする
    fireEvent.click(screen.getByRole('button', { name: COPY_BUTTON }));
    await settle();

    // Then: 欄の中身は、書き込みに渡した文と同じ
    const field = screen.getByRole('textbox', { name: COPY_MANUAL_FIELD }) as HTMLTextAreaElement;
    const written = writeText.mock.calls[0]![0];
    expect(field.value).toBe(written);
    expect(field.value).toContain('## あみだくじ');
    expect(field.value).toContain('| 行き先 | メンバー | 手直し |');
  });
});
