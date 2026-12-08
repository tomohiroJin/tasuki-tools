/**
 * テンプレート（行き先の並びの名前つきの覚え）の純粋な規則（#735・設計 §4.7）。
 * 端末の読み書きは `storage/templates.ts`。ここは項目の形の検めと上限だけを持つ（画面と保存の両方が読む）。
 */
import { MAX_DESTINATION_LENGTH } from '@tasuki/amida-core';
import { MAX_ROW_COUNT, type DestinationRow } from './destinations';

/** 覚えるテンプレートの件数の上限 */
export const MAX_TEMPLATES = 20;
/** テンプレートの名前の長さの上限 */
export const MAX_TEMPLATE_NAME_LENGTH = 40;
/** 1 つのテンプレートの行の数の上限（行き先の数の上限と同じ） */
export const MAX_TEMPLATE_ROWS = MAX_ROW_COUNT;

export interface AmidaTemplate {
  readonly id: string;
  readonly name: string;
  /** 最後に保存・上書きした時刻。並びにだけ使う（新しい方が先） */
  readonly savedAt: number;
  readonly rows: readonly DestinationRow[];
}

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

/** 整えたテンプレートの名前（前後の空白を落とす）。空か長すぎれば null */
export function normalizeTemplateName(name: string): string | null {
  const trimmed = name.trim();
  return trimmed.length === 0 || trimmed.length > MAX_TEMPLATE_NAME_LENGTH ? null : trimmed;
}

/** 覚える行の並びに整える（名前の前後の空白を落とし、名前の無い行を落とす）。1 行も残らなければ null */
export function normalizeRows(rows: readonly DestinationRow[]): DestinationRow[] | null {
  const kept = rows
    .map((row) => ({ name: row.name.trim(), count: row.count }))
    .filter((row) => row.name.length > 0);
  if (kept.length === 0 || kept.length > MAX_TEMPLATE_ROWS) return null;
  if (!kept.every(isValidRow)) return null;
  return kept;
}

function isValidRow(row: unknown): row is DestinationRow {
  if (!isRecord(row)) return false;
  const { name, count } = row;
  return (
    typeof name === 'string' &&
    name.length > 0 &&
    name === name.trim() &&
    name.length <= MAX_DESTINATION_LENGTH &&
    typeof count === 'number' &&
    Number.isInteger(count) &&
    count >= 1 &&
    count <= MAX_ROW_COUNT
  );
}

/** 端末から読んだ行の並びとして合うものだけを返す（巨大な配列は要素を見る前に落とす） */
export function parseRows(raw: unknown): DestinationRow[] | null {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_TEMPLATE_ROWS) return null;
  if (!raw.every(isValidRow)) return null;
  return raw.map((row: DestinationRow) => ({ name: row.name, count: row.count }));
}

/** 端末から読んだテンプレートとして合うものだけを返す */
export function parseTemplate(raw: unknown): AmidaTemplate | null {
  if (!isRecord(raw)) return null;
  const { id, name, savedAt, rows } = raw;
  if (typeof id !== 'string' || id === '') return null;
  if (typeof name !== 'string' || normalizeTemplateName(name) !== name) return null;
  if (typeof savedAt !== 'number' || !Number.isFinite(savedAt)) return null;
  const parsed = parseRows(rows);
  if (parsed === null) return null;
  return { id, name, savedAt, rows: parsed };
}
