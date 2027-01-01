/**
 * 持ち帰り箱の節の上限が、全部の道具の全部の枠より小さくならないことを固定する（#956）。
 * 道具や枠を足して上限を上げ忘れると、全部入れたルームで最後の 1 つが断られる。
 */
import { describe, expect, it } from 'vitest';
import { maxTakeawaySections, takeawaySlots } from '../support/takeaway-slots';
import { TOOL_IDS } from '../support/tool-lists';

/** いまの全部の枠。道具や枠を足したら、ここと節の上限の両方を直す */
const SLOTS = [
  'agenda/parking',
  'agenda/summary',
  'amida/result',
  'checkin/checkin',
  'checkin/checkout',
  'dice/log',
  'memo/memo',
  'poker/estimates',
  'roulette/result',
  'timer/session',
  'topic/topic',
  'track/breakdown',
  'vote/result',
];

describe('持ち帰りの枠と節の上限', () => {
  it('Given 画面のソース / When 枠を読む / Then いまの一覧と一致する', () => {
    expect(takeawaySlots()).toEqual(SLOTS);
  });

  it('Given 画面のソース / When 枠を読む / Then 全部の道具の枠が見つかる', () => {
    expect([...new Set(takeawaySlots().map((slot) => slot.split('/')[0]))].sort()).toEqual([...TOOL_IDS].sort());
  });

  it('Given 全部の枠 / When 節の上限と比べる / Then 全部を 1 つの箱に入れられる', () => {
    expect(takeawaySlots().length).toBeLessThanOrEqual(maxTakeawaySections());
  });
});
