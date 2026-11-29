import { describe, expect, it } from 'vitest';
import { recordIdOf, recordOf } from '../src/result-record';
import { resultMarkdown } from '../src/result-markdown';

/**
 * @requirements #671（記録の markdown は「結果をコピー」と同じ文字列・ルームのコードは残さない）
 */
describe('結果の記録を作る', () => {
  const result = { mode: 'once' as const, names: ['あや', 'ゆう'], seq: 3 };
  const md = resultMarkdown(result, Date.UTC(2026, 10, 29, 1, 2), 540);

  it('Given 結果と Markdown / When 記録にする / Then id・時刻・見出し・Markdown がそのまま入る', () => {
    expect(recordOf(result, md, 1234)).toEqual({ id: 'once|3|2|あや|ゆう', savedAtMs: 1234, title: '1 回で決める・2 人', markdown: md });
  });

  it('Given 順番に回す / When 記録にする / Then 見出しは決め方と決まった人数', () => {
    expect(recordOf({ mode: 'order', names: ['あや'], seq: 1 }, md, 1).title).toBe('順番に回す・1 人');
  });

  it('Given 回転の通し番号・決まった人が違う結果 / When id を作る / Then 別の id（順番に回すは 1 人ずつ増えるので別の記録）', () => {
    const base = recordIdOf(result);
    expect(recordIdOf({ ...result, seq: 4 })).not.toBe(base);
    expect(recordIdOf({ ...result, names: ['あや'] })).not.toBe(base);
    expect(recordIdOf({ ...result, mode: 'press' })).not.toBe(base);
    expect(recordIdOf({ ...result })).toBe(base);
  });
});
