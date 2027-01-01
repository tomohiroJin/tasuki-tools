/**
 * 卓の並べ方（#739）。札と小道具を区画へ割る純粋な関数。
 * 合成の並びを渡して確かめる（`TOOLS` を直接読まない）。
 */
import { describe, expect, it } from 'vitest';
import { tableLayout } from '../src/table/table-layout';
import { OFF_HAND_TOOLS, TOOLS } from '../src/tools';
import type { ZoneId } from '../src/table/zones';

const card = (id: string, zone: ZoneId) => ({ id, zone });

describe('tableLayout（#739）', () => {
  it('Given いまの札と小道具 / When 並べる / Then 区画は ZONES の順で、区画の中は札の並びの順', () => {
    const { zones } = tableLayout(TOOLS, OFF_HAND_TOOLS);
    expect(zones.map((z) => z.zone.id)).toEqual(['start', 'decide', 'run', 'record']);
    expect(zones.map((z) => z.cards.map((c) => c.id))).toEqual([
      ['roulette', 'checkin'],
      ['poker', 'vote', 'amida'],
      ['timer', 'topic', 'agenda'],
      ['track', 'memo'],
    ]);
  });

  it('Given 道具が 1 つも無い区画 / When 並べる / Then その区画は出ない', () => {
    const { zones } = tableLayout([card('a', 'run')], []);
    expect(zones.map((z) => z.zone.id)).toEqual(['run']);
  });

  it('Given 小道具 / When 並べる / Then その区画の props に入る（ほかの区画には入らない）', () => {
    const { zones } = tableLayout(TOOLS, OFF_HAND_TOOLS);
    expect(zones.map((z) => z.props.map((p) => p.id))).toEqual([[], ['dice'], [], []]);
  });

  it('Given 小道具だけの区画 / When 並べる / Then 札が無くても区画は出る（小道具は区画に置く）', () => {
    const { zones } = tableLayout([], [{ id: 'p', zone: 'record' as const }]);
    expect(zones.map((z) => z.zone.id)).toEqual(['record']);
    expect(zones[0]?.cards).toEqual([]);
  });

  it('Given 札を 1 枚足した並び（区画 run） / When 並べる / Then run だけが 1 枚増え、ほかの区画は同じ', () => {
    const base = tableLayout(TOOLS, OFF_HAND_TOOLS).zones;
    const more = tableLayout([...TOOLS, { ...TOOLS[0], id: 'extra' as never, zone: 'run' as const }], OFF_HAND_TOOLS).zones;
    expect(more.map((z) => z.cards.length - (base.find((b) => b.zone.id === z.zone.id)?.cards.length ?? 0))).toEqual([0, 0, 1, 0]);
    expect(more.find((z) => z.zone.id === 'start')?.cards.map((c) => c.id)).toEqual(['roulette', 'checkin']);
  });

  it('Given 札の並び / When 並べる / Then 全部の札が区画のどれか 1 つにだけ出る（数が保たれる）', () => {
    const { zones } = tableLayout(TOOLS, OFF_HAND_TOOLS);
    const ids = zones.flatMap((z) => z.cards.map((c) => c.id as string));
    expect(ids.length).toBe(TOOLS.length);
    expect(new Set(ids).size).toBe(TOOLS.length);
    expect([...ids].sort()).toEqual(TOOLS.map((t) => t.id as string).sort());
  });

  it('Given 札を ZONES と逆の順に渡す / When 並べる / Then 区画は札に最初に出た順でなく ZONES の順', () => {
    const { zones } = tableLayout([card('t', 'record'), card('r', 'run'), card('d', 'decide'), card('s', 'start')], []);
    expect(zones.map((z) => z.zone.id)).toEqual(['start', 'decide', 'run', 'record']);
  });
});
