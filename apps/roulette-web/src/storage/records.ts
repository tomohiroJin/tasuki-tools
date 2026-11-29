/**
 * 結果の記録の端末への保存（#671）。結果が出たとき、その場の画面に出ていた中身（見出し・Markdown）だけを残す。
 * 構造（名前の配列など）は持たない。形が変わっても古い記録が読める・境界を越えない。
 * 作法は `regulars.ts` と同じ（`list-store.ts`）: 版つき・読み込みは投げない・読めない保存は上書きしない。
 */
import { createListStore, safeLocalStorage, type StoreResult } from './list-store';

export { safeLocalStorage };

export const RECORDS_KEY = 'tasuki.roulette.records';
export const RECORDS_VERSION = 1;
/** 持つ件数。超えたら古いものから落とす */
export const MAX_RECORDS = 50;
/** 1 件の Markdown の長さの上限（手で書き換えた巨大な保存を読まない） */
const MAX_MARKDOWN = 20_000;
const MAX_TITLE = 200;

export interface ResultRecord {
  /** 同じ結果を 2 回残さないための識別子（`result-record.ts` が作る） */
  readonly id: string;
  /** 残した時刻（壁時計の ms） */
  readonly savedAtMs: number;
  /** 一覧の 1 行に出す短い見出し */
  readonly title: string;
  /** 「結果をコピー」と同じ文字列 */
  readonly markdown: string;
}

export type RecordsResult = StoreResult<ResultRecord>;

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

function parseRecord(raw: unknown): ResultRecord | null {
  if (!isRecord(raw)) return null;
  const { id, savedAtMs, title, markdown } = raw;
  if (typeof id !== 'string' || id === '') return null;
  if (typeof savedAtMs !== 'number' || !Number.isFinite(savedAtMs)) return null;
  if (typeof title !== 'string' || title === '' || title.length > MAX_TITLE) return null;
  if (typeof markdown !== 'string' || markdown === '' || markdown.length > MAX_MARKDOWN) return null;
  return { id, savedAtMs, title, markdown };
}

const store = createListStore<ResultRecord>({
  key: RECORDS_KEY,
  version: RECORDS_VERSION,
  max: MAX_RECORDS,
  parse: parseRecord,
  // 新しい順。同じ時刻なら読んだ順のまま（Array.sort は安定）
  order: (a, b) => b.savedAtMs - a.savedAtMs,
});

export function loadRecords(storage: Storage | null): ResultRecord[] {
  return store.load(storage);
}

/**
 * 記録を足す。同じ `id` がもうあれば何もしない（画面を開き直しても増えない・時刻と中身は最初のまま）。
 * 合わない形の記録は足さない（invalid ではなく黙って変えない結果で返す）。
 */
export function addRecord(storage: Storage | null, record: ResultRecord): RecordsResult {
  const checked = parseRecord(record);
  return store.update(storage, (items) => {
    if (checked === null) return null;
    if (items.some((it) => it.id === checked.id)) return null;
    return [checked, ...items];
  });
}

export function deleteRecord(storage: Storage | null, id: string): RecordsResult {
  return store.update(storage, (items) => (items.some((it) => it.id === id) ? items.filter((it) => it.id !== id) : null));
}

export function deleteAllRecords(storage: Storage | null): RecordsResult {
  return store.update(storage, (items) => (items.length === 0 ? null : []));
}
