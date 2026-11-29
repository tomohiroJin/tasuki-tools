/**
 * 最近のメンツの端末への保存（#672）。回したときのゲストの名前の列と、選ぶ人数・決め方を残す。
 * 入力に戻すための履歴で、見るための記録（`records.ts`）とは別の鍵。作法は `regulars.ts` と同じ（`list-store.ts`）。
 */
import { MAX_DISPLAY_NAME, normalizeDisplayName, rendersAsNothing } from '@tasuki/room-core';
import { MAX_GUESTS, MAX_PICK, type RouletteMode } from '@tasuki/roulette-core';
import { sameMemberName } from '../regulars-rules';
import { createListStore, safeLocalStorage, type StoreResult } from './list-store';

export { safeLocalStorage };

export const RECENT_KEY = 'tasuki.roulette.recent';
export const RECENT_VERSION = 1;
/** 持つ件数。超えたら古いものから落とす */
export const MAX_RECENT = 5;

export interface RecentGroup {
  readonly id: string;
  /** 最後に回した時刻。並びにだけ使う */
  readonly usedAt: number;
  /** 回したときのゲストの名前（並びのまま） */
  readonly names: readonly string[];
  readonly mode: RouletteMode;
  /** 選ぶ人数（1〜MAX_PICK） */
  readonly pickCount: number;
}

export type RecentResult = StoreResult<RecentGroup>;

/** 同じ中身か。名前は参加の重複判定と同じ比べ方で、並びも含めて同じ */
export type RecentContent = Pick<RecentGroup, 'names' | 'mode' | 'pickCount'>;

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const isMode = (x: unknown): x is RouletteMode => x === 'once' || x === 'order' || x === 'press';

/** 正規化済みの名前だけを通す（手で書き換えた保存は、いつものメンツと同じく合わない項目として扱う） */
const validName = (m: unknown): m is string => {
  if (typeof m !== 'string' || m.length === 0) return false;
  const n = normalizeDisplayName(m);
  return n === m && n.length > 0 && n.length <= MAX_DISPLAY_NAME && !rendersAsNothing(n);
};

const validPickCount = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x) && x >= 1 && x <= MAX_PICK;

function parseGroup(raw: unknown): RecentGroup | null {
  if (!isRecord(raw)) return null;
  const { id, usedAt, names, mode, pickCount } = raw;
  if (typeof id !== 'string' || id === '') return null;
  if (typeof usedAt !== 'number' || !Number.isFinite(usedAt)) return null;
  if (!Array.isArray(names) || names.length < 1 || names.length > MAX_GUESTS || !names.every(validName)) return null;
  if (!isMode(mode) || !validPickCount(pickCount)) return null;
  return { id, usedAt, names: names as string[], mode, pickCount };
}

export function sameContent(a: RecentContent, b: RecentContent): boolean {
  return (
    a.mode === b.mode &&
    a.pickCount === b.pickCount &&
    a.names.length === b.names.length &&
    a.names.every((n, i) => sameMemberName(n, b.names[i] ?? ''))
  );
}

const store = createListStore<RecentGroup>({
  key: RECENT_KEY,
  version: RECENT_VERSION,
  max: MAX_RECENT,
  parse: parseGroup,
  order: (a, b) => b.usedAt - a.usedAt,
});

export function loadRecent(storage: Storage | null): RecentGroup[] {
  return store.load(storage);
}

/** `crypto.randomUUID` は安全でない文脈で未定義なので、無ければ時刻と乱数から作る（保存の関数は投げない） */
export function defaultNewId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return `n-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * 回したときに足す。中身が同じものがあれば新しく足さず、先頭へ動かして時刻を更新する。
 * 名前の列が空・上限超え・形が合わないときは足さない（黙って変えない）。
 */
export function rememberRecent(
  storage: Storage | null,
  content: RecentContent,
  now: number = Date.now(),
  newId: () => string = defaultNewId,
): RecentResult {
  return store.update(storage, (items) => {
    const candidate = { id: 'x', usedAt: now, names: content.names, mode: content.mode, pickCount: content.pickCount };
    if (parseGroup(candidate) === null) return null;
    const same = items.find((it) => sameContent(it, content));
    if (same !== undefined) return [{ ...same, usedAt: now }, ...items.filter((it) => it !== same)];
    return [{ id: newId(), usedAt: now, names: content.names, mode: content.mode, pickCount: content.pickCount }, ...items];
  });
}

export function deleteRecent(storage: Storage | null, id: string): RecentResult {
  return store.update(storage, (items) => (items.some((it) => it.id === id) ? items.filter((it) => it.id !== id) : null));
}
