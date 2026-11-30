import { describe, expect, it } from 'vitest';
import { RECENT_MODE_KEPT_TEXT } from '../src/copy';
import { modeKeptText, recentContentOf, recentSettingOf, restoreSettingsOf, startedSpinSeq } from '../src/recent-view';

const view = (over: Record<string, unknown> = {}) => ({ excluded: [], guests: [{ id: 'g-1', name: 'はな' }, { id: 'g-2', name: 'さとう' }], drawn: [], spin: null, ...over });
const spin = (seq: number, elapsedMs: number) => ({ seq, wheel: [], winnerIndex: 0, settle: 0.5, spunBy: 'あや', durationMs: 4000, elapsedMs });

/**
 * @requirements #672（最近のメンツ。回したときの名前の列と決め方・選ぶ人数を残し、戻すときはいまと違う設定だけ直す）
 */
describe('最近のメンツに残す中身', () => {
  it('Given 1 回で決める・2 人 / When 中身を作る / Then ゲストの名前の列と人数', () => {
    expect(recentContentOf(view({ mode: 'once', pickCount: 2 }))).toEqual({ names: ['はな', 'さとう'], method: 'once', pickCount: 2 });
  });

  it('Given 古いサーバー（決め方も人数も無い） / When 中身を作る / Then 1 回で決める・1 人', () => {
    expect(recentContentOf(view())).toEqual({ names: ['はな', 'さとう'], method: 'once', pickCount: 1 });
  });

  it('Given 順番に回す・止めて決める / When 中身を作る / Then 人数は 1 に揃える（意味が無い人数で別の項目にしない）', () => {
    expect(recentContentOf(view({ mode: 'order', pickCount: 3 }))?.pickCount).toBe(1);
    expect(recentContentOf(view({ mode: 'press', pickCount: 3 }))?.pickCount).toBe(1);
  });

  it('Given 外したゲストがいる / When 中身を作る / Then 外した人は名前の列に入らない。全員外していれば残さない', () => {
    expect(recentContentOf(view({ excluded: ['g-2'] }))).toEqual({ names: ['はな'], method: 'once', pickCount: 1 });
    expect(recentContentOf(view({ excluded: ['g-1', 'g-2'] }))).toBeNull();
  });

  it('Given ゲストがいない / When 中身を作る / Then 残さない', () => {
    expect(recentContentOf(view({ guests: [] }))).toBeNull();
  });
});

describe('新しい回転が始まったのを見分ける', () => {
  it('Given 回転が無い / Then 残さない', () => {
    expect(startedSpinSeq(null, undefined)).toBeNull();
    expect(startedSpinSeq(view(), undefined)).toBeNull();
  });

  it('Given 見ていない状態で、いま回っている回転 / Then その番号（残す）', () => {
    expect(startedSpinSeq(view({ spin: spin(3, 500) }), undefined)).toBe(3);
  });

  it('Given 入った直後にもう終わっている回転（再読み込み） / Then 残さない', () => {
    expect(startedSpinSeq(view({ spin: spin(3, 4000) }), undefined)).toBeNull();
  });

  it('Given 押して止めて、止まったあとの回転（durationMs は 30 秒のまま） / Then 入った直後なら残さない', () => {
    const stopped = { ...spin(5, 1000), durationMs: 30000, press: { p0: 0, rate: 1, stop: { index: 0, settle: 0.5, by: 'あや', atMs: 900 } } };
    expect(startedSpinSeq(view({ spin: stopped }), undefined)).toBeNull();
    const running = { ...stopped, press: { p0: 0, rate: 1, stop: null } };
    expect(startedSpinSeq(view({ spin: running }), undefined)).toBe(5);
  });

  it('Given 前に見た番号と同じ / Then 残さない（同じ回転のフレームが続く）', () => {
    expect(startedSpinSeq(view({ spin: spin(3, 900) }), 3)).toBeNull();
  });

  it('Given 前に見た番号と違う / Then その番号（次の回転は、入ったあとなら終わって届いても残す）', () => {
    expect(startedSpinSeq(view({ spin: spin(4, 4000) }), 3)).toBe(4);
  });

  it('Given 最初に回転が無かった（null を見ていた）あとに回転が来る / Then 残す', () => {
    expect(startedSpinSeq(view({ spin: spin(1, 4000) }), null)).toBe(1);
  });
});

describe('決め方を戻せなかったときの知らせ', () => {
  it('Given 回の途中で決め方が違う / Then 知らせの末尾に添える。空の知らせならそれだけ', () => {
    expect(modeKeptText('2 人を入れました', { method: 'once' }, view({ mode: 'order' }), true)).toBe(`2 人を入れました。${RECENT_MODE_KEPT_TEXT}`);
    expect(modeKeptText('', { method: 'once' }, view({ mode: 'order' }), true)).toBe(RECENT_MODE_KEPT_TEXT);
  });

  it('Given 回の途中でない・決め方が同じ / Then 添えない', () => {
    expect(modeKeptText('x', { method: 'once' }, view({ mode: 'order' }), false)).toBe('x');
    expect(modeKeptText('x', { method: 'order' }, view({ mode: 'order' }), true)).toBe('x');
  });
});

describe('最近のメンツの表示と戻し方', () => {
  it('Given 決め方 / When 表示する / Then 1 回で決めるだけ人数を添える', () => {
    expect(recentSettingOf({ method: 'once', pickCount: 2 })).toBe('1 回で決める・2 人');
    expect(recentSettingOf({ method: 'order', pickCount: 1 })).toBe('順番に回す');
    expect(recentSettingOf({ method: 'press', pickCount: 1 })).toBe('止めて決める');
  });

  it('Given いまと同じ設定 / When 戻す / Then 何も直さない', () => {
    expect(restoreSettingsOf({ method: 'once', pickCount: 2 }, view({ mode: 'once', pickCount: 2 }), false)).toEqual({ mode: null, pickCount: null });
  });

  it('Given 人数だけ違う / When 戻す / Then 人数だけ直す', () => {
    expect(restoreSettingsOf({ method: 'once', pickCount: 3 }, view({ pickCount: 1 }), false)).toEqual({ mode: null, pickCount: 3 });
  });

  it('Given 決め方が違う / When 戻す / Then 決め方を直し、戻す先が 1 回で決めるなら人数も直す', () => {
    expect(restoreSettingsOf({ method: 'once', pickCount: 2 }, view({ mode: 'order' }), false)).toEqual({ mode: 'once', pickCount: 2 });
    expect(restoreSettingsOf({ method: 'press', pickCount: 1 }, view({ mode: 'once', pickCount: 3 }), false)).toEqual({ mode: 'press', pickCount: null });
  });

  it('Given 順番に回す回の途中 / When 戻す / Then 決め方は戻さず（サーバーが拒む）、人数だけ戻す', () => {
    expect(restoreSettingsOf({ method: 'once', pickCount: 2 }, view({ mode: 'order' }), true)).toEqual({ mode: null, pickCount: 2 });
    expect(restoreSettingsOf({ method: 'press', pickCount: 1 }, view({ mode: 'order', pickCount: 3 }), true)).toEqual({ mode: null, pickCount: null });
  });
});
