import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { outsideBase } from '@tasuki/test-css/font-base';
import { DiceRail } from '../src/components/DiceRail';
import { BUILD_BUTTON, NOTATION_LABEL, ROLL_BUTTON, addLabel, termColorLabel, variantLabel } from '../src/copy-input';

function renderedText(): string {
  return document.body.textContent ?? '';
}

function open(): HTMLElement {
  render(
    <DiceRail
      canOperate
      rolling={false}
      onRoll={vi.fn()}
      rolls={[]}
      you="p1"
      sinceReceivedMs={0}
      reducedMotion={false}
      canReveal
      onReveal={vi.fn()}
      onClear={vi.fn()}
      cleared={0}
      onQualitySlot={vi.fn()}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: BUILD_BUTTON }));
  return screen.getByLabelText(NOTATION_LABEL);
}

function click(name: string): void {
  fireEvent.click(screen.getByRole('button', { name }));
}

/**
 * @requirements #725 設計 §6.3（文言は書体の base 層に収める）
 */
describe('入力の画面の文字は書体の常用の層に収まる', () => {
  it('対照: 検査は base 層に無い字を拾う', () => {
    expect(outsideBase(['議論'])).not.toEqual([]);
  });

  it('Given 項が無い / When 描く / Then 外れる字は無く、描けている', () => {
    open();
    expect(renderedText()).toContain('これから振るダイス');
    expect(outsideBase([renderedText()])).toEqual([]);
  });

  it('Given 上限に達した / When 描く / Then 理由の文言も外れない', () => {
    open();
    for (let i = 0; i < 10; i += 1) click(addLabel(6));
    expect(renderedText()).toContain('1 回に');
    expect(outsideBase([renderedText()])).toEqual([]);
  });

  it('Given 項が 3 つ / When 描く / Then 外れる字は無い', () => {
    const input = open();
    fireEvent.change(input, { target: { value: '2D6+1D4+1D100+3' } });
    expect(document.querySelectorAll('.dice-preview-term')).toHaveLength(3);
    expect(outsideBase([renderedText()])).toEqual([]);
  });

  it('Given 色を変えた・色ちがいで足した / When 描く / Then 外れる字は無い', () => {
    open();
    click(addLabel(6));
    fireEvent.change(screen.getByLabelText(termColorLabel(1, '1D6')), { target: { value: 'amethyst' } });
    click(variantLabel(1, '1D6'));
    expect(outsideBase([renderedText()])).toEqual([]);
  });

  it('Given 読めない式 / When 振る / Then エラーの文言も外れない', () => {
    const input = open();
    fireEvent.change(input, { target: { value: '2D' } });
    click(ROLL_BUTTON);
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(outsideBase([renderedText()])).toEqual([]);
  });
});
