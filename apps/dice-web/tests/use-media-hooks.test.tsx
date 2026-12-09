import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useNarrowStage } from '../src/hooks/use-narrow-stage';
import { useWideRail } from '../src/hooks/use-wide-rail';

/** @requirements #769（開いた直後の幅の変化を取りこぼさない。初回の読みと購読の間に届いた change を落とさない） */

/** 1 回目の読み（useState の初期値）だけ false で、その後は true を返す偽の matchMedia（読みと購読の間に幅が変わった状況） */
function stubChangedBeforeSubscribe(query: string): void {
  let reads = 0;
  vi.stubGlobal('matchMedia', (q: string) => ({
    get matches() {
      reads += 1;
      return q === query && reads > 1;
    },
    media: q,
    // 購読の前に届いた change は誰にも届かない（購読した時にはもう終わっている）
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

afterEach(() => vi.unstubAllGlobals());

describe('開いた直後の幅の変化', () => {
  it('Given 初回の読みの後・購読の前に広い幅へ変わった / When 描画する / Then useWideRail は購読の時に読み直して true になる', () => {
    stubChangedBeforeSubscribe('(width >= 64rem)');
    const { result } = renderHook(() => useWideRail());
    expect(result.current).toBe(true);
  });

  it('Given 初回の読みの後・購読の前に狭い幅へ変わった / When 描画する / Then useNarrowStage は購読の時に読み直して true になる', () => {
    stubChangedBeforeSubscribe('(width < 40rem)');
    const { result } = renderHook(() => useNarrowStage());
    expect(result.current).toBe(true);
  });
});
