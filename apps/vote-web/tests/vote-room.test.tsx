/**
 * 投票のルームの画面の流れ（設計 §4）。始める → 入れる → 開票する → 新しく始める を、偽の WebSocket で通す。
 * 送ったコマンドの返事が来るまで同じボタンを二重に押させない（ダイスの「振る」の直しと同じ）。
 */
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveResumeIdentity } from '@tasuki/sync-client';
import type { PollView } from '@tasuki/vote-core';
import { App } from '../src/App';
import {
  BACK_TO_RESULT,
  CAST_BUTTON,
  DONE_BADGE,
  DOTS_KIND,
  addDotLabel,
  CLOSE_BUTTON,
  CLOSE_POLL_BUTTON,
  NEW_POLL_BUTTON,
  MODE_OWN,
  MODE_TEMPLATE,
  OPEN_BUTTON,
  QUESTION_LABEL,
  RESULT_LABEL,
  optionLabel,
} from '../src/copy';
import { redirectTo } from '../src/router';
import { JOINED, NO_POLL, RESUME, ROSTER_FRAME, ScriptedWebSocket, closedPoll, latestSocket, openPoll, voteFrame, allVotedPoll } from './support/vote-states';

vi.mock('../src/router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/router')>()),
  redirectTo: vi.fn(),
}));

