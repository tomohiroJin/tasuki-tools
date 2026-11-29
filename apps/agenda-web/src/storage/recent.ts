/**
 * 最近使ったシナリオ（#672）。進行を始めたときの中身を端末に覚え、組む画面から入力へ戻せるようにする。
 *
 * 鍵 `tasuki.agenda.recent`・版つき・最大 5 件（超えたら古いものから落とす）・同じ中身は増やさず先頭へ動かす。
 * 保存の作法は `saved-scenarios.ts` と同じ（読み込みは投げない・読めない保存は上書きしない）。
 */
import { ScenarioInputSchema, type ScenarioInput } from '@tasuki/agenda-core';
import * as v from 'valibot';
import { scenarioKey } from '../scenario-draft';
import { readList, writeList, type ListResult } from './versioned-list';

export const RECENT_KEY = 'tasuki.agenda.recent';
export const MAX_RECENT = 5;

export interface RecentScenario {
  /** 使った（進行を始めた）時刻（epoch ms） */
  readonly usedAtMs: number;
  readonly scenario: ScenarioInput;
}

export type RecentResult = ListResult<RecentScenario>;

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

const validScenario = (x: unknown): x is ScenarioInput => v.safeParse(ScenarioInputSchema, x).success;

function parseItem(raw: unknown): RecentScenario | null {
  if (!isRecord(raw)) return null;
  const { usedAtMs, scenario } = raw;
  if (typeof usedAtMs !== 'number' || !Number.isFinite(usedAtMs) || !validScenario(scenario)) return null;
  return { usedAtMs, scenario };
}

const validItems = (rawItems: readonly unknown[]): RecentScenario[] =>
  rawItems
    .flatMap((it) => {
      const item = parseItem(it);
      return item === null ? [] : [item];
    })
    .sort((a, b) => b.usedAtMs - a.usedAtMs);

/** 新しい順。読めなければ空（投げない） */
export function loadRecent(storage: Storage): RecentScenario[] {
  const r = readList(storage, RECENT_KEY);
  return r.kind === 'ok' ? validItems(r.rawItems) : [];
}

function rewrite(storage: Storage, next: (items: RecentScenario[]) => RecentScenario[]): RecentResult {
  const r = readList(storage, RECENT_KEY);
  if (r.kind === 'unreadable') return { ok: false, reason: 'unreadable' };
  const kept = next(validItems(r.rawItems));
  const foreign = r.rawItems.filter((it) => parseItem(it) === null);
  if (!writeList(storage, RECENT_KEY, [...foreign, ...kept])) return { ok: false, reason: 'write-failed' };
  return { ok: true, items: kept };
}

/** 進行を始めた中身を覚える。同じ中身（`scenarioKey` が同じ）は先頭へ動かして時刻を更新する */
export function rememberRecent(storage: Storage, scenario: ScenarioInput, now: number = Date.now()): RecentResult {
  if (!validScenario(scenario)) return { ok: false, reason: 'invalid' };
  const key = scenarioKey(scenario);
  return rewrite(storage, (items) =>
    [{ usedAtMs: now, scenario }, ...items.filter((it) => scenarioKey(it.scenario) !== key)].slice(0, MAX_RECENT),
  );
}

export function deleteRecent(storage: Storage, scenario: ScenarioInput): RecentResult {
  const key = scenarioKey(scenario);
  return rewrite(storage, (items) => items.filter((it) => scenarioKey(it.scenario) !== key));
}

export const clearRecent = (storage: Storage): RecentResult => rewrite(storage, () => []);
