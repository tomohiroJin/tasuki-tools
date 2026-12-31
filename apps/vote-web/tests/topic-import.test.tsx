/**
 * お題の一覧を候補にする（#423 段 3b）。下書きの規則と、始める形の見え方。
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_DOT_OPTIONS } from '@tasuki/vote-core';
import { OpenForm } from '../src/components/OpenForm';
import {
  ADD_OPTION,
  APPLY_ONLY_DOTS,
  DOTS_KIND,
  DOTS_LESS,
  DOTS_MORE,
  IMPORT_CONFIRM_TEXT,
  IMPORT_CONFIRM_YES,
  IMPORT_GONE,
  KIND_LABEL,
  MODE_OWN,
  MODE_TEMPLATE,
  OPEN_BUTTON,
  dotsSummary,
  importButton,
  importedText,
  kindVisibilitySummary,
  optionLabel,
  removeOptionLabel,
} from '../src/copy';
import { hasHandwritten, importTopics, INITIAL_DRAFT, openInputOf, removeOption, setOption, templateInputOf, type TopicOption } from '../src/draft';

const TOPICS: readonly TopicOption[] = [
  { id: 't-1', title: '手順' },
  { id: 't-2', title: '待ち' },
  { id: 't-3', title: '受け入れ' },
];

const click = (el: Element): void => {
  fireEvent.click(el);
};
const button = (name: string): HTMLElement => screen.getByRole('button', { name });
const own = (): void => click(screen.getByRole('radio', { name: MODE_OWN }));
const field = (n: number): HTMLInputElement => screen.getByLabelText(optionLabel(n)) as HTMLInputElement;
const type = (n: number, value: string): void => {
  fireEvent.change(field(n), { target: { value } });
};
const values = (): string[] => screen.queryAllByRole('textbox', { name: /^候補 \d+$/ }).map((el) => (el as HTMLInputElement).value);

describe('下書きの鍵', () => {
  const imported = importTopics(INITIAL_DRAFT, TOPICS, 3);
  const keys = (draft = imported) => openInputOf(draft).optionKeys;

  it('Given 一覧 / When 候補にする / Then 一覧の順の候補・持ち票・問いと見え方は変えない', () => {
    const draft = importTopics({ ...INITIAL_DRAFT, question: 'q', visibility: 'named', multiple: true }, TOPICS, 5);
    expect(draft).toMatchObject({ question: 'q', visibility: 'named', multiple: false, dots: 5, options: ['手順', '待ち', '受け入れ'] });
    expect(keys(draft)).toEqual(['t-1', 't-2', 't-3']);
  });

  it('Given 取り込んだ / When 消す・足す・並びが変わる / Then 鍵は字に付いて動き、ずれない', () => {
    expect(keys(removeOption(imported, 0))).toEqual(['t-2', 't-3']);
    const swapped = { ...imported, options: ['受け入れ', '新しい案', '手順'] };
    expect(keys(swapped)).toEqual(['t-3', null, 't-1']);
  });

  it('Given 取り込んだ / When 文を書き換える / Then 鍵は null。元の字（前後の空白は別）に戻せば鍵も戻る', () => {
    expect(keys(setOption(imported, 0, '手順の見直し'))).toEqual([null, 't-2', 't-3']);
    expect(keys(setOption(setOption(imported, 0, 'x'), 0, '  手順　'))).toEqual(['t-1', 't-2', 't-3']);
  });

  it('Given 鍵の付く候補が 1 つも無い / When 送る形にする / Then optionKeys のキーごと無い', () => {
    expect(openInputOf({ ...imported, options: ['a', 'b'] })).not.toHaveProperty('optionKeys');
    expect(openInputOf(INITIAL_DRAFT)).not.toHaveProperty('optionKeys');
    expect(templateInputOf(imported, ['手順', '待ち'])).not.toHaveProperty('optionKeys');
  });

  it('Given 書きかけ / When 判定する / Then 空でなく、取り込んだ字のままでもない候補があるときだけ真', () => {
    expect(hasHandwritten(INITIAL_DRAFT)).toBe(false);
    expect(hasHandwritten({ ...INITIAL_DRAFT, options: ['  ', 'そば'] })).toBe(true);
    expect(hasHandwritten(imported)).toBe(false);
    expect(hasHandwritten(removeOption(imported, 1))).toBe(false);
    expect(hasHandwritten(setOption(imported, 1, '待ちの長さ'))).toBe(true);
  });
});

function renderForm(topics: readonly TopicOption[] = TOPICS) {
  const onOpen = vi.fn();
  const view = render(<OpenForm canOperate sending={false} onOpen={onOpen} topics={topics} />);
  return { onOpen, rerender: (next: readonly TopicOption[]) => view.rerender(<OpenForm canOperate sending={false} onOpen={onOpen} topics={next} />) };
}
const importName = (n = 3): string => importButton(n);
const summary = (): HTMLElement => screen.getByText(kindVisibilitySummary(dotsSummary(3), '匿名'));
/** 知らせ（読み上げの領域） */
const note = (): string => document.querySelector('.vote-import-note')?.textContent ?? '';

