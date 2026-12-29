/**
 * 押し続けた時間から、振る強さの段を決める（#900）。
 */
import { describe, expect, it } from 'vitest';
import { holdPowerAt } from '../src/input/hold-power';

describe('holdPowerAt', () => {
  it.each([
    [0, null],
    [299, null],
    [300, 'soft'],
    [899, 'soft'],
    [900, 'normal'],
    [1499, 'normal'],
    [1500, 'strong'],
    [60_000, 'strong'],
  ] as const)('Given %d ms 押した / When 段を決める / Then %s', (ms, expected) => {
    expect(holdPowerAt(ms)).toBe(expected);
  });
});
