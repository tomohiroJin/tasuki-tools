/**
 * 行き先の行（名前 × 回数）の純粋な規則（#735・設計 §4.2）。時計も端末も読まない。
 *
 * - 画面は「名前 × 回数」の行を並べ（最後に空の欄が常に 1 つある。`withTrailingEmpty`）、送る前に**名前の並びへ展開する**（回数が 2 以上なら「朝会 1」〜「朝会 10」）。
 *   展開はクライアントの便宜で、サーバーは名前の並びを受けて検める
 * - 列の数 L = max(行き先の数, 割り振る人の数)・1 人あたりの数は amida-core の `quotaOf`（正本は core）
 */
import { MAX_DESTINATION_LENGTH, MAX_LINES, MIN_LINES, quotaOf } from '@tasuki/amida-core';

export interface DestinationRow {
  readonly name: string;
  readonly count: number;
}

/** 1 行の回数の上限（列の上限を超える回数は送れない） */
export const MAX_ROW_COUNT = MAX_LINES;

export const EMPTY_ROW: DestinationRow = { name: '', count: 1 };

/** 回数の欄の字を回数にする。数でなければ 1、範囲の外は 1〜{@link MAX_ROW_COUNT} に収める */
export function clampCount(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.min(MAX_ROW_COUNT, Math.max(1, Math.trunc(value)));
}

/** 行を名前の並びへ展開する。名前は前後の空白を落とす。回数 1 は名前のまま、2 以上は「名前 k」 */
export function expandDestinations(rows: readonly DestinationRow[]): string[] {
  return rows.flatMap((row) => {
    const name = row.name.trim();
    const count = clampCount(row.count);
    if (count === 1) return [name];
    return Array.from({ length: count }, (_, k) => `${name} ${k + 1}`);
  });
}

export interface LineEstimate {
  /** 列の数（縦線の本数） */
  readonly lines: number;
  /** 1 人あたりに選べる数。割り振る人が居なければ 0 */
  readonly quota: number;
  /** 行き先が足りずに「当番なし」になる列の数 */
  readonly noDuty: number;
}

export function lineEstimate(destinationCount: number, memberCount: number): LineEstimate {
  const lines = Math.max(destinationCount, memberCount);
  return {
    lines,
    quota: memberCount > 0 ? quotaOf(lines, memberCount) : 0,
    noDuty: Math.max(0, memberCount - destinationCount),
  };
}

export type StartBlock = 'no-destinations' | 'empty-name' | 'name-too-long' | 'no-members' | 'too-few' | 'too-many';

/** 始められない理由（サーバーの検めと同じ順）。始められるなら null */
export function startBlockOf(rows: readonly DestinationRow[], memberCount: number): StartBlock | null {
  if (rows.length === 0) return 'no-destinations';
  if (rows.some((row) => row.name.trim().length === 0)) return 'empty-name';
  const names = expandDestinations(rows);
  if (names.some((name) => name.length > MAX_DESTINATION_LENGTH)) return 'name-too-long';
  if (memberCount === 0) return 'no-members';
  const { lines } = lineEstimate(names.length, memberCount);
  if (lines < MIN_LINES) return 'too-few';
  if (lines > MAX_LINES) return 'too-many';
  return null;
}

/** 名前が空の行か（空白だけも空） */
export const isEmptyRow = (row: DestinationRow): boolean => row.name.trim().length === 0;

/** 最後に空の欄が 1 つあるようにする（入れる欄が常に見える。#764）。最後が埋まっていれば空の行を 1 つ足す */
export function withTrailingEmpty(rows: readonly DestinationRow[]): DestinationRow[] {
  const last = rows.at(-1);
  return last === undefined || !isEmptyRow(last) ? [...rows, EMPTY_ROW] : [...rows];
}

/** 最後の空の欄（と、そこに続く空の行）を外す。始める・テンプレートに保存するのはこの並び */
export function withoutTrailingEmpty(rows: readonly DestinationRow[]): DestinationRow[] {
  const next = [...rows];
  while (next.length > 0 && isEmptyRow(next[next.length - 1]!)) next.pop();
  return next;
}
