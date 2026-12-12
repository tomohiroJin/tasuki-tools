/**
 * チェンジの押せる札の持ち上げ（#766）。持ち上げは、札そのものの `:hover` でなく、動かない外箱 `.ct-pick-slot` の `:hover` で決める。
 * 札そのものに置くと、持ち上げた札がポインタの下から外れて揺れ続ける。実測は E2E（`hover-lift.spec.ts`）が持つ。
 *
 * @requirements #766
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ParticipantView, PlayingCard, TableView } from '@tasuki/poker-core';
import { CardTable } from '../src/components/CardTable';

afterEach(cleanup);

const people: ParticipantView[] = [{ id: 'p1', name: 'あかり', connected: true, hasVoted: true, spectator: false }];
const royal: PlayingCard[] = ([14, 13, 12, 11, 10] as const).map((rank) => ({ suit: 'H', rank }));
const table: TableView = { status: 'exchanging', players: [{ participantId: 'p1', exchanged: false }], yourHand: royal, hands: [] };
const css = readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src/components/CardTable.css'), 'utf8');

describe('チェンジの札の外箱（#766）', () => {
  it('Given 配られた手 / When 描く / Then 押せる札 5 枚がそれぞれ、動かない外箱（.ct-pick-slot）の直下に 1 枚ずつ入る', () => {
    render(<CardTable table={table} participants={people} you="p1" disabled={false} error={null} onExchange={vi.fn()} onDealAgain={vi.fn()} onClose={vi.fn()} />);
    const buttons = within(screen.getByRole('group', { name: 'あなたの手' })).getAllByRole('button');
    expect(buttons).toHaveLength(5);
    for (const b of buttons) {
      expect(b.parentElement?.classList.contains('ct-pick-slot')).toBe(true);
      expect(b.parentElement?.children).toHaveLength(1);
      expect(b.parentElement?.parentElement?.classList.contains('ct-hand')).toBe(true);
    }
  });
});

describe('チェンジの札の持ち上げの CSS（#766）', () => {
  it('Given CSS / Then 札そのものの :hover で持ち上げる規則は無く、外箱の :hover で持ち上げる（:disabled は持ち上げない）', () => {
    expect(css).not.toMatch(/\.ct-pick:hover/);
    expect(css).toMatch(/\.ct-pick-slot:hover > \.ct-pick:not\(:disabled\)\s*\{\s*transform:\s*translateY\(-6px\);/);
  });
});
