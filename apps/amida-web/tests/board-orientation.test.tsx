import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RoundView } from '@tasuki/amida-core';
import { Board, type BoardMode } from '../src/components/Board';
import { pickingRound } from './support/amida-states';

// 盤の向きは 1 回のくじの中で、持ち主が決まっていく間も（選ぶ段 → 結果の段）変わらない（#764 10 回目）。
// 名前の札の高さを持ち主の名前から決めると、細い列で札が高くなり、舞台が低いと縦線の下限を割って横倒しへ変わる。

const LONG_A = { id: 'p1', name: 'さとうはなこ' };
const LONG_B = { id: 'p2', name: 'すずきたろう' };

function roundWithOwners(owned: boolean): RoundView {
  const count = 12;
  return pickingRound({
    lineCount: count,
    members: [LONG_A, LONG_B],
    lines: Array.from({ length: count }, (_, i) => ({ owner: owned ? (i % 2 === 0 ? 'p1' : 'p2') : null })),
    ladder: { rungs: [], rows: 30 },
  });
}

function orientationOf(round: RoundView, mode: BoardMode): 'v' | 'h' {
  const { container } = render(
    <Board round={round} mode={mode} selfId={null} selectedLine={null} onSelect={() => undefined} canPress={() => false} onPress={() => undefined} animate={false} initialElapsedMs={0} bottoms={null} />,
  );
  const bd = container.querySelector('.bd');
  const orient = bd?.classList.contains('bd--v') ? 'v' : 'h';
  cleanup();
  return orient;
}

beforeEach(() => {
  // 舞台は 1146×340（ノートの舞台より少し低い。縦線の下限の境目）
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(1146);
  vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(340);
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('盤の向きは持ち主が決まっても変わらない', () => {
  it('Given 12 列・長い名前の 2 人 / When 持ち主が 1 人もいない回と全部の列に持ち主がいる回 / Then 盤の向きが同じ', () => {
    const free = orientationOf(roundWithOwners(false), 'picking');
    const owned = orientationOf(roundWithOwners(true), 'result');
    expect(owned).toBe(free);
  });
});
