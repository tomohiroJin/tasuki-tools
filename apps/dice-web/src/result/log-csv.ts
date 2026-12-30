/**
 * ログを CSV にする（#725・設計 §12.5）。純粋。時計も時間帯もここでは読まない。
 *
 * 1 行 = 1 回の振り。形は `packages/track-core/src/csv.ts`（うちわけ）に揃える（CRLF・値はすべて引用符で囲む・先頭に BOM。
 * 見出しの行だけは囲まない）。`dice-core` も `track-core` も他の `@tasuki/*` に依存しない（`docs/adr/0007` 決定 2）ので、
 * `csvField` は `track-core` の同名の関数を写したもの（5 行ほど）。
 *
 * - 文字の列（`roller`・`name`・`expr`・`values`・`colors`・`secret`）は `csvField`。振った人の名前とパターンの名前は利用者が打った文字列なので、
 *   数式として読まれる字で始まる値は無害にする
 * - **数の列（`seq`・`modifier`・`total`）には `'` を付けない**（`-7` が `'-7` になって数として読めなくなる）。
 *   数から作った文字列だけを入れるので、無害にしなくても安全。`"` で囲むだけ
 * - 未公開の伏せた行は `values`・`total` が空（`export-rows.ts` が値を落とす）
 */
import { formatDateTime } from '@tasuki/web-kit/pure';
import { COLOR_NAMES } from '../copy';
import type { ExportRow } from './export-rows';

const BOM = '\uFEFF';
const EOL = '\r\n';

/** 列の見出し（順も含めて契約。設計 §12.5 の表の順） */
export const CSV_COLUMNS = ['seq', 'roller', 'name', 'expr', 'values', 'colors', 'modifier', 'total', 'secret'] as const;

/** 表計算が数式として読む字で始まる値（`=` `+` `-` `@` タブ CR LF） */
const FORMULA_LEAD = /^[=+\-@\t\r\n]/;

/** CSV の 1 欄にする（`track-core` の `csvField` の写し）。数式として読まれる字で始まる値は先頭に `'` を付け、`"` で囲む（中の `"` は二重にする） */
export function csvField(value: string): string {
  const safe = FORMULA_LEAD.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

/** 数の欄。数から作った文字列だけを入れるので無害化しない（負の数を保つ） */
function csvNumber(value: number | undefined): string {
  return value === undefined ? '""' : `"${value}"`;
}

function lineOf(row: ExportRow): string {
  return [
    csvNumber(row.seq),
    csvField(row.roller),
    csvField(row.name ?? ''),
    csvField(row.expr),
    csvField(row.dice.map((die) => (die.value === undefined ? '' : String(die.value))).filter((v) => v !== '').join(' ')),
    csvField(row.dice.map((die) => COLOR_NAMES[die.color]).join(' ')),
    csvNumber(row.modifier),
    csvNumber(row.total),
    csvField(row.state),
  ].join(',');
}

export function logCsv(rows: readonly ExportRow[]): string {
  return BOM + [CSV_COLUMNS.join(','), ...rows.map(lineOf)].map((line) => line + EOL).join('');
}

/** 保存するファイルの名前（`dice-YYYYMMDD-HHMM.csv`。時刻は渡した時間帯。ルームコードを含めない） */
export function csvFileName(wallMs: number, tzOffsetMin: number): string {
  const [date, clock] = formatDateTime(wallMs, tzOffsetMin).split(' ');
  return `dice-${date!.replace(/-/g, '')}-${clock!.replace(':', '')}.csv`;
}
