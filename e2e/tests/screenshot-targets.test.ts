/**
 * PR ごとの撮影（#806）の表と、着き方・撮るアプリの選び方の整合。
 *
 * - 表（`screenshots/targets.json`）の全アプリに、着き方（`openers.ts`）がある。逆もそう（足し忘れを落とす）
 * - 撮るアプリの選び方は、知らない名前を黙って捨てない（綴りの違いで 0 件のまま緑になる形を止める）
 */
import { describe, expect, it } from 'vitest';
import { readToolIds } from '../../scripts/lib/tools.mjs';
import { REPO_ROOT } from '../harness/paths';
import { OPENERS } from '../screenshots/openers';
import { loadScreenTargets, resolveShotApps } from '../screenshots/targets';

const known = loadScreenTargets().apps.map((a) => a.app);

describe('撮影の表と着き方', () => {
  it('Given 道具の一覧 / When 表と着き方を読む / Then 表は玄関と全部の道具で、OPENERS のアプリも同じ（並びは問わない）', () => {
    expect([...known].sort()).toEqual(['landing', ...readToolIds(REPO_ROOT)].sort());
    expect([...Object.keys(OPENERS)].sort()).toEqual([...known].sort());
  });

  it('どのアプリにも状態が 1 つ以上あり、状態の名前はファイル名に使える', () => {
    for (const [app, states] of Object.entries(OPENERS)) {
      expect(states.length, app).toBeGreaterThan(0);
      for (const { state } of states) expect(state, app).toMatch(/^[a-z][a-z0-9-]*$/);
    }
  });
});

describe('resolveShotApps', () => {
  it('未指定・空・all は全アプリ', () => {
    expect(resolveShotApps({}, known)).toEqual(known);
    expect(resolveShotApps({ TASUKI_SHOT_APPS: '' }, known)).toEqual(known);
    expect(resolveShotApps({ TASUKI_SHOT_APPS: 'all' }, known)).toEqual(known);
  });

  it('指定したものだけを、表の並びで返す', () => {
    expect(resolveShotApps({ TASUKI_SHOT_APPS: 'poker, timer' }, known)).toEqual(['timer', 'poker']);
  });

  it('知らない名前は落とす', () => {
    expect(() => resolveShotApps({ TASUKI_SHOT_APPS: 'timer,nope' }, known)).toThrow(/nope/);
  });
});
