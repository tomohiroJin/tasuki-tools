import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { KeyboardPanel } from '../src/components/KeyboardPanel';
import { KEYBOARD_NOTE, KEYBOARD_OPEN, KEYBOARD_TOGGLE } from '../src/keyboard-copy';

const ROWS = [
  { keys: 'R', label: '票を公開する' },
  { keys: 'V', label: '再投票' },
];

/**
 * @requirements #743 K-17, K-19
 */
describe('キーボード操作の一覧', () => {
  it('Given 閉じている / When 開くボタンを押す / Then 一覧と切り替えが出て、ボタンが開いた状態を示す', () => {
    // Given
    render(<KeyboardPanel rows={ROWS} enabled onToggle={vi.fn()} />);
    const open = screen.getByRole('button', { name: KEYBOARD_OPEN });
    expect(open.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('button', { name: KEYBOARD_TOGGLE })).toBeNull();
    // When
    fireEvent.click(open);
    // Then
    expect(open.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('button', { name: KEYBOARD_TOGGLE })).toBeTruthy();
    expect(screen.getByText(KEYBOARD_NOTE)).toBeTruthy();
  });

  it('Given 閉じている・開いている / When 開くボタンの aria-controls を見る / Then 閉じている間は付かず、開いている間は実在する一覧を指す', () => {
    render(<KeyboardPanel rows={ROWS} enabled onToggle={vi.fn()} />);
    const open = screen.getByRole('button', { name: KEYBOARD_OPEN });
    expect(open.hasAttribute('aria-controls')).toBe(false);
    fireEvent.click(open);
    const target = document.getElementById(open.getAttribute('aria-controls') ?? '');
    expect(target).not.toBeNull();
    expect(target?.querySelector('dl')).not.toBeNull();
  });

  it('Given 開いている / When 行を読む / Then 渡した行のキーと操作が並ぶ', () => {
    render(<KeyboardPanel rows={ROWS} enabled onToggle={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: KEYBOARD_OPEN }));
    const terms = screen.getAllByRole('term').map((t) => t.textContent);
    const details = screen.getAllByRole('definition').map((d) => d.textContent);
    expect(terms).toEqual(['R', 'V']);
    expect(details).toEqual(['票を公開する', '再投票']);
  });

  it('Given 入 / When 切り替えを押す / Then 切り替えを知らせ、押された状態が入を示す', () => {
    const onToggle = vi.fn();
    const { rerender } = render(<KeyboardPanel rows={ROWS} enabled onToggle={onToggle} />);
    fireEvent.click(screen.getByRole('button', { name: KEYBOARD_OPEN }));
    const toggle = screen.getByRole('button', { name: KEYBOARD_TOGGLE });
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(toggle);
    expect(onToggle).toHaveBeenCalledTimes(1);
    rerender(<KeyboardPanel rows={ROWS} enabled={false} onToggle={onToggle} />);
    expect(screen.getByRole('button', { name: KEYBOARD_TOGGLE }).getAttribute('aria-pressed')).toBe('false');
  });
});
