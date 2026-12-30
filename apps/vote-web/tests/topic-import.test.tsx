/**
 * お題の一覧を候補にする（#423 段 3b）。下書きの規則と、始める形の見え方。
 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MAX_DOT_OPTIONS } from '@tasuki/vote-core';
import { OpenForm } from '../src/components/OpenForm';
import {
  ADD_OPTION,
  APPLY_ONLY_DOTS,
  DOTS_KIND,
  IMPORT_CONFIRM_TEXT,
  IMPORT_CONFIRM_YES,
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

  it('Given 取り込んだ / When 持ち票でない選び方にする / Then 戻せなくなることをその場で言い、知らせから持ち票の字を外す', () => {
    renderForm();
    click(button(importName()));
    expect(screen.queryByText(APPLY_ONLY_DOTS)).toBeNull();
    click(screen.getByRole('radio', { name: KIND_LABEL.single }));
    expect(screen.getByText(APPLY_ONLY_DOTS).closest('.vote-opts')).not.toBeNull();
    expect(note()).toBe(importedText(3));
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

  it('Given 打っている欄がある / When ほかの人が足して 2 件目ができ、ボタンが現れる / Then 欄の画面の上の位置を保つ', () => {
    const { rerender } = renderForm(TOPICS.slice(0, 1));
    own();
    const scrollBy = vi.fn();
    vi.stubGlobal('scrollBy', scrollBy);
    // ボタンが出ると、下の欄が 52px 下がる形にする
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(() => {
      const top = document.querySelector('.vote-import') === null ? 100 : 152;
      return { top, bottom: top + 1, height: 1, left: 0, right: 0, width: 0, x: 0, y: top, toJSON: () => ({}) };
    });
    // 欄より上（問いの欄）にいるか、どこにもいなければ送らない
    rerender(TOPICS);
    expect(scrollBy).not.toHaveBeenCalled();
    rerender(TOPICS.slice(0, 1));
    field(1).focus();
    rerender(TOPICS);
    expect(scrollBy).toHaveBeenCalledWith(0, 52);
    vi.unstubAllGlobals();
  });

  it('Given 送った画面で打っている / When ボタンが現れる / Then 同じように位置を保ち、その描画の間はブラウザの固定を切る', () => {
    const { rerender } = renderForm(TOPICS.slice(0, 1));
    own();
    const scrollBy = vi.fn();
    vi.stubGlobal('scrollBy', scrollBy);
    vi.stubGlobal('scrollY', 70);
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(() => {
      const top = document.querySelector('.vote-import') === null ? 100 : 152;
      return { top, bottom: top + 1, height: 1, left: 0, right: 0, width: 0, x: 0, y: top, toJSON: () => ({}) };
    });
    field(1).focus();
    rerender(TOPICS);
    expect(scrollBy).toHaveBeenCalledWith(0, 52);
    expect(document.documentElement.style.getPropertyValue('overflow-anchor')).toBe('none');
    document.documentElement.style.removeProperty('overflow-anchor');
    vi.unstubAllGlobals();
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
