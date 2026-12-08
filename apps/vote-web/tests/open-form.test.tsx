/**
 * 始める形（設計 §4.1）。問い・候補（2〜10 個）・ひな形・型・見え方を書いて「始める」。
 * 送る前に前後の空白を落とし、空・長さ・重複は送らずに理由を示す。
 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MAX_OPTIONS, MAX_QUESTION_LENGTH } from '@tasuki/vote-core';
import { OpenForm } from '../src/components/OpenForm';
import {
  ADD_OPTION,
  KIND_LABEL,
  KIND_LEGEND,
  OPEN_BUTTON,
  OPTIONS_LEGEND,
  QUESTION_LABEL,
  TEMPLATE_AB,
  TEMPLATE_YES_NO,
  VISIBILITY_LABEL,
  VISIBILITY_LEGEND,
  optionLabel,
  problemOptionDuplicate,
  problemOptionEmpty,
  problemQuestionLong,
  PROBLEM_QUESTION_EMPTY,
  removeOptionLabel,
} from '../src/copy';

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

describe('始める形', () => {
  it('Given 最初 / When 見る / Then 問い・候補 2 つ・型と見え方の選び（fieldset と legend）が出て、匿名と 1 つ選ぶが選ばれている', () => {
    renderForm();
    expect(screen.getByLabelText(QUESTION_LABEL)).toHaveValue('');
    expect(screen.getByLabelText(optionLabel(1))).toHaveValue('');
    expect(screen.getByLabelText(optionLabel(2))).toHaveValue('');
    expect(screen.queryByLabelText(optionLabel(3))).toBeNull();
    const kind = screen.getByRole('group', { name: KIND_LEGEND });
    expect(within(kind).getByRole('radio', { name: KIND_LABEL.single })).toBeChecked();
    const visibility = screen.getByRole('group', { name: VISIBILITY_LEGEND });
    expect(within(visibility).getByRole('radio', { name: VISIBILITY_LABEL.anonymous })).toBeChecked();
    expect(screen.getByRole('group', { name: OPTIONS_LEGEND })).toBeInTheDocument();
  });

  it('Given 書いた / When 始める / Then 前後の空白を落として、型と見え方つきで渡す', () => {
    const { onOpen } = renderForm();
    type(QUESTION_LABEL, '  お昼は ');
    type(optionLabel(1), ' そば');
    type(optionLabel(2), 'カレー ');
    fireEvent.click(screen.getByRole('radio', { name: KIND_LABEL.multiple }));
    fireEvent.click(screen.getByRole('radio', { name: VISIBILITY_LABEL.named }));
    submit();
    expect(onOpen).toHaveBeenCalledWith({ question: 'お昼は', options: ['そば', 'カレー'], multiple: true, visibility: 'named' });
  });

  it('Given 空のまま / When 始める / Then 送らずに、問いと候補が空だと示す', () => {
    const { onOpen } = renderForm();
    expect(screen.queryByText(PROBLEM_QUESTION_EMPTY)).toBeNull();
    submit();
    expect(onOpen).not.toHaveBeenCalled();
    expect(screen.getByText(PROBLEM_QUESTION_EMPTY)).toBeInTheDocument();
    expect(screen.getByText(problemOptionEmpty(1))).toBeInTheDocument();
  });

  it('Given 長すぎる問いと重複した候補 / When 書いている途中 / Then 押す前から理由を示し、押しても送らない', () => {
    const { onOpen } = renderForm();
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
    expect(screen.getByRole('button', { name: removeOptionLabel(1) })).toBeDisabled();
    for (let i = 2; i < MAX_OPTIONS; i += 1) fireEvent.click(screen.getByRole('button', { name: ADD_OPTION }));
    expect(screen.getByLabelText(optionLabel(MAX_OPTIONS))).toBeInTheDocument();
    expect(screen.getByRole('button', { name: ADD_OPTION })).toBeDisabled();
    type(optionLabel(1), 'いち');
    fireEvent.click(screen.getByRole('button', { name: removeOptionLabel(1) }));
    expect(screen.queryByLabelText(optionLabel(MAX_OPTIONS))).toBeNull();
    expect(screen.getByLabelText(optionLabel(1))).toHaveValue('');
  });

  it('Given ひな形 / When 「同意／反対」「A／B」を押す / Then 候補の欄を埋め、書き換えられる', () => {
    const { onOpen } = renderForm();
    fireEvent.click(screen.getByRole('button', { name: TEMPLATE_YES_NO }));
    expect(screen.getByLabelText(optionLabel(1))).toHaveValue('同意');
    expect(screen.getByLabelText(optionLabel(2))).toHaveValue('反対');
    expect(screen.getByLabelText(optionLabel(3))).toHaveValue('どちらでもない');
    fireEvent.click(screen.getByRole('button', { name: TEMPLATE_AB }));
    expect(screen.queryByLabelText(optionLabel(3))).toBeNull();
    type(optionLabel(2), 'B 案');
    type(QUESTION_LABEL, 'どちらにする');
    submit();
    expect(onOpen).toHaveBeenCalledWith({ question: 'どちらにする', options: ['A', 'B 案'], multiple: false, visibility: 'anonymous' });
  });

  it('Given 送信中 / When 見る / Then 「始める」は押せない（二重に送らない）', () => {
    const { onOpen } = renderForm({ sending: true });
    type(QUESTION_LABEL, 'お昼は');
    type(optionLabel(1), 'そば');
    type(optionLabel(2), 'カレー');
    expect(screen.getByRole('button', { name: OPEN_BUTTON })).toBeDisabled();
    submit();
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('Given 切断中 / When 見る / Then 「始める」は押せない', () => {
    renderForm({ canOperate: false });
    expect(screen.getByRole('button', { name: OPEN_BUTTON })).toBeDisabled();
  });

  // #573 のレビュー: 理由が目でしか分からず、読み上げでは「始める」を押しても何も起きないように聞こえた
  it('Given 空の形 / When 始める / Then 理由は alert で読み上げられ、空の欄は aria-invalid になる', () => {
    renderForm();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByLabelText(QUESTION_LABEL)).not.toHaveAttribute('aria-invalid');
    submit();
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(PROBLEM_QUESTION_EMPTY);
    expect(alert).toHaveTextContent(problemOptionEmpty(1));
    expect(screen.getByLabelText(QUESTION_LABEL)).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText(optionLabel(1))).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText(optionLabel(2))).toHaveAttribute('aria-invalid', 'true');
  });

  it('Given 重なる候補 / When 書く / Then 重なった方の欄だけが aria-invalid になる', () => {
    renderForm();
    type(optionLabel(1), 'A');
    type(optionLabel(2), 'A');
    expect(screen.getByRole('alert')).toHaveTextContent(problemOptionDuplicate(2));
    expect(screen.getByLabelText(optionLabel(1))).not.toHaveAttribute('aria-invalid');
    expect(screen.getByLabelText(optionLabel(2))).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText(QUESTION_LABEL)).not.toHaveAttribute('aria-invalid');
  });
});
