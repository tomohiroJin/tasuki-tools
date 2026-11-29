/**
 * 開いた回の端末の記録（#671・設計 §1）。localStorage に版つきで持ち、読むときに最新の形へ移す。
 * 読み込みは決して投げない（壊れた JSON は空、合わない項目は読み飛ばす）。
 * 読めない保存は上書きしない。合わない項目は消さずに生のまま書き戻す。
 * 作法は `apps/roulette-web/src/storage/regulars.ts` と同じ。
 *
 * 1 件は `{ id, savedAtMs, title, markdown }` だけ。`markdown` は「Markdown でコピー」と同じ文字列で、
 * 構造（票や名前の配列）は持たない。**ルームのコード・ルーム名は残さない**（識別にも使わない・`recordIdOf`）。
 */

export const RECORDS_KEY = 'tasuki.checkin.records';
export const CURRENT_VERSION = 1;
/** 残せる件数。超えたら残した時刻の古いものから落とす */
export const MAX_RECORDS = 50;

export interface CheckinRecord {
  readonly id: string;
  /** 残した（この端末が回の開いたのを受け取った）時刻。並びと一覧の日時に使う */
  readonly savedAtMs: number;
  /** 一覧の 1 行に出す短い見出し */
  readonly title: string;
  /** 「Markdown でコピー」と同じ文字列 */
  readonly markdown: string;
}

/**
 * 結果。失敗のときは保存の中身に触れていない（unreadable）か、書けなかった（write-failed）。
 * - unreadable: 既存の保存を読めない。上書きすると消えるので書かない
 * - write-failed: 容量超過・保存禁止などで書けなかった
 */
export type RecordsResult =
  | { readonly ok: true; readonly items: CheckinRecord[] }
  | { readonly ok: false; readonly reason: 'unreadable' | 'write-failed' };

/** 版 N の生の中身を版 N+1 へ移す。キーは移す元の版。 */
export type Migrations = Record<number, (raw: unknown) => unknown>;

/** 版 N → N+1 の移行。いまは空。形が変わったらここへ足す。 */
export const MIGRATIONS: Migrations = {};

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

/** 最新の版の項目として合うものだけを返す */
function parseItem(raw: unknown): CheckinRecord | null {
  if (!isRecord(raw)) return null;
  const { id, savedAtMs, title, markdown } = raw;
  if (typeof id !== 'string' || id === '') return null;
  if (typeof savedAtMs !== 'number' || !Number.isFinite(savedAtMs)) return null;
  if (typeof title !== 'string' || typeof markdown !== 'string') return null;
  return { id, savedAtMs, title, markdown };
}

function migrateToCurrent(raw: unknown, migrations: Migrations): unknown {
  let cur: unknown = raw;
  for (let guard = 0; guard < 100; guard++) {
    if (!isRecord(cur) || typeof cur.version !== 'number') return null;
    if (cur.version === CURRENT_VERSION) return cur;
    const step = migrations[cur.version];
    if (step === undefined) return null;
    cur = step(cur);
  }
  return null;
}

type ReadResult =
  | { readonly kind: 'ok'; readonly rawItems: readonly unknown[] }
  /** 読めない（壊れた JSON・移行できない版・getItem が投げた）。上書きしてはいけない */
  | { readonly kind: 'unreadable' };

function readDocument(storage: Storage, migrations: Migrations): ReadResult {
  try {
    const text = storage.getItem(RECORDS_KEY);
    if (text === null) return { kind: 'ok', rawItems: [] };
    const doc = migrateToCurrent(JSON.parse(text), migrations);
    if (!isRecord(doc) || !Array.isArray(doc.items)) return { kind: 'unreadable' };
    return { kind: 'ok', rawItems: doc.items as unknown[] };
  } catch {
    return { kind: 'unreadable' };
  }
}

/** 合う項目だけを残した時刻の新しい順に（同じなら元の並び） */
const validItems = (rawItems: readonly unknown[]): CheckinRecord[] =>
  rawItems
    .flatMap((it) => {
      const item = parseItem(it);
      return item === null ? [] : [item];
    })
    .sort((a, b) => b.savedAtMs - a.savedAtMs);

