/**
 * お題の一覧の窓の高さ（#423）。多い時は行の途中で切って、続きがあると分からせる。
 */
import { describe, expect, it } from 'vitest';
import { peekHeight } from '../src/peek-height';

const rows = (heights: readonly number[]) => heights.map((height, i) => ({ top: heights.slice(0, i).reduce((a, b) => a + b, 0), height }));

/**
 * @requirements #423 段 2
 */
describe('お題の一覧の窓の高さ', () => {
  it('Given 30px の行が並ぶ / When 上限 160 で切る / Then 上限に入る最後の行の途中', () => {
    expect(peekHeight(rows([30, 30, 30, 30, 30, 30, 30]), 160, 15)).toBe(135);
    // ちょうど入る高さは使う
    expect(peekHeight(rows([30, 30, 30, 30, 30, 30, 30]), 165, 15)).toBe(165);
  });

  it('Given 折り返して高い行が混ざる / When 切る / Then 行の 1 行目の途中で切る', () => {
    expect(peekHeight(rows([52, 52, 30, 30, 30]), 160, 15)).toBe(149);
  });

  it('Given 先頭の題が何行にも折り返す / When 切る / Then 先頭の 1 行だけに潰さず、上限のまま', () => {
    expect(peekHeight(rows([300, 30]), 256, 30)).toBe(256);
    expect(peekHeight(rows([250, 30]), 256, 30)).toBe(256);
  });

  it('Given 1 行目も入らない高さ / When 切る / Then 上限のまま', () => {
    expect(peekHeight(rows([30, 30]), 10, 15)).toBe(10);
  });
});
