/**
 * 端末の localStorage に「版つきの項目の列」を持つ共通の道具（#671 の記録・#672 の最近のメンツが使う）。
 * 作法は `regulars.ts` と同じ: 読み込みは決して投げない（壊れた JSON は空、合わない項目は読み飛ばす）。
 * 読めない保存（壊れた JSON・移せない版・getItem が投げる）は上書きしない。合わない項目は消さずに生のまま書き戻す。
 */

export type Migrations = Record<number, (raw: unknown) => unknown>;

/** 失敗のときは保存の中身に触れていない（unreadable）か、書けなかった（write-failed） */
export type StoreResult<T> =
  | { readonly ok: true; readonly items: T[] }
  | { readonly ok: false; readonly reason: 'unreadable' | 'write-failed' };

export interface ListStoreOptions<T> {
  readonly key: string;
  /** いまの版。保存はいつもこの版で書く */
  readonly version: number;
  /** 持つ件数の上限（合う項目だけを数える）。超えたら並びの後ろ（古い方）から落とす */
  readonly max: number;
  /** 最新の版の項目として合うものだけを返す。合わなければ null */
  readonly parse: (raw: unknown) => T | null;
  /** 並び。新しい方が先 */
  readonly order: (a: T, b: T) => number;
  readonly migrations?: Migrations;
}

export interface ListStore<T> {
  load(storage: Storage | null): T[];
  /** 端末の保存が使える（取れて、読めて、版が合う）か。使えないと残せない・上書きもしない */
  readable(storage: Storage | null): boolean;
  /**
   * 書き換えの共通の流れ。`change` は合う項目（並び済み）を受けて、新しい列を返す（null は変えない）。
   * 並べ直し・上限の切り落としはここで行う。読めなければ書かず、書けなければ write-failed。
   */
  update(storage: Storage | null, change: (items: readonly T[]) => readonly T[] | null): StoreResult<T>;
}

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

/** `window.localStorage` の取得そのものが投げる環境（保存禁止）では null */
export function safeLocalStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** 項目の ID。`crypto.randomUUID` は安全でない文脈（http の LAN など）で未定義なので、無ければ時刻と乱数から作る（保存の関数は投げない） */
export function defaultNewId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return `n-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function createListStore<T>(options: ListStoreOptions<T>): ListStore<T> {
  const { key, version, max, parse, order, migrations = {} } = options;

  function migrateToCurrent(raw: unknown): unknown {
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

  type Read = { readonly kind: 'ok'; readonly rawItems: readonly unknown[] } | { readonly kind: 'unreadable' };

  function read(storage: Storage): Read {
    try {
      const text = storage.getItem(key);
      if (text === null) return { kind: 'ok', rawItems: [] };
      const doc = migrateToCurrent(JSON.parse(text));
      if (!isRecord(doc) || !Array.isArray(doc.items)) return { kind: 'unreadable' };
      return { kind: 'ok', rawItems: doc.items as unknown[] };
    } catch {
      return { kind: 'unreadable' };
    }
  }

  /** 合う項目（並び済み）と、合わない生の項目に分ける */
  function split(rawItems: readonly unknown[]): { valid: T[]; rest: unknown[] } {
    const valid: T[] = [];
    const rest: unknown[] = [];
    for (const raw of rawItems) {
      const item = parse(raw);
      if (item === null) rest.push(raw);
      else valid.push(item);
    }
    return { valid: valid.sort(order), rest };
  }

  return {
    load(storage) {
      if (storage === null) return [];
      const r = read(storage);
      return r.kind === 'ok' ? split(r.rawItems).valid.slice(0, max) : [];
    },
    readable(storage) {
      return storage !== null && read(storage).kind === 'ok';
    },
    update(storage, change) {
      if (storage === null) return { ok: false, reason: 'write-failed' };
      const r = read(storage);
      if (r.kind === 'unreadable') return { ok: false, reason: 'unreadable' };
      const { valid, rest } = split(r.rawItems);
      const next = change(valid);
      if (next === null) return { ok: true, items: valid.slice(0, max) };
      const items = [...next].sort(order).slice(0, max);
      try {
        storage.setItem(key, JSON.stringify({ version, items: [...items, ...rest] }));
      } catch {
        return { ok: false, reason: 'write-failed' };
      }
      return { ok: true, items };
    },
  };
}
