/**
 * 道具の区画（#739）。区画の定義（`ZONES`）と、道具ごとの区画の割り当てを固定する。
 * 期待値はテストの中に表で書く（`tools.ts` から導かない）。
 */
import { describe, expect, it } from 'vitest';
import { outsideBase } from '@tasuki/test-css/font-base';
import { ZONES } from '../src/table/zones';
import { OFF_HAND_TOOLS, TOOLS } from '../src/tools';

/** 割り当て表（設計 §2.2）。区画の中の並びは見ない（並びは table-layout のテストが見る）。 */
const EXPECTED: Record<string, readonly string[]> = {
  start: ['roulette', 'checkin'],
  decide: ['poker', 'vote', 'amida', 'dice'], // vote は #573・amida は #735
  run: ['timer', 'topic', 'agenda'],
  record: ['track', 'memo'], // memo は #956
};

describe('ZONES（#739）', () => {
  it('Given ZONES / When 並びを読む / Then ID は start・decide・run・record、見出しは 始める・決める・進める・記録する の順', () => {
    expect(ZONES.map((zone) => zone.id)).toEqual(['start', 'decide', 'run', 'record']);
    expect(ZONES.map((zone) => zone.title)).toEqual(['始める', '決める', '進める', '記録する']);
  });

  it('Given 札と小道具 / When 区画を読む / Then 割り当て表のとおり', () => {
    const all = [...TOOLS, ...OFF_HAND_TOOLS];
    for (const zone of ZONES) {
      const ids = all.filter((tool) => tool.zone === zone.id).map((tool) => tool.id as string);
      expect([...ids].sort()).toEqual([...(EXPECTED[zone.id] ?? [])].sort());
    }
    // 空振りの歯止め: 割り当て表と、札と小道具の顔ぶれが同じ（表にだけ残る道具も、どの区画にも無い道具も落とす）
    expect(all.map((tool) => tool.id as string).sort()).toEqual(Object.values(EXPECTED).flat().sort());
  });

  it('Given 札と小道具の区画 / When ZONES と突き合わせる / Then どれも ZONES のどれか', () => {
    const zoneIds: string[] = ZONES.map((zone) => zone.id);
    for (const tool of [...TOOLS, ...OFF_HAND_TOOLS]) {
      expect(zoneIds).toContain(tool.zone);
    }
  });

  it('Given 区画の見出し / When 書体の常用の層に当てる / Then 外れる字は無い', () => {
    expect(outsideBase(ZONES.map((zone) => zone.title))).toEqual([]);
    // 判定が恒に空を返さない対照（「憂」は base に無い。「返」は 2026-12-08 に base へ足したので使わない）
    expect(outsideBase(['振り憂る']).length).toBeGreaterThan(0);
  });
});
