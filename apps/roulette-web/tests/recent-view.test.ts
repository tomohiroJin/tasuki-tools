import { describe, expect, it } from 'vitest';
import { recentContentOf, recentSettingOf, restoreSettingsOf } from '../src/recent-view';

const view = (over: Record<string, unknown> = {}) => ({ excluded: [], guests: [{ id: 'g-1', name: 'はな' }, { id: 'g-2', name: 'さとう' }], drawn: [], spin: null, ...over });

/**
 * @requirements #672（最近のメンツ。回したときの名前の列と決め方・選ぶ人数を残し、戻すときはいまと違う設定だけ直す）
 */
describe('最近のメンツに残す中身', () => {
  it('Given 1 回で決める・2 人 / When 中身を作る / Then ゲストの名前の列と人数', () => {
    expect(recentContentOf(view({ mode: 'once', pickCount: 2 }))).toEqual({ names: ['はな', 'さとう'], mode: 'once', pickCount: 2 });
  });

  it('Given 古いサーバー（決め方も人数も無い） / When 中身を作る / Then 1 回で決める・1 人', () => {
    expect(recentContentOf(view())).toEqual({ names: ['はな', 'さとう'], mode: 'once', pickCount: 1 });
  });

  it('Given 順番に回す・止めて決める / When 中身を作る / Then 人数は 1 に揃える（意味が無い人数で別の項目にしない）', () => {
    expect(recentContentOf(view({ mode: 'order', pickCount: 3 }))?.pickCount).toBe(1);
    expect(recentContentOf(view({ mode: 'press', pickCount: 3 }))?.pickCount).toBe(1);
  });

  it('Given ゲストがいない / When 中身を作る / Then 残さない', () => {
    expect(recentContentOf(view({ guests: [] }))).toBeNull();
  });
});

describe('最近のメンツの表示と戻し方', () => {
  it('Given 決め方 / When 表示する / Then 1 回で決めるだけ人数を添える', () => {
    expect(recentSettingOf({ mode: 'once', pickCount: 2 })).toBe('1 回で決める・2 人');
    expect(recentSettingOf({ mode: 'order', pickCount: 1 })).toBe('順番に回す');
    expect(recentSettingOf({ mode: 'press', pickCount: 1 })).toBe('止めて決める');
  });

  it('Given いまと同じ設定 / When 戻す / Then 何も直さない', () => {
    expect(restoreSettingsOf({ mode: 'once', pickCount: 2 }, view({ mode: 'once', pickCount: 2 }), false)).toEqual({ mode: null, pickCount: null });
  });

  it('Given 人数だけ違う / When 戻す / Then 人数だけ直す', () => {
    expect(restoreSettingsOf({ mode: 'once', pickCount: 3 }, view({ pickCount: 1 }), false)).toEqual({ mode: null, pickCount: 3 });
  });

  it('Given 決め方が違う / When 戻す / Then 決め方を直し、戻す先が 1 回で決めるなら人数も直す', () => {
    expect(restoreSettingsOf({ mode: 'once', pickCount: 2 }, view({ mode: 'order' }), false)).toEqual({ mode: 'once', pickCount: 2 });
    expect(restoreSettingsOf({ mode: 'press', pickCount: 1 }, view({ mode: 'once', pickCount: 3 }), false)).toEqual({ mode: 'press', pickCount: null });
  });

  it('Given 順番に回す回の途中 / When 戻す / Then 決め方も人数も変えない（サーバーが拒む）', () => {
    expect(restoreSettingsOf({ mode: 'once', pickCount: 2 }, view({ mode: 'order' }), true)).toEqual({ mode: null, pickCount: null });
  });
});
