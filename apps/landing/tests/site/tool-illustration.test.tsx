/**
 * 道具ごとの絵図（#767）。道具を足して絵図を足し忘れると、「使い方」のその道具の節から絵が黙って消える。
 * キーの集合が `TOOLS` と `OFF_HAND_TOOLS` の ID と等しいことを見る（`TOOL_GUIDE` と同じ作法）。
 */
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { ToolIllustration, TOOL_ILLUSTRATION_IDS } from '../../src/site/ToolIllustration.js';
import { OFF_HAND_TOOLS, TOOLS } from '../../src/tools.js';

afterEach(cleanup);

describe('道具ごとの絵図', () => {
  it('Given 絵図のキー / When 見る / Then TOOLS と OFF_HAND_TOOLS の ID の集合と等しい', () => {
    const ids = [...TOOLS, ...OFF_HAND_TOOLS].map((t) => t.id).sort();
    expect([...TOOL_ILLUSTRATION_IDS].sort()).toEqual(ids);
  });

  it.each([...TOOLS, ...OFF_HAND_TOOLS].map((t) => t.id))('Given 道具 %s / When 絵図を描く / Then 字を持たない飾りの SVG で、図形がある', (id) => {
    const { container } = render(<ToolIllustration id={id} />);

    const svg = container.querySelector('svg')!;
    expect(svg.getAttribute('aria-hidden')).toBe('true');
    expect(svg.getAttribute('focusable')).toBe('false');
    expect(svg.textContent).toBe('');
    expect(svg.querySelectorAll('rect, circle, path, line').length).toBeGreaterThan(3);
  });

  it('Given 知らない ID / When 絵図を描く / Then 何も描かない（黙って壊れた絵を出さない）', () => {
    const { container } = render(<ToolIllustration id="unknown" />);
    expect(container.innerHTML).toBe('');
  });
});
