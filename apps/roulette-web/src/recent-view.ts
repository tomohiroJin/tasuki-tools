/**
 * 最近のメンツ（#672）の画面の判断。React にも I/O にも依存しない。
 * 残す中身はいまの状態（ゲストの名前・決め方・選ぶ人数）から作り、戻すときは、いまの状態と違うものだけを直す。
 */
import { MAX_PICK, type RouletteMode, type RouletteView } from '@tasuki/roulette-core';
import { MODE_NAME } from './result-markdown';
import { recentSettingText } from './copy';
import { modeOf, pickCountOf } from './roulette-view';
import type { RecentContent, RecentGroup } from './storage/recent';

/**
 * 回したときに残す中身。ゲストがいなければ戻す名前が無いので残さない（null）。
 * 選ぶ人数は 1 回で決めるときだけ意味がある（順番に回す・止めて決めるは 1 人ずつ）ので、ほかは 1 に揃えて、同じ中身を同じ項目にまとめる。
 */
export function recentContentOf(view: RouletteView): RecentContent | null {
  const names = view.guests.map((g) => g.name);
  if (names.length === 0) return null;
  const mode = modeOf(view);
  const pick = Math.min(Math.max(Math.trunc(pickCountOf(view)), 1), MAX_PICK);
  return { names, mode, pickCount: mode === 'once' ? pick : 1 };
}

/** 札の脇に出す、決め方と選ぶ人数（1 回で決めるときだけ人数を添える） */
export function recentSettingOf(group: Pick<RecentGroup, 'mode' | 'pickCount'>): string {
  return recentSettingText(MODE_NAME[group.mode], group.mode === 'once' ? group.pickCount : null);
}

/** 戻すときに、名前のほかに直す設定。null は直さない */
export interface RestoreSettings {
  mode: RouletteMode | null;
  pickCount: number | null;
}

/**
 * 決め方・選ぶ人数を戻す計画。**順番に回す回の途中は決め方を変えられない**（サーバーも拒む）ので変えない。
 * 選ぶ人数は、戻す先が 1 回で決めるときだけ（いまが別の決め方でも、決め方を戻したあとで効く）。
 */
export function restoreSettingsOf(group: Pick<RecentGroup, 'mode' | 'pickCount'>, view: RouletteView, inRound: boolean): RestoreSettings {
  const currentMode = modeOf(view);
  const mode = group.mode !== currentMode && !inRound ? group.mode : null;
  const effectiveMode = mode ?? currentMode;
  const pickCount = group.mode === 'once' && effectiveMode === 'once' && pickCountOf(view) !== group.pickCount ? group.pickCount : null;
  return { mode, pickCount };
}
