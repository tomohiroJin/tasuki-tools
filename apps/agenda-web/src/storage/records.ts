/**
 * 終了の一覧の端末の記録（#671）。進行が終わって一覧が出たとき、その場の画面と同じ Markdown を端末に残す。
 *
 * 鍵 `tasuki.agenda.records`・版つき・最大 50 件（超えたら古いものから落とす）。
 * 同じ結果を二重に残さない: **いちばん新しい 1 件とだけ**比べ、書き出した日時の行（Markdown の最初の行）を除いた中身が同じで、
 * その 1 件を残してから 6 時間以内なら残さない（画面の開き直し・再接続で同じ結果がもう一度出ても増えない）。
 * ルームのコード・ルーム名・接続の情報は持たない（`docs/adr/0011`）。サーバーへは何も送らない。
 * 保存の作法は `saved-scenarios.ts` と同じ（読み込みは投げない・読めない保存は上書きしない）。
 */
import { readList, writeList, type ListResult } from './versioned-list';

export const RECORDS_KEY = 'tasuki.agenda.records';
export const MAX_RECORDS = 50;
/** 1 件の中身の長さの上限（壊れた保存・巨大な値を弾く。60 ステップ × 回数でも収まる） */
const MAX_TEXT = 100_000;
const MAX_ID = 2000;
/** 同じ中身の結果を「同じ回」と見なす、直前の 1 件からの間隔（ms）。この間隔以内なら残さない */
export const DUPLICATE_WINDOW_MS = 6 * 60 * 60 * 1000;

export interface AgendaRecord {
  /** 一覧の中での識別（消す対象を選ぶ）。残した時刻から作る */
  readonly id: string;
  /** 残した時刻（epoch ms）。並びにだけ使う */
  readonly savedAtMs: number;
  /** 一覧の 1 行に出す見出し（会の名前） */
  readonly title: string;
  /** 「Markdown でコピー」と同じ文 */
  readonly markdown: string;
}

export type RecordsResult = ListResult<AgendaRecord>;

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

function parseItem(raw: unknown): AgendaRecord | null {
  if (!isRecord(raw)) return null;
  const { id, savedAtMs, title, markdown } = raw;
  if (typeof id !== 'string' || id === '' || id.length > MAX_ID) return null;
  if (typeof savedAtMs !== 'number' || !Number.isFinite(savedAtMs)) return null;
  if (typeof title !== 'string' || title.length > MAX_TEXT) return null;
  if (typeof markdown !== 'string' || markdown === '' || markdown.length > MAX_TEXT) return null;
  return { id, savedAtMs, title, markdown };
}

const validItems = (rawItems: readonly unknown[]): AgendaRecord[] =>
  rawItems
    .flatMap((it) => {
      const item = parseItem(it);
      return item === null ? [] : [item];
    })
    .sort((a, b) => b.savedAtMs - a.savedAtMs);

/** 新しい順。読めなければ空（投げない） */
export function loadRecords(storage: Storage): AgendaRecord[] {
  const r = readList(storage, RECORDS_KEY);
  return r.kind === 'ok' ? validItems(r.rawItems) : [];
}

/** 書き出した日時の行（最初の行）を除いた中身 */
export const bodyOf = (markdown: string): string => markdown.split('\n').slice(1).join('\n');

/** 直前の 1 件と同じ結果か（日時の行を除いた中身が同じで、間隔が窓の中） */
const isRepeat = (newest: AgendaRecord | undefined, record: AgendaRecord): boolean =>
  newest !== undefined && bodyOf(newest.markdown) === bodyOf(record.markdown) && Math.abs(record.savedAtMs - newest.savedAtMs) <= DUPLICATE_WINDOW_MS;

/** 既にある識別と重ならない識別にする（同じ ms に 2 件残したとき） */
function uniqueId(id: string, taken: readonly AgendaRecord[]): string {
  let candidate = id;
  for (let n = 2; taken.some((it) => it.id === candidate); n++) candidate = `${id}-${n}`;
  return candidate;
}

/**
 * 1 件残す。いちばん新しい 1 件と同じ結果（`isRepeat`）なら何も変えない。上限を超えたら古いものから落とす。
 * 合わない項目は生のまま残す。
 */
export function addRecord(storage: Storage, record: AgendaRecord): RecordsResult {
  if (parseItem(record) === null) return { ok: false, reason: 'invalid' };
  const r = readList(storage, RECORDS_KEY);
  if (r.kind === 'unreadable') return { ok: false, reason: 'unreadable' };
  const valid = validItems(r.rawItems);
  if (isRepeat(valid[0], record)) return { ok: true, items: valid };
  const kept = [{ ...record, id: uniqueId(record.id, valid) }, ...valid].sort((a, b) => b.savedAtMs - a.savedAtMs).slice(0, MAX_RECORDS);
  const foreign = r.rawItems.filter((it) => parseItem(it) === null);
  if (!writeList(storage, RECORDS_KEY, [...foreign, ...kept])) return { ok: false, reason: 'write-failed' };
  return { ok: true, items: kept };
}

function rewrite(storage: Storage, keep: (item: AgendaRecord) => boolean): RecordsResult {
  const r = readList(storage, RECORDS_KEY);
  if (r.kind === 'unreadable') return { ok: false, reason: 'unreadable' };
  const kept = validItems(r.rawItems).filter(keep);
  const foreign = r.rawItems.filter((it) => parseItem(it) === null);
  if (!writeList(storage, RECORDS_KEY, [...foreign, ...kept])) return { ok: false, reason: 'write-failed' };
  return { ok: true, items: kept };
}

export const deleteRecord = (storage: Storage, id: string): RecordsResult => rewrite(storage, (it) => it.id !== id);

export const clearRecords = (storage: Storage): RecordsResult => rewrite(storage, () => false);
