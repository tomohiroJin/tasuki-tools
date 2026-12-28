/** 上限の文言（#458）。既定のエラーの文は web-kit の `tests/tool-room-sync-copy.test.ts` が見る。 */
import { describe, it, expect } from 'vitest';
import { rouletteErrorMessageFor } from '@tasuki/roulette-core';
import { NONE_ADDED_OVERFLOW_TEXT, overflowText } from '../src/copy';

describe('上限の文言はサーバーの TOO_MANY_GUESTS と同じ前半を持つ（#458）', () => {
  it('Given 上限の知らせ / When 前半を見る / Then サーバーの文と同じ', () => {
    const server = rouletteErrorMessageFor('TOO_MANY_GUESTS');
    expect(overflowText(3)).toBe(`${server}。3 人は入りませんでした`);
    expect(NONE_ADDED_OVERFLOW_TEXT).toBe(`${server}。入れられませんでした`);
  });
});
