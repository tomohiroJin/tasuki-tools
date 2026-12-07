/**
 * 在席の人数（#739）。名簿の `tools` から、道具ごとにいま居る人を数える。
 */
import { describe, expect, it } from 'vitest';
import type { RosterRoom } from '@tasuki/room-core';
import { outsideBase } from '@tasuki/test-css/font-base';
import { presenceCounts, presenceLabel } from '../src/table/presence';

function roster(...people: { tools: string[]; presence?: 'online' | 'offline' }[]): RosterRoom {
  return {
    code: 'abc',
    participants: people.map((p, i) => ({
      participantId: `p${i}`,
      displayName: `人${i}`,
      presence: p.presence ?? 'online',
      tools: p.tools,
    })),
  };
}

describe('presenceCounts（#739）', () => {
  it('Given 名簿が null / When 数える / Then どの道具も 0', () => {
    const counts = presenceCounts(null);
    for (const id of ['timer', 'poker', 'dice']) expect(counts.get(id) ?? 0).toBe(0);
  });

  it('Given 3 人（poker・poker と timer・どこにも居ない） / When 数える / Then poker 2・timer 1・ほかは 0', () => {
    const counts = presenceCounts(roster({ tools: ['poker'] }, { tools: ['poker', 'timer'] }, { tools: [] }));
    expect(counts.get('poker')).toBe(2);
    expect(counts.get('timer')).toBe(1);
    expect(counts.get('dice') ?? 0).toBe(0);
    expect(counts.get('roulette') ?? 0).toBe(0);
  });

  it('Given 知らない綴り zzz に居る人 / When 数える / Then zzz は 1 と数えるが、札の道具の数は変わらない', () => {
    const counts = presenceCounts(roster({ tools: ['zzz'] }));
    expect(counts.get('zzz')).toBe(1);
    expect(counts.get('poker') ?? 0).toBe(0);
  });
});

describe('presenceLabel（#739）', () => {
  it('Given 0・1・3 / When 文言にする / Then null・「1 人がいます」・「3 人がいます」', () => {
    expect(presenceLabel(0)).toBeNull();
    expect(presenceLabel(1)).toBe('1 人がいます');
    expect(presenceLabel(3)).toBe('3 人がいます');
  });

  it('Given 文言 / When 書体の常用の層に当てる / Then 外れる字は無い', () => {
    expect(outsideBase([presenceLabel(2) ?? ''])).toEqual([]);
    expect(presenceLabel(2)).not.toBeNull();
  });
});
