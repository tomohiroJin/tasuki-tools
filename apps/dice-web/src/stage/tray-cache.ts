/**
 * 盤ごとに選んだ転がりと字の覚え（#725 3D の Task 6）。純粋な値の操作。**状態は持たない**。
 *
 * 鍵（振りの id）ごとに、選んだ転がり（`ChosenRoll`）と貼る字（`TrayLabels`）を新しい順に最大 `MAX_ENTRIES` 覚える。
 * 同じ鍵の盤は、品質・区画・文脈・`slot` が変わっても、この覚えを使って計算し直さない（止まった後に見た目を変えない。U6）。
 * 覚えを持つのは `use-tray-rolls.ts` が `useRef` で持つ 1 つだけ（モジュールの階層に置かない。部品が外れれば消える）。
 */
import type { ChosenRoll } from './choose-roll';
import type { TrayLabels } from './face-labels';

export interface TrayCacheEntry {
  readonly chosen: ChosenRoll;
  readonly labels: TrayLabels;
}

/** 新しい順の（鍵・中身）の並び */
export interface TrayCache {
  readonly entries: readonly (readonly [string, TrayCacheEntry])[];
}

export const MAX_ENTRIES = 16;

export const EMPTY_TRAY_CACHE: TrayCache = { entries: [] };

export function cacheGet(cache: TrayCache, key: string): TrayCacheEntry | undefined {
  return cache.entries.find(([k]) => k === key)?.[1];
}

/** 入れる（同じ鍵なら入れ替えて先頭へ）。`MAX_ENTRIES` を超えたら、最も古いものを落とす */
export function cachePut(cache: TrayCache, key: string, entry: TrayCacheEntry): TrayCache {
  const rest = cache.entries.filter(([k]) => k !== key);
  return { entries: [[key, entry] as const, ...rest].slice(0, MAX_ENTRIES) };
}
