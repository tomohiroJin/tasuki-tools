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
  /** 項目の識別子（消すときの鍵）。ルームのコードや結果の番号は入れない */
  readonly id: string;
  /** 残した時刻（壁時計の ms） */
  readonly savedAtMs: number;
  /** 一覧の 1 行に出す短い見出し */
  readonly title: string;
  /** 「結果をコピー」と同じ文字列 */
  readonly markdown: string;
  /**
   * 結果の回転の通し番号（任意）。同じ結果を 2 回残さない判定にだけ使う。部屋ごとに 1 から数えるので、
   * これだけでは同じ結果と決めない（中身と時間も見る）。少人数の 1 人選びで続けて同じ人が当たった別の回を落とさないために持つ。
   */
  readonly seq?: number | undefined;
}

export type RecordsResult = StoreResult<ResultRecord>;

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

function parseRecord(raw: unknown): ResultRecord | null {
  if (!isRecord(raw)) return null;
  const { id, savedAtMs, title, markdown, seq } = raw;
  if (typeof id !== 'string' || id === '') return null;
  if (typeof savedAtMs !== 'number' || !Number.isFinite(savedAtMs)) return null;
  if (typeof title !== 'string' || title === '' || title.length > MAX_TITLE) return null;
  if (typeof markdown !== 'string' || markdown === '' || markdown.length > MAX_MARKDOWN) return null;
  if (seq !== undefined && (typeof seq !== 'number' || !Number.isFinite(seq))) return null;
  return seq === undefined ? { id, savedAtMs, title, markdown } : { id, savedAtMs, title, markdown, seq };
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

/** 同じ結果とみなす間（いちばん新しい 1 件を残してからこの間は、同じ中身を残さない） */
export const DUPLICATE_WINDOW_MS = 6 * 60 * 60 * 1000;

/**
 * 日時を除いた中身。Markdown の 1 行目は見出しと書き出した日時（`## … （YYYY-MM-DD HH:MM）`）なので、除いて比べる。
 * 写しには部屋をまたいで一意な回の番号が無い（`seq` は部屋ごとに 1 から）ので、番号では比べない。
 */
export function contentOf(markdown: string): string {
  return markdown.split('\n').slice(1).join('\n');
}

/**
 * 記録を足す。**いちばん新しい 1 件とだけ**比べ、日時を除いた中身が同じで、回転の通し番号（`seq`）も同じで、
 * その 1 件を残してから 6 時間以内なら足さない（画面の開き直し・再接続で同じ結果がもう一度出ても増えない。時刻と中身は最初のまま）。
 * 合わない形の記録は足さない（invalid ではなく黙って変えない結果で返す）。
 */
export function addRecord(storage: Storage | null, record: ResultRecord): RecordsResult {
  const checked = parseRecord(record);
  return store.update(storage, (items) => {
    if (checked === null) return null;
    const newest = items[0];
    if (
      newest !== undefined &&
      newest.seq === checked.seq &&
      contentOf(newest.markdown) === contentOf(checked.markdown) &&
      checked.savedAtMs - newest.savedAtMs <= DUPLICATE_WINDOW_MS
    ) {
      return null;
    }
    return [checked, ...items];
  });
}

/** 端末の保存が使えるか（取れて・読めて・版が合う）。使えないときは画面が「残せません」を出す */
export function recordsReadable(storage: Storage | null): boolean {
  return store.readable(storage);
}

export function deleteRecord(storage: Storage | null, id: string): RecordsResult {
  return store.update(storage, (items) => (items.some((it) => it.id === id) ? items.filter((it) => it.id !== id) : null));
}

export function deleteAllRecords(storage: Storage | null): RecordsResult {
  return store.update(storage, (items) => (items.length === 0 ? null : []));
}