beforeEach(() => {
  ScriptedWebSocket.instances = [];
  vi.stubGlobal('WebSocket', ScriptedWebSocket);
  localStorage.clear();
  window.history.replaceState(null, '', '/vote/?room=R1');
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function renderRoom(poll: PollView | null | undefined): void {
  saveResumeIdentity(RESUME);
  render(<App />);
  act(() => {
    latestSocket().open();
    if (poll === undefined) return;
    latestSocket().deliver(JOINED);
    latestSocket().deliver(ROSTER_FRAME);
    latestSocket().deliver(voteFrame(poll));
  });
}

const deliver = (msg: unknown): void => {
  act(() => {
    latestSocket().deliver(msg);
  });
};
const sent = (command: string) => latestSocket().sentJson().filter((m) => m.command === command);
const live = (): string => document.querySelector('.vote-live')?.textContent ?? '';

function fillForm(): void {
  // 候補を書くのは「自分で書く」。ひな形は押すだけで始まる（下の別の試験）
  fireEvent.click(screen.getByRole('radio', { name: MODE_OWN }));
  fireEvent.change(screen.getByLabelText(QUESTION_LABEL), { target: { value: ' お昼は ' } });
  fireEvent.change(screen.getByLabelText(optionLabel(1)), { target: { value: 'そば' } });
  fireEvent.change(screen.getByLabelText(optionLabel(2)), { target: { value: 'カレー' } });
}

describe('投票のルーム', () => {
  it('Given ツールの宣言 / When 繋ぐ / Then ?tool=vote で同期サーバーへ繋ぐ', () => {
    renderRoom(undefined);
    expect(latestSocket().url).toMatch(/\/ws\?tool=vote$/);
  });

  it('Given 参加の途中 / When 見る / Then 始める形はまだ無い', () => {
    renderRoom(undefined);
    expect(screen.queryByLabelText(QUESTION_LABEL)).toBeNull();
  });

  it('Given 投票が無い / When 書いて始める / Then 空白を落とした vote.open を送り、返事まで「始める」を押せない', () => {
    renderRoom(null);
    fillForm();
    fireEvent.click(screen.getByRole('button', { name: OPEN_BUTTON }));
    fireEvent.click(screen.getByRole('button', { name: OPEN_BUTTON }));
    expect(sent('vote.open')).toEqual([{ command: 'vote.open', question: 'お昼は', options: ['そば', 'カレー'], multiple: false, visibility: 'anonymous' }]);
    expect(screen.getByRole('button', { name: OPEN_BUTTON })).toBeDisabled();
    deliver(voteFrame(openPoll({ openedByName: 'あや' })));
    expect(screen.getByRole('heading', { name: 'お昼は' })).toBeInTheDocument();
  });

  it('Given 投票が無い / When 問いを書かずにひな形「はい／いいえ」を 1 回押す / Then 空の問いの vote.open をその場で送り、返事で「はい／いいえの投票」の見出しが出る', () => {
    renderRoom(null);
    fireEvent.click(within(screen.getByRole('group', { name: 'ひな形を使う' })).getByRole('button', { name: 'はい／いいえ' }));
    expect(sent('vote.open')).toEqual([{ command: 'vote.open', question: '', options: ['はい', 'いいえ'], multiple: false, visibility: 'anonymous' }]);
    deliver(voteFrame(openPoll({ question: '', options: ['はい', 'いいえ'], openedByName: 'あや' })));
    expect(screen.getByRole('heading', { name: 'はい／いいえの投票' })).toBeInTheDocument();
    expect(screen.getByText('問いなし')).toBeInTheDocument();
  });

  it('Given 始めたのをサーバーが拒む / When エラーフレームが届く / Then サーバーの文言を出し、書いたものを残して押し直せる', () => {
    renderRoom(null);
    fillForm();
    fireEvent.click(screen.getByRole('button', { name: OPEN_BUTTON }));
    deliver({ type: 'error', code: 'VOTE_ALREADY_OPEN', message: '投票中です。終えてから始めてください' });
    expect(screen.getByRole('alert')).toHaveTextContent('投票中です。終えてから始めてください');
    expect(screen.getByLabelText(QUESTION_LABEL)).toHaveValue(' お昼は ');
    expect(screen.getByRole('button', { name: OPEN_BUTTON })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: CLOSE_BUTTON }));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('Given 投票中 / When 選んで入れる / Then seq つきの vote.cast を送り、返事まで押せず、返事で戻る', () => {
    renderRoom(openPoll());
    fireEvent.click(screen.getByRole('radio', { name: 'カレー' }));
    fireEvent.click(screen.getByRole('button', { name: CAST_BUTTON }));
    fireEvent.click(screen.getByRole('button', { name: CAST_BUTTON }));
    expect(sent('vote.cast')).toEqual([{ command: 'vote.cast', seq: 1, choices: [1] }]);
    expect(screen.getByRole('button', { name: CAST_BUTTON })).toBeDisabled();
    expect(screen.getByRole('button', { name: CLOSE_POLL_BUTTON })).toBeDisabled();
    deliver(voteFrame(openPoll({ yourChoices: [1], votedCount: 2 })));
    expect(screen.getByRole('button', { name: CLOSE_POLL_BUTTON })).toBeEnabled();
  });

  // #573 の /code-review: 名簿の変化や他の人の操作で届いた vote フレームで「送信中」が下り、返事の前に押し直せた
  it('Given 始めた / When 返事より先に、名簿の変化で投票の無いままの vote フレームが届く / Then まだ「始める」を押せない', () => {
    renderRoom(null);
    fillForm();
    fireEvent.click(screen.getByRole('button', { name: OPEN_BUTTON }));
    deliver(voteFrame(null));
    expect(screen.getByRole('button', { name: OPEN_BUTTON })).toBeDisabled();
    deliver(voteFrame(openPoll({ openedByName: 'あや' })));
    expect(screen.getByRole('button', { name: CLOSE_POLL_BUTTON })).toBeEnabled();
  });

  it('Given 入れた / When 返事より先に、他の人が入れた vote フレーム（自分の票はまだ無い）が届く / Then まだ押せず、自分の票が載ったフレームで戻る', () => {
    renderRoom(openPoll());
    fireEvent.click(screen.getByRole('radio', { name: 'カレー' }));
    fireEvent.click(screen.getByRole('button', { name: CAST_BUTTON }));
    deliver(voteFrame(openPoll({ votedCount: 2 })));
    expect(screen.getByRole('button', { name: CLOSE_POLL_BUTTON })).toBeDisabled();
    deliver(voteFrame(openPoll({ yourChoices: [1], votedCount: 2 })));
    expect(screen.getByRole('button', { name: CLOSE_POLL_BUTTON })).toBeEnabled();
  });

  it('Given 開票を押した / When 返事より先に、投票中のままの vote フレームが届く / Then まだ押せない', () => {
    renderRoom(allVotedPoll());
    fireEvent.click(screen.getByRole('button', { name: CLOSE_POLL_BUTTON }));
    deliver(voteFrame(allVotedPoll()));
    expect(screen.getByRole('button', { name: CLOSE_POLL_BUTTON })).toBeDisabled();
    deliver(voteFrame(closedPoll()));
    expect(screen.queryByRole('button', { name: CLOSE_POLL_BUTTON })).toBeNull();
  });

  it('Given 送った / When 返事が来ないまま切れて入り直す / Then 押せないまま固まらない', () => {
    renderRoom(allVotedPoll());
    fireEvent.click(screen.getByRole('button', { name: CLOSE_POLL_BUTTON }));
    expect(screen.getByRole('button', { name: CLOSE_POLL_BUTTON })).toBeDisabled();
    act(() => {
      latestSocket().drop();
    });
    expect(screen.getByRole('button', { name: CLOSE_POLL_BUTTON })).toBeDisabled();
    deliver(JOINED);
    expect(screen.getByRole('button', { name: CLOSE_POLL_BUTTON })).toBeEnabled();
  });

  it('Given 投票中 / When 開票する / Then seq つきの vote.close を 1 度だけ送り、開票の返事で結果が出る', () => {
    renderRoom(allVotedPoll());
    fireEvent.click(screen.getByRole('button', { name: CLOSE_POLL_BUTTON }));
    fireEvent.click(screen.getByRole('button', { name: CLOSE_POLL_BUTTON }));
    expect(sent('vote.close')).toEqual([{ command: 'vote.close', seq: 1 }]);
    expect(screen.queryByRole('list', { name: RESULT_LABEL })).toBeNull();
    deliver(voteFrame(closedPoll()));
    expect(screen.getByRole('list', { name: RESULT_LABEL })).toBeInTheDocument();
  });

  it('Given 入れていない人がいる投票 / When 開票して確かめの「開票する」を押す / Then 確かめの間は何も送らず、seq つきの vote.close を 1 度だけ送る', () => {
    renderRoom(openPoll());
    const close = (): HTMLElement => screen.getByRole('button', { name: CLOSE_POLL_BUTTON });
    fireEvent.click(close());
    expect(sent('vote.close')).toEqual([]);
    fireEvent.click(close());
    expect(sent('vote.close')).toEqual([{ command: 'vote.close', seq: 1 }]);
    expect(close()).toBeDisabled();
    deliver(voteFrame(closedPoll()));
    expect(screen.getByRole('list', { name: RESULT_LABEL })).toBeInTheDocument();
  });

  it('Given 投票中なのに結果が載っている（サーバーの誤り） / When 受ける / Then 開票前は結果を出さない', () => {
    renderRoom(openPoll({ result: { ballots: 1, tallies: [{ count: 1 }, { count: 0 }, { count: 0 }] } }));
    expect(screen.queryByRole('list', { name: RESULT_LABEL })).toBeNull();
    expect(screen.getByRole('button', { name: CLOSE_POLL_BUTTON })).toBeInTheDocument();
  });

  it('Given 投票中 / When 進み具合が変わる / Then 読み上げの領域に「N 人中 M 人」が流れ、開票で結果の一文に替わる', () => {
    renderRoom(openPoll());
    const region = document.querySelector('.vote-live');
    expect(region).toHaveAttribute('aria-live', 'polite');
    expect(live()).toBe('2 人中 1 人が入れました');
    deliver(voteFrame(openPoll({ votedCount: 2 })));
    expect(live()).toBe('2 人中 2 人が入れました。全員が入れました');
    deliver(voteFrame(closedPoll()));
    expect(document.querySelector('.vote-live')).toBe(region);
    expect(live()).toBe('開票しました。最多は そば、カレー（1 票）');
  });

  it('Given 開票後 / When 新しく始める / Then 始める形に替わり、送るのは次の vote.open。結果に戻ることもできる', () => {
    renderRoom(closedPoll());
    fireEvent.click(screen.getByRole('button', { name: NEW_POLL_BUTTON }));
    expect(screen.getByLabelText(QUESTION_LABEL)).toBeInTheDocument();
    expect(latestSocket().sentJson().filter((m) => typeof m.command === 'string' && m.command.startsWith('vote.'))).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: BACK_TO_RESULT }));
    expect(screen.getByRole('list', { name: RESULT_LABEL })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: NEW_POLL_BUTTON }));
    fillForm();
    fireEvent.click(screen.getByRole('button', { name: OPEN_BUTTON }));
    expect(sent('vote.open')).toHaveLength(1);
  });

  it('Given 始める形を開いている / When 他の人が新しい投票を始める / Then 投票中の画面に替わる', () => {
    renderRoom(closedPoll());
    fireEvent.click(screen.getByRole('button', { name: NEW_POLL_BUTTON }));
    deliver(voteFrame(openPoll({ seq: 2, question: '飲み物は' })));
    expect(screen.queryByLabelText(QUESTION_LABEL)).toBeNull();
    expect(screen.getByRole('heading', { name: '飲み物は' })).toBeInTheDocument();
  });

  it('Given 前の投票で選んでいた / When 新しい投票が届く / Then 選びは持ち越さない', () => {
    renderRoom(openPoll());
    fireEvent.click(screen.getByRole('radio', { name: 'カレー' }));
    deliver(voteFrame(openPoll({ seq: 2 })));
    expect(screen.getByRole('radio', { name: 'カレー' })).not.toBeChecked();
    expect(screen.getByRole('button', { name: CAST_BUTTON })).toBeDisabled();
  });

  it.each([
    { top: -900, times: 1, then: '新しい段階の見出しを見える所へ送る（候補が多いと、一覧の末尾を見たままになる）' },
    { top: 160, times: 0, then: '見えているので動かさない' },
  ])('Given 長い始める形から投票が始まる / When 見出しの上端が $top / Then $then', ({ top, times }) => {
    renderRoom(null);
    const scrollIntoView = vi.fn();
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ top } as DOMRect);
    Element.prototype.scrollIntoView = scrollIntoView;
    try {
      deliver(voteFrame(openPoll({ openedByName: 'あや' })));
      expect(scrollIntoView).toHaveBeenCalledTimes(times);
      // 同じ段階のまま届いたフレーム（ほかの人が入れた）では動かさない
      deliver(voteFrame(openPoll({ openedByName: 'あや', votedCount: 1 })));
      expect(scrollIntoView).toHaveBeenCalledTimes(times);
    } finally {
      vi.restoreAllMocks();
      Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
    }
  });

  it.each([
    ['開票の後に次の投票が始まる', closedPoll(), openPoll({ seq: 2 })],
    ['開いたら次の投票がもう開票していた', openPoll(), closedPoll({ seq: 2 })],
  ])('Given %s / When 板の頭が上へ外れている / Then 勝手に動かさない（送るのは投票が始まった時と、その投票が開票した時だけ）', (_what, before, after) => {
    renderRoom(before);
    const scrollIntoView = vi.fn();
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ top: -200 } as DOMRect);
    Element.prototype.scrollIntoView = scrollIntoView;
    try {
      deliver(voteFrame(after));
      expect(scrollIntoView).not.toHaveBeenCalled();
    } finally {
      vi.restoreAllMocks();
      Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
    }
  });

  /** 見出しと 1 位の行の位置（jsdom の窓の高さは 768）を置いて、送った先を `class + 引数` で控える */
  function placeResult(heading: number, rowBottom: number): string[] {
    const scrolled: string[] = [];
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      return { top: heading, bottom: rowBottom } as DOMRect;
    });
    Element.prototype.scrollIntoView = function (this: Element, arg?: boolean | ScrollIntoViewOptions) {
      scrolled.push(`${this.classList[0] ?? ''} ${JSON.stringify(arg)}`);
    };
    return scrolled;
  }
  const restoreResult = (): void => {
    vi.restoreAllMocks();
    Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
  };

  it.each([
    { what: '1 つ選ぶ: 板の頭が上へ外れている', dots: undefined, heading: -200, rowBottom: 100, want: ['vote-board {"block":"start"}'] },
    { what: '持ち票: 板の頭が上へ外れている', dots: 3, heading: -200, rowBottom: 100, want: ['vote-board {"block":"start"}'] },
    { what: '1 位の行が画面の下へ外れている', dots: undefined, heading: 300, rowBottom: 900, want: ['vote-board {"block":"start"}', 'vote-row {"block":"nearest"}'] },
    { what: '見出しも 1 位の行も見えている', dots: undefined, heading: 100, rowBottom: 300, want: [] },
  ])('Given $what / When 投票中から開票に替わる / Then 結果の先頭を画面に入れるのは、外れている時だけ', ({ dots, heading, rowBottom, want }) => {
    const kind = dots === undefined ? {} : { dots };
    renderRoom(openPoll(kind));
    const scrolled = placeResult(heading, rowBottom);
    try {
      deliver(voteFrame(closedPoll(kind)));
      expect(scrolled).toEqual(want);
    } finally {
      restoreResult();
    }
  });

  it('Given 1 つ選ぶで最多が 2 行目 / When 開票して、先頭の行は見えていて最多の行が画面の下 / Then 最多の行まで送る', () => {
    renderRoom(openPoll());
    const scrolled = placeResult(100, 300);
    vi.mocked(Element.prototype.getBoundingClientRect).mockImplementation(function (this: Element) {
      return { top: 100, bottom: this.getAttribute('data-top') === 'true' ? 900 : 300 } as DOMRect;
    });
    try {
      deliver(voteFrame(closedPoll({ result: { ballots: 2, tallies: [{ count: 0 }, { count: 2 }, { count: 0 }] } })));
      expect(scrolled).toEqual(['vote-board {"block":"start"}', 'vote-row {"block":"nearest"}']);
    } finally {
      restoreResult();
    }
  });

  it('Given 開票の画面を読んでいる / When 順を戻した知らせ・名簿の変化・同じ開票の届き直し / Then 動かさない', () => {
    renderRoom(openPoll({ dots: 3 }));
    const scrolled = placeResult(-200, 100);
    try {
      deliver(voteFrame(closedPoll({ dots: 3, canApply: true })));
      const after = scrolled.length;
      deliver(voteFrame(closedPoll({ dots: 3, canApply: true, applied: true })));
      deliver(ROSTER_FRAME);
      deliver(voteFrame(closedPoll({ dots: 3, canApply: true, applied: true })));
      expect(scrolled).toHaveLength(after);
    } finally {
      restoreResult();
    }
  });

  it('Given ルームへ入った直後 / When 始める形が最初に出る / Then 見出しにフォーカスを移さない（輪が入力欄に見えるため）。段階が替わってフォーカスが落ちたときだけ見出しへ移す', () => {
    renderRoom(null);
    expect(screen.getByRole('heading', { level: 2, name: '問いを出す' })).not.toHaveFocus();
    expect(document.activeElement).toBe(document.body);
    // 段階が替わる（始める形 → 投票中）と、落ちたフォーカスを新しい段階の見出しへ移す
    deliver(voteFrame(openPoll()));
    expect(screen.getByRole('heading', { level: 2, name: 'お昼は' })).toHaveFocus();
  });

  it('Given 投票が無い / When 見る / Then 始める形が出る', () => {
    renderRoom(null);
    expect(screen.getByLabelText(QUESTION_LABEL)).toBeInTheDocument();
    expect(NO_POLL.poll).toBeNull();
  });

  it('Given ルームのコードの無い URL / When 開く / Then 玄関へ送り返す', () => {
    window.history.replaceState(null, '', '/vote/');
    render(<App />);
    expect(redirectTo).toHaveBeenCalledWith('/');
  });
});

