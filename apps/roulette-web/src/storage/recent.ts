/**
 * 最近のメンツの端末への保存（#672）。回したときのゲストの名前の列と、選ぶ人数・決め方を残す。
 * 入力に戻すための履歴で、見るための記録（`records.ts`）とは別の鍵。作法は `regulars.ts` と同じ（`list-store.ts`）。
 * 名簿の人（参加者）は覚えない。外した状態（excluded）も覚えない。外していたゲストも名前の列に残り、戻すと入った状態になる。
 */
import { MAX_DISPLAY_NAME, normalizeDisplayName, rendersAsNothing } from '@tasuki/room-core';
import { MAX_GUESTS, MAX_PICK, type RouletteMode } from '@tasuki/roulette-core';
import { sameMemberName } from '../regulars-rules';
import { createListStore, defaultNewId, safeLocalStorage, type StoreResult } from './list-store';

export { defaultNewId, safeLocalStorage };

export const RECENT_KEY = 'tasuki.roulette.recent';
export const RECENT_VERSION = 1;
/** 持つ件数。超えたら古いものから落とす */
export const MAX_RECENT = 5;

export interface RecentGroup {
  readonly id: string;
  /** 最後に回した時刻（壁時計の ms）。並びと表示にだけ使う */
  readonly usedAtMs: number;
  /** 回したときのゲストの名前（正規化済み・並びのまま） */
  readonly names: readonly string[];
  /** 選ぶ人数（1〜MAX_PICK） */
  readonly pickCount: number;
  /** 決め方 */
  readonly method: RouletteMode;
}

export type RecentResult = StoreResult<RecentGroup>;

/** 同じ中身かを比べる部分 */
export type RecentContent = Pick<RecentGroup, 'names' | 'pickCount' | 'method'>;

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const isMethod = (x: unknown): x is RouletteMode => x === 'once' || x === 'order' || x === 'press';

/** 正規化済みの名前だけを通す（手で書き換えた保存は、いつものメンツと同じく合わない項目として扱う） */
const validName = (m: unknown): m is string => {
  if (typeof m !== 'string' || m.length === 0) return false;
  const n = normalizeDisplayName(m);
  return n === m && n.length > 0 && n.length <= MAX_DISPLAY_NAME && !rendersAsNothing(n);
};

const validPickCount = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x) && x >= 1 && x <= MAX_PICK;

function parseGroup(raw: unknown): RecentGroup | null {
  if (!isRecord(raw)) return null;
  const { id, usedAtMs, names, pickCount, method } = raw;
  if (typeof id !== 'string' || id === '') return null;
  if (typeof usedAtMs !== 'number' || !Number.isFinite(usedAtMs)) return null;
  if (!Array.isArray(names) || names.length < 1 || names.length > MAX_GUESTS || !names.every(validName)) return null;
  if (!isMethod(method) || !validPickCount(pickCount)) return null;
  return { id, usedAtMs, names: names as string[], pickCount, method };
}

/** 同じ中身か。名前は集合として（並びは問わない）、参加の重複判定と同じ比べ方（大小・前後の空白を無視）で比べる */
export function sameContent(a: RecentContent, b: RecentContent): boolean {
  return (
    a.method === b.method &&
    a.pickCount === b.pickCount &&
    a.names.length === b.names.length &&
    a.names.every((n) => b.names.some((m) => sameMemberName(n, m)))
  );
}

const store = createListStore<RecentGroup>({
  key: RECENT_KEY,
  version: RECENT_VERSION,
  max: MAX_RECENT,
  parse: parseGroup,
  order: (a, b) => b.usedAtMs - a.usedAtMs,
});

export function loadRecent(storage: Storage | null): RecentGroup[] {
  return store.load(storage);
}

/** 端末の保存が使えるか（取れて・読めて・版が合う） */
export function recentReadable(storage: Storage | null): boolean {
  return store.readable(storage);
}

/**
 * 回したときに足す。中身が同じものがあれば新しく足さず、先頭へ動かして時刻を更新する（並びは新しい方の名前に替える）。
 * 名前の列が空・上限超え・形が合わないときは足さない（黙って変えない）。
 */
export function rememberRecent(
  storage: Storage | null,
  content: RecentContent,
  nowMs: number = Date.now(),
  newId: () => string = defaultNewId,
): RecentResult {
  return store.update(storage, (items) => {
    const candidate = { id: 'x', usedAtMs: nowMs, names: content.names, pickCount: content.pickCount, method: content.method };
    if (parseGroup(candidate) === null) return null;
    const same = items.find((it) => sameContent(it, content));
    if (same !== undefined) return [{ ...same, names: content.names, usedAtMs: nowMs }, ...items.filter((it) => it !== same)];
    return [{ ...candidate, id: newId() }, ...items];
  });
}

export function deleteRecent(storage: Storage | null, id: string): RecentResult {
  return store.update(storage, (items) => (items.some((it) => it.id === id) ? items.filter((it) => it.id !== id) : null));
}

export function deleteAllRecent(storage: Storage | null): RecentResult {
  return store.update(storage, (items) => (items.length === 0 ? null : []));
}
