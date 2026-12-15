/**
 * 札の全文（#785）。名前や式は札の中で省略（…）して見せるので、全文は読み上げの名前と title（ツールチップ）に残す。
 */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { PatternCards } from '../src/components/rail/PatternCards';
import type { Pattern } from '../src/input/patterns';

afterEach(cleanup);

const LONG: Pattern = {
  id: 'p1',
  name: 'あいうえおかきくけこさしすせそたちつてと',
  spec: { terms: Array.from({ length: 10 }, () => ({ count: 1, sides: 20 as const, color: 'auto' as const })), modifier: -999 },
};
const FULL = 'あいうえおかきくけこさしすせそたちつてと 1D20+1D20+1D20+1D20+1D20+1D20+1D20+1D20+1D20+1D20-999';

describe('PatternCards の全文', () => {
  it('Given 長い名前と式の札 / When 描く / Then 札の読み上げの名前と title は、省略しない全文', () => {
    render(<PatternCards items={[LONG]} onPick={() => undefined} />);
    const card = screen.getByRole('button', { name: FULL });
    expect(card.getAttribute('title')).toBe(FULL);
  });

  it('Given 名前の無い札 / When 描く / Then title は式だけ', () => {
    render(<PatternCards items={[{ ...LONG, name: '' }]} onPick={() => undefined} />);
    expect(screen.getByRole('button').getAttribute('title')).toBe(FULL.slice(FULL.indexOf(' ') + 1));
  });
});
