/**
 * 端末の localStorage に持つ「版つきの項目の並び」の読み書き（#671・#672）。`{ version: 1, items: [...] }` の形。
 *
 * 読み込みは決して投げない。読めない保存（壊れた JSON・知らない版・`items` が配列でない・getItem が投げた）は
 * `unreadable` とし、呼ぶ側は**上書きしない**（上書きすると消える）。項目の検証はここではしない
 * （合わない項目も生のまま書き戻して、将来の版の項目を壊さない）。
 */

export const LIST_VERSION = 1;

export type ReadResult =
  | { readonly kind: 'ok'; readonly rawItems: readonly unknown[] }
  | { readonly kind: 'unreadable' };

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

export function readList(storage: Storage, key: string): ReadResult {
  try {
    const text = storage.getItem(key);
    if (text === null) return { kind: 'ok', rawItems: [] };
    const doc: unknown = JSON.parse(text);
    if (!isRecord(doc) || doc.version !== LIST_VERSION || !Array.isArray(doc.items)) return { kind: 'unreadable' };
    return { kind: 'ok', rawItems: doc.items as unknown[] };
  } catch {
    return { kind: 'unreadable' };
  }
}

export function writeList(storage: Storage, key: string, items: readonly unknown[]): boolean {
  try {
    storage.setItem(key, JSON.stringify({ version: LIST_VERSION, items }));
    return true;
  } catch {
    return false;
  }
}

/** 残す・消すの結果。失敗のときは保存の中身に触れていない（invalid / unreadable）か、書けなかった（write-failed） */
export type ListResult<T> =
  | { readonly ok: true; readonly items: T[] }
  | { readonly ok: false; readonly reason: 'invalid' | 'unreadable' | 'write-failed' };
