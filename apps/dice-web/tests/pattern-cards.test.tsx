/**
 * 札の全文（#785）。名前や式は札の中で省略（…）して見せるので、全文は読み上げの名前と title（ツールチップ）に残す。
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { patternRollLabel } from '../src/copy-input';
import { PatternCards } from '../src/components/rail/PatternCards';
import type { Pattern } from '../src/input/patterns';

afterEach(cleanup);

const LONG: Pattern = {
  id: 'p1',
  name: 'あいうえおかきくけこさしすせそたちつてと',
  spec: { terms: Array.from({ length: 10 }, () => ({ count: 1, sides: 20 as const, color: 'auto' as const })), modifier: -999 },
};
const FULL = 'あいうえおかきくけこさしすせそたちつてと 1D20+1D20+1D20+1D20+1D20+1D20+1D20+1D20+1D20+1D20-999';

/** @requirements #897（横に送る 1 列で、Tab で届いた札が列の見える範囲に入る。Chromium は一部が見えている札を送らない） */
describe('PatternCards のフォーカス', () => {
  const scrolled = vi.fn();
  function focusCard(focusVisible: boolean): void {
    render(<PatternCards items={[LONG]} blocked={false} reducedMotion={false} onPick={() => undefined} />);
    const card = screen.getByRole('button');
    card.scrollIntoView = scrolled;
    vi.spyOn(card, 'matches').mockImplementation((selector) => selector === ':focus-visible' && focusVisible);
    fireEvent.focus(card);
  }

  afterEach(() => scrolled.mockReset());

  it('Given キーボードのフォーカス / When 札に入る / Then 札を見える範囲へ送る', () => {
    focusCard(true);
    expect(scrolled).toHaveBeenCalledWith({ block: 'nearest', inline: 'nearest' });
  });

  it('Given 押した時のフォーカス / When 札に入る / Then 送らない（指やポインタの下で札が動くと、押せなかったり隣を押したりする）', () => {
    focusCard(false);
    expect(scrolled).not.toHaveBeenCalled();
  });
});

/** @requirements #897（札の Enter を押し続けても、止まるたびに振り直さない） */
describe('PatternCards の Enter の押し続け', () => {
  it.each([
    ['押し続けの繰り返し', true, false],
    ['最初の 1 回', false, true],
  ] as const)('Given 札 / When %s の Enter / Then 押下として扱うかが決まる', (_label, repeat, passes) => {
    // Given
    render(<PatternCards items={[LONG]} blocked={false} reducedMotion={false} onPick={() => undefined} />);
    // When: `preventDefault` されたキーは false を返す（ブラウザは click を起こさない）
    const notPrevented = fireEvent.keyDown(screen.getByRole('button'), { key: 'Enter', repeat });
    // Then
    expect(notPrevented).toBe(passes);
  });
});

describe('PatternCards の全文', () => {
  it('Given 長い名前と式の札 / When 描く / Then 札の読み上げの名前と title は、省略しない全文', () => {
    // When
    render(<PatternCards items={[LONG]} blocked={false} reducedMotion={false} onPick={() => undefined} />);
    // Then
    const card = screen.getByRole('button', { name: patternRollLabel(FULL) });
    expect(card.getAttribute('title')).toBe(patternRollLabel(FULL));
  });

  it('Given 名前の無い札 / When 描く / Then title は式だけ', () => {
    render(<PatternCards items={[{ ...LONG, name: '' }]} blocked={false} reducedMotion={false} onPick={() => undefined} />);
    expect(screen.getByRole('button').getAttribute('title')).toBe(patternRollLabel(FULL.slice(FULL.indexOf(' ') + 1)));
  });
});

/** @requirements #908（札そのものの印で、押すとダイスが振られると示す） */
describe('PatternCards のダイスの絵', () => {
  it('Given 札 / When 描く / Then 先頭にダイスの絵があり、読み上げからは隠す', () => {
    // Given（前提の段は無い。描くことが操作）
    // When
    render(<PatternCards items={[LONG]} blocked={false} reducedMotion={false} onPick={() => undefined} />);
    const die = screen.getByRole('button').firstElementChild;
    // Then
    expect(die).toHaveClass('dice-pattern-die');
    expect(die).toHaveAttribute('aria-hidden', 'true');
    expect(die).toHaveAttribute('focusable', 'false');
  });
});

