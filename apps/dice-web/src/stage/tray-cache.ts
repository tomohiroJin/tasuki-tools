/**
 * 盤ごとに選んだ転がりと字の覚え（#725 3D の Task 6）。純粋な値の操作。**状態は持たない**。
 *
 * 鍵（振りの id）ごとに、選んだ転がり（`ChosenRoll`）と貼る面の数（`TrayFaces`。字は表記から組み立ての時に作る）を新しい順に最大 `MAX_ENTRIES` 覚える。
 * 同じ鍵の盤は、品質・区画・文脈・`slot` が変わっても、この覚えを使って計算し直さない（止まった後に見た目を変えない。U6）。
 * 覚えを持つのは `use-tray-rolls.ts` が `useRef` で持つ 1 つだけ（モジュールの階層に置かない。部品が外れれば消える）。
 */
import type { ChosenRoll } from './choose-roll';
import type { TrayFaces } from './face-labels';

export interface TrayCacheEntry {
  readonly chosen: ChosenRoll;
  readonly labels: TrayFaces;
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

/**
 * 入れる（同じ鍵なら入れ替えて先頭へ）。`MAX_ENTRIES` を超えたら、最も古いものを落とす。
 * `keep`（いま表示中の盤の鍵）は、古くても落とさない（落とすと選び直して、止まった後の見た目が変わる）。
 * 守る鍵のぶんだけ、守らない古い鍵が先に落ち、全体は `MAX_ENTRIES` に収まる（守る鍵が上限より多いときだけ超える）。
 */
export function cachePut(cache: TrayCache, key: string, entry: TrayCacheEntry, keep: ReadonlySet<string> = new Set()): TrayCache {
  const all = [[key, entry] as const, ...cache.entries.filter(([k]) => k !== key)];
  const kept = all.filter(([k]) => k === key || keep.has(k));
  let room = Math.max(0, MAX_ENTRIES - kept.length);
  const entries = all.filter(([k]) => {
    if (k === key || keep.has(k)) return true;
    if (room <= 0) return false;
    room -= 1;
    return true;
  });
  return { entries };
}
