/**
 * 始める形（設計 §4.1・#765）。問いは書かなくてよい。ひな形を 1 回押すだけで始まる。
 * 自分で書くときは、候補（2〜10 個）を書いて「始める」。送る前に前後の空白を落とし、長さ・重複・空の候補は送らずに理由を示す。
 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MAX_OPTIONS, MAX_QUESTION_LENGTH } from '@tasuki/vote-core';
import { OpenForm } from '../src/components/OpenForm';
import {
  ADD_OPTION,
  KIND_LABEL,
  KIND_LEGEND,
  MODE_OWN,
  MODE_TEMPLATE,
  OPEN_BUTTON,
  OPTIONS_LEGEND,
  QUESTION_HINT,
  QUESTION_LABEL,
  QUESTION_OPTIONAL,
  QUESTION_PLACEHOLDER,
  TEMPLATES_LABEL,
  VISIBILITY_LABEL,
  VISIBILITY_LEGEND,
  optionLabel,
  problemOptionDuplicate,
  problemOptionEmpty,
  problemQuestionLong,
  removeOptionLabel,
} from '../src/copy';
import { TEMPLATES } from '../src/templates';

function renderForm(over: { canOperate?: boolean; sending?: boolean; onCancel?: () => void } = {}) {
  const onOpen = vi.fn();
  render(<OpenForm canOperate={over.canOperate ?? true} sending={over.sending ?? false} onOpen={onOpen} onCancel={over.onCancel} />);
  return { onOpen };
}

const type = (label: string, value: string): void => {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
};
const submit = (): void => {
  fireEvent.click(screen.getByRole('button', { name: OPEN_BUTTON }));
};
const own = (): void => {
  fireEvent.click(screen.getByRole('radio', { name: MODE_OWN }));
};
const template = (title: string): HTMLElement => within(screen.getByRole('group', { name: TEMPLATES_LABEL })).getByRole('button', { name: title });

describe('始める形（ひな形で始める）', () => {
  it('Given 最初 / When 見る / Then 問いは任意（例と添え書き）、ひな形の札が 7 つ、選び方と見え方は 1 つ選ぶ・匿名', () => {
    renderForm();
    const question = screen.getByLabelText(QUESTION_LABEL);
    expect(question).toHaveValue('');
    expect(question).toHaveAttribute('placeholder', QUESTION_PLACEHOLDER);
    expect(question).toHaveAccessibleDescription(QUESTION_HINT);
    expect(screen.getByText(QUESTION_OPTIONAL)).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: MODE_TEMPLATE })).toBeChecked();
    expect(within(screen.getByRole('group', { name: TEMPLATES_LABEL })).getAllByRole('button').map((b) => b.textContent)).toHaveLength(TEMPLATES.length);
    expect(within(screen.getByRole('group', { name: KIND_LEGEND })).getByRole('radio', { name: KIND_LABEL.single })).toBeChecked();
    expect(within(screen.getByRole('group', { name: VISIBILITY_LEGEND })).getByRole('radio', { name: VISIBILITY_LABEL.anonymous })).toBeChecked();
    // 候補の欄は「自分で書く」に切り替えるまで出ない
    expect(screen.queryByRole('group', { name: OPTIONS_LEGEND })).toBeNull();
  });

  it('Given 問いが空 / When ひな形「はい／いいえ」を 1 回押す / Then その場で、空の問いと候補（はい・いいえ）・既定の 1 つ選ぶ・匿名で始める', () => {
    const { onOpen } = renderForm();
    fireEvent.click(template('はい／いいえ'));
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onOpen).toHaveBeenCalledWith({ question: '', options: ['はい', 'いいえ'], multiple: false, visibility: 'anonymous' });
  });

  it('Given 問いと選び方・見え方を書き換えた / When ひな形を押す / Then その時点の欄の値で始める（問いの前後の空白は落とす）', () => {
    const { onOpen } = renderForm();
    type(QUESTION_LABEL, '  どれが好き ');
    fireEvent.click(screen.getByRole('radio', { name: KIND_LABEL.multiple }));
    fireEvent.click(screen.getByRole('radio', { name: VISIBILITY_LABEL.named }));
    fireEvent.click(template('A／B／C'));
    expect(onOpen).toHaveBeenCalledWith({ question: 'どれが好き', options: ['A', 'B', 'C'], multiple: true, visibility: 'named' });
  });

  it.each(TEMPLATES.map((t) => [t.title, t.options] as const))('Given ひな形「%s」 / When 押す / Then 候補はひな形のとおり', (title, options) => {
    const { onOpen } = renderForm();
    fireEvent.click(template(title));
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ options: [...options] }));
  });

  it('Given ひな形の札 / When 読み上げの名前と補足を見る / Then 名前は題だけ、補足に候補（1〜5 は両端の意味つき）', () => {
    renderForm();
    expect(template('1〜5')).toHaveAccessibleDescription('1・2・3・4・5（1 が弱い・5 が強い）');
    expect(template('同意／反対')).toHaveAccessibleDescription('同意・反対・どちらでもない');
  });

  it('Given 長すぎる問い / When ひな形を押す / Then 送らずに、問いが長すぎると示し、欄に印を付ける', () => {
    const { onOpen } = renderForm();
    type(QUESTION_LABEL, 'あ'.repeat(MAX_QUESTION_LENGTH + 1));
    expect(screen.getByRole('alert')).toHaveTextContent(problemQuestionLong(MAX_QUESTION_LENGTH));
    fireEvent.click(template('A／B'));
    expect(onOpen).not.toHaveBeenCalled();
    expect(screen.getByLabelText(QUESTION_LABEL)).toHaveAttribute('aria-invalid', 'true');
  });

  it('Given 送信中・切断中 / When 見る / Then ひな形は押せない（二重に送らない）', () => {
    const { onOpen } = renderForm({ sending: true });
    expect(template('はい／いいえ')).toBeDisabled();
    fireEvent.click(template('はい／いいえ'));
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('Given 切断中 / When 見る / Then ひな形は押せない', () => {
    renderForm({ canOperate: false });
    expect(template('はい／いいえ')).toBeDisabled();
  });

  it('Given 開票後に開いた / When 見る / Then 「結果に戻る」と、結果が消える注意が出る', () => {
    const onCancel = vi.fn();
    renderForm({ onCancel });
    fireEvent.click(screen.getByRole('button', { name: '結果に戻る' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});

describe('始める形（自分で書く）', () => {
  it('Given 自分で書く / When 切り替える / Then 候補の欄が 2 つ（例つき）と「候補を足す」が出て、「始める」が出る', () => {
    renderForm();
    expect(screen.queryByRole('button', { name: OPEN_BUTTON })).toBeNull();
    own();
    expect(screen.getByLabelText(optionLabel(1))).toHaveValue('');
    expect(screen.getByLabelText(optionLabel(1))).toHaveAttribute('placeholder', '例: そば');
    expect(screen.getByLabelText(optionLabel(2))).toHaveAttribute('placeholder', '例: カレー');
    expect(screen.queryByLabelText(optionLabel(3))).toBeNull();
    expect(screen.getByRole('group', { name: OPTIONS_LEGEND })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: OPEN_BUTTON })).toBeInTheDocument();
  });

  it('Given 書いた / When 始める / Then 前後の空白を落として、型と見え方つきで渡す', () => {
    const { onOpen } = renderForm();
    own();
    type(QUESTION_LABEL, '  お昼は ');
    type(optionLabel(1), ' そば');
    type(optionLabel(2), 'カレー ');
    fireEvent.click(screen.getByRole('radio', { name: KIND_LABEL.multiple }));
    fireEvent.click(screen.getByRole('radio', { name: VISIBILITY_LABEL.named }));
    submit();
    expect(onOpen).toHaveBeenCalledWith({ question: 'お昼は', options: ['そば', 'カレー'], multiple: true, visibility: 'named' });
  });

  it('Given 問いを書かない / When 候補だけ書いて始める / Then 問い無しで始まる', () => {
    const { onOpen } = renderForm();
    own();
    type(optionLabel(1), 'そば');
    type(optionLabel(2), 'カレー');
    submit();
    expect(onOpen).toHaveBeenCalledWith({ question: '', options: ['そば', 'カレー'], multiple: false, visibility: 'anonymous' });
  });

  it('Given 候補が空のまま / When 始める / Then 送らずに、空の候補を示す（問いが空なのは理由にしない）', () => {
    const { onOpen } = renderForm();
    own();
    expect(screen.queryByText(problemOptionEmpty(1))).toBeNull();
    submit();
    expect(onOpen).not.toHaveBeenCalled();
    expect(screen.getByText(problemOptionEmpty(1))).toBeInTheDocument();
    expect(screen.getByLabelText(QUESTION_LABEL)).not.toHaveAttribute('aria-invalid');
  });

  it('Given 長すぎる問いと重複した候補 / When 書いている途中 / Then 押す前から理由を示し、押しても送らない', () => {
    const { onOpen } = renderForm();
    own();
    type(QUESTION_LABEL, 'あ'.repeat(MAX_QUESTION_LENGTH + 1));
    type(optionLabel(1), 'そば');
    type(optionLabel(2), ' そば');
    expect(screen.getByText(problemQuestionLong(MAX_QUESTION_LENGTH))).toBeInTheDocument();
    expect(screen.getByText(problemOptionDuplicate(2))).toBeInTheDocument();
    // 長すぎる問いの欄にも印が付く（#573 のレビュー: この分岐を外しても緑だった）
    expect(screen.getByLabelText(QUESTION_LABEL)).toHaveAttribute('aria-invalid', 'true');
    submit();
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('Given 候補 / When 足す・消す / Then 10 個で足せなくなり、2 個で消せなくなる', () => {
    renderForm();
    own();
    expect(screen.getByRole('button', { name: removeOptionLabel(1) })).toBeDisabled();
    for (let i = 2; i < MAX_OPTIONS; i += 1) fireEvent.click(screen.getByRole('button', { name: ADD_OPTION }));
    expect(screen.getByLabelText(optionLabel(MAX_OPTIONS))).toBeInTheDocument();
    expect(screen.getByRole('button', { name: ADD_OPTION })).toBeDisabled();
    type(optionLabel(1), 'いち');
    fireEvent.click(screen.getByRole('button', { name: removeOptionLabel(1) }));
    expect(screen.queryByLabelText(optionLabel(MAX_OPTIONS))).toBeNull();
    expect(screen.getByLabelText(optionLabel(1))).toHaveValue('');
  });

  it('Given 送信中 / When 見る / Then 「始める」は押せない（二重に送らない）', () => {
    const { onOpen } = renderForm({ sending: true });
    own();
    type(optionLabel(1), 'そば');
    type(optionLabel(2), 'カレー');
    expect(screen.getByRole('button', { name: OPEN_BUTTON })).toBeDisabled();
    submit();
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('Given 切断中 / When 見る / Then 「始める」は押せない', () => {
    renderForm({ canOperate: false });
    own();
    expect(screen.getByRole('button', { name: OPEN_BUTTON })).toBeDisabled();
  });

  // #573 のレビュー: 理由が目でしか分からず、読み上げでは「始める」を押しても何も起きないように聞こえた
  it('Given 空の形 / When 始める / Then 理由は alert で読み上げられ、空の候補の欄は aria-invalid になる', () => {
    renderForm();
    own();
    expect(screen.queryByRole('alert')).toBeNull();
    submit();
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(problemOptionEmpty(1));
    expect(screen.getByLabelText(optionLabel(1))).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText(optionLabel(2))).toHaveAttribute('aria-invalid', 'true');
  });

  it('Given 重なる候補 / When 書く / Then 重なった方の欄だけが aria-invalid になる', () => {
    renderForm();
    own();
    type(optionLabel(1), 'A');
    type(optionLabel(2), 'A');
    expect(screen.getByRole('alert')).toHaveTextContent(problemOptionDuplicate(2));
    expect(screen.getByLabelText(optionLabel(1))).not.toHaveAttribute('aria-invalid');
    expect(screen.getByLabelText(optionLabel(2))).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText(QUESTION_LABEL)).not.toHaveAttribute('aria-invalid');
  });
});
