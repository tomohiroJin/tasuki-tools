/**
 * 最近使ったシナリオ（#672）。進行を始めた中身を端末に覚え、組む画面から入力へ戻せるようにする。
 *
 * 鍵 `tasuki.agenda.recent`・版つき・最大 5 件（超えたら古いものから落とす）・同じ中身は増やさず先頭へ動かす。
 * 1 件の保存の形は `{ id, usedAtMs, title, steps, rounds? }`（`steps` は下書きと同じ名前・分〈秒〉・時間切れの振る舞い）。
 * ルームのコード・ルーム名・参加者の名前は持たない。保存の作法は `saved-scenarios.ts` と同じ（読み込みは投げない・読めない保存は上書きしない）。
 */
import { ScenarioInputSchema, type ScenarioInput } from '@tasuki/agenda-core';
import * as v from 'valibot';
import { scenarioKey } from '../scenario-draft';
import { readList, writeList, type ListResult } from './versioned-list';

export const RECENT_KEY = 'tasuki.agenda.recent';
export const MAX_RECENT = 5;
const MAX_ID = 200;

export interface RecentScenario {
  readonly id: string;
  /** 使った（進行が始まるのを見た）時刻（epoch ms）。並びにだけ使う */
  readonly usedAtMs: number;
  readonly scenario: ScenarioInput;
}

export type RecentResult = ListResult<RecentScenario>;

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

const validScenario = (x: unknown): x is ScenarioInput => v.safeParse(ScenarioInputSchema, x).success;

function parseItem(raw: unknown): RecentScenario | null {
  if (!isRecord(raw)) return null;
  const { id, usedAtMs, title, steps, rounds } = raw;
  if (typeof id !== 'string' || id === '' || id.length > MAX_ID) return null;
  if (typeof usedAtMs !== 'number' || !Number.isFinite(usedAtMs)) return null;
  const scenario = rounds === undefined ? { title, steps } : { title, steps, rounds };
  return validScenario(scenario) ? { id, usedAtMs, scenario } : null;
}

/** 保存の形（平らな 1 件）。回数は 2 以上のときだけ持つ */
const storedOf = (item: RecentScenario): Record<string, unknown> => ({
  id: item.id,
  usedAtMs: item.usedAtMs,
  title: item.scenario.title,
  steps: item.scenario.steps,
  ...(item.scenario.rounds === undefined ? {} : { rounds: item.scenario.rounds }),
});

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
  if (!writeList(storage, RECENT_KEY, [...foreign, ...kept.map(storedOf)])) return { ok: false, reason: 'write-failed' };
  return { ok: true, items: kept };
}

/** 既にある識別と重ならない識別にする（同じ ms に 2 件覚えたとき。重なると 1 件消したときに 2 件とも消える） */
function uniqueId(id: string, taken: readonly RecentScenario[]): string {
  let candidate = id;
  for (let n = 2; taken.some((it) => it.id === candidate); n++) candidate = `${id}-${n}`;
  return candidate;
}

/** 進行が始まった中身を覚える。同じ中身（`scenarioKey` が同じ）は先頭へ動かして時刻を更新する */
export function rememberRecent(storage: Storage, scenario: ScenarioInput, now: number = Date.now()): RecentResult {
  if (!validScenario(scenario)) return { ok: false, reason: 'invalid' };
  const key = scenarioKey(scenario);
  return rewrite(storage, (items) => {
    const others = items.filter((it) => scenarioKey(it.scenario) !== key);
    return [{ id: uniqueId(`u-${now}`, others), usedAtMs: now, scenario }, ...others].slice(0, MAX_RECENT);
  });
}

export const deleteRecent = (storage: Storage, id: string): RecentResult => rewrite(storage, (items) => items.filter((it) => it.id !== id));

export const clearRecent = (storage: Storage): RecentResult => rewrite(storage, () => []);