describe('始める形の「お題の一覧を候補にする」', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([0, 1])('Given 一覧が %i 件 / When 見る / Then ボタンは出ない', (n) => {
    renderForm(TOPICS.slice(0, n));
    expect(screen.queryByRole('button', { name: /お題の一覧を候補にする/ })).toBeNull();
  });

  it('Given 2 件以上 / When 見る / Then 始め方の切り替えより上にあり、ひな形の側でも自分で書く側でも見つかる', () => {
    renderForm();
    const open = button(importName());
    const tabs = screen.getByRole('radio', { name: MODE_TEMPLATE }).closest('fieldset')!;
    expect(open.compareDocumentPosition(tabs) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(open).toHaveAttribute('type', 'button');
    own();
    expect(button(importName())).toBeInTheDocument();
  });

  it('Given ひな形を見ている / When 押す / Then 自分で書くへ移り、候補が一覧の順、持ち票 3、知らせが出て、フォーカスは候補の見出し', () => {
    renderForm();
    click(button(importName()));
    expect(screen.getByRole('radio', { name: MODE_OWN })).toBeChecked();
    expect(values()).toEqual(['手順', '待ち', '受け入れ']);
    expect(screen.getByRole('radio', { name: DOTS_KIND })).toBeChecked();
    expect(summary()).toBeInTheDocument();
    expect(note()).toBe(importedText(3, 3));
    expect(document.querySelector('.vote-import-note')).toHaveAttribute('aria-live', 'polite');
    // 目に見える写しは見出しの行に。読み上げは 1 回にする
    const shown = document.querySelector('.vote-own-head .vote-import-shown')!;
    expect(shown).toHaveTextContent(importedText(3, 3));
    expect(shown).toHaveAttribute('aria-hidden', 'true');
    expect(document.activeElement).toHaveClass('vote-own-title');
  });

  it('Given 押した直後（フォーカスは見出し） / When Enter を押す / Then 投票は始まらない', () => {
    const { onOpen } = renderForm();
    click(button(importName()));
    const active = document.activeElement!;
    fireEvent.keyDown(active, { key: 'Enter' });
    // jsdom は Enter の暗黙の送信を持たないので、移り先が送信を起こす要素でないことを見る
    expect(active.matches('input, button, textarea, select')).toBe(false);
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('Given 取り込んだ / When 始める / Then optionKeys つきで持ち票を送る', () => {
    const { onOpen } = renderForm();
    click(button(importName()));
    click(button(OPEN_BUTTON));
    expect(onOpen).toHaveBeenCalledWith({ question: '', options: ['手順', '待ち', '受け入れ'], multiple: false, visibility: 'anonymous', dots: 3, optionKeys: ['t-1', 't-2', 't-3'] });
  });

  it('Given 持ち票 5 の下書き / When 押す / Then 票の数は 5 のまま', () => {
    const { onOpen } = renderForm();
    click(screen.getByRole('radio', { name: DOTS_KIND }));
    click(screen.getByRole('button', { name: '持ち票に 1 票足す' }));
    click(screen.getByRole('button', { name: '持ち票に 1 票足す' }));
    click(button(importName()));
    click(button(OPEN_BUTTON));
    expect(onOpen.mock.calls[0]![0]).toMatchObject({ dots: 5 });
  });

  it('Given 書きかけの候補 / When 押す / Then その場で確かめ、やめれば変わらず、置き換えれば一覧になる', () => {
    renderForm();
    own();
    type(1, 'そば');
    click(button(importName()));
    expect(screen.getByText(IMPORT_CONFIRM_TEXT)).toBeInTheDocument();
    click(button('やめる'));
    expect(values()).toEqual(['そば', '']);
    click(button(importName()));
    click(button(IMPORT_CONFIRM_YES));
    expect(values()).toEqual(['手順', '待ち', '受け入れ']);
    expect(screen.queryByText(IMPORT_CONFIRM_TEXT)).toBeNull();
    expect(document.activeElement).toHaveClass('vote-own-title');
  });

  it('Given 取り込んだままの候補 / When もう一度押す / Then 確かめずに同じ形で、知らせを作り直す', () => {
    renderForm();
    click(button(importName()));
    const first = document.querySelector('.vote-import-note > *');
    click(button(importName()));
    expect(screen.queryByText(IMPORT_CONFIRM_TEXT)).toBeNull();
    expect(values()).toEqual(['手順', '待ち', '受け入れ']);
    expect(document.querySelector('.vote-import-note > *')).not.toBe(first);
  });

  it('Given 取り込んだ後 / When ほかの人が一覧を変える / Then 件数だけが追い、書いている候補と知らせは変わらない', () => {
    const { rerender } = renderForm();
    click(button(importName()));
    rerender([...TOPICS, { id: 't-4', title: '障害' }]);
    expect(button(importName(4))).toBeInTheDocument();
    expect(values()).toEqual(['手順', '待ち', '受け入れ']);
    expect(note()).toBe(importedText(3, 3));
  });

  it('Given 取り込んだ / When 候補を消してから始める / Then 鍵も一緒に消える', () => {
    const { onOpen } = renderForm();
    click(button(importName()));
    click(button(removeOptionLabel(1)));
    click(button(OPEN_BUTTON));
    expect(onOpen.mock.calls[0]![0]).toMatchObject({ options: ['待ち', '受け入れ'], optionKeys: ['t-2', 't-3'] });
  });

  it('Given 取り込んだ / When 持ち票でない選び方にする / Then 戻せなくなることをその場で言い、取り込みの知らせは下ろす', () => {
    renderForm();
    click(button(importName()));
    expect(screen.queryByText(APPLY_ONLY_DOTS)).toBeNull();
    click(screen.getByRole('radio', { name: KIND_LABEL.single }));
    expect(screen.getByText(APPLY_ONLY_DOTS).closest('.vote-opts')).not.toBeNull();
    expect(note()).toBe('');
    click(screen.getByRole('radio', { name: DOTS_KIND }));
    expect(screen.queryByText(APPLY_ONLY_DOTS)).toBeNull();
  });

  it('Given 取り込んでいない / When 選び方を変える / Then 戻せないことは言わない', () => {
    renderForm();
    click(screen.getByRole('radio', { name: KIND_LABEL.multiple }));
    expect(screen.queryByText(APPLY_ONLY_DOTS)).toBeNull();
  });

  it(`Given 一覧が ${String(MAX_DOT_OPTIONS)} 件 / When 取り込む / Then 全部が候補になり、「始める」の帯を下端に留める印が付く`, () => {
    renderForm(Array.from({ length: MAX_DOT_OPTIONS }, (_, i) => ({ id: `t-${i + 1}`, title: `話題 ${i + 1}` })));
    click(button(importButton(MAX_DOT_OPTIONS)));
    expect(values()).toHaveLength(MAX_DOT_OPTIONS);
    expect(document.querySelector('.vote-stage')).toHaveAttribute('data-sticky');
    expect(screen.getByRole('button', { name: ADD_OPTION })).toBeDisabled();
  });

  it('Given 候補が 6 個まで / When 見る / Then 帯は留めない', () => {
    renderForm();
    click(button(importName()));
    expect(document.querySelector('.vote-stage')).not.toHaveAttribute('data-sticky');
  });

  it('Given 確かめの「やめる」にいる / When 開いたまま / Then 確かめの文は、一覧へ置き換わることを言う', () => {
    renderForm();
    own();
    type(2, 'x');
    click(button(importName()));
    const group = screen.getByRole('group', { name: IMPORT_CONFIRM_TEXT });
    expect(within(group).getByRole('button', { name: 'やめる' })).toHaveFocus();
  });
});

const slot = (): HTMLElement => document.querySelector('.vote-import')!;
const radio = (name: string): HTMLElement => screen.getByRole('radio', { name });
const gone = (): string => document.querySelector('.vote-import-gone')?.textContent ?? '';

describe('入口の置き場は、件数に関わらず取っておく', () => {
  it.each([0, 1, 3])('Given 一覧が %i 件 / When 見る / Then 切り替えと同じ帯に置き場があり、同じ大きさの見えない写しを持つ', (n) => {
    renderForm(TOPICS.slice(0, n));
    const bar = document.querySelector('.vote-modebar')!;
    expect(bar.firstElementChild).toBe(slot());
    expect(bar.lastElementChild).toBe(radio(MODE_TEMPLATE).closest('fieldset'));
    const sizer = slot().querySelector('.vote-import-sizer')!;
    expect(sizer).toHaveAttribute('aria-hidden', 'true');
    expect(sizer).toHaveTextContent(importButton(MAX_DOT_OPTIONS));
  });

  it('Given 入口にフォーカス / When 一覧が 1 件に減る / Then 選ばれている始め方へ移し、減ったことを言う', () => {
    const { rerender } = renderForm();
    button(importName()).focus();
    rerender(TOPICS.slice(0, 1));
    expect(document.activeElement).toBe(radio(MODE_TEMPLATE));
    expect(gone()).toBe(IMPORT_GONE);
    expect(document.querySelector('.vote-import-gone')).toHaveAttribute('aria-live', 'polite');
  });

  it('Given 確かめの中にフォーカス / When 一覧が 1 件に減る / Then 「自分で書く」へ移し、確かめが消えた理由を言う。候補は変えない', () => {
    const { rerender } = renderForm();
    own();
    type(1, 'そば');
    click(button(importName()));
    expect(button('やめる')).toHaveFocus();
    rerender(TOPICS.slice(0, 1));
    expect(document.activeElement).toBe(radio(MODE_OWN));
    expect(screen.queryByText(IMPORT_CONFIRM_TEXT)).toBeNull();
    expect(gone()).toBe(IMPORT_GONE);
    expect(values()).toEqual(['そば', '']);
  });

  it('Given 確かめは開いているが、フォーカスは欄 / When 一覧が 1 件に減る / Then フォーカスは動かさず、理由は言う', () => {
    const { rerender } = renderForm();
    own();
    type(1, 'そば');
    click(button(importName()));
    field(1).focus();
    rerender(TOPICS.slice(0, 1));
    expect(field(1)).toHaveFocus();
    expect(gone()).toBe(IMPORT_GONE);
  });

  it('Given 入口に触っていない / When 一覧が 1 件に減る / Then 何も言わず、フォーカスも動かさない', () => {
    const { rerender } = renderForm();
    rerender(TOPICS.slice(0, 1));
    expect(gone()).toBe('');
    expect(document.activeElement).toBe(document.body);
  });

  it('Given 減ったと言った後 / When 2 件に戻る / Then 文を下ろす。次に黙って減っても出さない', () => {
    const { rerender } = renderForm();
    button(importName()).focus();
    rerender(TOPICS.slice(0, 1));
    rerender(TOPICS);
    expect(gone()).toBe('');
    (document.activeElement as HTMLElement).blur();
    rerender(TOPICS.slice(0, 1));
    expect(gone()).toBe('');
  });
});

const css = readFileSync(resolve(import.meta.dirname, '../src/index.css'), 'utf8');

describe('入口の置き場の CSS', () => {
  it('Given 帯 / When 規則を読む / Then 折り返せる逆向きの行（広い板は切り替えの右、狭い板は切り替えの上）', () => {
    expect(css).toMatch(/\.vote-modebar\s*\{[^}]*flex-direction:\s*row-reverse;[^}]*flex-wrap:\s*wrap;/);
  });

  it('Given 置き場の中身 / When 規則を読む / Then 写しと同じ格子に重ね、写しは場所を残して隠す', () => {
    expect(css).toMatch(/\.vote-import > \*\s*\{\s*grid-area:\s*1 \/ 1;/);
    expect(css).toMatch(/\.vote-import-sizer\s*\{[^}]*visibility:\s*hidden;/);
  });
});

describe('取り込みの知らせは、取り込んだ時の文。手を入れたら下ろす', () => {
  const shown = (): HTMLElement => document.querySelector('.vote-import-shown')!;

  it.each([
    ['候補を直す', () => type(1, 'x')],
    ['候補を足す', () => click(button(ADD_OPTION))],
    ['候補を消す', () => click(button(removeOptionLabel(1)))],
    ['選び方を変える', () => click(screen.getByRole('radio', { name: KIND_LABEL.multiple }))],
    ['票の数を足す', () => click(button(DOTS_MORE))],
    ['票の数を戻す', () => click(button(DOTS_LESS))],
  ])('Given 取り込んだ / When %s / Then 読み上げは空。見える写しは場所と字を残して隠す', (_name, act) => {
    renderForm();
    click(button(importName()));
    expect(shown()).not.toHaveAttribute('data-stale');
    act();
    expect(note()).toBe('');
    expect(shown()).toHaveAttribute('data-stale');
    expect(shown()).toHaveTextContent(importedText(3, 3));
  });

  it('Given 取り込んだ / When 問いと見え方を変える / Then 知らせはそのまま', () => {
    renderForm();
    click(button(importName()));
    fireEvent.change(screen.getByLabelText('問い'), { target: { value: 'q' } });
    click(screen.getByRole('radio', { name: '記名' }));
    expect(note()).toBe(importedText(3, 3));
    expect(shown()).not.toHaveAttribute('data-stale');
  });

  it('Given 票の数が端 / When それ以上押す / Then 何も変わらないので下ろさない', () => {
    renderForm();
    click(screen.getByRole('radio', { name: DOTS_KIND }));
    click(button(DOTS_LESS));
    click(button(DOTS_LESS));
    click(button(importName()));
    click(button(DOTS_LESS));
    expect(note()).toBe(importedText(3, 1));
  });

  it('Given 下ろした / When もう一度取り込む / Then また出て読み上げる', () => {
    renderForm();
    click(button(importName()));
    click(button(DOTS_MORE));
    click(button(importName()));
    expect(note()).toBe(importedText(3, 4));
    expect(shown()).not.toHaveAttribute('data-stale');
  });
});

describe('知らせの置き場の CSS', () => {
  it('Given 下ろした知らせ / When 規則を読む / Then 場所を残して隠す', () => {
    expect(css).toMatch(/\.vote-import-shown\[data-stale\]\s*\{\s*visibility:\s*hidden;\s*\}/);
  });
});

describe('帯を留めた形の理由と、取り込みの後の理由', () => {
  afterEach(() => {
    delete (HTMLElement.prototype as { scrollIntoView?: unknown }).scrollIntoView;
  });

  it('Given 直すところがある / When 「始める」を押す / Then 理由を画面に入れる（帯を留めていると画面の外に出る）', () => {
    const scrollIntoView = vi.fn();
    HTMLElement.prototype.scrollIntoView = scrollIntoView;
    renderForm();
    own();
    click(button(OPEN_BUTTON));
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' });
    expect(scrollIntoView.mock.contexts[0]).toBe(screen.getByRole('alert'));
  });

  it('Given 「始める」を一度押して空の理由が出た / When 一覧を取り込んで候補を足す / Then 押す前の形に戻り、空の欄の理由は出さない', () => {
    renderForm();
    own();
    click(button(OPEN_BUTTON));
    click(button(importName()));
    click(button(ADD_OPTION));
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('直すところがあるまま「始める」を繰り返し押す', () => {
  const scrollIntoView = vi.fn();
  beforeEach(() => {
    scrollIntoView.mockClear();
    HTMLElement.prototype.scrollIntoView = scrollIntoView;
  });
  afterEach(() => {
    delete (HTMLElement.prototype as { scrollIntoView?: unknown }).scrollIntoView;
  });

  it('Given 1 回押した / When 何も直さずもう一度押す / Then 2 回目も理由を画面に入れる', () => {
    renderForm();
    own();
    click(button(OPEN_BUTTON));
    click(button(OPEN_BUTTON));
    expect(scrollIntoView).toHaveBeenCalledTimes(2);
  });

  it('Given 2 回押した / When 欄に 1 字打つ / Then 打っている欄から理由へ飛ばさない', () => {
    renderForm();
    own();
    click(button(OPEN_BUTTON));
    click(button(OPEN_BUTTON));
    scrollIntoView.mockClear();
    fireEvent.change(screen.getByRole('textbox', { name: '候補 1' }), { target: { value: 'あ' } });
    expect(scrollIntoView).not.toHaveBeenCalled();
  });
});
