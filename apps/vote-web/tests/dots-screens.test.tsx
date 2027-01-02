/**
 * 持ち票の画面（#423）。始める形の 3 つ目の選び方・投票中の [−] [+] と残り・開票の順位と票数。
 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MAX_DOT_OPTIONS, MAX_DOTS, MAX_OPTIONS, type PollView } from '@tasuki/vote-core';
import { BallotPanel } from '../src/components/BallotPanel';
import { OpenForm } from '../src/components/OpenForm';
import { ResultPanel } from '../src/components/ResultPanel';
import {
  ADD_OPTION,
  CAST_BUTTON,
  DONE_BADGE,
  DOTS_ALL_HERE,
  DOTS_BAR_NOTE,
  DOTS_EMPTY_RECAST,
  DOTS_FULL,
  DOTS_KIND,
  DOTS_NO_VOTES,
  HINT_CAST,
  DOTS_LESS,
  DOTS_MORE,
  DOTS_NOTE,
  DOTS_SHORT_OK,
  HINT_CHANGED,
  MODE_OWN,
  MODE_TEMPLATE,
  OPEN_BUTTON,
  RECAST_BUTTON,
  RESULT_LABEL,
  TOP_MARK,
  addDotLabel,
  countText,
  dotsLeft,
  dotsLegend,
  dotsLegendShort,
  dotsSummary,
  kindVisibilitySummary,
  namesText,
  optionLabel,
  problemTooManyOptions,
  rankText,
  removeDotLabel,
  yourDots,
} from '../src/copy';
import { TEMPLATES } from '../src/templates';
import { closedPoll, openPoll } from './support/vote-states';

const click = (el: Element): void => {
  fireEvent.click(el);
};
const button = (name: string): HTMLElement => screen.getByRole('button', { name });

function renderForm() {
  const onOpen = vi.fn();
  render(<OpenForm canOperate sending={false} onOpen={onOpen} />);
  return { onOpen };
}
const chooseDots = (): void => click(screen.getByRole('radio', { name: DOTS_KIND }));
const own = (): void => click(screen.getByRole('radio', { name: MODE_OWN }));
const fillOptions = (n: number): void => {
  for (let i = 3; i <= n; i += 1) click(button(ADD_OPTION));
  for (let i = 1; i <= n; i += 1) fireEvent.change(screen.getByLabelText(optionLabel(i)), { target: { value: `案${String(i)}` } });
};

describe('持ち票: 始める形', () => {
  it('Given 始める形 / When 持ち票を選ぶ / Then 数の段（既定 3）と説明が出て、要約に「持ち票 3・匿名」', () => {
    renderForm();
    expect(screen.queryByText(DOTS_NOTE)).toBeNull();
    chooseDots();
    expect(screen.getByText(DOTS_NOTE)).toBeInTheDocument();
    expect(document.querySelector('.vote-dots-count')).toHaveTextContent('3');
    expect(screen.getByText(kindVisibilitySummary(dotsSummary(3), '匿名'))).toBeInTheDocument();
  });

  it('Given 持ち票 / When 端まで増やし減らしする / Then 1〜10 に止まり、端のボタンは aria-disabled（disabled にしない）', () => {
    renderForm();
    chooseDots();
    for (let i = 0; i < 12; i += 1) click(button(DOTS_MORE));
    expect(document.querySelector('.vote-dots-count')).toHaveTextContent(String(MAX_DOTS));
    expect(button(DOTS_MORE)).toHaveAttribute('aria-disabled', 'true');
    expect(button(DOTS_MORE)).not.toBeDisabled();
    for (let i = 0; i < 12; i += 1) click(button(DOTS_LESS));
    expect(document.querySelector('.vote-dots-count')).toHaveTextContent('1');
    expect(button(DOTS_LESS)).toHaveAttribute('aria-disabled', 'true');
    expect(button(DOTS_LESS)).not.toBeDisabled();
  });

  it('Given 持ち票 4 / When ひな形を押す / Then dots を 4 で送り、multiple は false', () => {
    const { onOpen } = renderForm();
    chooseDots();
    click(button(DOTS_MORE));
    click(screen.getByRole('button', { name: TEMPLATES[0]!.title }));
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ dots: 4, multiple: false }));
  });

  it('Given 持ち票を選んだあと 1 つ選ぶへ戻す / When ひな形を押す / Then dots を送らない', () => {
    const { onOpen } = renderForm();
    chooseDots();
    click(screen.getByRole('radio', { name: '1 つ選ぶ' }));
    click(screen.getByRole('button', { name: TEMPLATES[0]!.title }));
    expect(onOpen.mock.calls[0]![0]).not.toHaveProperty('dots');
  });

  it(`Given 持ち票で自分で書く / When 候補を足す / Then ${String(MAX_DOT_OPTIONS)} 個まで足せて送れる`, () => {
    const { onOpen } = renderForm();
    chooseDots();
    own();
    fillOptions(MAX_DOT_OPTIONS);
    expect(button(ADD_OPTION)).toBeDisabled();
    click(button(OPEN_BUTTON));
    expect(onOpen.mock.calls[0]![0].options).toHaveLength(MAX_DOT_OPTIONS);
  });

  it('Given 持ち票で 11 個書いた / When 1 つ選ぶへ戻す / Then 理由が出て始まらず、候補は消えない。持ち票に戻せば始まる', () => {
    const { onOpen } = renderForm();
    chooseDots();
    own();
    fillOptions(MAX_OPTIONS + 1);
    click(screen.getByRole('radio', { name: '1 つ選ぶ' }));
    expect(screen.getByRole('alert')).toHaveTextContent(problemTooManyOptions(MAX_OPTIONS));
    click(button(OPEN_BUTTON));
    expect(onOpen).not.toHaveBeenCalled();
    expect(screen.getByLabelText(optionLabel(MAX_OPTIONS + 1))).toHaveValue(`案${String(MAX_OPTIONS + 1)}`);
    // ひな形は自分の候補を持つので、始められる
    click(screen.getByRole('radio', { name: MODE_TEMPLATE }));
    expect(screen.queryByRole('alert')).toBeNull();
    own();
    chooseDots();
    click(button(OPEN_BUTTON));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });
});

function renderBallot(over: Partial<PollView> = {}, sending = false) {
  const onCast = vi.fn();
  render(<BallotPanel poll={openPoll({ dots: 3, ...over })} you="p1" canOperate sending={sending} onCast={onCast} onClose={vi.fn()} />);
  return { onCast };
}
const left = (n: number): HTMLElement => screen.getByText(dotsLeft(n, 3));
const rowOf = (name: string): HTMLElement => button(addDotLabel(name)).closest('li')!;
const countOf = (name: string): string => rowOf(name).querySelector('.vote-step-n')?.textContent ?? '';

describe('持ち票: 投票中', () => {
  it('Given 持ち票の投票 / When 見る / Then 型の札・行ごとの [−] [+]（名前つき）・残りが出て、ラジオは無い', () => {
    renderBallot();
    expect(screen.getByText(dotsSummary(3))).toBeInTheDocument();
    expect(screen.queryByRole('radio')).toBeNull();
    for (const name of ['そば', 'カレー', 'パン']) {
      expect(button(addDotLabel(name))).toBeInTheDocument();
      expect(button(removeDotLabel(name))).toHaveAttribute('aria-disabled', 'true');
      expect(button(removeDotLabel(name))).not.toBeDisabled();
      expect(countOf(name)).toBe('0');
    }
    expect(left(3).closest('[role="status"]')).not.toBeNull();
  });

  it('Given 持ち票 3 / When 見る / Then 見出しも群の名前も、票の数と次の一手を言う', () => {
    renderBallot();
    expect(screen.getByRole('group', { name: dotsLegend(3) })).toHaveTextContent(dotsLegendShort(3));
    expect(dotsLegendShort(3)).toBe('3 票を、入れたい候補に分けてください');
  });

  it('Given 持ち票の行 / When 並びを見る / Then 丸の印 → [−] → 数 → [+] の順で、[−]・数・[+] は一組', () => {
    renderBallot();
    const step = rowOf('そば').querySelector('.vote-step')!;
    expect([...step.children].map((c) => c.className)).toEqual(['vote-pips', 'vote-step-set']);
    const set = step.querySelector('.vote-step-set')!;
    expect([...set.children].map((c) => c.getAttribute('aria-label') ?? c.className)).toEqual([removeDotLabel('そば'), 'vote-step-count', addDotLabel('そば')]);
  });

  it('Given 投票中 / When 同じ候補に重ねて入れる / Then 数と丸の印が増え、残りが減り、丸は読み上げない', () => {
    renderBallot();
    click(button(addDotLabel('そば')));
    click(button(addDotLabel('そば')));
    expect(countOf('そば')).toBe('2');
    expect(left(1)).toBeInTheDocument();
    const dots = rowOf('そば').querySelector('.vote-pips')!;
    expect(dots.children).toHaveLength(2);
    expect(dots).toHaveAttribute('aria-hidden', 'true');
  });

  it('Given 10 票を 1 つの候補に / When 見る / Then 丸の印は出さず、数だけ', () => {
    renderBallot({ dots: 10 });
    for (let i = 0; i < 10; i += 1) click(button(addDotLabel('そば')));
    expect(countOf('そば')).toBe('10');
    expect(rowOf('そば').querySelector('.vote-pips')!.children).toHaveLength(0);
  });

  it('Given 残り 0 / When [+] を押す / Then 入らず、戻し方を伝え、ボタンは aria-disabled（disabled にしない）でフォーカスを保つ', () => {
    renderBallot();
    for (let i = 0; i < 3; i += 1) click(button(addDotLabel('そば')));
    const plus = button(addDotLabel('カレー'));
    expect(plus).toHaveAttribute('aria-disabled', 'true');
    expect(plus).not.toBeDisabled();
    expect(screen.queryByText(DOTS_FULL)).toBeNull();
    plus.focus();
    click(plus);
    expect(countOf('カレー')).toBe('0');
    expect(screen.getByText(DOTS_FULL)).toBeInTheDocument();
    expect(plus).toHaveFocus();
    click(button(removeDotLabel('そば')));
    expect(screen.queryByText(DOTS_FULL)).toBeNull();
  });

  it('Given 全部の票を 1 つの候補に入れた / When その候補の [+] を押す / Then 「ほかの候補から戻す」とは言わず、全部ここに入っていると言う', () => {
    renderBallot();
    for (let i = 0; i < 3; i += 1) click(button(addDotLabel('そば')));
    click(button(addDotLabel('そば')));
    expect(screen.getByText(DOTS_ALL_HERE)).toBeInTheDocument();
    expect(screen.queryByText(DOTS_FULL)).toBeNull();
    click(button(addDotLabel('カレー')));
    expect(screen.getByText(DOTS_FULL)).toBeInTheDocument();
  });

  it('Given 1 票だけ入れた / When 「入れる」を押す / Then 残っていても押せて残りを添え、繰り返しの並びを渡す', () => {
    const { onCast } = renderBallot();
    expect(button(CAST_BUTTON)).toBeDisabled();
    click(button(addDotLabel('パン')));
    expect(screen.getByText(DOTS_SHORT_OK)).toBeInTheDocument();
    click(button(CAST_BUTTON));
    expect(onCast).toHaveBeenCalledWith([2]);
  });

  it('Given 自分の票が [0,0,2]（入り直した後） / When 開く / Then 個数どおり戻り「入れました」', () => {
    renderBallot({ yourChoices: [0, 0, 2] });
    expect([countOf('そば'), countOf('カレー'), countOf('パン')]).toEqual(['2', '0', '1']);
    expect(left(0)).toBeInTheDocument();
    expect(document.querySelector('.vote-done')).toHaveTextContent(DONE_BADGE);
  });

  it('Given 入れた後 / When 票を動かす / Then 「入れ直す」と「まだ入っていない」の知らせ、全部戻すと押せない', () => {
    const { onCast } = renderBallot({ yourChoices: [0, 0, 2] });
    click(button(removeDotLabel('そば')));
    click(button(addDotLabel('カレー')));
    expect(screen.getByText(HINT_CHANGED)).toBeInTheDocument();
    click(button(RECAST_BUTTON));
    expect(onCast).toHaveBeenCalledWith([0, 1, 2]);
    for (const name of ['そば', 'カレー', 'パン']) click(button(removeDotLabel(name)));
    expect(button(RECAST_BUTTON)).toBeDisabled();
  });

  it('Given 送信中 / When 見る / Then 「入れる」は押せない', () => {
    renderBallot({}, true);
    click(button(addDotLabel('パン')));
    expect(button(CAST_BUTTON)).toBeDisabled();
  });

  it.each([2, 8, 10, 11, 30])('Given 持ち票の候補が %i 個 / When 見る / Then 操作の帯を下端に留める印が付く（候補の数によらない）', (n) => {
    renderBallot({ options: Array.from({ length: n }, (_, i) => `案${String(i)}`) });
    expect(document.querySelector('.vote-stage')).toHaveAttribute('data-sticky', 'true');
  });

  it.each([
    [10, false],
    [11, true],
  ])('Given 持ち票の候補が %i 個 / When 見る / Then 狭い板で帯を詰める印は %s（10 個までは今の大きさ）', (n, long) => {
    renderBallot({ options: Array.from({ length: n }, (_, i) => `案${String(i)}`) });
    expect(document.querySelector('.vote-stage')!.hasAttribute('data-long')).toBe(long);
  });

  it('Given ほかの型の投票 / When 見る / Then 帯は留めない', () => {
    render(<BallotPanel poll={openPoll()} you="p1" canOperate sending={false} onCast={vi.fn()} onClose={vi.fn()} />);
    expect(document.querySelector('.vote-stage')).not.toHaveAttribute('data-sticky');
  });

  it('Given 残り 0 で [+] を押した後に入れる / When 返事が来る / Then 戻し方の一言は残らず「開票まで、選び直せます」', () => {
    const props = { you: 'p1', canOperate: true, sending: false, onCast: vi.fn(), onClose: vi.fn() };
    const { rerender } = render(<BallotPanel poll={openPoll({ dots: 3 })} {...props} />);
    for (let i = 0; i < 3; i += 1) click(button(addDotLabel('そば')));
    click(button(addDotLabel('カレー')));
    expect(screen.getByText(DOTS_FULL)).toBeInTheDocument();
    click(button(CAST_BUTTON));
    // 送った時点で下ろす（返事の前にも残さない）
    expect(screen.queryByText(DOTS_FULL)).toBeNull();
    rerender(<BallotPanel poll={openPoll({ dots: 3, yourChoices: [0, 0, 0] })} {...props} />);
    expect(screen.getByText(HINT_CAST)).toBeInTheDocument();
    expect(screen.queryByText(DOTS_FULL)).toBeNull();
    // 入れ終えた後も、使い切った [+] を押したら戻し方を言う（押しても無反応にしない）
    click(button(addDotLabel('カレー')));
    expect(screen.getByText(DOTS_FULL)).toBeInTheDocument();
    expect(DOTS_FULL).toBe('ほかの候補から戻すと、こちらへ移せます');
  });

  it('Given 入れた後 / When 票を全部戻す / Then 前の票が残っていることと、入れ直すには票が要ることを言う', () => {
    renderBallot({ yourChoices: [0] });
    click(button(removeDotLabel('そば')));
    expect(screen.getByText(DOTS_EMPTY_RECAST)).toBeInTheDocument();
    // 幅 390 の帯の 1 行（20 字まで）に収める。2 行になると、投票中に板の高さが動く
    expect(DOTS_EMPTY_RECAST).toBe('前の票のままです。直すには票が要ります');
    expect(button(RECAST_BUTTON)).toBeDisabled();
    click(button(addDotLabel('パン')));
    expect(screen.queryByText(DOTS_EMPTY_RECAST)).toBeNull();
    expect(screen.getByText(HINT_CHANGED)).toBeInTheDocument();
  });
});

const dotsClosed = (over: Partial<PollView> = {}): PollView =>
  closedPoll({
    dots: 3,
    options: ['そば', 'カレー', 'パン', '丼'],
    yourChoices: [1, 1, 2],
    result: { ballots: 2, tallies: [{ count: 0 }, { count: 4 }, { count: 2 }, { count: 0 }] },
    ...over,
  });

const resultRows = () => within(screen.getByRole('list', { name: RESULT_LABEL })).getAllByRole('listitem');

describe('持ち票: 開票', () => {
  it('Given 結果 / When 見る / Then 票の多い順に順位と票数が並び、0 票も出て、割合は出さない', () => {
    render(<ResultPanel poll={dotsClosed()} you="p1" onNew={vi.fn()} />);
    const rows = resultRows();
    expect(rows.map((r) => r.querySelector('.vote-tally-option')!.textContent)).toEqual(['カレー', 'パン', 'そば', '丼']);
    expect(rows.map((r) => r.querySelector('.vote-idx')!.textContent)).toEqual(['1', '2', '3', '3']);
    expect(rows[0]).toHaveTextContent(rankText(1));
    expect(rows[2]).toHaveTextContent(countText(0));
    expect(document.body.textContent).not.toContain('%');
    expect(rows[0]).toHaveTextContent(TOP_MARK);
    expect(rows[1]).not.toHaveTextContent(TOP_MARK);
    expect(rows[0]).toHaveTextContent(yourDots(2));
    expect(rows[1]).toHaveTextContent(yourDots(1));
    expect(rows[2]!.textContent).not.toContain('あなた');
  });

  it('Given 結果 / When 帯を見る / Then 最多を 100% にした長さ', () => {
    render(<ResultPanel poll={dotsClosed()} you="p1" onNew={vi.fn()} />);
    const shares = resultRows().map((r) => r.querySelector<HTMLElement>('.vote-bar')!.style.getPropertyValue('--vote-share'));
    expect(shares).toEqual(['100%', '50%', '0%', '0%']);
  });

  it('Given 結果 / When 帯の一言を見る / Then 並びの順を言う', () => {
    render(<ResultPanel poll={dotsClosed()} you="p1" onNew={vi.fn()} />);
    expect(screen.getByText(DOTS_BAR_NOTE)).toBeInTheDocument();
    expect(DOTS_BAR_NOTE).toBe('票の多い順に並べています');
  });

  it('Given 1 票も無い開票 / When 見る / Then 順位は出さず候補の記号に戻し、帯の一言は票が無かったことを言う', () => {
    render(<ResultPanel poll={dotsClosed({ yourChoices: null, result: { ballots: 0, tallies: [{ count: 0 }, { count: 0 }, { count: 0 }, { count: 0 }] } })} you="p1" onNew={vi.fn()} />);
    const rows = resultRows();
    expect(rows.map((r) => r.querySelector('.vote-idx')!.textContent)).toEqual(['A', 'B', 'C', 'D']);
    for (const row of rows) expect(row.textContent).not.toContain('番目');
    expect(screen.getByText(DOTS_NO_VOTES)).toBeInTheDocument();
    expect(screen.queryByText(DOTS_BAR_NOTE)).toBeNull();
    expect(DOTS_NO_VOTES).toBe('票は入りませんでした');
  });

  it('Given 記名の結果 / When 見る / Then 候補ごとに名前と票数を出す', () => {
    render(
      <ResultPanel
        poll={dotsClosed({
          visibility: 'named',
          result: {
            ballots: 2,
            tallies: [
              { count: 0, names: [], voters: [] },
              { count: 3, names: ['あや', 'ゆう'], voters: [{ name: 'あや', count: 2 }, { name: 'ゆう', count: 1 }] },
              { count: 0, names: [], voters: [] },
              { count: 0, names: [], voters: [] },
            ],
          },
        })}
        you="p1"
        onNew={vi.fn()}
      />,
    );
    expect(resultRows()[0]).toHaveTextContent(namesText('あや 2・ゆう 1'));
    // 0 票の候補には名前の行を出さない（脇の「入れた人: 2 人」は別）
    expect(document.querySelectorAll('.vote-tally-names')).toHaveLength(1);
  });
});
