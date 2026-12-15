/**
 * 広い幅（64rem 以上）か（#784）。持ち帰りの帯の置き場（枠の下の帯の中か・枠の下か）を、描くのは 1 か所のまま切り替える。
 */
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useWideLayout } from '../src/hooks/use-wide-layout';

type Listener = () => void;

/** 幅の変化を手で起こせる matchMedia の偽物 */
function stubMedia(initial: boolean): { set: (matches: boolean) => void; queries: string[] } {
  const listeners = new Set<Listener>();
  const queries: string[] = [];
  const state = { matches: initial };
  vi.stubGlobal('matchMedia', (query: string) => {
    queries.push(query);
    return {
      get matches() {
        return state.matches;
      },
      media: query,
      addEventListener: (_type: string, listener: Listener) => listeners.add(listener),
      removeEventListener: (_type: string, listener: Listener) => listeners.delete(listener),
    };
  });
  return {
    set: (matches) => {
      state.matches = matches;
      for (const listener of listeners) listener();
    },
    queries,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('useWideLayout', () => {
  it('Given 64rem 以上の画面 / When 読む / Then true（境目は CSS の `width >= 64rem` と同じ）', () => {
    const media = stubMedia(true);
    const { result } = renderHook(() => useWideLayout());
    expect(result.current).toBe(true);
    expect(media.queries).toContain('(min-width: 64rem)');
  });

  it('Given 狭い画面 / When 読む / Then false', () => {
    stubMedia(false);
    const { result } = renderHook(() => useWideLayout());
    expect(result.current).toBe(false);
  });

  it('Given 広い画面 / When 幅が狭くなる（変化の通知） / Then false に変わる', () => {
    const media = stubMedia(true);
    const { result } = renderHook(() => useWideLayout());
    act(() => media.set(false));
    expect(result.current).toBe(false);
    act(() => media.set(true));
    expect(result.current).toBe(true);
  });

  it('Given 測れない環境（matchMedia が無い） / When 読む / Then 狭い幅として扱う', () => {
    vi.stubGlobal('matchMedia', undefined);
    const { result } = renderHook(() => useWideLayout());
    expect(result.current).toBe(false);
  });
});
