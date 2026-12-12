import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { CardHand } from '../src/components/CardHand';

const EXPECTED_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];

function renderHand(keyHints?: boolean) {
  const props = keyHints === undefined ? {} : { keyHints };
  render(<CardHand selected={null} onSelect={vi.fn()} disabled={false} {...props} />);
  return within(screen.getByRole('group', { name: 'カードを選ぶ' })).getAllByRole('button');
}

/**
 * @requirements #743 K-18
 */
describe('札の位置の番号', () => {
  it('Given 近道が入 / When 手札を描く / Then 10 枚に 1〜9・0 の番号が出て、読み上げからは隠れ、札に近道のキーが付く', () => {
    // Given / When
    const buttons = renderHand(true);
    // Then
    expect(buttons).toHaveLength(10);
    expect(buttons.map((b) => b.querySelector('.card-face')?.getAttribute('data-key'))).toEqual(EXPECTED_KEYS);
    expect(buttons.map((b) => b.getAttribute('aria-keyshortcuts'))).toEqual(EXPECTED_KEYS);
  });

  it('Given 近道が入 / When 札のボタンの文字を読む / Then 番号を文字として持たず、札の値と一致する', () => {
    // 札を textContent で見分ける検査（e2e/support/buttons.ts）が、番号に邪魔されないこと
    const buttons = renderHand(true);
    expect(buttons.map((b) => b.textContent)).toEqual(['0', '1', '2', '3', '5', '8', '13', '21', '?', '☕']);
  });

  it('Given 近道が入 / When 札の読み上げ名を見る / Then 札の値だけで番号を含まない', () => {
    renderHand(true);
    expect(screen.getAllByRole('button', { name: '5' })).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: '?' })).toHaveLength(1);
  });

  it.each([[false], [undefined]])('Given 近道が切か指定なし（%s） / When 描く / Then 番号も近道のキーも無い', (hint) => {
    const buttons = renderHand(hint);
    for (const b of buttons) {
      expect(b.querySelector('[data-key]')).toBeNull();
      expect(b.hasAttribute('aria-keyshortcuts')).toBe(false);
    }
  });
});

/**
 * 手をかざす持ち上げは、札を包む動かない外箱（`.card-slot`・`packages/ui/src/elements/card.css` の契約）の `:hover` で決める。
 * 札そのものの `:hover` だと、ポインタが札の下端のすぐ内側にあるとき揺れ続ける（#766 の 13 回目）。
 */
describe('札の外箱', () => {
  it('Given 手札 / When 描く / Then 10 枚の札は、それぞれ 1 つの外箱（.card-slot）の中にある', () => {
    renderHand();
    const slots = [...document.querySelectorAll('.card-hand > .card-slot')];
    expect(slots).toHaveLength(10);
    for (const slot of slots) {
      expect(slot.children).toHaveLength(1);
      expect(slot.firstElementChild?.classList.contains('card')).toBe(true);
      expect(slot.firstElementChild?.tagName).toBe('BUTTON');
    }
  });
});
