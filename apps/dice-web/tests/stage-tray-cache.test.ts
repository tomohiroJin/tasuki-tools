/**
 * 盤ごとの転がりと字の覚え（#725 3D の Task 6）。純粋な値の操作で、状態はモジュールに持たない。
 */
import { describe, expect, it } from 'vitest';
import type { ChosenRoll } from '../src/stage/choose-roll';
import { EMPTY_TRAY_CACHE, MAX_ENTRIES, cacheGet, cachePut, type TrayCacheEntry } from '../src/stage/tray-cache';

const entry = (tag: number): TrayCacheEntry => ({
  chosen: { kind: 'placed', pose: new Float32Array([tag]), topIndices: [tag] } satisfies ChosenRoll,
  labels: { kind: 'none' },
});

describe('TrayCache', () => {
  it('Given 鍵 r1 を入れた / When 同じ鍵で読む / Then 同じ参照', () => {
    const e = entry(1);
    expect(cacheGet(cachePut(EMPTY_TRAY_CACHE, 'r1', e), 'r1')).toBe(e);
  });

  it('Given 入れていない鍵 / When 読む / Then undefined', () => {
    expect(cacheGet(cachePut(EMPTY_TRAY_CACHE, 'r1', entry(1)), 'r2')).toBeUndefined();
  });

  it('Given 17 盤 / When 入れる / Then 最も古い 1 つが落ちる', () => {
    let cache = EMPTY_TRAY_CACHE;
    for (let i = 0; i < MAX_ENTRIES + 1; i++) cache = cachePut(cache, `r${i}`, entry(i));
    expect(cache.entries).toHaveLength(MAX_ENTRIES);
    expect(cacheGet(cache, 'r0')).toBeUndefined();
    expect(cacheGet(cache, 'r1')).toBeDefined();
    expect(cacheGet(cache, `r${MAX_ENTRIES}`)).toBeDefined();
  });

  it('Given 上限の数 / When 上限は 16', () => {
    expect(MAX_ENTRIES).toBe(16);
  });

  it('Given 同じ鍵を入れ直す / When 読む / Then 新しい中身で、数は増えない（先頭へ寄る）', () => {
    const second = entry(2);
    const cache = cachePut(cachePut(cachePut(EMPTY_TRAY_CACHE, 'r1', entry(1)), 'r2', entry(3)), 'r1', second);
    expect(cacheGet(cache, 'r1')).toBe(second);
    expect(cache.entries.map(([key]) => key)).toEqual(['r1', 'r2']);
  });

  it('Given 入れた後 / When 元の覚えを見る / Then 元は変わらない（値の操作）', () => {
    cachePut(EMPTY_TRAY_CACHE, 'r1', entry(1));
    expect(EMPTY_TRAY_CACHE.entries).toHaveLength(0);
  });

  it('Given 表示中の盤の鍵を守る / When 上限を超えて入れる / Then 古くても表示中の盤は落ちない', () => {
    let cache = EMPTY_TRAY_CACHE;
    for (let i = 0; i < MAX_ENTRIES + 3; i++) cache = cachePut(cache, `r${i}`, entry(i), new Set(['r0']));
    expect(cacheGet(cache, 'r0')).toBeDefined();
    // 守る鍵のぶんだけ、守らない鍵が先に落ちる（全体は上限＋守った数を超えない）
    expect(cache.entries.length).toBeLessThanOrEqual(MAX_ENTRIES);
    expect(cacheGet(cache, `r${MAX_ENTRIES + 2}`)).toBeDefined();
    expect(cacheGet(cache, 'r1')).toBeUndefined();
  });

  it('Given 守る鍵が上限より多い / When 入れる / Then 守る鍵は全部残る', () => {
    const keys = Array.from({ length: MAX_ENTRIES + 2 }, (_, i) => `r${i}`);
    let cache = EMPTY_TRAY_CACHE;
    for (const key of keys) cache = cachePut(cache, key, entry(1), new Set(keys));
    expect(cache.entries).toHaveLength(MAX_ENTRIES + 2);
  });

  it('Given ふたつの覚え / When 片方で入れる / Then もう片方には無い（モジュールに状態を持たない）', () => {
    const a = cachePut(EMPTY_TRAY_CACHE, 'r1', entry(1));
    const b = EMPTY_TRAY_CACHE;
    expect(cacheGet(a, 'r1')).toBeDefined();
    expect(cacheGet(b, 'r1')).toBeUndefined();
  });
});
