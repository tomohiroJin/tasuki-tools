/**
 * 端末の localStorage に持つ「版つきの項目の並び」の読み書き（#671・#672）。`{ version: 1, items: [...] }` の形。
 *
 * 読み込みは決して投げない。読めない保存（壊れた JSON・知らない版・`items` が配列でない・getItem が投げた）は
 * `unreadable` とし、呼ぶ側は**上書きしない**（上書きすると消える）。項目の検証はここではしない
 * （合わない項目も生のまま書き戻して、将来の版の項目を壊さない）。
 *
 * 読み書きの実体は `@tasuki/web-kit/device`（写しを持たない。#723）。ここは版（1）を決め、移行を持たないことを決める。
 */
import { readVersionedList, writeVersionedList, type VersionedListRead } from '@tasuki/web-kit/device';

export const LIST_VERSION = 1;

export type ReadResult = VersionedListRead;

/** 移行は持たない（知らない版は読めない保存として扱う） */
export const readList = (storage: Storage, key: string): ReadResult => readVersionedList(storage, key, LIST_VERSION, {});

export const writeList = (storage: Storage, key: string, items: readonly unknown[]): boolean =>
  writeVersionedList(storage, key, LIST_VERSION, items);

/** 残す・消すの結果。失敗のときは保存の中身に触れていない（invalid / unreadable）か、書けなかった（write-failed） */
export type ListResult<T> =
  | { readonly ok: true; readonly items: T[] }
  | { readonly ok: false; readonly reason: 'invalid' | 'unreadable' | 'write-failed' };
