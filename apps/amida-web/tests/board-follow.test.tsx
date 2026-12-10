import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Board, type BoardMode } from '../src/components/Board';
import { pickingRound } from './support/amida-states';

// なぞる間も、自分の道が舞台の外にあれば、見える所へ送る（#764 11 回目）。
// 送る先は結果の段で選んだ道だけでなく、なぞる段で追う道（selectedLine）も含む。

const COUNT = 20;

function renderBoard(mode: BoardMode, selectedLine: number | null): HTMLElement {
  const { container } = render(
    <Board
      round={pickingRound({ lineCount: COUNT, lines: Array.from({ length: COUNT }, () => ({ owner: null })), ladder: { rungs: [], rows: 30 } })}
      mode={mode}
      selfId={null}
      selectedLine={selectedLine}
      onSelect={() => undefined}
      canPress={() => false}
      onPress={() => undefined}
      animate={false}
      initialElapsedMs={0}
      bottoms={null}
    />,
  );
  return container.querySelector<HTMLElement>('.amida-board-host')!;
}

beforeEach(() => {
  // 狭い・低い舞台。20 列は横倒しになり、盤が舞台より高い
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(360);
  vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(400);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('なぞる間も自分の道が見える所へ送る', () => {
  it('Given 横倒しで盤が舞台より高い・自分の列が 18 / When なぞる段 / Then 上端のままでなく 18 列目へ送られる', () => {
    const host = renderBoard('tracing', 18);
    expect(host.scrollTop).toBeGreaterThan(0);
  });

  it('Given 同じ盤 / When 追う道が無いなぞる段 / Then 送らない（上端のまま）', () => {
    const host = renderBoard('tracing', null);
    expect(host.scrollTop).toBe(0);
  });
});
