import { describe, expect, it } from 'vitest';
import { recordOf, recordableOf } from '../src/result-record';
import { resultMarkdown } from '../src/result-markdown';

/**
 * @requirements #671（記録の markdown は「結果をコピー」と同じ文字列・ルームのコードや結果の番号は残さない）
 */
describe('結果の記録を作る', () => {
  const result = { mode: 'once' as const, names: ['あや', 'ゆう'], seq: 3 };
  const md = resultMarkdown(result, Date.UTC(2026, 10, 29, 1, 2), 540);

  it('Given 結果と Markdown / When 記録にする / Then id・時刻・見出し・Markdown・回転の通し番号が入る（ルームのコードは入らない）', () => {
    expect(recordOf(result, md, 1234, 'id-1')).toEqual({ id: 'id-1', savedAtMs: 1234, title: '1 回で決める・2 人', markdown: md, seq: 3 });
  });

  describe('残してよいか', () => {
    const E = (id: string, name: string) => ({ id, name });
    const wheel = [E('p1', 'あや'), E('p2', 'ゆう')];
    const pairSpin = {
      seq: 1,
      wheel,
      winnerIndex: 1,
      settle: 0.5,
      picks: [
        { index: 1, settle: 0.5 },
        { index: 0, settle: 0.3 },
      ],
      spunBy: 'あや',
      durationMs: 4000,
      elapsedMs: 4000,
    };
    const view = (over: Record<string, unknown> = {}) => ({ excluded: [], guests: [], drawn: [], spin: pairSpin, ...over });
    const order = (finished: boolean) => ({ finished }) as never;

    it('Given 1 回で決める・2 人 / When 1 人だけ開いた・2 人開いた / Then 全員が開いたときだけ残す', () => {
      expect(recordableOf({ view: view(), order: null, result: { mode: 'once', names: ['ゆう'], seq: 1 } })).toBe(false);
      expect(recordableOf({ view: view(), order: null, result: { mode: 'once', names: ['ゆう', 'あや'], seq: 1 } })).toBe(true);
    });

    it('Given 押して止める・1 人 / Then 決まったら残す', () => {
      const single = { ...pairSpin, picks: [{ index: 1, settle: 0.5 }] };
      expect(recordableOf({ view: view({ spin: single }), order: null, result: { mode: 'press', names: ['ゆう'], seq: 1 } })).toBe(true);
    });

    it('Given 順番に回す / Then 一巡が開き終わったときだけ残す', () => {
      const r = { mode: 'order' as const, names: ['あや'], seq: 1 };
      expect(recordableOf({ view: view(), order: order(false), result: r })).toBe(false);
      expect(recordableOf({ view: view(), order: order(true), result: r })).toBe(true);
    });

    it('Given 回転が無い / Then 残さない', () => {
      expect(recordableOf({ view: view({ spin: null }), order: null, result: { mode: 'once', names: ['あや'], seq: 1 } })).toBe(false);
    });
  });

  it('Given 順番に回す / When 記録にする / Then 見出しは決め方と決まった人数', () => {
    expect(recordOf({ mode: 'order', names: ['あや'], seq: 1 }, md, 1, 'x').title).toBe('順番に回す・1 人');
  });
});
