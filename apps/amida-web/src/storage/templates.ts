/**
 * テンプレートと「直前に始めた行き先」の端末への保存（#735・設計 §4.7。端末 I/O）。
 *
 * roulette のいつものメンツ（`apps/roulette-web/src/storage/regulars.ts`）と同じ作法:
 * - localStorage に版つきで持つ（読み書きは `@tasuki/web-kit/device`）。**読み込みは決して投げない**
 * - 読めない保存（壊れた JSON・移せない版・getItem が投げる）は**上書きしない**。合わない項目は消さずに生のまま書き戻す
 * - 個人情報を含まない設定（行き先の名前の並び）。原則 III の対象外（設計 §4.7）
 *
 * 鍵の名前は玄関の「この端末に残るもの」（`apps/landing/src/site/device-storage.ts`）と揃える。
 */
import { readVersionedList, safeLocalStorage, writeVersionedList, type Migrations, type VersionedListRead } from '@tasuki/web-kit/device';
import type { DestinationRow } from '../setup/destinations';
import {
  MAX_TEMPLATES,
  normalizeRows,
  normalizeTemplateName,
  parseRows,
  parseTemplate,
  type AmidaTemplate,
} from '../setup/template-rules';

export { safeLocalStorage };

export const TEMPLATES_KEY = 'tasuki.amida.templates';
export const LAST_DESTINATIONS_KEY = 'tasuki.amida.last-destinations';
export const CURRENT_VERSION = 1;

/** 版 N → N+1 の移行。いまは空。形が変わったらここへ足す。 */
export const MIGRATIONS: Migrations = {};

export type TemplateFailure = 'invalid' | 'unreadable' | 'write-failed' | 'full' | 'name-taken';

export type TemplatesResult =
  | { readonly ok: true; readonly items: AmidaTemplate[] }
  | { readonly ok: false; readonly reason: TemplateFailure };

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const idOf = (raw: unknown): string | null => (isRecord(raw) && typeof raw.id === 'string' ? raw.id : null);

const read = (storage: Storage): VersionedListRead => readVersionedList(storage, TEMPLATES_KEY, CURRENT_VERSION, MIGRATIONS);

/** 合う項目だけを、保存した時刻の新しい順に（同じなら元の並び） */
function validItems(rawItems: readonly unknown[]): AmidaTemplate[] {
  return rawItems
    .flatMap((raw) => {
      const item = parseTemplate(raw);
      return item === null ? [] : [item];
    })
    .sort((a, b) => b.savedAt - a.savedAt);
}

export function loadTemplates(storage: Storage | null): AmidaTemplate[] {
  if (storage === null) return [];
  const r = read(storage);
  return r.kind === 'ok' ? validItems(r.rawItems) : [];
}

/** 書き換えの共通の流れ。読めなければ書かず、書けなければ write-failed */
function mutate(
  storage: Storage | null,
  change: (rawItems: readonly unknown[]) => { kept: readonly unknown[] } | { reason: 'full' | 'name-taken' } | null,
): TemplatesResult {
  if (storage === null) return { ok: false, reason: 'write-failed' };
  const r = read(storage);
  if (r.kind === 'unreadable') return { ok: false, reason: 'unreadable' };
  const c = change(r.rawItems);
  if (c === null) return { ok: true, items: validItems(r.rawItems) };
  if ('reason' in c) return { ok: false, reason: c.reason };
  if (!writeVersionedList(storage, TEMPLATES_KEY, CURRENT_VERSION, c.kept)) return { ok: false, reason: 'write-failed' };
  return { ok: true, items: validItems(c.kept) };
}

/** テンプレートの ID。`crypto.randomUUID` が無い文脈（http の LAN など）では時刻と乱数から作る（保存の関数は投げない） */
export function defaultNewId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return `a-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** 名前を付けて新しく保存する。同じ名前があれば name-taken（上書きは {@link overwriteTemplate}）。件数が上限なら full */
export function saveTemplate(
  storage: Storage | null,
  input: { readonly name: string; readonly rows: readonly DestinationRow[] },
  now: number = Date.now(),
  newId: () => string = defaultNewId,
): TemplatesResult {
  const name = normalizeTemplateName(input.name);
  const rows = normalizeRows(input.rows);
  if (name === null || rows === null) return { ok: false, reason: 'invalid' };
  return mutate(storage, (rawItems) => {
    const items = validItems(rawItems);
    if (items.some((item) => item.name === name)) return { reason: 'name-taken' };
    if (items.length >= MAX_TEMPLATES) return { reason: 'full' };
    const item: AmidaTemplate = { id: newId(), name, savedAt: now, rows };
    return { kept: [...rawItems, item] };
  });
}

/** 既にあるテンプレートの行を、いまの行で置き換える。無ければ何もしない */
export function overwriteTemplate(
  storage: Storage | null,
  id: string,
  rows: readonly DestinationRow[],
  now: number = Date.now(),
): TemplatesResult {
  const normalized = normalizeRows(rows);
  if (normalized === null) return { ok: false, reason: 'invalid' };
  return mutate(storage, (rawItems) => {
    const index = rawItems.findIndex((raw) => idOf(raw) === id && parseTemplate(raw) !== null);
    const found = index >= 0 ? parseTemplate(rawItems[index]) : null;
    if (found === null) return null;
    const kept = [...rawItems];
    kept[index] = { ...found, rows: normalized, savedAt: now };
    return { kept };
  });
}

export function deleteTemplate(storage: Storage | null, id: string): TemplatesResult {
  return mutate(storage, (rawItems) => {
    const kept = rawItems.filter((raw) => !(idOf(raw) === id && parseTemplate(raw) !== null));
    return kept.length === rawItems.length ? null : { kept };
  });
}

// ── 直前に始めた行き先 ─────────────────────────────────────────
// 同じ版つきの形（`{ version, items }`）で、項目は 1 つ（行の並び）だけを持つ。

/** 直前に始めた行き先の行。無い・読めない・合わなければ null */
export function loadLastRows(storage: Storage | null): DestinationRow[] | null {
  if (storage === null) return null;
  const r = readVersionedList(storage, LAST_DESTINATIONS_KEY, CURRENT_VERSION, MIGRATIONS);
  if (r.kind !== 'ok') return null;
  const first = r.rawItems[0];
  return isRecord(first) ? parseRows(first.rows) : null;
}

/** 始めた行き先の行を覚える。読めない保存は上書きしない。書けたら true */
export function saveLastRows(storage: Storage | null, rows: readonly DestinationRow[]): boolean {
  if (storage === null) return false;
  const normalized = normalizeRows(rows);
  if (normalized === null) return false;
  const r = readVersionedList(storage, LAST_DESTINATIONS_KEY, CURRENT_VERSION, MIGRATIONS);
  if (r.kind === 'unreadable') return false;
  return writeVersionedList(storage, LAST_DESTINATIONS_KEY, CURRENT_VERSION, [{ rows: normalized }]);
}