/** `window.localStorage` の取得そのものが投げる環境（保存禁止）では null */
export function safeLocalStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function loadRecords(storage: Storage | null, migrations: Migrations = MIGRATIONS): CheckinRecord[] {
  if (storage === null) return [];
  const r = readDocument(storage, migrations);
  return r.kind === 'ok' ? validItems(r.rawItems) : [];
}

function writeBack(storage: Storage, kept: readonly unknown[]): boolean {
  try {
    storage.setItem(RECORDS_KEY, JSON.stringify({ version: CURRENT_VERSION, items: kept }));
    return true;
  } catch {
    return false;
  }
}

const idOf = (raw: unknown): string | null => (isRecord(raw) && typeof raw.id === 'string' ? raw.id : null);

/** 書き換えの共通の流れ。読めなければ書かず、書けなければ write-failed */
function mutate(
  storage: Storage | null,
  migrations: Migrations,
  change: (rawItems: readonly unknown[]) => readonly unknown[] | null,
): RecordsResult {
  if (storage === null) return { ok: false, reason: 'write-failed' };
  const r = readDocument(storage, migrations);
  if (r.kind === 'unreadable') return { ok: false, reason: 'unreadable' };
  const kept = change(r.rawItems);
  if (kept === null) return { ok: true, items: validItems(r.rawItems) };
  if (!writeBack(storage, kept)) return { ok: false, reason: 'write-failed' };
  return { ok: true, items: validItems(kept) };
}

/** 上限を超えた分を、残した時刻の古い（合う）項目から落とす。合わない項目は数えず、消さない */
function trimToMax(items: readonly unknown[]): readonly unknown[] {
  const valid = items.flatMap((it, index) => {
    const item = parseItem(it);
    return item === null ? [] : [{ index, savedAtMs: item.savedAtMs }];
  });
  const excess = valid.length - MAX_RECORDS;
  if (excess <= 0) return items;
  const drop = new Set(
    [...valid]
      .sort((a, b) => a.savedAtMs - b.savedAtMs || a.index - b.index)
      .slice(0, excess)
      .map((v) => v.index),
  );
  return items.filter((_, index) => !drop.has(index));
}

/**
 * 回を 1 件残す。同じ `id` が既にあれば何も書かない（最初の時刻と中身のまま。開き直しても増えない）。
 * 上限を超えたら残した時刻の古いものから落とす。
 */
export function saveRecord(
  storage: Storage | null,
  input: { id: string; title: string; markdown: string },
  now: number = Date.now(),
  migrations: Migrations = MIGRATIONS,
): RecordsResult {
  return mutate(storage, migrations, (rawItems) => {
    if (rawItems.some((it) => idOf(it) === input.id && parseItem(it) !== null)) return null;
    const item: CheckinRecord = { id: input.id, savedAtMs: now, title: input.title, markdown: input.markdown };
    return trimToMax([...rawItems, item]);
  });
}

export function deleteRecord(storage: Storage | null, id: string, migrations: Migrations = MIGRATIONS): RecordsResult {
  return mutate(storage, migrations, (rawItems) => {
    const kept = rawItems.filter((it) => !(idOf(it) === id && parseItem(it) !== null));
    return kept.length === rawItems.length ? null : kept;
  });
}

/** すべて消す（合わない項目も含めて空にする）。読めない保存は触らない */
export function clearRecords(storage: Storage | null, migrations: Migrations = MIGRATIONS): RecordsResult {
  return mutate(storage, migrations, (rawItems) => (rawItems.length === 0 ? null : []));
}

/**
 * 回の識別。**ルームのコード・ルーム名を使わない**（写しにある回の番号と、結果の中身から作る）。
 * 中身は Markdown の見出し（日時の行。開き直すと受け取った時刻が変わる）を除いた本文の短い要約で、
 * 同じ回を開き直しても同じ値になり、別のルームの同じ番号の回とは中身が違えば別になる。
 */
export function recordIdOf(seq: number, markdown: string): string {
  const body = markdown.split('\n').slice(1).join('\n');
  // FNV-1a（32 ビット）。暗号用ではなく、同じ中身を同じ値にするためだけの要約
  let h = 0x811c9dc5;
  for (let i = 0; i < body.length; i++) {
    h ^= body.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `${seq}-${h.toString(36)}`;
}
