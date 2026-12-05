import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { RollForm } from '../src/components/RollForm';
import { NOTATION_LABEL, ROLL_BUTTON, ROLLING_HINT, SECRET_LABEL } from '../src/copy-input';

function setup(props: Partial<{ canOperate: boolean; rolling: boolean }> = {}) {
  const onRoll = vi.fn();
  render(<RollForm canOperate={props.canOperate ?? true} rolling={props.rolling ?? false} onRoll={onRoll} />);
  const input = screen.getByLabelText(NOTATION_LABEL);
  const button = screen.getByRole('button', { name: ROLL_BUTTON });
  return { onRoll, input, button };
}

/**
 * @requirements #725 設計 §4.6（式を打って振る・伏せて振る）
 */
describe('RollForm', () => {
  it('Given 読める式 / When 振る / Then 項と修正値を secret: false で渡す', () => {
    const { onRoll, input, button } = setup();
    fireEvent.change(input, { target: { value: '2d6+3' } });
    fireEvent.click(button);
    expect(onRoll).toHaveBeenCalledTimes(1);
    expect(onRoll).toHaveBeenCalledWith({ terms: [{ count: 2, sides: 6, color: 'ruby' }], modifier: 3 }, false);
  });

  it('Given 伏せて振るにチェック / When 振る / Then secret: true で渡す', () => {
    const { onRoll, input, button } = setup();
    fireEvent.change(input, { target: { value: '1D20' } });
    fireEvent.click(screen.getByLabelText(SECRET_LABEL));
    fireEvent.click(button);
    expect(onRoll).toHaveBeenCalledWith({ terms: [{ count: 1, sides: 20, color: 'ruby' }], modifier: 0 }, true);
  });

  it('Given 読めない式 / When 振る / Then 文言を出し、送らない', () => {
    const { onRoll, input, button } = setup();
    fireEvent.change(input, { target: { value: 'abc' } });
    fireEvent.click(button);
    expect(onRoll).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('ダイスの式が読めません');
  });

  it('Given 空の式 / When 振る / Then 文言を出し、送らない', () => {
    const { onRoll, button } = setup();
    fireEvent.click(button);
    expect(onRoll).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });

  it('Given 読めない式で出た文言 / When 式を直して振る / Then 文言が消えて送られる', () => {
    const { onRoll, input, button } = setup();
    fireEvent.change(input, { target: { value: 'abc' } });
    fireEvent.click(button);
    fireEvent.change(input, { target: { value: '1d4' } });
    fireEvent.click(button);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(onRoll).toHaveBeenCalledTimes(1);
  });

  it('Given 自分の振りが転がっている / When 見る / Then 「振る」は押せない', () => {
    const { onRoll, input, button } = setup({ rolling: true });
    fireEvent.change(input, { target: { value: '1d6' } });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(onRoll).not.toHaveBeenCalled();
  });

  it('Given 自分の振りが転がっている / When 式を打って Enter で送る / Then 送らない（ボタンを押さない送信も止める）', () => {
    const { onRoll, input } = setup({ rolling: true });
    fireEvent.change(input, { target: { value: '1d6' } });
    fireEvent.submit(input.closest('form') as HTMLFormElement);
    expect(onRoll).not.toHaveBeenCalled();
  });

  it('Given 伏せて振るのラベル / When ラベルの字を押す / Then 同じ label の中のチェックが切り替わる', () => {
    setup();
    const check = screen.getByLabelText(SECRET_LABEL) as HTMLInputElement;
    expect(check.closest('label')).toHaveTextContent(SECRET_LABEL);
    expect(check.checked).toBe(false);
    fireEvent.click(screen.getByText(SECRET_LABEL));
    expect(check.checked).toBe(true);
  });

  it('Given 知らせの置き場 / When 文言が出ても消えても / Then 同じ要素が DOM にあり、文言だけが入れ替わる', () => {
    const { input, button } = setup();
    const slot = document.querySelector('[data-slot="dice-notice"]');
    expect(slot).not.toBeNull();
    expect(slot).toBeEmptyDOMElement();
    fireEvent.change(input, { target: { value: 'abc' } });
    fireEvent.click(button);
    expect(document.querySelector('[data-slot="dice-notice"]')).toBe(slot);
    expect(slot).toContainElement(screen.getByRole('alert'));
    fireEvent.change(input, { target: { value: '1d4' } });
    expect(document.querySelector('[data-slot="dice-notice"]')).toBe(slot);
    expect(slot).toBeEmptyDOMElement();
  });

  it('Given 自分の振りが転がっている / When 見る / Then 「転がっている」の一言は知らせの置き場に出る', () => {
    setup({ rolling: true });
    const slot = document.querySelector('[data-slot="dice-notice"]');
    expect(slot).toContainElement(screen.getByText(ROLLING_HINT));
  });

  it('Given 切断中 / When 見る / Then 「振る」は押せない', () => {
    const { button } = setup({ canOperate: false });
    expect(button).toBeDisabled();
  });
});
