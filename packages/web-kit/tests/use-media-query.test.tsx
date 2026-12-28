/**
 * 媒体の問い合わせの購読（#856 B1）。初期値・購読・解除・購読の直後の読み直しは、これを包む
 * `use-prefers-reduced-motion.test.tsx` が見る。ここは、渡した問い合わせに従うことだけを見る。
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, renderHook } from '@testing-library/react';
import { useMediaQuery } from '../src/room/index.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('useMediaQuery', () => {
  it('Given ある問い合わせを購読している / When 別の問い合わせに替える / Then 前の購読を解き、新しい方の値になる', () => {
    // Given
    const removed: string[] = [];
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === '(width < 40rem)',
      addEventListener: () => undefined,
      removeEventListener: () => removed.push(query),
    }));
    const { result, rerender } = renderHook(({ query }) => useMediaQuery(query), { initialProps: { query: '(width >= 64rem)' } });
    expect(result.current).toBe(false);

    // When
    rerender({ query: '(width < 40rem)' });

    // Then
    expect(result.current).toBe(true);
    expect(removed).toEqual(['(width >= 64rem)']);
  });
});
