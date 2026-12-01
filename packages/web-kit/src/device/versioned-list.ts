/**
 * 端末の localStorage に持つ「版つきの項目の列」（`{ version, items: [...] }`）の読み書き（端末 I/O・#723）。
 * agenda・checkin・roulette の端末の保存（いつものメンツ・記録・最近のメンツ・保存したシナリオ）が使う。
 *
 * - **読み込みは決して投げない。** 読めない保存（壊れた JSON・移せない版・`items` が配列でない・移行が投げた・getItem が投げた）は
 *   `unreadable` とし、呼ぶ側は**上書きしない**（上書きすると消える）
 * - **項目の検証はしない。** 合わない項目も生のまま返す（呼ぶ側が生のまま書き戻して、別の版の画面が書いた項目を壊さない）
 * - 鍵・版・移行は呼ぶ側が渡す。項目の形・並び・上限・ID の作り方は道具ごとに違うので、ここには持たない
 */

/** 版 N の生の中身を版 N+1 へ移す。キーは移す元の版。 */
export type Migrations = Record<number, (raw: unknown) => unknown>;

export type VersionedListRead =
  | { readonly kind: 'ok'; readonly rawItems: readonly unknown[] }
  /** 読めない。上書きしてはいけない */
  | { readonly kind: 'unreadable' };

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

/** `window.localStorage` の取得そのものが投げる環境（保存禁止・プライベートモードなど）では null */
export function safeLocalStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** 版が `version` に届くまで migrations を順に当てる。届かない・途中で欠けたら null */
function migrateToCurrent(raw: unknown, version: number, migrations: Migrations): unknown {
  let cur: unknown = raw;
  for (let guard = 0; guard < 100; guard++) {
    if (!isRecord(cur) || typeof cur.version !== 'number') return null;
    if (cur.version === version) return cur;
    const step = migrations[cur.version];
    if (step === undefined) return null;
    cur = step(cur);
  }
  return null;
}

/** 保存の中身を版 `version` の形で読む。保存が無ければ空の列。移行が無い道具は `migrations` に `{}` を渡す */
export function readVersionedList(storage: Storage, key: string, version: number, migrations: Migrations): VersionedListRead {
  try {
    const text = storage.getItem(key);
    if (text === null) return { kind: 'ok', rawItems: [] };
    const doc = migrateToCurrent(JSON.parse(text), version, migrations);
    if (!isRecord(doc) || !Array.isArray(doc.items)) return { kind: 'unreadable' };
    return { kind: 'ok', rawItems: doc.items as unknown[] };
  } catch {
    return { kind: 'unreadable' };
  }
}

/** 版 `version` で書く。書けなければ（容量超過・保存禁止など）false。投げない */
export function writeVersionedList(storage: Storage, key: string, version: number, items: readonly unknown[]): boolean {
  try {
    storage.setItem(key, JSON.stringify({ version, items }));
    return true;
  } catch {
    return false;
  }
}