describe('持ち票', () => {
  const chooseDotsAndOpen = (): void => {
    fireEvent.click(screen.getByRole('radio', { name: DOTS_KIND }));
    fillForm();
    fireEvent.click(screen.getByRole('button', { name: OPEN_BUTTON }));
  };

  it('Given 持ち票を選ぶ / When 始める / Then dots を付けた vote.open を送る', () => {
    renderRoom(null);
    chooseDotsAndOpen();
    expect(sent('vote.open')).toEqual([expect.objectContaining({ dots: 3, multiple: false })]);
  });

  it('Given 持ち票を知らない古いサーバー / When 始めて失敗が返る / Then 理由が出て、書いた内容は残り、もう一度押せる', () => {
    renderRoom(null);
    chooseDotsAndOpen();
    expect(screen.getByRole('button', { name: OPEN_BUTTON })).toBeDisabled();
    deliver({ type: 'error', code: 'INVALID_COMMAND', message: 'コマンドの形式が不正です' });
    expect(screen.getByRole('alert')).toHaveTextContent('コマンドの形式が不正です');
    expect(screen.getByLabelText(optionLabel(1))).toHaveValue('そば');
    expect(screen.getByRole('button', { name: OPEN_BUTTON })).toBeEnabled();
  });

  it('Given dots を落とす古いサーバー / When dots の無い投票が返る / Then 今までの画面で、送信中のまま固まらない', () => {
    renderRoom(null);
    chooseDotsAndOpen();
    deliver(voteFrame(openPoll()));
    expect(screen.getByRole('radio', { name: 'そば' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: CLOSE_POLL_BUTTON })).toBeEnabled();
  });

  it('Given 持ち票の投票 / When 票を入れて返事が来る / Then 繰り返しの並びを送り、「入れました」になる', () => {
    renderRoom(openPoll({ dots: 3 }));
    fireEvent.click(screen.getByRole('button', { name: addDotLabel('そば') }));
    fireEvent.click(screen.getByRole('button', { name: addDotLabel('そば') }));
    fireEvent.click(screen.getByRole('button', { name: CAST_BUTTON }));
    expect(sent('vote.cast')).toEqual([expect.objectContaining({ choices: [0, 0] })]);
    deliver(voteFrame(openPoll({ dots: 3, yourChoices: [0, 0] })));
    expect(document.querySelector('.vote-done')).toHaveTextContent(DONE_BADGE);
  });

  it('Given 記名の持ち票 5 の開票 / When 新しく始める / Then 持ち票 5 を引き継ぎ「自分で書く」で開き、見え方は匿名に戻る', () => {
    renderRoom(closedPoll({ dots: 5, visibility: 'named' }));
    fireEvent.click(screen.getByRole('button', { name: NEW_POLL_BUTTON }));
    expect(screen.getByRole('radio', { name: DOTS_KIND })).toBeChecked();
    expect(screen.getByRole('radio', { name: MODE_OWN })).toBeChecked();
    expect(screen.getByRole('radio', { name: '匿名' })).toBeChecked();
    expect(document.querySelector('.vote-dots-count')).toHaveTextContent('5');
    fillForm();
    fireEvent.click(screen.getByRole('button', { name: OPEN_BUTTON }));
    expect(sent('vote.open')).toEqual([expect.objectContaining({ dots: 5, visibility: 'anonymous', multiple: false })]);
  });

  it.each([
    ['1 つ選ぶ', {}],
    ['いくつでも選ぶ・記名', { multiple: true, visibility: 'named' as const }],
  ])('Given %s の開票 / When 新しく始める / Then 今と同じ（1 つ選ぶ・匿名・ひな形で始める）', (_what, over) => {
    renderRoom(closedPoll(over));
    fireEvent.click(screen.getByRole('button', { name: NEW_POLL_BUTTON }));
    expect(screen.getByRole('radio', { name: '1 つ選ぶ' })).toBeChecked();
    expect(screen.getByRole('radio', { name: MODE_TEMPLATE })).toBeChecked();
    expect(screen.getByRole('radio', { name: '匿名' })).toBeChecked();
  });
});

// #638: 名乗り・合言葉は玄関に 1 つだけある。通ったあとに玄関が元の道具へ戻すので、どの道具から来たかを運ぶ
describe('玄関へ送るとき', () => {
  it('Given 復帰の組が無い / When 開く / Then 繋がずに、元の道具を運んで玄関のそのルームへ送る', () => {
    render(<App />);
    expect(ScriptedWebSocket.instances).toHaveLength(0);
    expect(redirectTo).toHaveBeenCalledWith('/?room=R1&from=vote');
  });
});
